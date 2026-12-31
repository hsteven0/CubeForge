// How comfortable a list of turns is for the hands: which finger does each turn, and when a hand has to let go and take hold again.
// Lower is better. It isn't a time.
//
// Copyright (c) 2021 trangium. This is algSpeed, under the MIT license, which is in public/licenses/other-software.txt.
// Changed for CubeForge: written in TypeScript, the first grip can be chosen, and it also says how often there was a regrip and in which
// grips it started and ended. The numbers and the order of all comparisons are trangium's. Our own costs are in costs.ts.

import type { Move } from '../cube/notation.ts';

/** Where a thumb is: 0 in front, which is home grip, 1 on top, -1 at the bottom, 2 on the back. The left hand comes first. */
export type Grips = readonly [left: number, right: number];
export interface Start { grips: Grips; /** What it costs to pick the cube up like this. */ cost: number }
export interface Speed { speed: number; regrips: number; start: Grips; end: Grips }

const wristMult = 0.8, pushMult = 1.3, ringMult = 1.4, destabilize = 0.5, addRegrip = 1, double = 1.65, sesliceMult = 1.25, overWorkMult = 2.25, moveblock = 0.8, rotation = 3.5;
/** What a half turn of the wrist costs. */
export const HALF_WRIST = double * wristMult;

/** When a finger was busy last, and where it is since then. */
type Finger = [time: number, place: string];
/** How far one grip gets. */
interface Attempt {
  /** The turn that needs another grip, or DONE. */
  at: number;
  speed: number; left: number; right: number;
  /** When a finger of each hand was busy last. */
  leftBusy: number; rightBusy: number;
}
const DONE = -1;

