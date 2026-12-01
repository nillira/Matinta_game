import Phaser from 'phaser';
import { WATER, HOUSES, CHAPEL, STORE, BARRACAO, TREES, PROPS, LAMPS } from '@shared/map.js';
import { treeDepthInfo } from '../art/world.js';

// Monta visualmente a vila (chão, água, construções, árvores, postes e objetos) numa cena Phaser.
export class WorldRenderer {
  constructor(scene) {
    this.scene = scene;
    this.houses = [];
    this.lamps = [];
    this.fades = [];
    this.water = [];
    this.clock = 0;
  }

  build() {
    const s = this.scene;
    s.add.image(0, 0, 'ground').setOrigin(0).setDepth(0);
    for (const w of WATER) this.water.push(s.add.tileSprite(w.x, w.y, w.w, w.h, 'water_tile').setOrigin(0).setAlpha(0.4).setDepth(1));

    for (const h of HOUSES) {
      const base = h.y + h.h;
      const sp = s.add.image(h.x - 10, base + 4, `house_${h.id}`).setOrigin(0, 1).setDepth(base);
      const glow = s.add.image(h.x - 10, base + 4, `house_glow_${h.id}`).setOrigin(0, 1).setDepth(base + 0.2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      this.houses.push({ sp, glow, h });
      this.fades.push({ sp, x: h.x - 10, y: h.y - 46, w: 170, h: 146, base });
    }
    const big = (b, key, ox, oy, extra, label) => {
      const base = b.y + b.h;
      const sp = s.add.image(b.x - ox, base + oy, key).setOrigin(0, 1).setDepth(base);
      this.fades.push({ sp, x: b.x - ox, y: base + oy - extra, w: sp.width, h: extra - oy, base });
    };
    big(CHAPEL, 'chapel', 15, 6, 252, 'capela');
    big(STORE, 'store', 12, 10, 172, 'mercadinho');
    big(BARRACAO, 'barracao', 14, 10, 172, 'barracao');

    for (const t of TREES) {
      const info = treeDepthInfo(t);
      const sp = s.add.image(t.x, t.y, info.key).setOrigin(info.ox, info.oy).setDepth(t.y);
      if (info.canopy) {
        const wide = t.type === 'samauma' ? 70 : 40;
        const top = t.type === 'samauma' ? 195 : 130;
        const low = t.type === 'samauma' ? 60 : 60;
        this.fades.push({ sp, x: t.x - wide, y: t.y - top, w: wide * 2, h: top - low, base: t.y });
      }
    }

    for (const p of PROPS) {
      switch (p.type) {
        case 'sino': this.bell = s.add.image(p.x, p.y + 14, 'sino').setOrigin(0.5, 70 / 80).setDepth(p.y + 14); break;
        case 'caixote': s.add.image(p.x, p.y + 10, 'caixote').setOrigin(0.5, 26 / 30).setDepth(p.y + 10); break;
        case 'barril': s.add.image(p.x, p.y + 10, 'barril').setOrigin(0.5, 30 / 34).setDepth(p.y + 10); break;
        case 'canoa': s.add.image(p.x, p.y, p.rot ? 'canoa_v' : 'canoa_h').setDepth(2); break;
        case 'poco': s.add.image(p.x, p.y + 14, 'poco').setOrigin(0.5, 46 / 56).setDepth(p.y + 14); break;
        default: break;
      }
    }

    for (const l of LAMPS) {
      const sp = s.add.image(l.x, l.y + 4, 'lamp_off').setOrigin(0.5, 60 / 66).setDepth(l.y + 4);
      const glow = s.add.image(l.x, l.y - 46, 'glow').setScale(2.6).setBlendMode(Phaser.BlendModes.ADD).setDepth(l.y + 5).setAlpha(0);
      this.lamps.push({ sp, glow, lit: false, x: l.x, y: l.y - 44 });
    }
  }

  setLamp(i, lit) {
    const l = this.lamps[i];
    if (!l || l.lit === lit) return;
    l.lit = lit;
    l.sp.setTexture(lit ? 'lamp_on' : 'lamp_off');
  }

  update(dt, px, py, night) {
    this.clock += dt;
    for (const w of this.water) { w.tilePositionX += dt * 9; w.tilePositionY += dt * 4; }
    for (const f of this.fades) {
      const inside = px > f.x && px < f.x + f.w && py > f.y && py < f.base - 4;
      const target = inside ? 0.45 : 1;
      f.sp.alpha += (target - f.sp.alpha) * Math.min(1, dt * 10);
    }
    for (const l of this.lamps) {
      const flick = 0.85 + 0.15 * Math.sin(this.clock * 9 + l.x);
      const t = l.lit ? Math.min(1, 0.25 + night) * flick : 0;
      l.glow.alpha += (t - l.glow.alpha) * Math.min(1, dt * 8);
    }
  }
}
