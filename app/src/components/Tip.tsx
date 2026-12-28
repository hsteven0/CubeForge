import { type ButtonHTMLAttributes, useLayoutEffect, useRef, useState } from 'react';

/** Between the tip and its button, and between the tip and the edges of the window. */
const GAP = 8;
const TITLE_BAR = 34;

/** A button that explains itself while the mouse is on it, or the keyboard. */
export function TipButton({ tip, ...rest }: { tip: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!open) return;
    const at = button.current!.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = box.current!;
    const above = at.top - height - GAP;
    setPlace({
      left: Math.max(GAP, Math.min(document.documentElement.clientWidth - width - 14, at.left + at.width / 2 - width / 2)),
      top: above > TITLE_BAR ? above : at.bottom + GAP,
    });
  }, [open]);
  return (
    <>
      <button ref={button} {...rest} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} />
      {open && <div ref={box} className="tip" role="tooltip" style={place}>{tip}</div>}
    </>
  );
}
