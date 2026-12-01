import Phaser from 'phaser';
import { makeGround, makeBuildings, makeVegetation } from '../art/world.js';
import { makeProps, makeEffects } from '../art/props.js';
import { makeBirdTextures } from '../art/characters.js';

// Gera todas as texturas proceduralmente (nenhum arquivo de imagem externo é necessário).
export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create() {
    const t0 = performance.now();
    makeGround(this);
    makeBuildings(this);
    makeVegetation(this);
    makeProps(this);
    makeEffects(this);
    makeBirdTextures(this);
    console.log(`[matinta] texturas geradas em ${Math.round(performance.now() - t0)} ms`);
    this.registry.get('app').onBooted();
  }
}
