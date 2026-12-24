// Real metal. Metal has no colour of its own: it shows what is around it. So every metal here
// reflects a small light room (bright soft windows, dark gaps between them), which gives the
// hard white-to-dark bands that read as gold, silver or copper. Without it metal looks like plastic.
import * as THREE from 'three';
import type { Preset } from './presets.ts';

export const METALS = {
  gold:   { color: '#FFC02E', roughness: 0.17, shine: 1.55 },
  brass:  { color: '#E2A640', roughness: 0.25, shine: 1.35 },
  copper: { color: '#E27A4A', roughness: 0.2,  shine: 1.4 },
  silver: { color: '#DCE2EC', roughness: 0.15, shine: 1.25 },
  pewter: { color: '#9AA0AC', roughness: 0.36, shine: 1.15 },
  steel:  { color: '#B4BECC', roughness: 0.24, shine: 1.2 },
  iron:   { color: '#59535A', roughness: 0.42, shine: 1.0 },
} as const;
export type MetalName = keyof typeof METALS;

/** The light room that metal reflects. warm = lamps inside, cool = the window or the moon. */
export function makeReflections(gl: THREE.WebGLRenderer, P: Preset) {
  const room = new THREE.Scene(), night = P.flakes > 500;
  const glow = (c: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), glow(night ? '#2A1A16' : '#4A3626', 0.55)));
  const panel = (w: number, h: number, p: [number, number, number], m: THREE.Material) => { const x = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); x.position.set(...p); x.lookAt(0, 0, 0); room.add(x); };
  panel(9, 3.2, [-3, 9, 7], glow('#FFF1D8', 9));        // big soft light above: the main highlight
  panel(1.1, 9, [10, 2, 5], glow('#FFD9A0', 7));        // thin warm strip: the sharp edge line
  panel(3, 7, [-10, 2, 3], glow(night ? '#8FB8F0' : '#CFE6FF', 3.4)); // cool window
  panel(16, 4, [0, -7, 5], glow('#B4602A', 0.9));       // warm floor bounce
  panel(26, 2.2, [0, -1.2, 11], glow('#120A08', 1));    // dark band: the contrast that says "metal"
  panel(5, 4, [2, 4, -10], glow('#FFC98A', 2));
  const pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(room, 0.012).texture; pm.dispose();
  return env;
}

export type Metals = ReturnType<typeof makeMetals>;
export function makeMetals(env: THREE.Texture) {
  const all: THREE.MeshStandardMaterial[] = [];
  const metal = (name: MetalName, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const { shine, ...m } = METALS[name], x = new THREE.MeshStandardMaterial({ ...m, metalness: 1, envMap: env, envMapIntensity: shine, ...extra });
    all.push(x); return x;
  };
  /** The highlight slides slowly over every metal part. Pure function of the frame. */
  const slide = (f: number) => { for (const m of all) m.envMapRotation.set(0, Math.sin(f * 0.021) * 0.4, 0); };
  return { metal, slide };
}
