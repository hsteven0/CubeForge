import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMoves, ROTATIONS, SOLVED, startOf } from '../src/cube/cube.ts';
import { inverse, parseAlgorithm } from '../src/cube/notation.ts';
import { canUse, changeKey, DEFAULT_KEYS, idOf, keyName, type KeyId, keysFor, readKeys, readPrintedKeys, TURN_NAMES } from '../src/keys/keys.ts';
import { TypedCube } from '../src/keys/typing.ts';
import { NOT_PLAYING, Player, type PlayerStatus } from '../src/playback/Player.ts';
import { GOALS } from '../src/smart/goals.ts';
import { seededRandom } from './fake-cube.ts';

test('every key has its own job, also after any number of swaps', () => {
  const random = seededRandom(1);
  const ids = Object.keys(DEFAULT_KEYS) as KeyId[];
  const codes = [...Object.values(DEFAULT_KEYS), 'Digit1', 'Numpad5', 'Equal', 'Home', 'IntlBackslash'];
  assert.equal(new Set(Object.values(DEFAULT_KEYS)).size, ids.length);
  assert.equal(ids.length, 2 * TURN_NAMES.length + 8);
  let keys = DEFAULT_KEYS;
  for (let i = 0; i < 5000; i++) {
    const [id, code] = [ids[Math.floor(random() * ids.length)], codes[Math.floor(random() * codes.length)]];
    const before = keys;
    const other = idOf(keys, code);
    const next = changeKey(keys, id, code);
    keys = next.keys;
    assert.equal(keys[id], code);
    assert.equal(next.moved, other && other !== id ? other : null);
    if (next.moved) assert.equal(keys[next.moved], before[id]);
    assert.equal(new Set(Object.values(keys)).size, ids.length);
  }
  assert.deepEqual(readKeys(JSON.parse(JSON.stringify(keys))), keys);
});

test('keys that change other keys, Escape and F keys can not be used', () => {
  for (const code of ['Escape', 'ShiftLeft', 'ControlRight', 'AltLeft', 'MetaLeft', 'Tab', 'CapsLock', 'F1', 'F12', 'NumLock', 'ContextMenu', 'PrintScreen', 'AudioVolumeUp', '', 'Unidentified']) assert.ok(!canUse(code), code);
  for (const code of Object.values(DEFAULT_KEYS)) assert.ok(canUse(code), code);
});

test('a damaged list of keys still gives everything a key', () => {
  for (const saved of [null, 'x', [], 5, { U: 'KeyJ', R: 'KeyJ' }, { U: 'Escape', go: 7 }, { U: 'KeyF', "U'": 'KeyF' }, Object.fromEntries(Object.keys(DEFAULT_KEYS).map((id) => [id, 'KeyA']))]) {
    const keys = readKeys(saved);
    assert.deepEqual(Object.keys(keys).sort(), Object.keys(DEFAULT_KEYS).sort());
    assert.equal(new Set(Object.values(keys)).size, Object.keys(DEFAULT_KEYS).length, JSON.stringify(saved));
  }
  assert.equal(readKeys({ U: 'Digit1' }).U, 'Digit1');
});

test('names of keys, and twice the same key for a half turn', () => {
  assert.deepEqual(['KeyJ', 'Digit4', 'Numpad7', 'Semicolon', 'ArrowUp', 'Space', 'Enter'].map(keyName), ['J', '4', 'Num 7', ';', '↑', 'Space', 'Enter']);
  assert.deepEqual(["R", "R'", 'U2', "U2'", 'r', 'E'].map((m) => keysFor(DEFAULT_KEYS, m)), ['I', 'K', 'JJ', 'FF', 'U', '–']);
});

