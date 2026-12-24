export type PresetName = 'NIGHT_SNOW' | 'DAY_AUTUMN';
export interface Preset {
  sky: [top: string, horizon: string]; fog: string; fogDensity: number; ground: string; treeA: string; treeB: string; hill: string; snowCap: string;
  hemiSky: string; hemiGround: string; hemi: number; sun: string; sunPower: number; lamp: string; lampPower: number; bounce: string; bouncePower: number;
  rim: string; rimPower: number; headlamp: number; flakes: number; flake: string; body: string; trim: string; wall: string; exposure: number;
  luma: [min: number, max: number]; // allowed average brightness of a frame, checked by tools/qa.py
}
// One preset per shot. NIGHT_SNOW = Ref A. DAY_AUTUMN = Ref B.
export const PRESETS: Record<PresetName, Preset> = {
  NIGHT_SNOW: {
    sky: ['#0B1324', '#3A4F78'], fog: '#25344E', fogDensity: 0.013, ground: '#93A6C6', treeA: '#1B2A3A', treeB: '#243A48', hill: '#33466A', snowCap: '#B9C8E0',
    hemiSky: '#5B76B0', hemiGround: '#3A2A2A', hemi: 1.5, sun: '#8EB8EE', sunPower: 2.6, lamp: '#FFB562', lampPower: 7, bounce: '#FF7A34', bouncePower: 0.9,
    rim: '#A7C9F5', rimPower: 1.4, headlamp: 1, flakes: 900, flake: '#DCE6F5', body: '#93302F', trim: '#CAAB8F', wall: '#6E4A42', exposure: 1.12, luma: [50, 110],
  },
  DAY_AUTUMN: {
    sky: ['#6F9CC0', '#E9CFA4'], fog: '#D9C3A0', fogDensity: 0.007, ground: '#8C7A4C', treeA: '#A8522A', treeB: '#C98A35', hill: '#7C8A78', snowCap: '#C98A35',
    hemiSky: '#A9C6DE', hemiGround: '#7A5B3C', hemi: 1.7, sun: '#FFD496', sunPower: 3.4, lamp: '#FFC98A', lampPower: 2.5, bounce: '#FFB37A', bouncePower: 0.4,
    rim: '#FFE2B8', rimPower: 0.8, headlamp: 0.25, flakes: 130, flake: '#C8662C', body: '#1E6B7B', trim: '#E2C79A', wall: '#8A6A50', exposure: 0.92, luma: [80, 140],
  },
};
export const INK = '#1E191B', PORCELAIN = '#FCF6EA', BRASS = '#C9A25C', SOOT = '#322A2E', OXBLOOD = '#76252C', SIGNAL = '#A83D38', CREAM = '#CAAB8F';
