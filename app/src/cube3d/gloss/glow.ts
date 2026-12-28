// The glow around the pieces that are being solved: one line around their whole outline, and light that spreads from it past the cube.
// The part of a piece that's behind others shows through the cube as a nearly solid block.
//
// First only those pieces are drawn, as flat shapes on a picture of their own. That picture is blurred a little for the line and a lot
// for the light, and both only show outside of it. The look and its numbers come from design\cube-styles\live.js.

import type { Rgb } from '../painter.ts';
import { VERTEX } from './shaders.ts';

/** As many pieces as can glow at once. Old ones fade out while new ones fade in. */
export const MOST_LIT = 16;

/**
 * The visible part goes into red, and how strong it is into green. With `behind`, the whole blocks go into blue, a bit darker or brighter
 * for each of their sides, and their shape into alpha. A center only has the side with its sticker.
 */
const SHAPES = `#version 300 es
precision highp float;
centroid in vec3 pieceNormal;
flat in vec3 piece;
flat in float isFilling;
uniform vec4 lit[${MOST_LIT}];
uniform int count;
uniform bool behind;
out vec4 color;

void main() {
  color = vec4(0.0);
  if (isFilling < 0.5) for (int i = 0; i < count; i++) if (distance(lit[i].xyz, piece) < 0.1) {
    vec3 n = normalize(pieceNormal);
    bool isCenter = dot(piece, piece) < 1.5;
    if (behind && isCenter && dot(n, piece) < 0.93) discard;
    color = behind ? vec4(0.0, 0.0, lit[i].w * dot(n * n, vec3(0.50, 0.61, 0.72)), 1.0) : vec4(1.0, lit[i].w, 0.0, 0.0);
  }
  if (behind && color.b < 0.004) discard;
}`;

/** One triangle that covers the whole picture. */
const EVERYWHERE = `#version 300 es
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  at = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/** In one direction at a time. Red and alpha are for the lines, green and blue for the light: the shape, and the shape times its strength. */
const BLUR = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D from;
uniform vec2 way;
/** For the line and for the light. */
uniform vec2 sizes;
uniform bool isFirst;
out vec4 color;

void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int i = -6; i <= 6; i++) {
    float x = float(i) * 0.45, weight = exp(-0.5 * x * x);
    sum.ra += texture(from, at + way * x * sizes.x).ra * weight;
    all += weight;
  }
  sum.ra /= all;
  all = 0.0;
  for (int i = -18; i <= 18; i++) {
    float x = float(i) * 0.15, weight = exp(-0.5 * x * x);
    vec4 here = texture(from, at + way * x * sizes.y);
    sum.gb += (isFirst ? here.rg : here.gb) * weight;
    all += weight;
  }
  sum.gb /= all;
  color = sum;
}`;

const PUT = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D blurred;
uniform sampler2D shapes;
uniform vec3 glow;
/** From 0 to 1: how bright a pulsing glow is right now. A steady one is always at 1. */
uniform float pulse;
out vec4 color;

