import Phaser from 'phaser';
import { WorldRenderer } from '../systems/WorldRenderer.js';
import { Lighting } from '../systems/Lighting.js';
import { Atmosphere } from '../systems/Atmosphere.js';
import { LAMPS, PRACA } from '@shared/map.js';
import { WORLD } from '@shared/constants.js';

// Fundo animado da tela inicial: a vila à noite, com neblina, vaga-lumes e uma ave sombria cruzando o céu.
export class TitleScene extends Phaser.Scene {
  constructor() { super('Title'); }

  create() {
    this.t = Math.random() * 100;
    this.world = new WorldRenderer(this);
    this.world.build();
    LAMPS.forEach((l, i) => this.world.setLamp(i, true));
    this.light = new Lighting(this);
    this.light.set(0.8, { r: 120, g: 140, b: 225 });
    this.atmos = new Atmosphere(this, 40);
    this.atmos.setNight(1, 0.34);
    const cam = this.cameras.main;
    cam.setZoom(1.15);
    this.bird = this.add.image(-200, 300, 'bird_0').setDepth(8000).setScale(1.6).setAlpha(0.9);
    this.birdT = 6;
    this.flap = 0;
    this.events.once('shutdown', () => { this.scale.off('resize'); });
  }

  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    this.t += dt;
    const cam = this.cameras.main;
    // em monitores grandes a câmera não pode sair do mapa (senão aparece uma faixa preta)
    const zoom = Math.max(1.15, cam.width / WORLD.w, cam.height / WORLD.h);
    if (cam.zoom !== zoom) cam.setZoom(zoom);
    const vw = cam.width / zoom, vh = cam.height / zoom;
    const fit = (v, view, size) => (view >= size ? size / 2 : Math.min(Math.max(v, view / 2), size - view / 2));
    const cx = fit(PRACA.x + Math.cos(this.t * 0.06) * 620, vw, WORLD.w);
    const cy = fit(PRACA.y + 20 + Math.sin(this.t * 0.083) * 300, vh, WORLD.h);
    cam.centerOn(cx, cy);
    this.world.update(dt, -999, -999, 1);
    this.atmos.update(dt, cam);
    const lights = [];
    for (const l of this.world.lamps) lights.push({ x: l.x, y: l.y, r: 250 + Math.sin(this.t * 7 + l.x) * 8 });
    this.light.update(dt, cam, lights);

    // ave cruzando a tela
    this.birdT -= dt;
    if (this.birdT <= 0 && this.bird.x < -150) { this.bird.setPosition(cam.worldView.right + 100, cam.worldView.y + 80 + Math.random() * 200); this.birdT = 12 + Math.random() * 10; this.birdDir = -1; }
    if (this.bird.x > -150 && this.bird.x < 4000) {
      this.bird.x += (this.birdDir || -1) * 150 * dt; this.bird.y += Math.sin(this.t * 3) * 0.6;
      this.flap += dt * 8; this.bird.setTexture(`bird_${Math.floor(this.flap) % 2}`);
      this.bird.setFlipX(false);
      if (this.bird.x < cam.worldView.x - 120) this.bird.x = -200;
    }
  }
}
