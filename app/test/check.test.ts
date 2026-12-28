import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkAlgorithm, type CheckResult } from '../src/algorithms/check.ts';
import { allSpots, builtIn, type CaseSetId, CASES, matters, SLOTS } from '../src/cases/cases.ts';
import { applyMoves, holdStraight, pieceAt, SOLVED, startOf } from '../src/cube/cube.ts';
import { type Face, PLACES } from '../src/cube/geometry.ts';
import { inverse, join, parseAlgorithm, writeAlgorithm } from '../src/cube/notation.ts';

const setups: Record<CaseSetId, Record<string, string>> = JSON.parse(readFileSync(new URL('./fixtures/old-setups.json', import.meta.url), 'utf8'));
const best = (r: CheckResult) => {
  assert.equal(r.kind, 'solves');
  return (r as Extract<CheckResult, { kind: 'solves' }>).matches[0];
};
const says = (text: string) => {
  const m = best(checkAlgorithm(text));
  return [m.spot.case.name, m.spot.slot, m.before, m.after].filter(Boolean).join(' ');
};
const TURNS = ['', 'U', "U'", 'U2'];
/** Seen from the held cube, are the first two layers done? */
const bottomDone = (state: string) => PLACES.every(({ cubie }, i) => cubie[1] === 1 || holdStraight(state)[i] === SOLVED[i]);
const topDone = (set: CaseSetId, state: string) => {
  const s = holdStraight(state);
  return set === 'f2l' || (set === 'oll' ? [...s.slice(0, 9)].every((x) => x === 'U') : TURNS.some((u) => applyMoves(s, parseAlgorithm(u)) === SOLVED));
};

for (const set of ['f2l', 'oll', 'pll'] as const) {
  test(`${set}: the checker names the right case and slot for every built-in algorithm, with nothing to add`, () => {
    for (const spot of allSpots().filter((s) => s.set === set)) for (const a of builtIn(spot)) {
      const m = best(checkAlgorithm(a));
      assert.ok(m.spot.case === spot.case && m.spot.slot === spot.slot && !m.before && !m.after, `${spot.case.name} ${spot.slot}: ${a}`);
    }
  });

  test(`${set}: every built-in algorithm solves the case the old app set up on its own`, () => {
    for (const spot of allSpots().filter((s) => s.set === set)) {
      // The old app only had setups for the front right slot. Turning the whole cube gives the others.
      const y = { FR: '', FL: "y'", BL: 'y2', BR: 'y' }[spot.slot ?? 'FR'];
      const from = holdStraight(applyMoves(SOLVED, parseAlgorithm(`${y} ${setups[set][spot.case.number]} ${inverse(parseAlgorithm(y)).join(' ')}`)));
      assert.ok(!bottomDone(from) || !topDone(set, from));
      for (const a of builtIn(spot)) {
        const solved = TURNS.some((u) => {
          const end = applyMoves(from, parseAlgorithm(`${u} ${a}`));
          return bottomDone(end) && topDone(set, end);
        });
        assert.ok(solved, `${spot.case.name} ${spot.slot}: ${a}`);
      }
    }
  });
}

test('the Na Perm typo is fixed', () => assert.ok(!JSON.stringify(CASES).includes("''")));

