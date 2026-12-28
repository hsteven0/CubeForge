import { Notice } from '../../components/Notice.tsx';
import { openCross } from '../../cross/crossWork.ts';
import { scrambleLine } from '../../state/scrambleLines.ts';
import { useTables } from './tablesText.ts';

/** On the website: the tables could not be downloaded. They can also be made here, which only takes longer. */
export function DownloadFailed() {
  const { phase, noDownload } = useTables();
  if (phase !== 'failed' || !noDownload) return null;
  const go = (withoutDownload: boolean) => {
    void openCross(withoutDownload);
    // Whoever was waiting for a scramble gets one once the tables are there, and sees how far they are instead of the old problem.
    const line = scrambleLine('cross');
    if (line.status.problem) line.newest();
  };
  return (
    <Notice title="The cross solver could not be downloaded" buttons={<>
      <button className="button primary" onClick={() => go(false)}>Try again</button>
      <button className="button" onClick={() => go(true)}>Make it here instead</button>
    </>}>Check your internet connection. Making it here needs none, but takes 10 to 30 seconds.</Notice>
  );
}
