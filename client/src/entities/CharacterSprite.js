import Phaser from 'phaser';
import { ensureCharacter, charKey } from '../art/characters.js';

const WALK = [0, 1, 0, 2];

// Personagem na tela: sprite com animação por quadros, nome e brilho da lanterna.
export class CharacterSprite {
  constructor(scene, id, name, appearance, isMe = false) {
    this.scene = scene;
    this.id = id;
    this.name = name;
    this.ap = appearance;
    this.isMe = isMe;
    ensureCharacter(scene, appearance);
    this.sprite = scene.add.image(0, 0, charKey(appearance, 0, 0)).setOrigin(0.5, 0.9);
    this.label = scene.add.text(0, 0, name, { fontFamily: 'monospace', fontSize: '11px', color: isMe ? '#9fffb0' : '#ffffff', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 1);
    this.glow = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setScale(1.6).setAlpha(0).setTint(0xfff0b0);
    this.x = 0; this.y = 0; this.dir = 0; this.moving = false; this.sprint = false;
    this.tx = 0; this.ty = 0; this.anim = Math.random() * 4;
    this.flash = false; this.ghost = false; this.offline = false; this.first = true;
    this.hidden = false;
  }

  setTarget(x, y, dir, flags) {
    this.tx = x; this.ty = y; this.dir = dir;
    this.moving = !!(flags & 1); this.sprint = !!(flags & 2); this.flash = !!(flags & 4); this.offline = !!(flags & 16);
    if (this.first) { this.x = x; this.y = y; this.first = false; }
  }

  setPos(x, y) { this.x = x; this.y = y; this.tx = x; this.ty = y; this.first = false; }

  update(dt, time) {
    if (!this.isMe) {
      const k = 1 - Math.exp(-dt * 14);
      const dx = this.tx - this.x, dy = this.ty - this.y;
      if (Math.abs(dx) > 160 || Math.abs(dy) > 160) { this.x = this.tx; this.y = this.ty; } else { this.x += dx * k; this.y += dy * k; }
      if (Math.abs(dx) + Math.abs(dy) > 0.6) this.moving = true;
    }
    if (this.moving) this.anim += dt * (this.sprint ? 11 : 7.5); else this.anim = 0;
    const frame = this.moving ? WALK[Math.floor(this.anim) % 4] : 0;
    this.sprite.setTexture(charKey(this.ap, this.dir, frame));
    const bob = this.ghost ? Math.sin(time / 400 + this.x) * 3 : 0;
    this.sprite.setPosition(Math.round(this.x), Math.round(this.y + bob));
    this.sprite.setDepth(this.y + (this.ghost ? 3000 : 0));
    this.label.setPosition(Math.round(this.x), Math.round(this.y - 44 + bob)).setDepth(this.y + 4000);
    this.glow.setPosition(this.x, this.y - 12).setDepth(this.y + 0.3);
    this.glow.setAlpha(this.flash && !this.ghost ? 0.5 : 0);
    this.sprite.setAlpha(this.ghost ? 0.5 : this.offline ? 0.45 : 1);
    if (this.ghost) { this.sprite.setTint(0x9fc8ff); this.label.setColor('#9fc8ff'); } else this.sprite.clearTint();
    this.label.setAlpha(this.ghost ? 0.7 : 1);
  }

  setVisible(v) { this.sprite.setVisible(v); this.label.setVisible(v); this.glow.setVisible(v); this.hidden = !v; }

  destroy() { this.sprite.destroy(); this.label.destroy(); this.glow.destroy(); }
}
