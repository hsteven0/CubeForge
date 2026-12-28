import { type ChangeEvent, type DragEvent, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { addedMessage, type Checked, checkLines, linesOf, overview, type Row, SAMPLE } from '../../algorithms/many.ts';
import { plural } from '../../algorithms/words.ts';
import { Popup } from '../../components/Popup.tsx';
import { type WideStyle, writeAlgorithm } from '../../cube/notation.ts';
import { addAlgorithms, spotKey, useApp } from '../../state/appStore.ts';
import { keepDraft, readDraft } from './drafts.ts';
import { readTextFile } from './readTextFile.ts';

const WAIT = 150;
const DRAFT = 'add many';

/** Paste or drop a whole list of algorithms. */
export function AddMany({ onAdded, onClose }: { onAdded: () => void; onClose: () => void }) {
  const app = useApp((s) => s);
  const { wide } = app.settings;
  const [text, setText] = useState(() => readDraft(DRAFT) ?? '');
  const change = (next: string) => {
    setText(next);
    keepDraft(DRAFT, next);
  };
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);
  const [done, setDone] = useState<{ title: string; detail: string; left: boolean } | null>(null);
  const [stars, setStars] = useState<ReadonlyMap<string, string>>(new Map());

  const checked = useRef<Checked>(new Map());
  const [lines, setLines] = useState<{ of: string; list: string[] }>({ of: '', list: [] });
  useEffect(() => {
    let cancelled = false;
    const list = linesOf(text);
    const timer = setTimeout(async () => {
      await checkLines(list, checked.current, () => cancelled);
      if (!cancelled) setLines({ of: text, list });
    }, text ? WAIT : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text]);

  const found = useMemo(() => overview(lines.list, checked.current, app, stars), [lines, app, stars]);
  // Drawing a long list may wait a moment. Typing may not.
  const rows = useDeferredValue(found.rows);
  const { ready, bad, have, repeats, toAdd, newMains } = found;
  const canAdd = lines.of === text && (toAdd.length > 0 || newMains.length > 0);

  const add = () => {
    addAlgorithms(toAdd, newMains);
    setDone({ ...addedMessage(found), left: bad > 0 });
    change(found.rows.filter((r) => r.kind === 'bad').map((r) => r.line).join('\n'));
    setStars(new Map());
    onAdded();
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    const result = await readTextFile(file);
    setFileProblem('problem' in result ? result.problem : null);
    if ('text' in result) change(result.text);
  };
  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    void read(e.target.files?.[0]);
    e.target.value = ''; // So the same file can be picked again after changing it.
  };
  const star = ({ match, algorithm }: Row) => {
    const next = new Map(stars);
    const key = spotKey(match!.spot);
    if (next.get(key) === algorithm) next.delete(key);
    else next.set(key, algorithm!);
    setStars(next);
  };

  if (done) {
    return (
      <Popup className="add-many done" label="Add your algorithms" onClose={onClose}>
        <h3 role="status">{done.title}</h3>
        <p className="about">{done.detail}</p>
        <div className="buttons">
          <button className="button primary" autoFocus onClick={() => setDone(null)}>{done.left ? 'Fix the rest' : 'Add more'}</button>
          <button className="button" onClick={onClose}>Done</button>
        </div>
      </Popup>
    );
  }

  const drag = (over: boolean) => (e: DragEvent) => {
    e.preventDefault();
    setIsOver(over);
  };
  return (
    <Popup className="add-many" label="Add your algorithms" onClose={onClose} onDragOver={drag(true)} onDragLeave={drag(false)}
      onDrop={(e) => {
        drag(false)(e);
        const text_ = e.dataTransfer.getData('text');
        if (e.dataTransfer.files.length) void read(e.dataTransfer.files[0]);
        else if (text_) change(text_);
      }}>
      <h3>Add your algorithms</h3>
      <p className="about">Paste one per line, or drop a .txt file here. CubeForge works out which F2L, OLL or PLL case each one solves.</p>
      <textarea className={`text-box ${isOver ? 'drop' : ''}`} autoFocus rows={text ? 7 : 16} spellCheck={false} aria-label="Your algorithms, one per line"
        placeholder={SAMPLE} value={text} onChange={(e) => change(e.target.value)} />
      <div className="sources">
        <label className="button small">
          Choose .txt file<input type="file" accept=".txt,text/plain" onChange={choose} />
        </label>
        {!text && <button className="button small" onClick={() => change(SAMPLE)}>Use this sample</button>}
        {fileProblem && <span className="bad" role="alert">{fileProblem}</span>}
      </div>
      {found.rows.length > 0 && (
        <>
          <p className="counts" role="status">
            {ready > 0 && <span className="good">{ready} ready</span>}
            {bad > 0 && <span className="bad">{bad} need{bad === 1 ? 's' : ''} a look</span>}
            {have > 0 && <span>{have} you already have</span>}
            {repeats > 0 && <span>{repeats} repeat{repeats === 1 ? '' : 's'}</span>}
          </p>
          <div className="scroll">
            {rows.map((row) => <Line key={row.id} row={row} wide={wide} onStar={star} />)}
          </div>
          <div className="buttons">
            <button className="button primary" disabled={!canAdd} onClick={add}>
              {toAdd.length ? `Add ${plural(toAdd.length, 'algorithm')}` : newMains.length ? `Change ${plural(newMains.length, 'main algorithm')}` : 'Nothing to add yet'}
            </button>
            <button className="button quiet-large" onClick={() => { change(''); onClose(); }}>Cancel</button>
          </div>
        </>
      )}
    </Popup>
  );
}

function Line({ row, wide, onStar }: { row: Row; wide: WideStyle; onStar: (row: Row) => void }) {
  const { kind, line, note, algorithm, isMain, sameCase, match } = row;
  const moves = match ? writeAlgorithm(match.moves, wide) : line;
  return (
    <div className={`line ${kind} ${sameCase ? 'same-case' : ''}`}>
      <span title={line}>{moves}</span>
      {algorithm === undefined ? <span /> : (
        <button aria-pressed={isMain} title={isMain ? 'Your main algorithm for this case' : 'Make this your main algorithm for this case'} onClick={() => onStar(row)}>
          {isMain ? '★' : '☆'} Main
        </button>
      )}
      <span title={note}>{note}</span>
    </div>
  );
}

