import Phaser from 'phaser';

// Escuridão dinâmica: um RenderTexture escuro cobre a tela e as luzes "recortam" a escuridão.
// Também aplica um tom multiplicativo (anoitecer alaranjado, noite azulada).
export class Lighting {
  constructor(scene) {
    this.scene = scene;
    this.dark = 0;
    this.targetDark = 0;
    this.col = { r: 255, g: 255, b: 255 };
    this.targetCol = { r: 255, g: 255, b: 255 };
    this.pool = [];
    this.build();
    scene.scale.on('resize', this.build, this);
  }

  build() {
    const s = this.scene;
    const w = s.scale.width, h = s.scale.height;
    this.rt?.destroy(); this.mult?.destroy();
    // Objetos com scrollFactor 0 continuam sofrendo o zoom da câmera (em torno do centro da tela).
    // Por isso a cobertura é centralizada e a escala compensada a cada quadro em update().
    this.rt = s.add.renderTexture(w / 2, h / 2, Math.ceil(w / 2), Math.ceil(h / 2)).setOrigin(0.5).setScale(2).setScrollFactor(0).setDepth(9000);
    this.rt.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.mult = s.add.rectangle(w / 2, h / 2, w, h, 0xffffff).setOrigin(0.5).setScrollFactor(0).setDepth(8990).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.w = w; this.h = h;
  }

  set(dark, rgb) { this.targetDark = dark; this.targetCol = rgb; }

  img(i) {
    if (!this.pool[i]) this.pool[i] = this.scene.make.image({ key: 'light', add: false });
    return this.pool[i];
  }

  // lights: [{ x, y, r }] em coordenadas de mundo; cam: câmera principal
  update(dt, cam, lights) {
    const k = Math.min(1, dt * 2.2);
    this.dark += (this.targetDark - this.dark) * k;
    for (const c of ['r', 'g', 'b']) this.col[c] += (this.targetCol[c] - this.col[c]) * k;
    this.mult.setFillStyle(Phaser.Display.Color.GetColor(this.col.r, this.col.g, this.col.b));
    const z = cam.zoom, M = 1.06; // M = pequena sobra para cobrir as bordas se a câmera girar (desorientação)
    this.rt.setScale((2 * M) / z); this.mult.setScale(M / z);
    this.rt.clear();
    if (this.dark < 0.02) { this.rt.setVisible(false); return; }
    this.rt.setVisible(true);
    this.rt.fill(0x03060f, this.dark);
    const kk = 1 / (2 * M); // tela -> pixel do RenderTexture
    const vx = cam.worldView.x, vy = cam.worldView.y;
    let n = 0;
    for (const l of lights) {
      const sx = (l.x - vx) * z, sy = (l.y - vy) * z;
      const r = l.r * z;
      if (sx < -r || sy < -r || sx > this.w + r || sy > this.h + r) continue;
      const im = this.img(n++);
      im.setScale((r * 2 * kk) / 256);
      this.rt.erase(im, (sx - this.w / 2) * kk + this.w / 4, (sy - this.h / 2) * kk + this.h / 4);
    }
  }
}
