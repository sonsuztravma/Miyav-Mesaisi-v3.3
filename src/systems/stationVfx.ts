import Phaser from 'phaser';

export interface StationVfxTarget {
  x: number;
  y: number;
  baseScale: number;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
}

export function resetStationTransform(scene: Phaser.Scene, st: StationVfxTarget): void {
  scene.tweens.killTweensOf(st.sprite);
  scene.tweens.killTweensOf(st.shadow);
  st.sprite.setPosition(st.x, st.y).setScale(st.baseScale).setAngle(0);
  st.shadow.setPosition(st.x, st.y + 22).setAlpha(0.54);
}

export function playFoodPourVfx(scene: Phaser.Scene, st: StationVfxTarget): void {
  resetStationTransform(scene, st);
  const s = st.baseScale;

  // 1. Satisfying squash-and-pop bowl bounce
  scene.tweens.add({
    targets: st.sprite,
    scaleX: s * 1.18,
    scaleY: s * 0.84,
    y: st.y + 3,
    duration: 85,
    ease: 'Quad.easeOut',
    onComplete: () => {
      if (!st.sprite.active) return;
      scene.tweens.add({
        targets: st.sprite,
        scaleX: s * 0.92,
        scaleY: s * 1.15,
        y: st.y - 7,
        duration: 115,
        ease: 'Back.easeOut',
        onComplete: () => {
          if (!st.sprite.active) return;
          scene.tweens.add({
            targets: st.sprite,
            scaleX: s,
            scaleY: s,
            y: st.y,
            duration: 170,
            ease: 'Bounce.easeOut',
          });
        },
      });
    },
  });

  // Subtle warm golden expanding aura ring
  const ring = scene.add
    .ellipse(st.x, st.y + 4, 34, 16)
    .setStrokeStyle(3, 0xffd166, 0.9)
    .setFillStyle(0xffe8a3, 0.16)
    .setDepth(st.y + 4);
  scene.tweens.add({
    targets: ring,
    scaleX: 2.35,
    scaleY: 2.25,
    alpha: 0,
    duration: 460,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });

  // 2. Cute cascading kibble stream pouring into the bowl
  const kibbleTints = [0xd48438, 0xc06d28, 0xe8a54b, 0xb86524];
  for (let i = 0; i < 8; i++) {
    const startX = st.x + Phaser.Math.Between(-24, 24);
    const startY = st.y - Phaser.Math.Between(42, 62);
    const landX = st.x + Phaser.Math.Between(-15, 15);
    const landY = st.y - Phaser.Math.Between(0, 8);
    const k = scene.add
      .image(startX, startY, 'p_kibble')
      .setTint(kibbleTints[i % kibbleTints.length])
      .setDepth(945)
      .setScale(Phaser.Math.FloatBetween(0.55, 0.88))
      .setAngle(Phaser.Math.Between(-35, 35))
      .setAlpha(0);

    scene.tweens.add({
      targets: k,
      alpha: 1,
      x: landX,
      y: landY,
      angle: k.angle + Phaser.Math.Between(-90, 90),
      duration: Phaser.Math.Between(180, 260),
      delay: i * 22,
      ease: 'Quad.easeIn',
      onComplete: () => {
        if (!k.active) return;
        scene.tweens.add({
          targets: k,
          x: landX + Phaser.Math.Between(-22, 22),
          y: landY - Phaser.Math.Between(12, 24),
          scale: 0.35,
          alpha: 0,
          duration: 240,
          ease: 'Quad.easeOut',
          onComplete: () => k.destroy(),
        });
      },
    });
  }

  // 3. Floating cozy hearts & golden sparkles bursting upward
  const heartTints = [0xff7a9a, 0xff9eb5, 0xff6b8b];
  for (let i = 0; i < 4; i++) {
    const h = scene.add
      .image(st.x + Phaser.Math.Between(-16, 16), st.y - 10, 'p_heart')
      .setTint(heartTints[i % heartTints.length])
      .setDepth(948)
      .setScale(0.25);
    scene.tweens.add({
      targets: h,
      x: h.x + Phaser.Math.Between(-26, 26),
      y: st.y - Phaser.Math.Between(46, 74),
      scale: Phaser.Math.FloatBetween(0.75, 1.05),
      alpha: { from: 1, to: 0 },
      duration: Phaser.Math.Between(650, 920),
      delay: 70 + i * 55,
      ease: 'Cubic.easeOut',
      onComplete: () => h.destroy(),
    });
  }

  const sparkleTints = [0xffe169, 0xfff3b0, 0xffc857];
  for (let i = 0; i < 7; i++) {
    const angle = Phaser.Math.FloatBetween(-Math.PI * 0.92, -Math.PI * 0.08);
    const dist = Phaser.Math.FloatBetween(24, 54);
    const sp = scene.add
      .image(st.x, st.y - 8, i % 2 === 0 ? 'p_sparkle' : 'p_star')
      .setTint(sparkleTints[i % sparkleTints.length])
      .setDepth(946)
      .setScale(Phaser.Math.FloatBetween(0.55, 0.95));
    scene.tweens.add({
      targets: sp,
      x: st.x + Math.cos(angle) * dist,
      y: st.y - 8 + Math.sin(angle) * dist,
      angle: Phaser.Math.Between(-120, 120),
      scale: 0.15,
      alpha: 0,
      duration: Phaser.Math.Between(480, 760),
      delay: 40 + i * 28,
      ease: 'Quad.easeOut',
      onComplete: () => sp.destroy(),
    });
  }
}