test('the goals don’t care how the cube is rotated, and wide moves and slices count', () => {
  const start = applyMoves(SOLVED, inverse(parseAlgorithm("R U R' U R U2 R'")));
  for (const rotation of ROTATIONS) {
    const cube = new TypedCube(start);
    rotation.forEach((m) => (m.includes('2') ? [m[0], m[0]] : [m]).forEach((q) => cube.turn(q)));
    assert.ok(!GOALS.oll(cube.straight));
    // Back to straight, with the same moves done wide.
    for (const m of ["r", "x'"]) cube.turn(m);
    for (const m of ["r'", 'x']) cube.turn(m);
    inverse(rotation).forEach((m) => (m.includes('2') ? [m[0], m[0]] : [m]).forEach((q) => cube.turn(q)));
    for (const m of ['R', 'U', "R'", 'U', 'R', 'U', 'U']) cube.turn(m);
    assert.ok(!GOALS.solve(cube.straight));
    cube.turn("R'"); cube.turn('y'); cube.turn('z');
    assert.ok(GOALS.solve(cube.straight) && GOALS.pll(cube.straight) && GOALS.oll(cube.straight) && GOALS.f2l(cube.straight));
  }
});

test('counting: half turns are one, rotations none, and undo takes back', () => {
  const cube = new TypedCube();
  for (const m of ['x', 'R', 'R', 'y', 'M', 'M', 'U', "U'", 'r', "F'"]) cube.turn(m);
  assert.equal(cube.count, 4);
  const states: string[] = [];
  for (let i = 0; i < 10; i++) { states.push(cube.state); assert.ok(cube.undo()); }
  assert.ok(cube.isUntouched);
  assert.equal(cube.undo(), null);
});

test('on the Algorithm tab the tiles follow every built-in kind of move, half turns too, and undo goes back', () => {
  for (const text of ["R U2 R' U' R U' R'", "M' U M' U2 M U M' U' M2", "y' r U' x R2 F' S U S' d2 z", "f R U R' U' f'"]) {
    const moves = parseAlgorithm(text);
    let status: PlayerStatus = NOT_PLAYING;
    let state = '';
    const player = new Player({ setState: (s) => { state = s; }, turn: (m, _, done) => { state = applyMoves(state, [m]); done(); }, finish: () => {}, hold: () => false, resume: () => {}, reverse: () => {} }, () => 100, (s) => { status = s; });
    player.load(startOf(moves), moves);
    let typed = 0;
    moves.forEach((move, i) => {
      if (move.includes('2')) {
        player.type(move[0]); typed++;
        assert.deepEqual([status.step, status.half, status.back.length], [i, true, 0], `${text} at ${move}`);
        player.type(move[0]); typed++;
      } else { player.type(move); typed++; }
      assert.deepEqual([status.step, status.half, status.back], [i + 1, false, []], `${text} at ${move}`);
    });
    assert.ok(status.followed);
    player.type('B'); player.type('D');
    assert.deepEqual(status.back, ["D'", "B'"]);
    player.untype(); player.untype();
    assert.deepEqual([status.step, status.back], [moves.length, []]);
    for (let i = 0; i < typed; i++) player.untype();
    assert.deepEqual([status.step, state], [0, startOf(moves)]);
    player.untype();
    assert.equal(state, startOf(moves));
    // Playing on afterwards starts from the tiles.
    player.type('L'); player.stepBy(1);
    assert.deepEqual([status.step, state], [1, applyMoves(startOf(moves), [moves[0]])]);
  }
});

test('another keyboard keeps the places, and shows what is printed there', async () => {
  const has = (map: [string, string][] | null) => Object.defineProperty(navigator, 'keyboard', { configurable: true, value: { getLayoutMap: async () => { if (!map) throw new Error('not allowed'); return new Map(map); } } });
  has([['KeyY', 'z'], ['KeyZ', 'y'], ['Semicolon', 'ö'], ['Quote', 'ä'], ['BracketLeft', 'ü'], ['Backquote', '\u0302'], ['Slash', '-']]);
  await readPrintedKeys();
  assert.deepEqual([DEFAULT_KEYS.x, DEFAULT_KEYS.d, DEFAULT_KEYS.y, DEFAULT_KEYS.S, DEFAULT_KEYS.keyboard, DEFAULT_KEYS.go].map(keyName), ['Z', 'Y', 'Ö', 'Ü', '`', 'Space'], 'a dead key keeps its usual name');
  has([]);
  await readPrintedKeys();
  assert.equal(keyName('KeyY'), 'Y');
  has(null);
  await readPrintedKeys();
  assert.equal(keyName('KeyY'), 'Y');
});
