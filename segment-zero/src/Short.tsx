import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';
import { Caption } from './Caption.tsx';
import { createEngine, type Override } from './engine/engine.ts';
import { createShowcase, type ShowKind } from './engine/showcase.ts';
import type { PresetName } from './engine/presets.ts';
import type { Timing } from './engine/timing.ts';

export type ShortProps = { timing: Timing; preset: PresetName; faceTest: boolean; show?: ShowKind };
type Engine = { render: (f: number, over?: Override) => void; dispose: () => void };
export const Short = ({ timing, preset, faceTest, show }: ShortProps) => {
  const frame = useCurrentFrame(), { width, height } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null), engine = useRef<Engine | null>(null), [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender('fonts and 3D world'));
  // --scale=0.5 lowers devicePixelRatio, so tests really render half the pixels
  const k = useMemo(() => (typeof window === 'undefined' ? 1 : Math.min(1, window.devicePixelRatio || 1)), []);

  useLayoutEffect(() => {
    let live = true;
    // Sign textures are painted once, so the fonts must be there first
    Promise.all([document.fonts.load('900 70px Montserrat'), document.fonts.load('90px "Alfa Slab One"')]).then(() => {
      if (!live) return;
      const o = { width: Math.round(width * k), height: Math.round(height * k), preset, timing };
      engine.current = show ? createShowcase(ref.current!, { ...o, kind: show }) : createEngine(ref.current!, o);
      setReady(true);
    }).catch(cancelRender);
    return () => { live = false; engine.current?.dispose(); engine.current = null; };
  }, [width, height, k, preset, timing, show]);
  useLayoutEffect(() => {
    if (!ready || !engine.current) return;
    if (faceTest) engine.current.render(0, { turn: frame - 1 }); else engine.current.render(frame);
    continueRender(handle);
  }, [ready, frame, faceTest, handle]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#1E191B' }}>
      <canvas ref={ref} style={{ width, height }} />
      {faceTest || show ? null : <Caption timing={timing} />}
    </AbsoluteFill>
  );
};
