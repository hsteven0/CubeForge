import { useEffect, useState } from 'react';
import type { Website } from '../platform/platform.ts';
import { storage } from '../state/appStore.ts';
import { useTiming } from '../timer/timing.ts';
import { Notice } from './Notice.tsx';

/** Offers to reload when a newer version of the website is online. Never during a solve, and it never reloads by itself. */
export function NewVersion({ website }: { website: Website }) {
  const [step, setStep] = useState<'none' | 'found' | 'later'>('none');
  const timing = useTiming();
  useEffect(() => website.watchForNewVersion(() => setStep('found')), [website]);
  if (step !== 'found' || timing) return null;
  const reload = () => void storage().settled().then(() => location.reload());
  return (
    <Notice title="There is a new version of CubeForge" buttons={<>
      <button className="button primary" onClick={reload}>Reload</button>
      <button className="button" onClick={() => setStep('later')}>Later</button>
    </>}>Reload the page to use it. Everything you did is saved.</Notice>
  );
}
