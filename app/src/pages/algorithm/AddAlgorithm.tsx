import { useMemo, useState } from 'react';
import { checkAlgorithm } from '../../algorithms/check.ts';
import { verdictFor } from '../../algorithms/words.ts';
import { SLOT_NAMES, type Spot, spotState } from '../../cases/cases.ts';
import { Toggle } from '../../components/controls.tsx';
import { Popup } from '../../components/Popup.tsx';
import { type CubeState, startOf } from '../../cube/cube.ts';
import { type Move, parseAlgorithm, writeAlgorithm, writeMove } from '../../cube/notation.ts';
import { keepDraft, readDraft } from './drafts.ts';
import { addAlgorithms, editAlgorithm, mainAlgorithm, type Placed, spotKey, useApp } from '../../state/appStore.ts';

interface Props {
  spot: Spot;
  /** The one that is being changed, or nothing when adding a new one. */
  editing?: string;
  onWatch: (start: CubeState, moves: Move[]) => void;
  onSaved: (placed: Placed) => void;
  onAddMany: () => void;
  onClose: () => void;
}

/** Type one algorithm. It is checked as you type. */
export function AddAlgorithm({ spot, editing, onWatch, onSaved, onAddMany, onClose }: Props) {
  const app = useApp((s) => s);
  const { wide } = app.settings;
  const draft = editing ? `edit ${spotKey(spot)} ${editing}` : 'add';
  const [text, setText] = useState(() => readDraft(draft) ?? (editing ? writeAlgorithm(parseAlgorithm(editing), wide) : ''));
  const change = (next: string) => {
    setText(next);
    keepDraft(draft, next);
  };
  const [makeMain, setMakeMain] = useState(() => editing !== undefined && mainAlgorithm(app, spot) === editing);
  const verdict = useMemo(() => verdictFor(checkAlgorithm(text), spot, app, wide, editing), [text, spot, app, wide, editing]);
  const { tone, title, detail, moves, unreadable, add, watchFrom } = verdict;

  const save = () => {
    if (!add) return;
    const placed = { spot: add.match.spot, algorithm: add.match.moves.join(' ') };
    if (editing === undefined) addAlgorithms([placed], makeMain ? [placed] : []);
    else editAlgorithm({ spot, algorithm: editing }, placed, makeMain);
    keepDraft(draft, null);
    onSaved(placed);
  };

  return (
    <Popup className="add-algorithm" label={editing ? 'Edit your algorithm' : `Add to ${spot.case.name}`} onClose={onClose}>
      <h3>{editing ? 'Edit your algorithm' : `Add to ${spot.case.name}`}</h3>
      <p className="about">{spot.slot && `${SLOT_NAMES[spot.slot]} slot. `}CubeForge checks it as you type.</p>
      <textarea className="text-box" autoFocus rows={2} spellCheck={false} aria-label="Algorithm" placeholder="Like R U R' U R U2' R'"
        value={text} onChange={(e) => change(e.target.value)}
        onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey) return;
          e.preventDefault();
          save();
        }} />
      <div className="verdict" role="status">
        {(moves.length > 0 || unreadable) && (
          <div className="tiles small">
            {moves.map((m, i) => <span key={i} className="tile">{writeMove(m, wide)}</span>)}
            {unreadable && <span className="tile bad">{unreadable}</span>}
          </div>
        )}
        <b className={tone}>{title}</b>
        <span>{detail}</span>
      </div>
      {add && <Toggle label="Make it my main algorithm" note="Shown first, and used for hints in Trainer." on={makeMain} onChange={setMakeMain} />}
      <div className="buttons">
        {add && <button className="button primary" onClick={save}>{add.label}</button>}
        {watchFrom && <button className="button" onClick={() => onWatch(watchFrom === 'case' ? spotState(spot) : startOf(moves), moves)}>Watch it on the cube</button>}
        <button className="button quiet-large" onClick={() => { keepDraft(draft, null); onClose(); }}>Cancel</button>
      </div>
      {!editing && <p className="note">Have a whole list? <button className="link" onClick={onAddMany}>Add them all at once</button></p>}
    </Popup>
  );
}
