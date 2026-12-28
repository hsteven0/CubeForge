import { type CSSProperties, type DragEventHandler, type ReactNode, type Ref, type RefObject, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';

interface PopupProps {
  label: string;
  className?: string;
  style?: CSSProperties;
  onClose: (withKeyboard: boolean) => void;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
  onDragOver?: DragEventHandler;
  onDragLeave?: DragEventHandler;
  onDrop?: DragEventHandler;
}

/** Keys belong to an open popup, not to the page behind it. */
export const isPopupOpen = () => document.querySelector('.popup') !== null;

/** A small window over the page. Escape or a click anywhere else closes it. */
export function Popup({ label, className = '', onClose, children, ...rest }: PopupProps) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    onClose(true);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <div className="shade" onClick={() => onClose(false)} />
      <div className={`popup ${className}`} role="dialog" aria-label={label} {...rest}>{children}</div>
    </>
  );
}

interface MenuProps extends PopupProps {
  /** The button that opened it. */
  opener: RefObject<HTMLElement | null>;
  /** Below the button with right or left edges in line, or above it with left edges in line. */
  side: 'below' | 'below-left' | 'above';
  width: number;
}

const GAP = 6;
const MARGIN = 12;

function place(opener: HTMLElement, side: MenuProps['side'], width: number): CSSProperties {
  const at = opener.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  if (side === 'below-left') return { left: at.left, top: at.bottom + GAP };
  return side === 'below'
    ? { right: clientWidth - at.right, top: at.bottom + GAP }
    : { left: Math.min(at.left, clientWidth - width - MARGIN), bottom: clientHeight - at.top + GAP };
}

/** A popup next to the button that opened it. */
export function Menu({ opener, side, width, onClose, ...rest }: MenuProps) {
  const [position, setPosition] = useState<CSSProperties>();
  useLayoutEffect(() => {
    const update = () => {
      if (opener.current) setPosition(place(opener.current, side, width));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [opener, side, width]);
  const close = (withKeyboard: boolean) => {
    if (withKeyboard) opener.current?.focus({ preventScroll: true });
    onClose(withKeyboard);
  };
  return <Popup {...rest} style={{ width, ...position }} onClose={close} />;
}
