import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { Toggle } from '../../components/controls.tsx';
import { Digits } from '../../components/Digits.tsx';
import { changeSettings, useApp } from '../../state/appStore.ts';
import { listFonts, useFontFile, useFontIsGone } from '../../state/fonts.ts';
import { isTauri } from '@tauri-apps/api/core';

/** The names stay in Archivo wherever they're needed to find the way back. */
export function FontSection() {
  const { font, fontOnlyTimer } = useApp((s) => s.settings);
  const isGone = useFontIsGone();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const choose = async (chosen: File | undefined) => {
    if (chosen) setMessage((await useFontFile(chosen)) ?? '');
  };
  return (
    <section>
      <h2>Font</h2>
      <div className="font-example"><b><Digits text="12.34" /></b><span>R U R' U' R' F R2</span></div>
      <p className="archivo font-name">{font ? <b>{font.name}</b> : <><b>Archivo</b>, the normal font</>}</p>
      {isGone && font && (
        <p className="archivo font-problem">
          {font.id ? `CubeForge can’t find the file of ${font.name} any more` : `${font.name} isn’t on this ${isTauri() ? 'computer' : 'device'} any more`}, so everything is in Archivo for now.
        </p>
      )}
      <div className="buttons archivo">
        <button className="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>{isOpen ? 'Close the list' : 'Choose a font'}</button>
        <button className="button" onClick={() => file.current!.click()}>Choose a font file</button>
        {font && <button className="button" onClick={() => { setMessage(''); changeSettings({ font: null, fontOnlyTimer: false }); }}>Back to the normal font</button>}
      </div>
      <input ref={file} type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
      {message && <p className="archivo font-problem" role="alert">{message}</p>}
      {isOpen && <FontList onChosen={() => setMessage('')} />}
      {font && (
        <div className="font-only-timer">
          <Toggle label="Only for the timer" note="The rest of the app keeps the normal font." on={fontOnlyTimer} onChange={(on) => changeSettings({ fontOnlyTimer: on })} />
        </div>
      )}
    </section>
  );
}

function FontList({ onChosen }: { onChosen: () => void }) {
  const font = useApp((s) => s.settings.font);
  const [fonts, setFonts] = useState<string[] | null>(null);
  const [search, setSearch] = useState('');
  const wanted = useDeferredValue(search).trim().toLowerCase();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let isOpen = true;
    void listFonts().then((all) => isOpen && setFonts(all));
    return () => { isOpen = false; };
  }, []);
  // The chosen one is in sight when the list opens.
  // In braces, because the browser may return something here that isn't for React.
  useEffect(() => { list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }); }, [fonts]);
  const found = fonts?.filter((name) => name.toLowerCase().includes(wanted));
  return (
    <div className="font-list">
      <input className="search archivo" placeholder="Search the fonts on this computer" aria-label="Search the fonts on this computer" value={search} spellCheck={false} autoFocus onChange={(e) => setSearch(e.target.value)} />
      <div ref={list} className="scroll">
        {found?.map((name) => (
          <button key={name} className="choose-row" aria-pressed={!font?.id && font?.name === name} style={{ fontFamily: `"${name.replace(/["\\]/g, '\\$&')}", var(--archivo)` }}
            onClick={() => { onChosen(); changeSettings({ font: { name } }); }}>
            <i /><span>{name}</span><small>12.34</small>
          </button>
        ))}
        {found?.length === 0 && <p className="archivo">No font called “{search.trim()}”. You can choose a font file instead.</p>}
      </div>
    </div>
  );
}
