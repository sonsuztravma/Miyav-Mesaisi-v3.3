import Phaser from 'phaser';
import { gameEvents } from '../events';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#5c3924');

    const barW = Math.min(320, width * 0.7);
    const barBg = this.add.rectangle(width / 2, height / 2, barW, 18, 0x3a2113).setOrigin(0.5);
    const barFill = this.add.rectangle(width / 2 - barW / 2 + 3, height / 2, 0, 12, 0xe8a435).setOrigin(0, 0.5);

    this.load.on('progress', (p: number) => {
      barFill.width = (barW - 6) * p;
      gameEvents.emit('boot-progress', p);
    });

    this.load.on('loaderror', (file: { key?: string }) => {
      console.warn('[BootScene] asset failed:', file?.key);
    });

    // Background & static props
    this.load.image('home_floor', 'assets/bg/home_floor.jpg');
    this.load.image('sofa', 'assets/sprites/sofa.png');
    this.load.image('cat_tree', 'assets/sprites/cat_tree.png');
    this.load.image('rug', 'assets/sprites/rug.png');
    this.load.image('hidden_toy', 'assets/sprites/hidden_toy.png');
    this.load.image('cat_bed', 'assets/sprites/cat_bed.png');
    this.load.image('bookshelf', 'assets/sprites/bookshelf.png');
    this.load.image('scratching_post', 'assets/sprites/scratching_post.png');
    this.load.image('cushion', 'assets/sprites/cushion.png');
    this.load.image('armchair', 'assets/sprites/armchair.png');
    this.load.image('coffee_table', 'assets/sprites/coffee_table.png');

    // Static character fallbacks (in-game scale PNGs)
    this.load.image('player_static', 'assets/player_idle.png');
    this.load.image('player_lounge_static', 'assets/sprites/player_lounge.png');
    this.load.image('cat_ginger_static', 'assets/cat_ginger_idle.png');
    this.load.image('cat_calico_static', 'assets/cat_calico_idle.png');
    this.load.image('cat_tuxedo_static', 'assets/cat_tuxedo_idle.png');
    this.load.image('cat_siamese_static', 'assets/cat_siamese_idle.png');

    // Curled-up cozy couch cuddling cat sprites
    this.load.image('cat_cuddle_ginger', 'assets/sprites/cat_cuddle_ginger.png');
    this.load.image('cat_cuddle_calico', 'assets/sprites/cat_cuddle_calico.png');
    this.load.image('cat_cuddle_tuxedo', 'assets/sprites/cat_cuddle_tuxedo.png');
    this.load.image('cat_cuddle_siamese', 'assets/sprites/cat_cuddle_siamese.png');

    // Prop state sheets (power-of-two uniform frames)
    this.load.spritesheet('food_bowl_sheet', 'assets/sprites/food_bowl_sheet_4x1.png', {
      frameWidth: 256,
      frameHeight: 256,
    });
    this.load.spritesheet('water_bowl_sheet', 'assets/sprites/water_bowl_sheet_4x1.png', {
      frameWidth: 256,
      frameHeight: 256,
    });
    this.load.spritesheet('litter_box_sheet', 'assets/sprites/litter_box_sheet_4x1.png', {
      frameWidth: 256,
      frameHeight: 256,
    });
    this.load.spritesheet('vase_sheet', 'assets/sprites/vase_sheet_2x1.png', {
      frameWidth: 512,
      frameHeight: 512,
    });

    this.load.once('complete', () => {
      barBg.destroy();
      barFill.destroy();
    });
  }

  create(): void {
    // Generate small crisp runtime particle textures if not already created
    if (!this.textures.exists('p_circle')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      g.fillStyle(0xffffff, 1);
      g.fillCircle(8, 8, 8);
      g.generateTexture('p_circle', 16, 16);
      g.destroy();
    }

    if (!this.textures.exists('p_heart')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      g.fillStyle(0xff5e7e, 1);
      g.fillCircle(6, 6, 5);
      g.fillCircle(14, 6, 5);
      g.fillTriangle(1.5, 8, 18.5, 8, 10, 18);
      g.generateTexture('p_heart', 20, 20);
      g.destroy();
    }

    if (!this.textures.exists('p_star')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      g.fillStyle(0xffe169, 1);
      g.fillCircle(8, 8, 4);
      g.fillTriangle(8, 0, 10, 8, 6, 8);
      g.fillTriangle(8, 16, 10, 8, 6, 8);
      g.fillTriangle(0, 8, 8, 10, 8, 6);
      g.fillTriangle(16, 8, 8, 10, 8, 6);
      g.generateTexture('p_star', 16, 16);
      g.destroy();
    }

    if (!this.textures.exists('p_paw')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(10, 14, 11, 8);
      g.fillCircle(4.5, 7.5, 2.7);
      g.fillCircle(8.5, 5, 2.7);
      g.fillCircle(12.5, 5, 2.7);
      g.fillCircle(16, 7.5, 2.6);
      g.generateTexture('p_paw', 20, 20);
      g.destroy();
    }

    if (!this.textures.exists('p_kibble')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      // Cute plump kibble nugget with warm highlight
      g.fillStyle(0xffffff, 1);
      g.fillRoundedRect(2, 3, 12, 10, 4);
      g.fillStyle(0xfff6e0, 0.75);
      g.fillCircle(6, 6, 2);
      g.generateTexture('p_kibble', 16, 16);
      g.destroy();
    }

    if (!this.textures.exists('p_droplet')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      // Crisp teardrop water droplet with specular glint
      g.fillStyle(0xffffff, 1);
      g.fillCircle(8, 12, 5.5);
      g.fillTriangle(3.2, 10.2, 12.8, 10.2, 8, 1.5);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(6.3, 10.8, 1.7);
      g.generateTexture('p_droplet', 16, 20);
      g.destroy();
    }

    if (!this.textures.exists('p_sparkle')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      // Crisp 4-point clean-shine diamond sparkle
      g.fillStyle(0xffffff, 1);
      g.fillTriangle(10, 0, 12.4, 10, 7.6, 10);
      g.fillTriangle(10, 20, 12.4, 10, 7.6, 10);
      g.fillTriangle(0, 10, 10, 12.4, 10, 7.6);
      g.fillTriangle(20, 10, 10, 12.4, 10, 7.6);
      g.fillCircle(10, 10, 2.8);
      g.generateTexture('p_sparkle', 20, 20);
      g.destroy();
    }

    if (!this.textures.exists('p_puff')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      // Soft fluffy dust/clean cloud puff
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(12, 13, 6.5);
      g.fillCircle(7.5, 14, 5);
      g.fillCircle(16.5, 14, 5);
      g.fillCircle(12, 9.5, 5);
      g.generateTexture('p_puff', 24, 24);
      g.destroy();
    }

    if (!this.textures.exists('p_note')) {
      const g = this.make.graphics({ x: 0, y: 0 });
      // Cozy eighth-note icon for purring & happy music particles
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(7, 15, 7, 5);
      g.fillRect(9.5, 4, 2.5, 11);
      g.fillTriangle(11.5, 4, 17, 7, 11.5, 9.5);
      g.generateTexture('p_note', 20, 20);
      g.destroy();
    }

    if (!this.textures.exists('soft_shadow')) {
      const tex = this.textures.createCanvas('soft_shadow', 128, 64);
      if (tex) {
        const ctx = tex.getContext();
        ctx.save();
        ctx.scale(1, 0.5);
        const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
        grad.addColorStop(0.0, 'rgba(38, 18, 8, 0.72)');
        grad.addColorStop(0.42, 'rgba(42, 20, 9, 0.44)');
        grad.addColorStop(0.75, 'rgba(46, 22, 10, 0.14)');
        grad.addColorStop(1.0, 'rgba(46, 22, 10, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 128);
        ctx.restore();
        tex.refresh();
      }
    }

    if (!this.textures.exists('soft_vignette')) {
      const tex = this.textures.createCanvas('soft_vignette', 512, 512);
      if (tex) {
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(256, 256, 155, 256, 256, 355);
        grad.addColorStop(0.0, 'rgba(28, 14, 6, 0)');
        grad.addColorStop(0.62, 'rgba(28, 14, 6, 0.04)');
        grad.addColorStop(0.84, 'rgba(26, 12, 5, 0.20)');
        grad.addColorStop(1.0, 'rgba(20, 9, 4, 0.46)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);
        tex.refresh();
      }
    }

    this.scene.start('HomeScene');
  }
}
