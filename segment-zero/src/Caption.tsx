import { useMemo } from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { captionChunks, type Timing } from './engine/timing.ts';

/** 1-3 words, swapped on the exact word, 3-frame pop. */
export const Caption = ({ timing }: { timing: Timing }) => {
  const f = useCurrentFrame(), chunks = useMemo(() => captionChunks(timing), [timing]);
  const c = chunks.find((x) => f >= x.from && f < x.to);
  if (!c) return null;
  const s = interpolate(f - c.from, [0, 3], [0.92, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: '50%', top: '67%', transform: `translate(-50%, -50%) scale(${s})`, whiteSpace: 'nowrap', lineHeight: 1,
      fontFamily: 'Montserrat', fontWeight: 900, fontSize: 84, color: '#FFFFFF',
      // stroke is painted under the fill, so letters keep their full weight
      WebkitTextStroke: '14px #1E191B', paintOrder: 'stroke fill', filter: 'drop-shadow(0 6px 6px rgba(0,0,0,0.6))' }}>
      {c.text}
    </div>
  );
};