function attempt(moves: readonly Move[], lGrip: number, rGrip: number, speed: number): Attempt {
  let lThumb: Finger = [-1, 'home'];
  let lIndex: Finger = [-1, 'home'];
  let lMiddle: Finger = [-1, 'home'];
  let lRing: Finger = [-1, 'home'];
  let rThumb: Finger = [-1, 'home'];
  let rIndex: Finger = [-1, 'home'];
  let rMiddle: Finger = [-1, 'home'];
  let rRing: Finger = [-1, 'home'];
  let lOhCool = -1;
  let rOhCool = -1;
  let [lWrist, rWrist] = [lGrip, rGrip];
  let grip = 1;
  let udgrip = -1;
  let prevSpeed: number | null = null;
  let firstMoveSpeed: number | null = null;
  /** Here the hands have to take hold in another way. */
  const stuck = (at: number, left: number, right: number): Attempt =>
    ({ at, speed, left, right, leftBusy: Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), rightBusy: Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0]) });
  const overwork = (finger: Finger, locationPrefer: string, penalty = overWorkMult) =>
    (finger[1] !== locationPrefer && speed - finger[0] < penalty ? penalty - speed + finger[0] : 0);
  for (let j = 0; j < moves.length; j++) {
    const move = moves[j];
    const normalMove = move.toUpperCase();
    const prevMove = (j === 0 ? ' ' : moves[j - 1]).toUpperCase();
    if (prevSpeed !== null) {
      firstMoveSpeed = speed;
      speed = prevSpeed;
    }
    if (j < moves.length - 1) {
      if ((move[0] === 'U' && moves[j + 1][0] === 'D') || (move[0] === 'D' && moves[j + 1][0] === 'U')) {
        prevSpeed = speed;
      }
    }
    switch (normalMove) {
      case "R'":
        if (rWrist === 2) { rWrist = 0; } else if (rWrist > -1 && !(lWrist >= 1 && rWrist <= 0)) { rWrist--; } else { return stuck(j, lWrist, rWrist - 1); }
        speed += wristMult;
        break;
      case 'R':
        if (rWrist < 2 && !(lWrist <= -1 && rWrist >= 0)) { rWrist++; } else { return stuck(j, lWrist, rWrist + 1); }
        speed += wristMult;
        break;
      case 'R2':
        if (rWrist >= 1 && lWrist < 1) { rWrist = -1; } else if (lWrist > -1) { rWrist += 2; } else { return stuck(j, lWrist, rWrist > 0 ? rWrist - 2 : rWrist + 2); }
        speed += double * wristMult;
        break;
      case 'U':
        if (rWrist === 0 && (rThumb[0] + overWorkMult <= speed || rThumb[1] !== 'top') && rIndex[1] !== 'm') {
          if (overwork(rIndex, 'home') <= overwork(rMiddle, 'home')) {
            speed += overwork(rIndex, 'home');
            speed += 1;
            rIndex = [speed, 'uflick'];
          } else {
            speed += overwork(rMiddle, 'home');
            speed += 1;
            rIndex = [speed, 'uflick'];
            rMiddle = [speed, 'uflick'];
          }
        } else if (rWrist === 1 && lWrist === 0) {
          speed += overwork(lIndex, 'uflick');
          if (prevMove === "B'") { speed += moveblock + pushMult; } else if (prevMove[0] === "B'") { speed += moveblock * 0.5 + pushMult; } else { speed += pushMult; }
          lIndex = [speed, 'home'];
        } else if (lWrist === 0 && prevMove[0] !== 'F' && prevMove[0] !== 'B') {
          if (lIndex[1] === 'uflick') {
            speed += overwork(lIndex, 'eido', 0.75 * overWorkMult);
            speed = Math.max(speed, lOhCool + 2.5);
          } else {
            speed += overwork(lIndex, 'eido', 1.25 * overWorkMult);
          }
          speed += 1.15 * pushMult;
          lIndex = [speed, 'uflick'];
          lOhCool = speed;
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "U'":
        if (lWrist === 0 && (lThumb[0] + overWorkMult <= speed || lThumb[1] !== 'top') && lIndex[1] !== 'm') {
          if (overwork(lIndex, 'home') <= overwork(lMiddle, 'home')) {
            speed += overwork(lIndex, 'home');
            speed += 1;
            lIndex = [speed, 'uflick'];
          } else {
            speed += overwork(lMiddle, 'home');
            speed += 1;
            lIndex = [speed, 'uflick'];
            lMiddle = [speed, 'uflick'];
          }
        } else if (lWrist === 1 && rWrist === 0) {
          speed += overwork(rIndex, 'uflick');
          if (prevMove === 'B') { speed += moveblock + pushMult; } else if (prevMove[0] === "B'") { speed += moveblock * 0.5 + pushMult; } else { speed += pushMult; }
          rIndex = [speed, 'home'];
        } else if (rWrist === 0 && prevMove[0] !== 'F' && prevMove[0] !== 'B') {
          if (rIndex[1] === 'uflick') {
            speed += overwork(rIndex, 'eido', 0.75 * overWorkMult);
            speed = Math.max(speed, rOhCool + 2.5);
          } else {
            speed += overwork(rIndex, 'eido', 1.25 * overWorkMult);
          }
          speed += 1.15 * pushMult;
          rIndex = [speed, 'uflick'];
          rOhCool = speed;
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'U2':
        if (rWrist === 0 && (lIndex[1] === 'm' || lWrist !== 0 || (Math.max(overwork(rIndex, 'home'), overwork(rMiddle, 'home'), overwork(rRing, 'u2grip')) <= Math.max(overwork(lIndex, 'home'), overwork(lMiddle, 'home'), overwork(lRing, 'u2grip'))))) {
          speed += overwork(rIndex, 'home');
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'u2grip', moveblock * overWorkMult);
          speed += double;
          rIndex = [speed, 'uflick'];
          rMiddle = [speed, 'uflick'];
        } else if (lWrist === 0) {
          speed += overwork(lIndex, 'home');
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'u2grip', moveblock * overWorkMult);
          speed += double;
          lIndex = [speed, 'uflick'];
          lMiddle = [speed, 'uflick'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'D':
        if (lWrist === 0 && (rWrist !== 0 || (Math.max(overwork(lRing, 'home'), overwork(lMiddle, 'home')) <= Math.max(overwork(rRing, 'dflick'), overwork(rMiddle, 'home'))))) {
          speed += overwork(lRing, 'home');
          speed += overwork(lMiddle, 'home');
          if (prevMove[0] === 'B') { speed += moveblock * 0.5 + ringMult; } else { speed += ringMult; }
          lRing = [speed, 'dflick'];
        } else if (rWrist === 0 && prevMove[0] !== 'B') {
          speed += overwork(rRing, 'dflick');
          speed += overwork(rMiddle, 'home');
          speed += ringMult * pushMult;
          rRing = [speed, 'home'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "D'":
        if (rWrist === 0 && (lWrist !== 0 || (Math.max(overwork(rRing, 'home'), overwork(rMiddle, 'home')) <= Math.max(overwork(lRing, 'dflick'), overwork(lMiddle, 'home'))))) {
          speed += overwork(rRing, 'home');
          speed += overwork(rMiddle, 'home');
          if (prevMove[0] === 'B') { speed += moveblock * 0.5 + ringMult; } else { speed += ringMult; }
          rRing = [speed, 'dflick'];
        } else if (lWrist === 0 && prevMove[0] !== 'B') {
          speed += overwork(lRing, 'dflick');
          speed += overwork(lMiddle, 'home');
          speed += ringMult * pushMult;
          lRing = [speed, 'home'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'D2':
        if (rWrist === 0 && (lWrist !== 0 || (Math.max(overwork(rMiddle, 'home'), overwork(rRing, 'home')) <= Math.max(overwork(lMiddle, 'home'), overwork(lRing, 'home'))))) {
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'home');
          if (prevMove[0] === 'B') { speed += moveblock * 0.5 + double * ringMult; } else { speed += double * ringMult; }
          rRing = [speed, 'dflick'];
        } else if (lWrist === 0) {
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'home');
          if (prevMove[0] === 'B') { speed += moveblock * 0.5 + double * ringMult; } else { speed += double * ringMult; }
          lRing = [speed, 'dflick'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'F':
        if (rWrist === -1) {
          speed += overwork(rIndex, 'home');
          speed += 1;
          rIndex = [speed, 'uflick'];
        } else if (lWrist === 1 && move !== 'f') {
          speed += overwork(lRing, 'home');
          if (prevMove[0] === 'D') { speed += moveblock * 0.5 + ringMult; } else { speed += 1; }
          lRing = [speed, 'dflick'];
        } else if (rWrist === 1 && prevMove[0] !== 'D' && move !== 'f') {
          speed += overwork(rRing, 'dflick');
          speed += ringMult * pushMult;
          rRing = [speed, 'home'];
        } else if (lWrist === -1 && rWrist === 0 && overwork(rIndex, 'uflick') === 0) {
          speed += 1;
          rIndex = [speed, 'fflick'];
        } else if (lWrist === -1 && overwork(lIndex, 'uflick') === 0 && prevMove[0] !== 'U') {
          speed += pushMult;
          lIndex = [speed, 'home'];
        } else if (lWrist === -1 && grip === -1) {
          speed += overwork(lThumb, 'top', 0.9 * overWorkMult);
          speed += overwork(lIndex, 'top');
          if (prevMove[0] === 'D') { speed += 1.8; } else { speed += 1; }
          lWrist++;
          lThumb = [speed, 'leftu'];
          lIndex = [speed, 'top'];
        } else if (lWrist === 0 && grip === -1) {
          speed += overwork(lThumb, 'bottom');
          speed += overwork(lIndex, 'top');
          if (prevMove[0] === 'D') { speed += 2.05; } else { speed += 1.25; }
          lThumb = [speed, 'top'];
          lIndex = [speed, 'top'];
        } else if (rWrist === 0 && lWrist === 0 && move === 'f') {
          speed += overwork(rIndex,'uflick');
          speed += overwork(rMiddle,'home');
          speed += 1;
          rIndex = [speed, 'fflick'];
        } else if (j === 0 && rWrist === 0 && lWrist === 0) {
          speed += overwork(rThumb,'top');
          speed += 1;
          rThumb = [speed, 'rdown'];
          rMiddle = [speed, 'uflick'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "F'":
        if (lWrist === -1) {
          speed += overwork(lIndex, 'home');
          speed += 1;
          lIndex = [speed, 'uflick'];
        } else if (rWrist === 1 && move !== 'f') {
          speed += overwork(rRing, 'home');
          if (prevMove[0] === 'D') { speed += moveblock * 0.5 + ringMult; } else { speed += 1; }
          rRing = [speed, 'dflick'];
        } else if (lWrist === 1 && prevMove[0] !== 'D' && move !== 'f') {
          speed += overwork(lRing, 'dflick');
          speed += ringMult * pushMult;
          lRing = [speed, 'home'];
        } else if (rWrist === -1 && lWrist === 0 && overwork(lIndex, 'uflick') === 0) {
          speed += 1;
          lIndex = [speed, 'fflick'];
        } else if (rWrist === -1 && overwork(rIndex, 'uflick') === 0 && prevMove[0] !== 'U') {
          speed += pushMult;
          rIndex = [speed, 'home'];
        } else if (rWrist === -1 && grip === 1) {
          speed += overwork(rThumb, 'top', 0.9 * overWorkMult);
          speed += overwork(rIndex, 'top');
          if (prevMove[0] === 'D') { speed += 1.8; } else { speed += 1; }
          rWrist++;
          rThumb = [speed, 'rightu'];
          rIndex = [speed, 'top'];
        } else if (rWrist === 0 && grip === 1) {
          speed += overwork(rThumb, 'bottom');
          speed += overwork(rIndex, 'top');
          if (prevMove[0] === 'D') { speed += 2.05; } else { speed += 1.25; }
          rThumb = [speed, 'top'];
          rIndex = [speed, 'top'];
        } else if (lWrist === 0 && rWrist === 0 && move === "f'") {
          speed += overwork(lIndex,'uflick');
          speed += overwork(lMiddle,'home');
          speed += 1;
          lIndex = [speed, 'fflick'];
        } else if (j === 0 && rWrist === 0 && lWrist === 0) {
          speed += overwork(lThumb,'top');
          speed += 1;
          lThumb = [speed, 'rdown'];
          lMiddle = [speed, 'uflick'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'F2':
        if (rWrist === -1 && (lWrist !== -1 || (Math.max(overwork(rIndex, 'home'), overwork(rMiddle, 'home'), overwork(rRing, 'u2grip')) <= Math.max(overwork(lIndex, 'home'), overwork(lMiddle, 'home'), overwork(lRing, 'u2grip'))))) {
          speed += overwork(rIndex, 'home');
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'u2grip');
          speed += double;
          rIndex = [speed, 'uflick'];
          rMiddle = [speed, 'uflick'];
        } else if (lWrist === -1) {
          speed += overwork(lIndex, 'home');
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'u2grip');
          speed += double;
          lIndex = [speed, 'uflick'];
          lMiddle = [speed, 'uflick'];
        } else if (rWrist === 1 && (lWrist !== 1 || (Math.max(overwork(rMiddle, 'home'), overwork(rRing, 'home')) <= Math.max(overwork(lMiddle, 'home'), overwork(lRing, 'home'))))) {
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'home');
          if (prevMove[0] === 'D') { speed += double * ringMult + moveblock * 0.5; } else { speed += double * ringMult; }
          rRing = [speed, 'dflick'];
        } else if (lWrist === 1) {
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'home');
          if (prevMove[0] === 'D') { speed += double * ringMult + moveblock * 0.5; } else { speed += double * ringMult; }
          lRing = [speed, 'dflick'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'L':
        if (lWrist === 2) { lWrist = 0; } else if (lWrist > -1 && !(rWrist >= 1 && lWrist <= 0)) { lWrist--; } else { return stuck(j, lWrist - 1, rWrist); }
        speed += wristMult;
        break;
      case "L'":
        if (lWrist < 2 && !(rWrist <= -1 && lWrist >= 0)) { lWrist++; } else { return stuck(j, lWrist + 1, rWrist); }
        speed += wristMult;
        break;
      case 'L2':
        if (lWrist >= 1 && rWrist < 1) { lWrist = -1; } else if (rWrist > -1) { lWrist += 2; } else { return stuck(j, lWrist > 0 ? lWrist - 2 : lWrist + 2, rWrist); }
        speed += double * wristMult;
        break;
      case 'B':
        if (rWrist === 1) {
          speed += overwork(rIndex, 'home');
          speed += 1;
          rIndex = [speed, 'uflick'];
        } else if (lWrist === -1) {
          speed += overwork(lRing, 'home');
          speed += overwork(lMiddle, 'home');
          if (prevMove[0] === 'U') { speed += moveblock * 0.5 + ringMult; } else { speed += ringMult; }
          lRing = [speed, 'dflick'];
        } else if (lWrist === 1 && prevMove[0] !== 'U' && prevMove[0] !== 'D') {
          if (lIndex[1] === 'uflick') {
            speed += overwork(lIndex, 'eido', 0.75 * overWorkMult);
            speed = Math.max(speed, lOhCool + 2.5);
          } else {
            speed += overwork(lIndex, 'eido', 1.25 * overWorkMult);
          }
          speed += 1.15 * pushMult;
          lIndex = [speed, 'uflick'];
          lOhCool = speed;
        } else if (lWrist === 0 && (rWrist === 1 || rWrist === -1)) {
          speed += overwork(lIndex, 'top', 0.9 * overWorkMult);
          if (prevMove[0] === 'U') { speed += 1.45; } else { speed += 1; }
          lIndex = [speed, 'leftdb'];
        } else if (rWrist === -1 && prevMove[0] !== 'U') {
          speed += overwork(rRing, 'dflick');
          speed += overwork(rMiddle, 'home');
          speed += ringMult * pushMult;
          rRing = [speed, 'home'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "B'":
        if (lWrist === 1) {
          speed += overwork(lIndex, 'home');
          speed += 1;
          lIndex = [speed, 'uflick'];
        } else if (rWrist === -1) {
          speed += overwork(rRing, 'home');
          speed += overwork(rMiddle, 'home');
          if (prevMove[0] === 'U') { speed += moveblock * 0.5 + ringMult; } else { speed += ringMult; }
          rRing = [speed, 'dflick'];
        } else if (rWrist === 1 && prevMove[0] !== 'U' && prevMove[0] !== 'D') {
          if (rIndex[1] === 'uflick') {
            speed += overwork(rIndex, 'eido', 0.75 * overWorkMult);
            speed = Math.max(speed, rOhCool + 2.5);
          } else {
            speed += overwork(rIndex, 'eido', 1.25 * overWorkMult);
          }
          speed += 1.15 * pushMult;
          rIndex = [speed, 'uflick'];
          rOhCool = speed;
        } else if (rWrist === 0 && (lWrist === 1 || lWrist === -1)) {
          speed += overwork(rIndex, 'top', 0.9 * overWorkMult);
          if (prevMove[0] === 'U') { speed += 1.45; } else { speed += 1; }
          rIndex = [speed, 'rightdb'];
        } else if (lWrist === -1 && prevMove[0] !== 'U') {
          speed += overwork(lRing, 'dflick');
          speed += overwork(lMiddle, 'home');
          speed += ringMult * pushMult;
          lRing = [speed, 'home'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'B2':
        if (rWrist === 1 && (lWrist !== 1 || (Math.max(overwork(rIndex, 'home'), overwork(rMiddle, 'home'), overwork(rRing, 'u2grip')) <= Math.max(overwork(lIndex, 'home'), overwork(lMiddle, 'home'), overwork(lRing, 'u2grip'))))) {
          speed += overwork(rIndex, 'home');
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'u2grip');
          speed += double;
          rIndex = [speed, 'uflick'];
          rMiddle = [speed, 'uflick'];
        } else if (lWrist === 1) {
          speed += overwork(lIndex, 'home');
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'u2grip');
          speed += double;
          lIndex = [speed, 'uflick'];
          lMiddle = [speed, 'uflick'];
        } else if (lWrist === -1 && (rWrist !== -1 || (Math.max(overwork(rMiddle, 'home'), overwork(rRing, 'home')) > Math.max(overwork(lMiddle, 'home'), overwork(lRing, 'home'))))) {
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'home');
          if (prevMove[0] === 'U') { speed += moveblock * 0.5 + double * ringMult; } else { speed += double * ringMult; }
          lRing = [speed, 'dflick'];
        } else if (rWrist === -1) {
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'home');
          if (prevMove[0] === 'U') { speed += moveblock * 0.5 + double * ringMult; } else { speed += double * ringMult; }
          rRing = [speed, 'dflick'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'S':
        if (rWrist === 0 && (lWrist !== 0 || overwork(rIndex, 'top', 1.25 * overWorkMult) <= (moveblock * 0.5 + pushMult-1) * sesliceMult)) {
          speed += overwork(rIndex, 'top', 1.25 * overWorkMult);
          speed += sesliceMult;
          rIndex = [speed, 'sflick'];
        } else if (lWrist === 0 && rWrist === -1) {
          speed += overwork(rIndex, 'home', 1.25 * overWorkMult);
          speed += overwork(rThumb, 'top', 1.25 * overWorkMult);
          speed += overwork(rMiddle, 'home', 1.25 * overWorkMult);
          speed += sesliceMult;
          rThumb = [speed, 'top'];
          rMiddle = [speed, 'eflick'];
        } else if (lWrist === 0 && (rWrist === 0 || (rWrist === 1 && (prevMove === 'R' || prevMove === 'L')))) {
          speed += overwork(lIndex, 'uflick', 1.25 * overWorkMult);
          if (prevMove[0] === 'U') { speed += moveblock * 0.5 + pushMult * sesliceMult; } else { speed += pushMult * sesliceMult; }
          lIndex = [speed, 'top'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "S'":
        if (lWrist === 0 && (rWrist !== 0 || overwork(lIndex, 'top', 1.25 * overWorkMult) <= (moveblock * 0.5 + pushMult-1) * sesliceMult)) {
          speed += overwork(lIndex, 'top', 1.25 * overWorkMult);
          speed += sesliceMult;
          lIndex = [speed, 'sflick'];
        } else if (rWrist === 0 && lWrist === -1) {
          speed += overwork(lIndex, 'home', 1.25 * overWorkMult);
          speed += overwork(lThumb, 'bottom', 1.25 * overWorkMult);
          speed += overwork(lMiddle, 'home', 1.25 * overWorkMult);
          speed += sesliceMult;
          lThumb = [speed, 'top'];
          lMiddle = [speed, 'eflick'];
        } else if (rWrist === 0 && (lWrist === 0 || (lWrist === 1 && (prevMove === 'R' || prevMove === 'L')))) {
          speed += overwork(rIndex, 'uflick', 1.25 * overWorkMult);
          if (prevMove[0] === 'U') { speed += moveblock * 0.5 + pushMult * sesliceMult; } else { speed += pushMult * sesliceMult; }
          rIndex = [speed, 'top'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'S2':
        if ((rWrist === -1 || rWrist === 1) && lWrist === 0) {
          speed += overwork(rThumb, 'home');
          speed += overwork(rIndex, 'home');
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'u2grip');
          speed += sesliceMult * double;
          rMiddle = [speed, 'e'];
          rIndex = [speed, 'e'];
        } else if ((lWrist === -1 || lWrist === 1) && rWrist === 0) {
          speed += overwork(lThumb, 'home');
          speed += overwork(lIndex, 'home');
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'u2grip');
          speed += sesliceMult * double;
          rMiddle = [speed, 'e'];
          rIndex = [speed, 'e'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'E':
        if ((rWrist === 1 || rWrist === -1) && lWrist === 0) {
          speed += overwork(lIndex, 'home');
          speed += sesliceMult;
          lIndex = [speed, 'e'];
        } else if ((lWrist === 1 || lWrist === -1) && rWrist === 0 && prevMove[0] !== 'B') {
          speed += overwork(rIndex, 'e');
          speed += sesliceMult * pushMult;
          rIndex = [speed, 'home'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "E'":
        if ((lWrist === 1 || lWrist === -1) && rWrist === 0) {
          speed += overwork(rIndex, 'home');
          speed += sesliceMult;
          rIndex = [speed, 'e'];
        } else if ((rWrist === 1 || rWrist === -1) && lWrist === 0 && prevMove[0] !== 'B') {
          speed += overwork(lIndex, 'e');
          speed += sesliceMult * pushMult;
          lIndex = [speed, 'home'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'E2':
        if ((lWrist === 1 || lWrist === -1) && rWrist === 0) {
          speed += overwork(rIndex, 'home');
          speed += overwork(rMiddle, 'home');
          speed += overwork(rRing, 'u2grip');
          speed += sesliceMult * double;
          rIndex = [speed, 'e'];
          rMiddle = [speed, 'e'];
        } else if ((rWrist === 1 || rWrist === -1) && lWrist === 0) {
          speed += overwork(lIndex, 'home');
          speed += overwork(lMiddle, 'home');
          speed += overwork(lRing, 'u2grip');
          speed += sesliceMult * double;
          lIndex = [speed, 'e'];
          lMiddle = [speed, 'e'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case "M'":
        if (lWrist === 0) {
          speed += overwork(lThumb, 'home');
          speed += overwork(lIndex, 'm');
          speed += overwork(lMiddle, 'm');
          speed += overwork(lRing, 'm');
          if (prevMove[0] === 'B') { speed += 1.8; } else { speed += 1; }
          lThumb = [speed, 'home'];
          lIndex = [speed, 'm'];
          lMiddle = [speed, 'mflick'];
          lRing = [speed, 'm'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'M':
        if (lWrist === 0 && prevMove[0] !== 'B') {
          speed += overwork(lThumb, 'home');
          speed += overwork(lIndex, 'm');
          speed += overwork(lMiddle, 'mflick', 1.25 * overWorkMult);
          speed += overwork(lRing, 'm');
          speed += pushMult;
          lThumb = [speed, 'home'];
          lIndex = [speed, 'm'];
          lMiddle = [speed, 'm'];
          lRing = [speed, 'm'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'M2':
        if (lWrist === 0) {
          speed += overwork(lThumb, 'home');
          speed += overwork(lIndex, 'm');
          speed += overwork(lMiddle, 'm');
          speed += overwork(lRing, 'm');
          if (prevMove[0] === 'B') { speed += moveblock + double; } else { speed += double; }
          lThumb = [speed, 'home'];
          lIndex = [speed, 'm'];
          lMiddle = [speed, 'mflick'];
          lRing = [speed, 'm'];
        } else {
          return stuck(j, lWrist, rWrist);
        }
        break;
      case 'X':
        lWrist += 1;
        rWrist += 1;
        if (lWrist > 1 || rWrist > 1) {
          return stuck(j + 1, lWrist, rWrist);
}
        break;
      case "X'":
        lWrist -= 1;
        rWrist -= 1;
        if (lWrist < -1 || rWrist < -1) {
          return stuck(j + 1, lWrist, rWrist);
}
        break;
      case 'X2':
        if (lWrist >= 1 && rWrist >= 1) {
          lWrist -= 2;
          rWrist -= 2;
        } else if (lWrist <= -1 && rWrist <= -1) {
          lWrist += 2;
          rWrist += 2;
        } else if (lWrist + rWrist > 0) {
          return stuck(j, lWrist - 2, rWrist - 2);
        } else {
          return stuck(j, lWrist + 2, rWrist + 2);
        }
        break;
      case 'Y': case "Y'": case 'Z': case "Z'":
        speed += rotation;
        return stuck(j + 1, 0, 0);
      case 'Y2': case 'Z2':
        speed += rotation * double;
        return stuck(j + 1, 0, 0);
      default:
        throw new Error(`Unknown move: ${move}`);
    }
    if (firstMoveSpeed !== null) {
      speed = Math.max(firstMoveSpeed, speed) + 0.5;
      prevSpeed = null;
      firstMoveSpeed = null;
    }
    if ((move[0] === 'R' || move[0] === 'l') && grip === -1) {
      grip = 1;
      speed += 0.65;
    } else if ((move[0] === 'r' || move[0] === 'L') && grip === 1) {
      grip = -1;
      speed += 0.65;
    }
    if ((move[0] === 'd') && udgrip === -1) {
      udgrip = 1;
      speed += 2.25;
    } else if ((move[0] === 'U' || move[0] === 'u') && udgrip === 1) {
      udgrip = -1;
      speed += 2.25;
    }
    if (j >= 2) {
      if ((normalMove === 'R' && move === moves[j - 2] && moves[j - 1].toUpperCase() === "U'") || (normalMove === "R'" && move === moves[j - 2] && moves[j - 1].toUpperCase() === 'U')) {
        speed -= 0.5;
      } else if ((normalMove === 'R' && move === moves[j - 2] && moves[j - 1].toUpperCase() === "D'" && rWrist === 1) || (normalMove === "R'" && move === moves[j - 2] && moves[j - 1].toUpperCase() === 'D')) {
        speed -= 0.3;
      }
    }
    if (normalMove === 'U' && (lWrist === -1 || rWrist === -1)) {
      speed += destabilize;
    }
    if (normalMove === 'B' && (lWrist === 0 || rWrist === 0)) {
      speed += destabilize;
    }
    if (normalMove === 'D' && (lWrist === 1 || rWrist === 1)) {
      speed += destabilize;
    }
    if (normalMove === 'S' && (lWrist === 1 || rWrist === 1 || lWrist === -1 || rWrist === -1)) {
      speed += destabilize;
    }
    if (normalMove === 'E' && (lWrist === 0 || rWrist === 0)) {
      speed += destabilize;
    }
  }
  return { at: DONE, speed, left: lWrist, right: rWrist, leftBusy: 0, rightBusy: 0 }
}

const NO_MOVE = ' ';
const isRotation = (letter: string) => 'XxYyZz'.includes(letter);

/** The best of these ways to pick the cube up, with as few regrips as it takes. */
export function algSpeed(all: readonly Move[], starts: readonly Start[]): Speed {
  let moves = all;
  let attempts = starts.map(({ grips, cost }) => attempt(moves, grips[0], grips[1], cost));
  let start: Grips | null = null;
  for (let regrips = 0; ; regrips++) {
    let best = attempts[0];
    for (const other of attempts.slice(1)) {
      if (other.at === DONE ? best.at !== DONE || best.speed > other.speed : best.at !== DONE && (other.at > best.at || (other.at === best.at && other.speed < best.speed))) best = other;
    }
    start ??= starts[attempts.indexOf(best)].grips;
    if (best.at === DONE) return { speed: best.speed, regrips, start, end: [best.left, best.right] };

    const { at, speed, left, right, leftBusy, rightBusy } = best;
    const letters = [at >= 1 ? moves[at - 1][0] : NO_MOVE, at >= 2 ? moves[at - 2][0] : NO_MOVE];
    const usedRight = letters.some((l) => l === 'R' || l === 'r') ? 1 : 0;
    const usedLeft = letters.some((l) => l === 'L' || l === 'l') ? 1 : 0;
    const isBoth = Math.abs(left) > 1 && Math.abs(right) > 1;
    moves = moves.slice(at);
    attempts = [];
    for (let l = -1; l < 2; l++) for (let r = -1; r < 2; r++) {
      if (isRotation(letters[0])) attempts.push(attempt(moves, l, r, speed));
      // The hand that lets go needs some time since its last turn.
      else if (left === l || isBoth) attempts.push(attempt(moves, l, r, speed + Math.max(Math.max(0, 2 - (speed - rightBusy)), usedRight, usedLeft * 2) + addRegrip));
      else if (right === r) attempts.push(attempt(moves, l, r, speed + Math.max(Math.max(0, 2 - (speed - leftBusy)), usedLeft, usedRight * 2) + addRegrip));
    }
  }
}