export function playWaterPourVfx(scene: Phaser.Scene, st: StationVfxTarget): void {
  resetStationTransform(scene, st);
  const s = st.baseScale;

  // 1. Gentle sloshing wave/wobble bounce on the water bowl
  scene.tweens.add({
    targets: st.sprite,
    angle: -5,
    scaleX: s * 1.13,
    scaleY: s * 0.89,
    y: st.y + 2,
    duration: 95,
    ease: 'Sine.easeOut',
    onComplete: () => {
      if (!st.sprite.active) return;
      scene.tweens.add({
        targets: st.sprite,
        angle: 4.5,
        scaleX: s * 0.93,
        scaleY: s * 1.11,
        y: st.y - 5,
        duration: 120,
        ease: 'Sine.easeInOut',
        onComplete: () => {
          if (!st.sprite.active) return;
          scene.tweens.add({
            targets: st.sprite,
            angle: 0,
            scaleX: s,
            scaleY: s,
            y: st.y,
            duration: 185,
            ease: 'Sine.easeOut',
          });
        },
      });
    },
  });

  // 2. Concentric expanding aqua water ripples
  for (let r = 0; r < 2; r++) {
    const ripple = scene.add
      .ellipse(st.x, st.y - 1, 24, 12)
      .setStrokeStyle(r === 0 ? 3 : 2, r === 0 ? 0x7fd4ff : 0xcaf0ff, 0.95)
      .setFillStyle(0x9be2ff, r === 0 ? 0.18 : 0.08)
      .setDepth(st.y + 4);
    scene.tweens.add({
      targets: ripple,
      scaleX: 2.6 + r * 0.45,
      scaleY: 2.5 + r * 0.4,
      alpha: 0,
      duration: 520 + r * 120,
      delay: r * 110,
      ease: 'Cubic.easeOut',
      onComplete: () => ripple.destroy(),
    });
  }

  // 3. Refreshing water droplets pouring in & splashing out
  const dropTints = [0x5cc4ff, 0x8ad8ff, 0xc7efff];
  for (let i = 0; i < 4; i++) {
    const d = scene.add
      .image(st.x + Phaser.Math.Between(-10, 10), st.y - Phaser.Math.Between(42, 58), 'p_droplet')
      .setTint(dropTints[i % dropTints.length])
      .setDepth(945)
      .setScale(Phaser.Math.FloatBetween(0.5, 0.78));
    scene.tweens.add({
      targets: d,
      x: st.x + Phaser.Math.Between(-6, 6),
      y: st.y - 4,
      alpha: 0.2,
      duration: 170,
      delay: i * 32,
      ease: 'Quad.easeIn',
      onComplete: () => d.destroy(),
    });
  }

  for (let i = 0; i < 9; i++) {
    const angle = Phaser.Math.FloatBetween(-Math.PI * 0.88, -Math.PI * 0.12);
    const dist = Phaser.Math.FloatBetween(24, 52);
    const targetX = st.x + Math.cos(angle) * dist;
    const peakY = st.y - 6 + Math.sin(angle) * dist;
    const drop = scene.add
      .image(st.x + Phaser.Math.Between(-8, 8), st.y - 6, 'p_droplet')
      .setTint(dropTints[i % dropTints.length])
      .setDepth(946)
      .setScale(Phaser.Math.FloatBetween(0.55, 0.92))
      .setRotation(angle + Math.PI / 2);

    scene.tweens.add({
      targets: drop,
      x: targetX,
      y: peakY,
      duration: Phaser.Math.Between(240, 340),
      delay: 25 + i * 20,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (!drop.active) return;
        scene.tweens.add({
          targets: drop,
          y: peakY + 20,
          alpha: 0,
          scale: 0.25,
          duration: 240,
          ease: 'Quad.easeIn',
          onComplete: () => drop.destroy(),
        });
      },
    });
  }

  // 4. Twinkling aqua-white sparkles
  const shineTints = [0xffffff, 0xb8ecff, 0x7fd4ff];
  for (let i = 0; i < 6; i++) {
    const sp = scene.add
      .image(st.x + Phaser.Math.Between(-28, 28), st.y + Phaser.Math.Between(-16, 4), 'p_sparkle')
      .setTint(shineTints[i % shineTints.length])
      .setDepth(948)
      .setScale(0.15);
    scene.tweens.add({
      targets: sp,
      y: sp.y - Phaser.Math.Between(26, 48),
      scale: Phaser.Math.FloatBetween(0.65, 1.0),
      angle: Phaser.Math.Between(-60, 60),
      duration: 260,
      delay: 60 + i * 45,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (!sp.active) return;
        scene.tweens.add({
          targets: sp,
          y: sp.y - 14,
          scale: 0.1,
          alpha: 0,
          duration: 280,
          ease: 'Quad.easeIn',
          onComplete: () => sp.destroy(),
        });
      },
    });
  }
}

