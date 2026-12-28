import { useEffect, useState } from 'react';
import type { WindowControls } from '../platform/platform.ts';

/** Drawn by the app, because the Windows one would not match. Double-click and drag work as usual. */
export function TitleBar({ controls }: { controls: WindowControls }) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => controls.watchMaximized(setMaximized), [controls]);
  return (
    <div className="title-bar" data-tauri-drag-region>
      CubeForge
      <div>
        <button tabIndex={-1} aria-label="Minimize" onClick={controls.minimize}>–</button>
        <button tabIndex={-1} aria-label={maximized ? 'Restore' : 'Maximize'} onClick={controls.toggleMaximize}>{maximized ? '❐' : '▢'}</button>
        <button tabIndex={-1} aria-label="Close" className="close" onClick={controls.close}>✕</button>
      </div>
    </div>
  );
}
