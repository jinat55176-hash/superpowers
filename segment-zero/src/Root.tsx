import '@fontsource/montserrat/latin-900.css';
import '@fontsource/alfa-slab-one/latin-400.css';
import { Composition } from 'remotion';
import timing from '../data/word_timing.json';
import script from '../data/script.json';
import type { PresetName } from './engine/presets.ts';
import type { Timing } from './engine/timing.ts';
import { Short } from './Short.tsx';

const t = timing as Timing, preset = script.preset as PresetName;
const size = { width: 1080, height: 1920, fps: t.fps };
export const Root = () => (
  <>
    <Composition id="Short" component={Short} {...size} durationInFrames={t.frames} defaultProps={{ timing: t, preset, faceTest: false }} />
    {/* Looks to compare with your own pictures: all metals and surfaces, and 1000 people without twins */}
    <Composition id="MetalTest" component={Short} {...size} durationInFrames={120} defaultProps={{ timing: t, preset, faceTest: false, show: 'metal' as const }} />
    <Composition id="CrowdTest" component={Short} {...size} durationInFrames={120} defaultProps={{ timing: t, preset, faceTest: false, show: 'crowd' as const }} />
    {/* 3 frames: head left, front, right under the same lights. Used by npm run qa:face */}
    <Composition id="FaceTest" component={Short} {...size} durationInFrames={3} defaultProps={{ timing: t, preset, faceTest: true }} />
  </>
);
