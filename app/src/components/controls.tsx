import type { ReactNode } from 'react';
import { type Color, COLORS } from '../cube/colors.ts';
import { colorVariable } from '../cube3d/look.ts';
import { ORIGINAL, positionOf, replayLabel, speedLabel, SPEEDS, stepOf } from '../playback/speed.ts';

export function Toggle({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button className="toggle" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{label}{note && <small>{note}</small>}</span>
      <i />
    </button>
  );
}

export function Segments<T extends string>({ options, value, disabled, onChange }: { options: [T, ReactNode][]; value: T; disabled?: boolean; onChange: (value: T) => void }) {
  return (
    <div className="segments">
      {options.map(([id, label]) => (
        <button key={id} aria-pressed={id === value} disabled={disabled} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}


export function Swatches({ label, value, allows, onChange }: { label: string; value: Color; allows?: (c: Color) => boolean; onChange: (c: Color) => void }) {
  return (
    <>
      <b className="label">{label}</b>
      <div className="swatches" role="group" aria-label={label}>
        {COLORS.map((c) => (
          <button key={c} style={{ background: `var(${colorVariable(c)})` }} aria-label={c} title={c} aria-pressed={c === value}
            disabled={allows && !allows(c)} onClick={() => onChange(c)} />
        ))}
      </div>
    </>
  );
}

function Slider({ step, last, label, onChange }: { step: number; last: number; label: string; onChange: (step: number) => void }) {
  return (
    <label className="speed">
      Speed
      <input type="range" min={0} max={last} step={1} value={step} aria-valuetext={label} onChange={(e) => onChange(Number(e.target.value))} />
      <b>{label}</b>
    </label>
  );
}

/** `value` is the setting. */
export const SpeedSlider = ({ value, onChange }: { value: number; onChange: (value: number) => void }) =>
  <Slider step={stepOf(value)} last={SPEEDS.length - 1} label={speedLabel(stepOf(value))} onChange={(step) => onChange(positionOf(step))} />;

/** How fast a replay goes. All the way to the right is the real speed of the solve. */
export const ReplaySlider = ({ step, onChange }: { step: number; onChange: (step: number) => void }) =>
  <Slider step={step} last={ORIGINAL} label={replayLabel(step)} onChange={onChange} />;
