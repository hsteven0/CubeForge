import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { type Case, type CaseSetId, matters, type Slot, spotOf, spotState, topPicture } from '../cases/cases.ts';
import { type Color, sideColors } from '../cube/colors.ts';
import { camera, STRAIGHT } from '../cube3d/camera.ts';
import { drawCube } from '../cube3d/draw.ts';
import { caseLook, colorVariable } from '../cube3d/look.ts';
import { useStickerColors } from '../state/appearance.ts';

interface Props {
  set: CaseSetId;
  shownCase: Case;
  top: Color;
  front: Color;
  /** Only used for F2L. */
  slot?: Slot;
}

/** What a case looks like: the top layer from above, or a small cube for F2L. */
export const CasePicture = memo(function CasePicture(props: Props) {
  return props.set === 'f2l' ? <PairPicture {...props} /> : <TopPicture {...props} set={props.set} />;
});

function TopPicture({ set, shownCase, top, front }: Props & { set: 'oll' | 'pll' }) {
  const marks = useMemo(() => topPicture(spotState(spotOf(set, shownCase, 'FR')), set), [set, shownCase]);
  const colors = sideColors(top, front);
  return (
    <svg className="top-picture" viewBox="0 0 60 60" aria-hidden="true">
      {marks.map(({ x, y, width, height, sticker }, i) => (
        <rect key={i} x={x} y={y} width={width} height={height} rx={width === height ? 2.5 : 1.5}
          fill={`var(${sticker ? colorVariable(colors[sticker]) : '--picture-dim'})`} />
      ))}
    </svg>
  );
}

const SIZE = 74;
const DENSITY = 2;
const PAIR_ANGLE = { yaw: 45, pitch: 32, distance: 9.4 };

function PairPicture({ set, shownCase, top, front, slot = 'FR' }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useStickerColors();
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    context.clearRect(0, 0, SIZE, SIZE);
    drawCube(context, {
      lit: new Map(),
      pulse: 1,
      ...caseLook(top, front, (sticker, piece) => matters(set, slot, sticker, piece)), state: spotState(spotOf(set, shownCase, slot)), turn: null, rotation: STRAIGHT,
    }, camera(PAIR_ANGLE, SIZE, SIZE, SIZE * 1.75));
  }, [set, shownCase, top, front, slot, colors]);
  return <canvas ref={canvas} width={SIZE * DENSITY} height={SIZE * DENSITY} aria-hidden="true" />;
}
