import Phaser from 'phaser';

// Névoa em camadas e vaga-lumes que acompanham a câmera.
export class Atmosphere {
  constructor(scene, fireflyCount = 34) {
    this.scene = scene;
    this.t = 0;
    this.fogAlpha = 0.1; this.targetFog = 0.1;
    this.night = 0;
    this.build();
    this.flies = [];
    for (let i = 0; i < fireflyCount; i++) {
      const s = scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD).setDepth(8600).setTint(0xcaff6a).setAlpha(0);
      this.flies.push({ s, x: Math.random() * 2200, y: Math.random() * 1500, vx: 0, vy: 0, ph: Math.random() * 10 });
    }
    scene.scale.on('resize', this.build, this);
  }

  build() {
    const s = this.scene;
    const w = s.scale.width, h = s.scale.height;
    this.fog?.forEach((f) => f.destroy());
    this.fog = [0, 1].map((i) => s.add.tileSprite(w / 2, h / 2, w, h, 'fog').setOrigin(0.5).setScrollFactor(0).setDepth(8500 + i).setAlpha(0).setTileScale(i ? 2.2 : 1.6));
  }

  setNight(n, fog) { this.night = n; this.targetFog = fog; }

  update(dt, cam) {
    this.t += dt;
    this.fog.forEach((f) => f.setScale(1.06 / cam.zoom));
    this.fogAlpha += (this.targetFog - this.fogAlpha) * Math.min(1, dt * 1.5);
    this.fog.forEach((f, i) => {
      f.setAlpha(this.fogAlpha * (i ? 0.7 : 1));
      f.tilePositionX = cam.scrollX * (i ? 0.7 : 0.5) / (i ? 2.2 : 1.6) + this.t * (i ? 9 : -6);
      f.tilePositionY = cam.scrollY * (i ? 0.7 : 0.5) / (i ? 2.2 : 1.6) + this.t * (i ? 3 : 5);
    });
    const vw = cam.worldView;
    for (const f of this.flies) {
      f.ph += dt;
      f.vx += (Math.random() - 0.5) * 60 * dt; f.vy += (Math.random() - 0.5) * 60 * dt;
      f.vx *= 0.97; f.vy *= 0.97;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x < vw.x - 60) f.x = vw.right + 40; if (f.x > vw.right + 60) f.x = vw.x - 40;
      if (f.y < vw.y - 60) f.y = vw.bottom + 40; if (f.y > vw.bottom + 60) f.y = vw.y - 40;
      f.s.setPosition(f.x, f.y).setAlpha(this.night * (0.35 + 0.65 * Math.abs(Math.sin(f.ph * 1.6))));
    }
  }
}
