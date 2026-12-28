import type { RefObject } from 'react';
import { builtIn, type Spot } from '../../cases/cases.ts';
import { Menu } from '../../components/Popup.tsx';
import { parseAlgorithm, writeAlgorithm } from '../../cube/notation.ts';
import { algorithmsAt, deleteAlgorithm, mainAlgorithm, setMainAlgorithm, spotKey, undoDelete, useApp } from '../../state/appStore.ts';

interface MenuProps { opener: RefObject<HTMLElement | null>; onClose: () => void }

interface AlgorithmMenuProps extends MenuProps {
  spot: Spot;
  shown: string;
  onPick: (algorithm: string) => void;
  /** Something changed that may put other moves on the cube. */
  onChanged: () => void;
  onAdd: () => void;
  onEdit: (algorithm: string) => void;
}

export function AlgorithmMenu({ opener, onClose, spot, shown, onPick, onChanged, onAdd, onEdit }: AlgorithmMenuProps) {
  const app = useApp((s) => s);
  const { wide } = app.settings;
  const write = (a: string) => writeAlgorithm(parseAlgorithm(a), wide);
  const main = mainAlgorithm(app, spot);
  const given = builtIn(spot);

  const rows = algorithmsAt(app, spot).map((a, i) => {
    const isMain = a === main;
    const isOwn = i >= given.length;
    const star = isMain ? 'Your main algorithm' : 'Make this your main algorithm';
    const about = [isMain && 'Main', isOwn && (isMain ? 'added by you' : 'Added by you')].filter(Boolean).join(', ');
    return (
      <div key={a} className={`algorithm-row ${a === shown ? 'shown' : ''}`}>
        <button className="star" aria-pressed={isMain} aria-label={star} title={star}
          onClick={() => {
            onChanged();
            setMainAlgorithm(spot, a);
          }}>
          {isMain ? '★' : '☆'}
        </button>
        <button className="moves" onClick={() => onPick(a)}>{write(a)}{about && <small>{about}</small>}</button>
        {isOwn && <button className="button quiet" onClick={() => onEdit(a)}>Edit</button>}
        {isOwn && (
          <button className="button quiet" onClick={() => {
            onChanged();
            deleteAlgorithm({ spot, algorithm: a });
          }}>Delete</button>
        )}
      </div>
    );
  });
  const { deleted } = app;
  if (deleted?.spot === spotKey(spot)) {
    rows.splice(given.length + deleted.index, 0, (
      <div key="deleted" className="algorithm-row deleted">
        <span><s>{write(deleted.algorithm)}</s><small>Deleted</small></span>
        <button className="button small" onClick={() => {
          onChanged();
          undoDelete();
        }}>Undo</button>
      </div>
    ));
  }

  return (
    <Menu opener={opener} side="above" width={390} className="algorithm-menu" label="Algorithms" onClose={onClose}>
      <div className="scroll">{rows}</div>
      <hr />
      <button className="add" onClick={onAdd}>Add your own algorithm</button>
    </Menu>
  );
}