export function playLitterCleanVfx(scene: Phaser.Scene, st: StationVfxTarget): void {
  resetStationTransform(scene, st);
  const s = st.baseScale;

  // 1. Crisp double-sweep wiggle + triumphant clean pop on the litter box
  scene.tweens.add({
    targets: st.sprite,
    x: st.x - 5,
    angle: -3.5,
    duration: 65,
    ease: 'Sine.easeInOut',
    onComplete: () => {
      if (!st.sprite.active) return;
      scene.tweens.add({
        targets: st.sprite,
        x: st.x + 5,
        angle: 3.5,
        duration: 75,
        ease: 'Sine.easeInOut',
        onComplete: () => {
          if (!st.sprite.active) return;
          scene.tweens.add({
            targets: st.sprite,
            x: st.x,
            angle: 0,
            scaleX: s * 1.12,
            scaleY: s * 0.9,
            y: st.y + 2,
            duration: 70,
            ease: 'Quad.easeOut',
            onComplete: () => {
              if (!st.sprite.active) return;
              scene.tweens.add({
                targets: st.sprite,
                scaleX: s * 0.94,
                scaleY: s * 1.1,
                y: st.y - 6,
                duration: 105,
                ease: 'Back.easeOut',
                onComplete: () => {
                  if (!st.sprite.active) return;
                  scene.tweens.add({
                    targets: st.sprite,
                    scaleX: s,
                    scaleY: s,
                    y: st.y,
                    duration: 160,
                    ease: 'Bounce.easeOut',
                  });
                },
              });
            },
          });
        },
      });
    },
  });

  // 2. Fresh mint-white clean-aura ellipse
  const aura = scene.add
    .ellipse(st.x, st.y + 6, 46, 20)
    .setStrokeStyle(3, 0x9ef0b8, 0.9)
    .setFillStyle(0xd8fce3, 0.16)
    .setDepth(st.y + 4);
  scene.tweens.add({
    targets: aura,
    scaleX: 2.25,
    scaleY: 2.1,
    alpha: 0,
    duration: 500,
    delay: 80,
    ease: 'Cubic.easeOut',
    onComplete: () => aura.destroy(),
  });

  // 3. Cute soft dust-puff clouds billowing outward
  const puffTints = [0xf5e9d3, 0xe8d7ba, 0xfffaf0];
  for (let i = 0; i < 7; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const puff = scene.add
      .image(st.x + side * Phaser.Math.Between(6, 22), st.y + Phaser.Math.Between(-6, 10), 'p_puff')
      .setTint(puffTints[i % puffTints.length])
      .setDepth(943)
      .setScale(Phaser.Math.FloatBetween(0.45, 0.72))
      .setAlpha(0.88);
    scene.tweens.add({
      targets: puff,
      x: puff.x + side * Phaser.Math.Between(24, 48),
      y: puff.y - Phaser.Math.Between(14, 34),
      scale: Phaser.Math.FloatBetween(1.05, 1.45),
      alpha: 0,
      duration: Phaser.Math.Between(460, 680),
      delay: i * 24,
      ease: 'Quad.easeOut',
      onComplete: () => puff.destroy(),
    });
  }

  // 4. Sparkling clean-shine twinkles (mint, pure white & warm gold)
  const shineTints = [0xffffff, 0x9ef5b4, 0xffe885, 0xcfffe0];
  for (let i = 0; i < 9; i++) {
    const ox = Phaser.Math.Between(-36, 36);
    const oy = Phaser.Math.Between(-24, 14);
    const sp = scene.add
      .image(st.x + ox, st.y + oy, i % 3 === 0 ? 'p_star' : 'p_sparkle')
      .setTint(shineTints[i % shineTints.length])
      .setDepth(948)
      .setScale(0.1)
      .setAlpha(0);

    scene.tweens.add({
      targets: sp,
      scale: Phaser.Math.FloatBetween(0.75, 1.15),
      alpha: 1,
      y: sp.y - Phaser.Math.Between(12, 24),
      angle: Phaser.Math.Between(-45, 45),
      duration: 210,
      delay: 95 + i * 42,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (!sp.active) return;
        scene.tweens.add({
          targets: sp,
          scale: 0.1,
          alpha: 0,
          y: sp.y - 16,
          angle: sp.angle + 45,
          duration: 280,
          ease: 'Quad.easeIn',
          onComplete: () => sp.destroy(),
        });
      },
    });
  }
}
