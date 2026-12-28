import { useContext } from 'react';
import { OpenPage } from '../pages/openPage.ts';
import { useSmartCube } from '../state/smartCube.ts';

/** In the corner of the cube: it follows a real one, or has just lost it. */
export function LiveTag() {
  const { phase } = useSmartCube();
  const openPage = useContext(OpenPage);
  if (phase === 'connected') return <button className="tag live" title="Smart cube settings" onClick={() => openPage('smart')}><i />Live cube</button>;
  if (phase === 'lost') return <button className="tag lost" onClick={() => openPage('smart')}><i />Lost your cube, trying to reconnect</button>;
  return null;
}
