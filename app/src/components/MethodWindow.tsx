import { ABOUT_METHODS } from '../pages/methods.ts';
import { type Method, METHODS } from '../pages/pages.ts';
import { MethodCube } from './MethodCube.tsx';
import { Popup } from './Popup.tsx';

/** `now` is null for someone new. Then there is no way around choosing one. */
export function MethodWindow({ now, onChoose, onClose }: { now: Method | null; onChoose: (method: Method) => void; onClose: () => void }) {
  return (
    <Popup label="How do you want to solve?" className="methods" onClose={() => { if (now) onClose(); }}>
      <h2>How do you want to solve?</h2>
      <p>You can switch any time. Your times, algorithms and settings stay.</p>
      <div>
        {METHODS.map((method) => {
          const { name, text, facts } = ABOUT_METHODS[method];
          return (
            <button key={method} aria-current={method === now || undefined} onClick={() => onChoose(method)}>
              <MethodCube method={method} size={140} inColor />
              <b>{name}</b>
              <span>{text}</span>
              <span className="facts">{facts.map((fact) => <i key={fact}>{fact}</i>)}</span>
            </button>
          );
        })}
      </div>
    </Popup>
  );
}