test('there is a case for every position there can be: 41 pairs in 4 slots, 57 tops, 21 last steps', () => {
  // Last layer: 4 corners and 4 edges. All ways to place and turn them that a real cube allows.
  const generators = ["R U R' U R U2 R'", "R U R' U' R' F R2 U' R' U' R U R' F'", "F R U R' U' F'", 'U'].map(parseAlgorithm);
  const tops = new Set<string>();
  let layer = [SOLVED];
  const all = new Set([SOLVED]);
  while (layer.length) {
    const next: string[] = [];
    for (const s of layer) for (const g of generators) {
      const t = applyMoves(s, g);
      if (!all.has(t)) { all.add(t); next.push(t); }
    }
    layer = next;
  }
  assert.equal(all.size, 62208, 'every last layer');
  const ups = PLACES.flatMap(({ cubie }, i) => (cubie[1] === 1 ? [i] : []));
  const patternsOf = (set: 'oll' | 'pll') => {
    const view = (s: string) => ups.map((i) => (set === 'pll' || s[i] === 'U' ? s[i] : '-')).join('');
    const found = new Set<string>();
    for (const spot of allSpots().filter((x) => x.set === set)) for (const u of TURNS) for (const v of set === 'pll' ? TURNS : ['']) {
      found.add(view(startOf(join(parseAlgorithm(u), join(parseAlgorithm(builtIn(spot)[0]), v ? [holdTurn(builtIn(spot)[0], v)] : [])))));
    }
    return { view, found };
  };
  const oll = patternsOf('oll');
  const pll = patternsOf('pll');
  let pllCount = 0;
  for (const s of all) {
    const flat = [...s.slice(0, 9)].every((x) => x === 'U');
    if (!flat) { tops.add(oll.view(s)); assert.ok(oll.found.has(oll.view(s))); }
    else if (!TURNS.some((u) => applyMoves(s, parseAlgorithm(u)) === SOLVED)) { assert.ok(pll.found.has(pll.view(s))); pllCount++; }
  }
  assert.equal(tops.size, 215);
  assert.equal(pllCount, 288 - 4);

  // A pair: its corner and edge anywhere in the top layer or their own slot.
  for (const slot of SLOTS) {
    const spots = allSpots().filter((x) => x.slot === slot);
    const view = (s: string) => PLACES.map((p, i) => (matters('f2l', slot, s[i] as Face, pieceAt(s, p.cubie)) && pieceAt(s, p.cubie).length > 1 ? s[i] + i : '')).join('');
    const found = new Set(spots.flatMap((x) => TURNS.map((u) => view(startOf(join(parseAlgorithm(u), parseAlgorithm(builtIn(x)[0])))))));
    // 5 corner places x 3 twists x 5 edge places x 2 flips, without the solved one.
    assert.equal(found.size, 5 * 3 * 5 * 2 - 1, slot);
  }
});

/** A turn of whichever side is on top after an algorithm. */
function holdTurn(algorithm: string, turn: string): string {
  const s = applyMoves(SOLVED, parseAlgorithm(algorithm));
  return 'URFDLB'[[0, 1, 2, 3, 4, 5].find((f) => s[f * 9 + 4] === 'U')!] + turn.slice(1);
}

test('r and Rw, spaces, brackets, names and numbers make no difference', () => {
  for (const text of [
    "r U R' U' r' F R F'", "Rw U R' U' Rw' F R F'", "rUR'U'r'FRF'", "RwUR'U'Rw'FRF'", "(r U R' U') (r' F R F')", "[r U R' U'] r’ F R F′",
    "OLL 24: r U R' U' r' F R F'", "3. r U R' U' r' F R F'", "12) My favourite: rUR'U'r'FRF'", "  r  U R'U' r' F, R F'. ",
  ]) assert.equal(says(text), 'OLL 24', text);
  for (const spot of allSpots()) for (const a of builtIn(spot)) {
    const moves = parseAlgorithm(a);
    for (const text of [writeAlgorithm(moves, 'Rw'), writeAlgorithm(moves, 'Rw').replaceAll(' ', ''), `(${moves.join('')})`]) {
      const m = best(checkAlgorithm(text));
      assert.ok(m.spot.case === spot.case && m.spot.slot === spot.slot, text);
    }
  }
});

test('turning the whole cube first is fine, and finds the slot as you hold it', () => {
  assert.equal(says("y R U R'"), 'F2L 4 BR');
  assert.equal(says("y' R U R'"), 'F2L 4 FL');
  assert.equal(says("y2 R U R'"), 'F2L 4 BL');
  assert.equal(says("d R U' R'"), 'F2L 1 FL');
  assert.equal(says("y R U R' U' R' F R2 U' R' U' R U R' F'"), "T Perm U' U");
  assert.equal(says("y2 M2' U M U2' M' U M2'"), 'Ua Perm');
});

test('a missing turn at the start is found for every case, and at the end for PLL', () => {
  for (const spot of allSpots()) for (const a of builtIn(spot)) {
    const moves = parseAlgorithm(a);
    for (const u of ["U", 'U2', "U'"]) {
      const turned = join([u], moves);
      const m = best(checkAlgorithm(turned.join(' ')));
      // Whatever it says, the moves it suggests must really solve what it names.
      assert.equal(m.spot.set, spot.set, turned.join(' '));
      const again = best(checkAlgorithm(m.moves.join(' ')));
      assert.ok(again.spot.case === m.spot.case && again.spot.slot === m.spot.slot && !again.before && !again.after, turned.join(' '));
      assert.ok(m.spot.case === spot.case && m.spot.slot === spot.slot, `${spot.case.name} ${spot.slot}: ${turned.join(' ')}`);
    }
    if (spot.set === 'pll') for (const v of ['U', 'U2', "U'"]) {
      const late = join(moves, [holdTurn(a, v)]);
      const m = best(checkAlgorithm(late.join(' ')));
      assert.equal(m.spot.case, spot.case, late.join(' '));
      const s = applyMoves(startOf(m.moves), m.moves);
      assert.equal(holdStraight(s), SOLVED);
    }
  }
});

