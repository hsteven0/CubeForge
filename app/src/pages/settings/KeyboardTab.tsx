import { useEffect, useEffectEvent, useState } from 'react';
import { Toggle } from '../../components/controls.tsx';
import { writeMove } from '../../cube/notation.ts';
import { KeyMap } from '../../keys/KeyMap.tsx';
import { ACTION_NAMES, type ActionKey, canUse, changeKey, DEFAULT_KEYS, isTurn, type KeyId, keyName, otherWay, TURN_NAMES } from '../../keys/keys.ts';
import { switchKeyboard } from '../../keys/keyboard.ts';
import { changeSettings, useApp } from '../../state/appStore.ts';

/** Every key, and changing them. */
export function KeyboardTab() {
  const { keyboard, keys, wide } = useApp((s) => s.settings);
  const [changing, setChanging] = useState<KeyId | null>(null);
  const [message, setMessage] = useState('');
  const nameOf = (id: KeyId) => (isTurn(id) ? writeMove(id, wide) : ACTION_NAMES.find(([a]) => a === (id as ActionKey))![1].toLowerCase());

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!changing) return;
    // Nobody else hears this one.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      setChanging(null);
      return;
    }
    if (e.repeat) return;
    if (!canUse(e.code)) {
      setMessage('That key can’t be used. Try another one.');
      return;
    }
    const old = keys[changing];
    const { keys: next, moved } = changeKey(keys, changing, e.code);
    changeSettings({ keys: next });
    setMessage(`${keyName(e.code)} is now ${nameOf(changing)}.${moved ? ` It was taken, so ${nameOf(moved)} moved to ${keyName(old)}.` : ''}`);
    setChanging(null);
  });
  useEffect(() => {
    // First in line, before the shortcuts and before a button that has the focus.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const keyButton = (id: KeyId) => (
    <button className={`key-button ${changing === id ? 'changing' : ''}`} aria-label={`Key for ${nameOf(id)}, now ${keyName(keys[id])}`}
      onClick={() => { setChanging(changing === id ? null : id); setMessage(''); }}>
      {changing === id ? 'Press a key' : keyName(keys[id])}
    </button>
  );
  return (
    <div className="key-settings">
      <div>
        <Toggle label="Turn the cube with my keyboard" note="You can also switch this on any cube." on={keyboard} onChange={switchKeyboard} />
        <h2>Shortcuts</h2>
        {ACTION_NAMES.map(([id, what]) => <div key={id} className="key-row"><span>{what}</span>{keyButton(id)}</div>)}
        <p className="reset">
          <button className="button small" onClick={() => { changeSettings({ keys: DEFAULT_KEYS }); setChanging(null); setMessage('All keys are back to their defaults.'); }}>Reset all keys</button>
        </p>
      </div>
      <div>
        <h2>Turning keys</h2>
        <KeyMap />
        <p className={`key-message ${message ? 'good' : ''}`} role="status">{message || 'Click a key below, then press the one you want instead.'}</p>
        <div className="turn-keys">
          {TURN_NAMES.map(([id, what]) => <div key={id} className="key-row"><b>{writeMove(id, wide)}</b><small>{what}</small>{keyButton(id)}{keyButton(otherWay(id))}</div>)}
        </div>
        <p className="last">The second key in each pair turns the other way.</p>
      </div>
    </div>
  );
}
