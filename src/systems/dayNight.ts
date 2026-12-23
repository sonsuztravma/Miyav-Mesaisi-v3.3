import type { DayPhase } from '../types';

export interface DayNightLighting {
  overlayColor: number;
  overlayAlpha: number;
  lightIntensity: number;
  sunAlpha: number;
}

export function lerpColorHex(c1: number, c2: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return (r << 16) | (g << 8) | b;
}

/**
 * Pure lighting computation for smooth day/evening/night/dawn transitions.
 */
export function computeDayNightLighting(dayPhase: DayPhase, dayTime: number): DayNightLighting {
  if (dayPhase === 'day') {
    return {
      overlayColor: 0xc86428,
      overlayAlpha: 0,
      lightIntensity: 0,
      sunAlpha: 1,
    };
  }
  if (dayPhase === 'evening') {
    const t = Math.max(0, Math.min(1, (dayTime - 0.5) / 0.18));
    return {
      overlayColor: lerpColorHex(0xd47635, 0x3b2d58, Math.max(0, (t - 0.55) / 0.45)),
      overlayAlpha: 0.16 * Math.sin(t * Math.PI * 0.5) + 0.04 * t,
      lightIntensity: 0.65 * t,
      sunAlpha: Math.max(0, 1 - t * 1.15),
    };
  }
  if (dayPhase === 'night') {
    const t = Math.max(0, Math.min(1, (dayTime - 0.68) / 0.07));
    return {
      overlayColor: lerpColorHex(0x3b2d58, 0x161d42, t),
      overlayAlpha: 0.2 + 0.14 * t,
      lightIntensity: 0.65 + 0.35 * t,
      sunAlpha: 0,
    };
  }
  const t = Math.max(0, Math.min(1, (dayTime - 0.92) / 0.08));
  return {
    overlayColor: lerpColorHex(0x161d42, 0xd88b5a, Math.min(1, t * 1.3)),
    overlayAlpha: 0.34 * (1 - t),
    lightIntensity: 1.0 * (1 - t),
    sunAlpha: t,
  };
}