test('a last turn uses the side that is on top, also when the cube ends tilted', () => {
  const tilted = "x R' U R' D2 R U' R' D2 R2"; // Aa Perm without the x' at the end
  assert.equal(says(tilted), 'Aa Perm');
  // The top layer is now on the back, so a turn of it is a turn of B.
  for (const [late, fix] of [['B', "B'"], ['B2', 'B2'], ["B'", 'B']]) {
    const m = best(checkAlgorithm(`${tilted} ${late}`));
    assert.equal(m.spot.case.name, 'Aa Perm');
    assert.equal(m.after, fix);
    assert.equal(holdStraight(applyMoves(startOf(m.moves), m.moves)), SOLVED);
  }
});

test('broken algorithms say what they break', () => {
  const breaks = (text: string, ...broken: string[]) => assert.deepEqual(checkAlgorithm(text), { kind: 'breaks', moves: parseAlgorithm(text), broken }, text);
  breaks("R U R' U' R' F R2 U' R'", 'cross', 'FL', 'FR');
  breaks('R', 'cross', 'BR', 'FR');
  breaks('D', 'cross', 'BL', 'FL', 'BR', 'FR');
  breaks("R U R' L' U L", 'FL', 'FR');
  breaks("M' U M", 'cross');
});

test('every built-in algorithm with one move missing is never called its own case', () => {
  let broken = 0, other = 0;
  for (const spot of allSpots().filter((s) => s.set !== 'f2l' || s.slot === 'FR')) {
    const moves = parseAlgorithm(builtIn(spot)[0]);
    moves.forEach((move, i) => {
      if (/^[Uxyz]/.test(move)) return;
      const without = moves.toSpliced(i, 1);
      const r = checkAlgorithm(without.join(' '));
      if (r.kind === 'breaks') broken++;
      else other++;
      if (r.kind === 'solves') {
        const again = best(checkAlgorithm(r.matches[0].moves.join(' ')));
        assert.equal(again.spot.case, r.matches[0].spot.case);
        const { spot: found, before, after } = r.matches[0];
        assert.ok(found.case !== spot.case || found.slot !== spot.slot || before || after, `${spot.case.name} without move ${i + 1}`);
      }
    });
  }
  assert.ok(broken > 500 && other < 60, `${broken} broken, ${other} other`);
});

test('nonsense is never taken for an algorithm', () => {
  const kinds = { 'hello': 'unreadable', 'R U X F': 'unreadable', "R''": 'unreadable', '1234': 'unreadable', '🙂 R U': 'unreadable', 'R U R7': 'unreadable', 'MW2': 'unreadable',
    '': 'empty', '   ': 'empty', '()': 'empty', 'T Perm:': 'empty', "R R'": 'does-nothing', 'U': 'does-nothing', "U R U' U R' U'": 'does-nothing', 'x y': 'does-nothing', 'R4': 'unreadable',
    'R L F B U D R L F B U D': 'breaks' };
  for (const [text, kind] of Object.entries(kinds)) assert.equal(checkAlgorithm(text).kind, kind, text);
  assert.equal(checkAlgorithm("R U ".repeat(26)).kind, 'too-long');
  assert.deepEqual(checkAlgorithm("R U R' U' X F R F'"), { kind: 'unreadable', moves: ['R', 'U', "R'", "U'"], text: 'X' });
});

test('each F2L case looks the same in every slot, seen from that slot', () => {
  // Turning the whole cube until the slot is in the front right must give the case with the same number.
  const toFrontRight = { FR: '', FL: 'y', BL: 'y2', BR: "y'" };
  for (const spot of allSpots().filter((s) => s.set === 'f2l')) for (const a of builtIn(spot)) {
    const m = best(checkAlgorithm(`${toFrontRight[spot.slot!]} ${a}`));
    assert.ok(m.spot.case === spot.case && m.spot.slot === 'FR', `${spot.case.name} ${spot.slot}: ${a}`);
  }
});
