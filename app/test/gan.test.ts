import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { toState as toFacelets } from '../src/cube/pieces.ts';
import { GanCipher, moveName, parsePacket, requestBattery, requestState } from '../src/smart/gan/protocol.ts';
import { GanSession, type SessionEvent } from '../src/smart/gan/session.ts';
import { FakeCube, seededRandom } from './fake-cube.ts';

const hex = (text: string) => Uint8Array.from(text.match(/../g)!, (b) => parseInt(b, 16));
const recording = JSON.parse(readFileSync('test/fixtures/gan-i4-recording.json', 'utf8'));
const notifies: { t: number; data: string }[] = recording.traffic.filter((e: { op: string }) => e.op === 'notify');
const expected = (type: string) => recording.events.map((e: { event: any }) => e.event).filter((e: { type: string }) => e.type === type);

function replay() {
  const events: SessionEvent[] = [], sent: Uint8Array[] = [];
  const session = new GanSession(recording.device.mac, async (p) => void sent.push(p), (e) => events.push(e));
  for (const n of notifies) session.receive(hex(n.data), n.t);
  return { events, sent };
}
const ofType = <T extends SessionEvent['type']>(events: SessionEvent[], type: T) =>
  events.filter((e): e is Extract<SessionEvent, { type: T }> => e.type === type);

test('recording: our commands encrypt to the exact bytes the reference library sent', () => {
  const cipher = new GanCipher(recording.device.mac);
  const writes = recording.traffic.filter((e: { op: string }) => e.op === 'write').map((e: { data: string }) => e.data);
  const asHex = (b: Uint8Array) => Buffer.from(b).toString('hex').toUpperCase();
  assert.equal(asHex(cipher.encrypt(requestState())), writes[0]);
  assert.equal(asHex(cipher.encrypt(requestBattery())), writes[1]);
});

test('recording: moves, cube clock, states, battery and gyro equal the reference decode', () => {
  const { events } = replay();
  const moves = ofType(events, 'move');
  assert.deepEqual(moves.map((e) => moveName(e.move)), expected('MOVE').map((e: any) => e.move));
  assert.deepEqual(moves.map((e) => e.move.cubeTime), expected('MOVE').map((e: any) => e.cubeTimestamp));
  assert.deepEqual(ofType(events, 'battery').map((e) => e.percent), expected('BATTERY').map((e: any) => e.batteryLevel));
  assert.deepEqual(ofType(events, 'problem'), []);

  const cipher = new GanCipher(recording.device.mac);
  const packets = notifies.map((n) => parsePacket(cipher.decrypt(hex(n.data))));
  const states = packets.flatMap((p) => (p.type === 'state' ? [toFacelets(p.state)] : []));
  // The reference library started listening after connecting, so ours may have extra earlier packets.
  const wantedStates = expected('FACELETS').map((e: any) => e.facelets);
  assert.ok(wantedStates.length > 0);
  assert.deepEqual(states.slice(-wantedStates.length), wantedStates);
  const gyro = packets.flatMap((p) => (p.type === 'gyro' ? [p.quaternion] : []));
  const wantedGyro = expected('GYRO').map((e: any) => e.quaternion);
  assert.deepEqual(gyro.slice(-wantedGyro.length).map((q) => [q.w, q.x, q.y, q.z]), wantedGyro.map((q: any) => [q.w, q.x, q.y, q.z]));
});

test('recording: every state the cube reports equals the state we track from its moves', () => {
  const { events } = replay();
  assert.equal(ofType(events, 'state').length, 1, 'only the first state, no corrections');
  assert.ok(ofType(events, 'confirmed').length >= 8);
});

