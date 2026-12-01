// Áudio 100% sintetizado com a Web Audio API (nenhum arquivo externo necessário).
// O assobio da Matinta é o elemento central: três frases em glissando, com vibrato,
// sopro filtrado e uma cauda longa de reverberação.

const KEY = 'matinta_audio_v1';

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.85, music: 0.5, sfx: 0.9 };
    try { Object.assign(this.vol, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* ignore */ }
    this.mode = 'off';
    this.timers = new Set();
    this.drone = null;
    this.noiseBuf = null;
    this.lastStep = 0;
  }

  // ------------------------------------------------------------------ infra
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.vol.master; this.master.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
      this.music = c.createGain(); this.music.gain.value = this.vol.music; this.music.connect(this.master);
      this.reverbIn = c.createGain(); this.reverbIn.gain.value = 0.9;
      this.reverb = c.createConvolver(); this.reverb.buffer = this.makeImpulse(3.4, 2.6);
      this.reverbOut = c.createGain(); this.reverbOut.gain.value = 0.55;
      this.reverbIn.connect(this.reverb); this.reverb.connect(this.reverbOut); this.reverbOut.connect(this.sfx);
      this.musicRev = c.createGain(); this.musicRev.gain.value = 0.7; this.musicRev.connect(this.reverbIn);
      const len = c.sampleRate * 2;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  makeImpulse(seconds, decay) {
    const c = this.ctx, len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  setVolume(kind, v) {
    this.vol[kind] = Math.max(0, Math.min(1, v));
    try { localStorage.setItem(KEY, JSON.stringify(this.vol)); } catch { /* ignore */ }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const node = kind === 'master' ? this.master : kind === 'music' ? this.music : this.sfx;
    node.gain.setTargetAtTime(this.vol[kind], t, 0.03);
  }

  get now() { return this.ctx.currentTime; }

  out(pan = 0, wet = 0.0, dest) {
    const c = this.ctx;
    const g = c.createGain();
    let tail = g;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); tail = p; }
    tail.connect(dest || this.sfx);
    if (wet > 0) { const w = c.createGain(); w.gain.value = wet; tail.connect(w); w.connect(this.reverbIn); }
    return g;
  }

  tone({ type = 'sine', f = 440, f2 = null, dur = 0.3, gain = 0.2, attack = 0.01, release = 0.1, pan = 0, wet = 0, delay = 0, dest = null, detune = 0 }) {
    if (!this.ensure()) return;
    const c = this.ctx, t = this.now + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
    if (detune) o.detune.value = detune;
    const g = this.out(pan, wet, dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    o.connect(g); o.start(t); o.stop(t + dur + release + 0.05);
    return o;
  }

  noise({ dur = 0.1, gain = 0.2, type = 'bandpass', freq = 1000, q = 1, f2 = null, pan = 0, wet = 0, delay = 0, attack = 0.005, dest = null }) {
    if (!this.ensure()) return;
    const c = this.ctx, t = this.now + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = this.out(pan, wet, dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------ o ASSOBIO
  // pan: -1..1 (direção), dist: 0 (perto) .. 1 (longe), big: assobio de início da noite
  whistle({ pan = 0, dist = 0.2, big = false } = {}) {
    if (!this.ensure()) return;
    const c = this.ctx;
    const vol = (big ? 0.36 : 0.28) * (1 - dist * 0.55);
    const phrases = big
      ? [{ at: 0, a: 1150, b: 1980, d: 1.25 }, { at: 1.55, a: 1500, b: 1700, d: 0.42 }, { at: 2.1, a: 1750, b: 1250, d: 0.5 }, { at: 2.75, a: 1900, b: 780, d: 2.1 }]
      : [{ at: 0, a: 1200, b: 1900, d: 0.9 }, { at: 1.15, a: 1750, b: 900, d: 1.4 }];
    for (const ph of phrases) {
      const t = this.now + ph.at;
      for (const v of [{ mult: 1, g: 1 }, { mult: 2.005, g: 0.18 }, { mult: 0.5, g: 0.22, type: 'triangle' }]) {
        const o = c.createOscillator(); o.type = v.type || 'sine';
        o.frequency.setValueAtTime(ph.a * v.mult, t);
        o.frequency.linearRampToValueAtTime(ph.b * v.mult, t + ph.d * 0.7);
        o.frequency.linearRampToValueAtTime(ph.b * v.mult * 0.96, t + ph.d);
        // vibrato
        const lfo = c.createOscillator(); lfo.frequency.value = 5.2 + Math.random(); const lg = c.createGain(); lg.gain.value = 18 * v.mult;
        lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + ph.d + 0.6);
        const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
        const g = this.out(pan, 0.85);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol * v.g, t + 0.12);
        g.gain.setValueAtTime(vol * v.g * 0.9, t + ph.d * 0.7);
        g.gain.exponentialRampToValueAtTime(0.0001, t + ph.d + 0.45);
        o.connect(hp); hp.connect(g); o.start(t); o.stop(t + ph.d + 0.6);
      }
      // sopro
      this.noise({ dur: ph.d + 0.3, gain: vol * 0.22, freq: (ph.a + ph.b) / 2, f2: ph.b, q: 7, pan, wet: 0.9, delay: ph.at, attack: 0.15 });
    }
    // sub-grave sinistro no assobio grande
    if (big) this.tone({ type: 'sine', f: 55, f2: 38, dur: 3.2, gain: 0.3, attack: 0.5, release: 1.2, pan: 0 });
  }

  // ------------------------------------------------------------------ efeitos
  step(wood = false) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    if (t - this.lastStep < 0.12) return;
    this.lastStep = t;
    this.noise({ dur: 0.07, gain: 0.06, freq: wood ? 300 : 520 + Math.random() * 200, q: 1.2, type: 'bandpass' });
  }
  door() {
    this.noise({ dur: 0.5, gain: 0.12, type: 'bandpass', freq: 220, f2: 520, q: 6 });
    this.tone({ type: 'sawtooth', f: 140, f2: 190, dur: 0.35, gain: 0.05, attack: 0.05, release: 0.1 });
    this.tone({ type: 'sine', f: 90, f2: 55, dur: 0.12, gain: 0.25, delay: 0.38, attack: 0.002 });
  }
  pickup() { this.tone({ type: 'triangle', f: 660, dur: 0.1, gain: 0.16 }); this.tone({ type: 'triangle', f: 990, dur: 0.18, gain: 0.16, delay: 0.09 }); this.tone({ type: 'sine', f: 1480, dur: 0.25, gain: 0.07, delay: 0.14, wet: 0.5 }); }
  offer() { this.tone({ type: 'sine', f: 392, dur: 0.5, gain: 0.14, wet: 0.7 }); this.tone({ type: 'sine', f: 523, dur: 0.6, gain: 0.12, delay: 0.1, wet: 0.7 }); this.tone({ type: 'sine', f: 784, dur: 0.8, gain: 0.08, delay: 0.2, wet: 0.8 }); }
  error() { this.tone({ type: 'square', f: 180, f2: 120, dur: 0.14, gain: 0.08 }); }
  click() { this.tone({ type: 'triangle', f: 520, f2: 380, dur: 0.05, gain: 0.08 }); }
  alert() { this.tone({ type: 'triangle', f: 220, dur: 0.2, gain: 0.18 }); this.tone({ type: 'triangle', f: 165, dur: 0.4, gain: 0.18, delay: 0.18, wet: 0.4 }); }
  task() { [523, 659, 784].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.14, gain: 0.14, delay: i * 0.09, wet: 0.3 })); }
  bell(pan = 0) {
    if (!this.ensure()) return;
    for (const [m, g] of [[1, 0.3], [2.01, 0.18], [2.76, 0.15], [4.07, 0.1], [5.4, 0.06]]) this.tone({ type: 'sine', f: 330 * m, dur: 2.4, gain: g, attack: 0.004, release: 1.5, pan, wet: 0.5 });
    this.noise({ dur: 0.08, gain: 0.2, freq: 3000, q: 0.8, type: 'highpass' });
  }
  meetingStart() { this.bell(); this.tone({ type: 'sine', f: 70, f2: 40, dur: 1.4, gain: 0.35, attack: 0.02, release: 0.8 }); }
  vote() { this.tone({ type: 'sine', f: 110, f2: 70, dur: 0.12, gain: 0.3, attack: 0.002 }); this.noise({ dur: 0.05, gain: 0.1, freq: 1500, q: 1.5 }); }
  result() { [196, 247, 294].forEach((f, i) => this.tone({ type: 'sawtooth', f, dur: 0.9, gain: 0.07, delay: i * 0.12, wet: 0.6, release: 0.8 })); }
  protect() { this.offer(); this.noise({ dur: 0.9, gain: 0.12, freq: 3000, f2: 700, q: 2, type: 'bandpass', wet: 0.6 }); }
  scratch() { for (let i = 0; i < 4; i++) this.noise({ dur: 0.12, gain: 0.12, freq: 1800, f2: 900, q: 3, delay: i * 0.18, pan: 0 }); }
  capture() {
    this.noise({ dur: 0.9, gain: 0.28, freq: 2800, f2: 500, q: 2, wet: 0.5 });
    this.tone({ type: 'sawtooth', f: 900, f2: 120, dur: 0.8, gain: 0.16, wet: 0.4 });
    this.tone({ type: 'sine', f: 60, f2: 35, dur: 1.2, gain: 0.4, attack: 0.01, release: 0.6 });
  }
  transform() { this.noise({ dur: 0.8, gain: 0.25, freq: 600, f2: 3000, q: 1.5, wet: 0.5 }); this.tone({ type: 'sawtooth', f: 90, f2: 600, dur: 0.7, gain: 0.12 }); }
  noiseAt(pan = 0) { this.noise({ dur: 0.9, gain: 0.18, freq: 300, f2: 120, q: 3, pan, wet: 0.5 }); this.tone({ type: 'sawtooth', f: 160, f2: 90, dur: 0.7, gain: 0.07, pan, wet: 0.5 }); }
  heartbeat(strength = 1) {
    this.tone({ type: 'sine', f: 62, f2: 40, dur: 0.12, gain: 0.35 * strength, attack: 0.004, release: 0.05 });
    this.tone({ type: 'sine', f: 56, f2: 36, dur: 0.12, gain: 0.26 * strength, attack: 0.004, release: 0.05, delay: 0.17 });
  }
  victory() { [392, 494, 587, 784].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.5, gain: 0.16, delay: i * 0.16, wet: 0.6, release: 0.8 })); }
  defeat() { [330, 311, 262, 196].forEach((f, i) => this.tone({ type: 'sawtooth', f, dur: 0.7, gain: 0.08, delay: i * 0.3, wet: 0.7, release: 1 })); this.tone({ type: 'sine', f: 50, dur: 2.5, gain: 0.3, attack: 0.3, release: 1.5 }); }
  sting() { this.tone({ type: 'sawtooth', f: 220, f2: 233, dur: 2, gain: 0.08, attack: 0.5, release: 1, wet: 0.8 }); this.tone({ type: 'sawtooth', f: 311, f2: 330, dur: 2, gain: 0.06, attack: 0.5, release: 1, wet: 0.8 }); }

  playSfx(name, pan = 0) {
    switch (name) {
      case 'door': return this.door();
      case 'scratch': return this.scratch();
      case 'protect': return this.protect();
      case 'capture': return this.capture();
      case 'pickup': return this.pickup();
      default: return null;
    }
  }

  // ------------------------------------------------------------------ ambiência
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (!this.ensure()) return;
    this.clearTimers();
    this.stopDrone();
    if (mode === 'off') return;
    this.startDrone(mode);
    this.loopBirds(mode);
    this.loopMusic(mode);
    if (mode === 'night' || mode === 'dusk') { this.loopCrickets(); this.loopFrogs(); this.loopOwl(); }
  }

  clearTimers() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); }
  later(fn, ms) { const id = setTimeout(() => { this.timers.delete(id); fn(); }, ms); this.timers.add(id); }

  startDrone(mode) {
    const c = this.ctx;
    const nodes = [];
    const g = c.createGain(); g.gain.value = 0.0001; g.connect(this.music);
    g.gain.exponentialRampToValueAtTime(mode === 'night' ? 0.11 : mode === 'meeting' ? 0.09 : 0.05, c.currentTime + 2.5);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = mode === 'day' ? 700 : 320; lp.connect(g);
    const base = mode === 'meeting' ? 98 : mode === 'night' ? 55 : 73.4;
    for (const [m, det] of [[1, 0], [1.5, 6], [2.01, -5]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = base * m; o.detune.value = det; o.connect(lp); o.start(); nodes.push(o);
    }
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09; const lg = c.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); nodes.push(lfo);
    // rio ao fundo
    const rs = c.createBufferSource(); rs.buffer = this.noiseBuf; rs.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = mode === 'day' ? 700 : 380;
    const rg = c.createGain(); rg.gain.value = mode === 'meeting' ? 0.012 : 0.03; rs.connect(rf); rf.connect(rg); rg.connect(this.music); rs.start(); nodes.push(rs);
    this.drone = { nodes, g, rg };
  }

  stopDrone() {
    if (!this.drone) return;
    const { nodes, g, rg } = this.drone;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, 0.4);
    rg.gain.setTargetAtTime(0.0001, t, 0.4);
    setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }), 2500);
    this.drone = null;
  }

  loopBirds(mode) {
    if (mode !== 'day' && mode !== 'menu') return;
    const chirp = () => {
      if (this.mode !== mode) return;
      const base = 2200 + Math.random() * 2200, pan = Math.random() * 2 - 1;
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.tone({ type: 'sine', f: base * (1 + Math.random() * 0.3), f2: base * (0.8 + Math.random() * 0.6), dur: 0.05 + Math.random() * 0.05, gain: 0.05, delay: i * 0.09, pan, wet: 0.35, release: 0.03, dest: this.music });
      this.later(chirp, 900 + Math.random() * 3800);
    };
    this.later(chirp, 400);
  }

  loopCrickets() {
    const tick = () => {
      if (this.mode !== 'night' && this.mode !== 'dusk') return;
      const pan = Math.random() * 2 - 1, f = 4100 + Math.random() * 600;
      for (let i = 0; i < 3; i++) this.tone({ type: 'sine', f, dur: 0.035, gain: this.mode === 'night' ? 0.025 : 0.018, delay: i * 0.055, pan, release: 0.02, dest: this.music });
      this.later(tick, 160 + Math.random() * 520);
    };
    this.later(tick, 200);
  }

  loopFrogs() {
    const croak = () => {
      if (this.mode !== 'night') { if (this.mode === 'dusk') this.later(croak, 3000); return; }
      const pan = Math.random() * 2 - 1, f = 150 + Math.random() * 70;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.tone({ type: 'square', f, f2: f * 0.8, dur: 0.07, gain: 0.025, delay: i * 0.11, pan, release: 0.03, dest: this.music });
      this.later(croak, 2500 + Math.random() * 6000);
    };
    this.later(croak, 1500);
  }

  loopOwl() {
    const hoot = () => {
      if (this.mode !== 'night') return;
      const pan = Math.random() * 2 - 1;
      this.tone({ type: 'sine', f: 380, f2: 330, dur: 0.35, gain: 0.07, pan, wet: 0.8, dest: this.music });
      this.tone({ type: 'sine', f: 330, f2: 280, dur: 0.55, gain: 0.07, delay: 0.55, pan, wet: 0.8, dest: this.music });
      this.later(hoot, 14000 + Math.random() * 20000);
    };
    this.later(hoot, 6000);
  }

  loopMusic(mode) {
    const scale = mode === 'day' || mode === 'menu'
      ? [261.6, 293.7, 329.6, 392, 440, 523.3]            // pentatônica maior
      : mode === 'meeting'
        ? [196, 233.1, 261.6, 311.1, 349.2]               // menor tenso
        : [146.8, 174.6, 196, 220, 233.1, 293.7];          // frígio sombrio
    const play = () => {
      if (this.mode !== mode) return;
      const f = scale[Math.floor(Math.random() * scale.length)] * (Math.random() < 0.2 ? 2 : 1);
      this.tone({ type: mode === 'day' || mode === 'menu' ? 'triangle' : 'sine', f, dur: 1.2, gain: mode === 'night' ? 0.06 : 0.05, attack: 0.02, release: 2.2, wet: 0.9, dest: this.music, pan: Math.random() - 0.5 });
      this.later(play, (mode === 'meeting' ? 1200 : 2200) + Math.random() * 3200);
    };
    this.later(play, 800);
  }
}

export const audio = new AudioManager();