void main() {
  vec4 soft = texture(blurred, at);
  float strength = soft.g > 0.0005 ? clamp(soft.b / soft.g, 0.0, 1.0) : 0.0;
  float outside = 1.0 - smoothstep(0.42, 0.62, soft.r);
  float line = smoothstep(0.05, 0.24, soft.r) * outside;
  float light = clamp(pow(clamp(soft.g * 2.0, 0.0, 1.0), mix(1.9, 0.72, pulse)) * mix(0.30, 1.0, pulse), 0.0, 1.0) * outside;
  float alpha = max(line * mix(0.72, 1.0, pulse), light * 0.88) * strength;
  vec3 paint = mix(glow, vec3(1.0), line * mix(0.10, 0.45, pulse));

  // The covered part. How strong it is and where its edge is are kept apart, so it looks the same while it fades.
  vec2 pixel = 1.0 / vec2(textureSize(shapes, 0));
  float side = 0.0, seen = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 corner = vec2(i < 2 ? 1.0 : -1.0, i % 2 == 0 ? 1.0 : -1.0);
    side = max(side, texture(shapes, at + pixel * corner).b);
    seen += texture(shapes, at + pixel * 0.5 * corner).r * 0.25;
  }
  float rim = 1.0 - smoothstep(0.62, 0.94, soft.a);
  float block = smoothstep(0.40, 0.60, soft.a) * (1.0 - seen) * min(1.0, side * 2.0) * mix(0.86, 1.0, rim);
  if (block > alpha) {
    alpha = block;
    paint = mix(glow * mix(0.60, 1.0, smoothstep(0.45, 0.95, side)), mix(glow, vec3(1.0), 0.4), rim);
  }
  color = vec4(paint * alpha, alpha);
}`;

export type Lit = readonly [x: number, y: number, z: number, strength: number, /** How much of its hidden part shows. */ hidden: number];
type Uniforms = Record<string, WebGLUniformLocation | null>;

export interface GlowDrawing {
  size: readonly [wide: number, high: number];
  lit: readonly Lit[];
  color: Rgb;
  /** How bright a pulsing glow is right now, up to 1. */
  pulse: number;
  /** How many pixels a piece takes, roughly. */
  unit: number;
  /** The pieces with their corners, ready to be drawn. */
  corners: WebGLVertexArrayObject;
  draw: () => void;
  /** Tells a program where everything is, in the same way as for the cube itself. */
  place: (at: Uniforms) => void;
}

/** How far the light reaches past a piece, in the size of a piece. */
export const LIGHT_REACH = 0.7;
/** For the line, at least this many pixels, so it never gets jagged. */
const SMALLEST_LINE = 1.6;

/** Null when this graphics card can't do it. Then the cube is drawn without. */
export function glowPainter(gl: WebGL2RenderingContext): ((drawing: GlowDrawing) => void) | null {
  function program(vertex: string, fragment: string, names: string[]) {
    const made = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.warn('The glow could not be drawn:', gl.getProgramInfoLog(made), ...(gl.getAttachedShaders(made) ?? []).map((s) => gl.getShaderInfoLog(s)));
      return null;
    }
    return { program: made, at: Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(made, name)])) as Uniforms };
  }
  const shapes = program(VERTEX, SHAPES, ['turned', 'moving', 'along', 'screen', 'lit', 'count', 'behind']);
  const blur = program(EVERYWHERE, BLUR, ['from', 'way', 'sizes', 'isFirst']);
  const put = program(EVERYWHERE, PUT, ['blurred', 'shapes', 'glow', 'pulse']);
  if (!shapes || !blur || !put) return null;

  /** A picture that can be drawn on: the shapes, and two half as big for the blurring. */
  const pictures = [0, 1, 2].map(() => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return { texture, target: gl.createFramebuffer() };
  });
  const depth = gl.createRenderbuffer();
  const nothing = gl.createVertexArray();
  let size = [0, 0];
  function resize(wide: number, high: number): void {
    if (size[0] === wide && size[1] === high) return;
    size = [wide, high];
    pictures.forEach(({ texture, target }, i) => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, i ? Math.ceil(wide / 2) : wide, i ? Math.ceil(high / 2) : high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, pictures[0].target);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, wide, high);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  }

  return ({ size: [wide, high], lit, color, pulse, unit, corners, draw, place }) => {
    resize(wide, high);
    gl.bindVertexArray(corners);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pictures[0].target);
    gl.viewport(0, 0, wide, high);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shapes.program);
    place(shapes.at);
    gl.uniform1i(shapes.at.count, lit.length);
    // What can be seen of them, with all the other pieces in front.
    gl.uniform4fv(shapes.at.lit, lit.flatMap(([x, y, z, strength]) => [x, y, z, strength]));
    gl.uniform1i(shapes.at.behind, 0);
    draw();
    // Then the whole blocks, as if nothing were in front of them.
    gl.colorMask(false, false, true, true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.uniform4fv(shapes.at.lit, lit.flatMap(([x, y, z, strength, hidden]) => [x, y, z, strength * hidden]));
    gl.uniform1i(shapes.at.behind, 1);
    draw();
    gl.colorMask(true, true, true, true);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);

    gl.bindVertexArray(nothing);
    gl.useProgram(blur.program);
    gl.viewport(0, 0, Math.ceil(wide / 2), Math.ceil(high / 2));
    gl.uniform1i(blur.at.from, 0);
    gl.uniform2f(blur.at.sizes, Math.max(SMALLEST_LINE, unit * 0.026), unit * 0.235);
    for (const i of [0, 1]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, pictures[i + 1].target);
      gl.bindTexture(gl.TEXTURE_2D, pictures[i].texture);
      gl.uniform1i(blur.at.isFirst, i ? 0 : 1);
      gl.uniform2f(blur.at.way, i ? 0 : 1 / wide, i ? 1 / high : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wide, high);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(put.program);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, pictures[0].texture);
    gl.uniform1i(put.at.shapes, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pictures[2].texture);
    gl.uniform1i(put.at.blurred, 0);
    gl.uniform3fv(put.at.glow, color.map((v) => v / 255));
    gl.uniform1f(put.at.pulse, pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  };
}
