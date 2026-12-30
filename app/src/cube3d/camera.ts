import type { Vec } from '../cube/geometry.ts';

/** A rotation of the whole cube, for example from a smart cube's own sensor. Same axes as Vec. */
export interface Rotation { w: number; x: number; y: number; z: number }
/** Rows of a 3 x 3 rotation matrix. */
export type Matrix = readonly [Vec, Vec, Vec];

export const STRAIGHT: Matrix = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function toMatrix({ w, x, y, z }: Rotation): Matrix {
  const size = Math.hypot(w, x, y, z);
  if (!size) return STRAIGHT;
  [w, x, y, z] = [w / size, x / size, y / size, z / size];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}

export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const times = (m: Matrix, v: Vec): Vec => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
/** The opposite rotation. */
export const timesBack = (m: Matrix, v: Vec): Vec => add(add([m[0][0] * v[0], m[0][1] * v[0], m[0][2] * v[0]], m[1], v[1]), m[2], v[2]);

/** Where you look from. Angles are in degrees. */
export interface Angle {
  yaw: number; pitch: number; distance: number;
  /** How much bigger the cube is, from the same distance. Films use it. */
  size?: number;
}

/** The front and right sides equally, from above. */
export const DEFAULT_ANGLE: Angle = { yaw: 45, pitch: 35.264, distance: 13.86 };

export function dragged(angle: Angle, dx: number, dy: number): Angle {
  return { ...angle, yaw: angle.yaw - dx * 0.35, pitch: Math.max(-85, Math.min(85, angle.pitch + dy * 0.35)) };
}

export function zoomed(angle: Angle, steps: number): Angle {
  return { ...angle, distance: Math.max(6, Math.min(30, angle.distance + steps)) };
}

/** Fits the width at 45 degrees, but never grows so big that the cube touches the top. */
export const fittingZoom = (width: number, height: number) => Math.min(width / 2 / Math.tan(Math.PI / 8), height * 2.55);

/** The way you look, and how big things get. Every drawing of the cube uses these same numbers. */
export interface View { towards: Vec; right: Vec; up: Vec; distance: number; zoom: number }

export function viewOf({ yaw, pitch, distance, size = 1 }: Angle, width: number, height: number, zoom = fittingZoom(width, height) * size): View {
  const a = (yaw * Math.PI) / 180;
  const b = (pitch * Math.PI) / 180;
  return {
    towards: [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)],
    right: [Math.cos(a), 0, -Math.sin(a)],
    up: [-Math.sin(b) * Math.sin(a), Math.cos(b), -Math.sin(b) * Math.cos(a)],
    distance, zoom,
  };
}

export interface Camera {
  eye: Vec;
  /** From a point in space to a point on screen. */
  project: (v: Vec) => readonly [x: number, y: number];
}

/** `zoom` overrides how big the cube is. By default it follows the size of the picture. */
export function camera(angle: Angle, width: number, height: number, zoomed?: number): Camera {
  const { towards, right, up, distance, zoom } = viewOf(angle, width, height, zoomed);
  return {
    eye: [towards[0] * distance, towards[1] * distance, towards[2] * distance],
    project: (v) => {
      const scale = zoom / (distance - dot(v, towards));
      return [width / 2 + dot(v, right) * scale, height / 2 - dot(v, up) * scale];
    },
  };
}