test('recording: a move removed from it is recovered through history', () => {
  const cipher = new GanCipher(recording.device.mac);
  const plain = notifies.map((n) => ({ ...n, packet: parsePacket(cipher.decrypt(hex(n.data))) }));
  const moveAt = plain.flatMap((n, i) => (n.packet.type === 'moves' ? [i] : []));
  const all = plain.flatMap((n) => (n.packet.type === 'moves' ? n.packet.moves : []));
  const lost = moveAt[7];

  const helper = new FakeCube(recording.device.mac, (all[0].serial - 1) & 0xff);
  const events: SessionEvent[] = [];
  const replies: Uint8Array[] = [];
  const session = new GanSession(recording.device.mac, async (p) => {
    const reply = helper.answer(p);
    if (reply && helper.cipher.decrypt(p)[0] === 0xd1) replies.push(reply);
  }, (e) => events.push(e));
  plain.forEach((n, i) => {
    if (n.packet.type === 'moves') n.packet.moves.forEach((m) => helper.turn(m.face, m.direction));
    if (i !== lost) session.receive(hex(n.data), n.t);
    while (replies.length) session.receive(replies.shift()!, n.t);
  });
  assert.deepEqual(ofType(events, 'move').map((e) => moveName(e.move)), all.map(moveName));
  assert.equal(ofType(events, 'move').filter((e) => e.recovered).length, 1);
  assert.equal(ofType(events, 'state').length, 1);
});

test('simulated cube: 40 runs of 600 moves with 15% lost packets across the 255 -> 0 wrap', () => {
  for (let run = 0; run < 40; run++) {
    const random = seededRandom(1000 + run);
    const address = 'AA:BB:CC:01:02:' + run.toString(16).padStart(2, '0');
    const cube = new FakeCube(address, Math.floor(random() * 256));
    const events: SessionEvent[] = [], replies: Uint8Array[] = [], turned: string[] = [];
    const session = new GanSession(address, async (p) => {
      const reply = cube.answer(p);
      if (reply && random() > 0.15) replies.push(reply);
    }, (e) => events.push(e));
    let now = 0;
    const deliverReplies = () => { while (replies.length) session.receive(replies.shift()!, now); };
    session.receive(cube.statePacket(), now);

    for (let i = 0; i < 600; i++) {
      now += 80;
      const turn = () => {
        const face = Math.floor(random() * 6), direction = Math.floor(random() * 2);
        turned.push('URFDLB'[face] + (direction ? "'" : ''));
        return cube.turn(face, direction, now);
      };
      const bytes = random() < 0.1 ? [...turn(), ...turn()] : turn();
      if (random() > 0.15) session.receive(cube.packet(...bytes), now);
      deliverReplies();
      if (i % 12 === 0) session.receive(cube.statePacket(), now);
    }
    // The cube keeps reporting its state every second while it rests.
    for (let i = 0; i < 6; i++) { now += 1000; session.receive(cube.statePacket(), now); deliverReplies(); }

    const moves = ofType(events, 'move');
    assert.deepEqual(moves.map((e) => moveName(e.move)), turned, `run ${run}`);
    assert.equal(toFacelets(moves.at(-1)!.state), toFacelets(cube.state));
    assert.ok(moves.some((e) => e.recovered));
    assert.equal(ofType(events, 'state').length, 1, `run ${run}: no corrections needed`);
    assert.deepEqual(ofType(events, 'problem'), []);
  }
});

test('simulated cube: when history never answers, the cube state is used and the loss is reported', () => {
  const cube = new FakeCube('AA:BB:CC:DD:EE:FF', 10);
  const events: SessionEvent[] = [];
  const session = new GanSession('AA:BB:CC:DD:EE:FF', async () => { throw new Error('write failed'); }, (e) => events.push(e));
  session.receive(cube.statePacket(), 0);
  cube.turn(1, 0);
  cube.turn(0, 0);
  session.receive(cube.packet(...cube.turn(2, 0)), 100);
  for (let t = 1000; t <= 5000; t += 1000) session.receive(cube.statePacket(), t);
  const last = ofType(events, 'state').at(-1)!;
  assert.equal(last.reason, 'corrected');
  assert.equal(last.lostMoves, 2);
  assert.equal(toFacelets(last.state), toFacelets(cube.state));
  session.receive(cube.packet(...cube.turn(5, 1)), 6000);
  assert.equal(moveName(ofType(events, 'move').at(-1)!.move), "B'");
});

test('wrong address or damaged bytes are reported, never thrown', () => {
  const events: SessionEvent[] = [];
  const session = new GanSession('00:00:00:00:00:00', async () => {}, (e) => events.push(e));
  for (const n of notifies) session.receive(hex(n.data), n.t);
  session.receive(new Uint8Array(3), 0);
  assert.ok(events.some((e) => e.type === 'problem'));
  assert.equal(ofType(events, 'move').length, 0);
});
