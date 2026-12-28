// What the graphics card runs. Everything is worked out for each pixel: which side of the piece it is, the studio lights that
// mirror in it, and how much light the pieces around it take away. All styles share this code. For Glossy its numbers are built in, so
// it's as fast as it can be, and it's there right away. The others share a second program, which gets the numbers when it draws.

import type { Material, Style } from '../styles.ts';
import { SPACING } from './shape.ts';

const number = (n: number) => n.toFixed(5);
/** In the order of `Style['pattern']`. */
export const PATTERNS: Record<Style['pattern'], number> = { none: 0, carbon: 1, wood: 2 };

export const VERTEX = `#version 300 es
layout(location = 0) in vec3 point;
layout(location = 1) in vec3 normal;
// One for each piece: where it is, and the colors of its sides along x, y and z. The last number is 1 for a side with a color.
layout(location = 2) in vec3 cell;
layout(location = 3) in vec4 colorX;
layout(location = 4) in vec4 colorY;
layout(location = 5) in vec4 colorZ;
// The filling of a layer is a flat black box.
layout(location = 6) in vec4 filling;

uniform highp mat3 turned;
// Which of the three layers turn, and along which axis they lie. Both are 1 or 0.
uniform highp vec3 moving;
uniform highp vec3 along;
uniform mat4 screen;

centroid out vec3 pieceNormal;
centroid out vec3 inCube;
centroid out vec3 cubeNormal;
/** The same place on the piece itself, for stickers and patterns. */
centroid out vec3 onPiece;
flat out vec3 sides;
flat out vec3 piece;
flat out vec4 cx;
flat out vec4 cy;
flat out vec4 cz;
flat out float isFilling;
flat out float isTurning;

void main() {
  onPiece = filling.w > 0.5 ? sign(point) * filling.xyz : point;
  vec3 at = cell * ${number(SPACING)} + onPiece;
  float layer = dot(cell, along);
  bool turns = dot(moving, vec3(layer < -0.5, abs(layer) < 0.5, layer > 0.5)) > 0.5;
  mat3 how = turns ? turned : mat3(1.0);
  pieceNormal = normal;
  inCube = how * at;
  cubeNormal = how * normal;
  sides = sign(cell);
  cx = colorX; cy = colorY; cz = colorZ;
  isFilling = filling.w;
  isTurning = float(turns);
  piece = cell;
  gl_Position = screen * vec4(inCube, 1.0);
}`;

/** The numbers of a style, by the names they have in the program. */
export const numbersOf = (s: Style) => ({
  floats: { HALF: s.half, RADIUS: s.radius, FLAT: s.half - s.radius, soft: s.soft, dark: s.dark, sheen: s.sheen, clear: s.clear, ring: s.ring, gain: s.gain, shines: Number(s.shines) },
  sticker: s.sticker ?? [0, 0, 0], colorMaterial: s.color, bodyMaterial: s.body, pattern: PATTERNS[s.pattern],
});

/** Written into the program for one style, or left open for all of them. */
function given(style: Style | null): string {
  const { floats, sticker, colorMaterial, bodyMaterial, pattern } = numbersOf(style ?? ({} as Style));
  if (!style) {
    return `uniform float ${Object.keys(floats).join(', ')};\nuniform vec3 sticker;\nuniform float colorMaterial[5];\nuniform float bodyMaterial[5];\nuniform int pattern;`;
  }
  const five = (m: Material) => `float[5](${m.map(number).join(', ')})`;
  return `${Object.entries(floats).map(([name, value]) => `const float ${name} = ${number(value)};`).join('\n')}
const vec3 sticker = vec3(${sticker.map(number).join(', ')});
const float colorMaterial[5] = ${five(colorMaterial)};
const float bodyMaterial[5] = ${five(bodyMaterial)};
const int pattern = ${pattern};`;
}

/** Without a style it gets the numbers when it draws. */
export const fragment = (style: Style | null) => `#version 300 es
precision highp float;

centroid in vec3 pieceNormal;
centroid in vec3 inCube;
centroid in vec3 cubeNormal;
centroid in vec3 onPiece;
flat in vec3 sides;
flat in vec3 piece;
flat in vec4 cx;
flat in vec4 cy;
flat in vec4 cz;
flat in float isFilling;
flat in float isTurning;

uniform highp mat3 turned;
uniform highp vec3 moving;
uniform highp vec3 along;
/** From the cube to the studio, where x is right, y is up and z is towards you. */
uniform mat3 studio;
uniform vec3 eye;
/** The color of the pieces themselves, and the light in the gaps. */
uniform vec3 body;
uniform vec3 glow;
${given(style)}

out vec4 color;

const float SPACING = ${number(SPACING)};
/** Around the edge, the color ends where it points this little to its own side. Then the dark inside begins. */
const float COLORED = 0.28;

/** The nearest layer of the ones that turn, or of the ones that stand still. */
float nearestLayer(float v, vec3 others) {
  vec3 away = abs(v - vec3(-SPACING, 0.0, SPACING)) + others * 9.0;
  return away.x < min(away.y, away.z) ? -1.0 : away.y < away.z ? 0.0 : 1.0;
}

float toPieces(vec3 p, vec3 others) {
  vec3 cell = clamp(round(p / SPACING), -1.0, 1.0);
  cell = mix(cell, vec3(nearestLayer(dot(p, along), others)), along);
  vec3 q = abs(p - cell * SPACING) - FLAT;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - RADIUS;
}

/** How far a point is from the nearest piece. */
float toCube(vec3 p) {
  if (moving == vec3(0.0)) return toPieces(p, moving);
  float turning = toPieces(p * turned, 1.0 - moving);
  // When the whole cube turns, nothing stands still.
  return moving == vec3(1.0) ? turning : min(turning, toPieces(p, moving));
}

/** How closed the space above a point is: 0 in the open, and up to about 0.5 deep in a gap. */
float closedness(vec3 p, vec3 n) {
  float closed = 0.0, weight = 1.0;
  for (int i = 1; i <= 5; i++) {
    float away = 0.045 * float(i);
    closed += (away - toCube(p + n * away)) * weight;
    weight *= 0.72;
  }
  return max(closed, 0.0);
}

/** How much of a light gets here. A small \`hardness\` makes a soft shadow. */
float reaches(vec3 p, vec3 towards, float hardness) {
  float light = 1.0, t = 0.035;
  for (int i = 0; i < 14; i++) {
    float away = toCube(p + towards * t);
    light = min(light, hardness * away / t);
    t += clamp(away, 0.03, 0.22);
    if (light < 0.01 || t > 2.6) break;
  }
  return clamp(light, 0.0, 1.0);
}

// The studio: a bright ceiling, a big lamp ahead and two small ones, up at the left and behind at the right. Their places and
// strengths were measured in design/cube-style/still.png.
const vec3 CEILING = vec3(0.0000, 0.8829, 0.4695);
const vec3 AHEAD = vec3(0.5250, -0.1357, 0.8402);
const vec3 LEFT = vec3(-0.8597, 0.3746, 0.3473);
const vec3 BEHIND = vec3(0.4898, 0.8572, -0.1592);
/** The one place in the room that is dark. */
const vec3 DARK = vec3(0.0000, 0.8480, 0.5299);

/** What a mirror would show in the direction \`r\`. \`lamps\` says how much of the lamps to show. A rough one smears them out: wider and weaker. */
vec3 mirrored(vec3 r, float lamps, float sharp) {
  float room = 0.62 - 0.55 * exp(4.0 * (dot(r, DARK) - 1.0));
  float ahead = 5.6 * exp(24.0 * sharp * (dot(r, AHEAD) - 1.0));
  float left = 23.0 * exp(50.0 * sharp * (dot(r, LEFT) - 1.0));
  float behind = 18.0 * exp(34.0 * sharp * (dot(r, BEHIND) - 1.0));
  return vec3(room + (ahead + left + behind) * lamps * sharp);
}

/** The side a pixel belongs to. Where two colors meet, it blends over one pixel. */
vec4 paint(vec3 n) {
  vec3 out_ = n * sides;
  vec3 has = vec3(cx.a, cy.a, cz.a);
  vec3 v = mix(vec3(-1.0), out_, has);
  float width = max(fwidth(out_.x) + fwidth(out_.y) + fwidth(out_.z), 0.0001) * 0.7;
  float best = max(v.x, max(v.y, v.z));
  vec3 share = smoothstep(vec3(best - width), vec3(best), v);
  share /= share.x + share.y + share.z;
  float colored = smoothstep(COLORED, COLORED + width + 0.02, best);
  return vec4(cx.rgb * share.x + cy.rgb * share.y + cz.rgb * share.z, colored);
}

vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toScreen(vec3 c) { return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float largest(vec3 v) { return max(v.x, max(v.y, v.z)); }

float hash(vec3 p) {
  p = fract(p * 0.3183 + vec3(0.71, 0.113, 0.419)) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
    mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
}
float grain(vec3 p) {
  float strength = 0.5, all = 0.0;
  for (int i = 0; i < 4; i++) { all += strength * noise(p); p = p * 2.03 + 3.1; strength *= 0.5; }
  return all / 0.9375;
}

/** The weave of carbon, in the sticker. Far away it's too fine to see, so there it's one even gray. */
vec3 carbon(vec3 color, vec2 at) {
  vec2 k = at / SPACING * 17.0;
  float width = max(fwidth(k.x), fwidth(k.y));
  float thread = step(mod(floor(k.x) + floor(k.y), 4.0), 1.5);
  return color * mix(mix(0.42, 1.0, thread), 0.71, smoothstep(0.45, 1.1, width));
}
/** The fibers of wood, other ones for every piece. */
vec3 wood(vec3 color, vec3 straight) {
  vec3 p = onPiece / SPACING;
  if (straight.x > 0.7) p = p.zyx;
  p = p * vec3(1.6, 15.0, 15.0) * 2.2 + piece * vec3(7.3, 3.7, 5.9);
  p += 0.6 * (noise(p * 0.9) - 0.5);
  return color * mix(0.58, 1.04, smoothstep(0.36, 0.62, grain(p)));
}

void main() {
  // Deep in the gaps it's black, or the light comes from there.
  if (isFilling > 0.5) {
    color = vec4(toScreen(clamp(shines > 0.5 ? glow * 1.25 : ${style ? 'vec3(0.0)' : 'toLinear(body) * (1.0 - dark) * 0.8'}, 0.0, 1.0)), 1.0);
    return;
  }
  vec3 onSide = normalize(pieceNormal);
  vec3 straight = abs(onSide);
  vec3 n = normalize(cubeNormal);
  vec4 side = paint(onSide);
  vec2 at = vec2(0.0);
  float rim = 0.0;
  if (sticker.x > 0.0) {
    // A sticker lies on the side that the pixel looks towards most.
    int axis = straight.x > straight.y && straight.x > straight.z ? 0 : straight.y > straight.z ? 1 : 2;
    int across = (axis + 1) % 3, along_ = (axis + 2) % 3;
    vec4 its = axis == 0 ? cx : axis == 1 ? cy : cz;
    at = vec2(onPiece[across], onPiece[along_]);
    vec2 q = abs(at) - (sticker.x - sticker.y);
    float away = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - sticker.y;
    float width = fwidth(away) * 0.75 + 0.0005;
    float on = its.a * step(0.5, onSide[axis] * sides[axis]) * smoothstep(width, -width, away);
    side = vec4(its.rgb, on);
    // It bulges, so it bends away towards its own edge.
    float near = smoothstep(-(0.03 + 0.09 * sticker.z), 0.0, away) * on;
    vec2 outwards = max(q, 0.0);
    outwards = length(outwards) > 0.0 ? normalize(outwards) : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    outwards *= sign(at);
    vec3 tilt = vec3(0.0);
    tilt[across] = outwards.x;
    tilt[along_] = outwards.y;
    onSide = normalize(onSide + tilt * near * near * (0.35 + 0.55 * sticker.z));
    n = normalize((isTurning > 0.5 ? turned : mat3(1.0)) * onSide);
    if (ring > 0.0) rim = smoothstep(-ring - width, -ring + width, away) * on;
  }
  vec3 toEye = normalize(eye - inCube);
  float facing = max(dot(n, toEye), 0.0);
  vec3 plastic = ${style ? 'toLinear(mix(body, side.rgb, side.a))' : 'mix(toLinear(body), toLinear(side.rgb), side.a)'};
  if (pattern == ${PATTERNS.carbon}) plastic = mix(plastic, carbon(plastic, at), side.a);
  if (pattern == ${PATTERNS.wood}) plastic = wood(plastic, straight);
  // mirror, lamps, sharpness, metal and edges
  float material[5];
  for (int i = 0; i < 5; i++) material[i] = ${style ? 'colorMaterial[i]' : 'mix(bodyMaterial[i], colorMaterial[i], side.a)'};

  float closed = closedness(inCube, n);
  float open = clamp(1.0 - 1.6 * closed * (1.0 - 0.6 * soft), 0.0, 1.0);
  // Hardly any light finds its way to the bottom of a gap.
  float deep = smoothstep(0.26, 0.42, closed);
  vec3 ns = studio * n;
  float shadow = mix(reaches(inCube + n * 0.012, CEILING * studio, 2.0), 1.0, 0.25 * soft);
  vec3 light = vec3(0.05 + 0.06 * soft)
    + vec3(0.62) * max(dot(ns, CEILING), 0.0) * mix(0.27, 1.0, shadow)
    + (vec3(0.94, 0.95, 1.0) * max(dot(ns, AHEAD), 0.0) + vec3(0.80, 0.82, 0.88) * max(dot(ns, LEFT), 0.0)) * open;
  if (sheen > 0.0) plastic = mix(plastic, plastic.brg * 0.55 + plastic * 0.45 + vec3(0.10, 0.10, 0.16), sheen * pow(1.0 - facing, 1.6));
  if (clear > 0.0) {
    // See-through plastic is paler at its edges, and shows a bit of light from behind.
    vec3 q = abs(onPiece) / HALF;
    float edge = max(min(q.x, q.y), min(max(q.x, q.y), q.z));
    plastic = mix(plastic, vec3(1.0), 0.16 * smoothstep(0.80, 1.0, edge) * side.a);
    plastic *= 1.0 + 0.08 * (1.0 - smoothstep(0.0, 0.8, length(onPiece.xy + onPiece.z * 0.4)));
  }

  vec3 r = reflect(-toEye, n);
  float seen = reaches(inCube + n * 0.03, r, 12.0);
  // A whole flat side that mirrors a lamp would turn white, and then nobody could tell its color. So the lamps shine on the
  // rounded edges, and a side seen from almost beside it mirrors less than a real one. At the very outline everything
  // mirrors, and without a limit that would be a rim of bright dots.
  float bent = smoothstep(0.9995, 0.97, largest(straight));
  if (sticker.x > 0.0) bent = max(bent * (1.0 - side.a), side.a * smoothstep(0.9995, 0.93, largest(abs(onSide))));
  float mirror = min(0.04 + 0.96 * pow(1.0 - facing, 5.0), mix(material[0], material[4], bent)) * min(1.0, material[0] * 25.0);
  vec3 room = mirrored(studio * r, mix(material[1], 1.0, bent), material[2]);
  vec3 all;
  if (material[3] > 0.0) {
    // A metal colors what it mirrors.
    room *= mix(0.1, 1.0, seen) * mix(0.75, 1.0, open);
    all = plastic * light * (1.0 - 0.84 * material[3]) + room * mirror * (1.0 - material[3])
      + room * plastic * material[3] * mix(0.45, 1.05, smoothstep(-0.7, 0.8, (studio * r).y));
  } else {
    all = plastic * light + room * mirror * mix(0.1, 1.0, seen) * mix(0.75, 1.0, open);
  }
  if (ring > 0.0) all = mix(mix(all, all * 0.22 + toLinear(side.rgb) * 0.10, side.a), toLinear(side.rgb) * 1.35 + 0.04, rim);
  if (gain < 1.0 && rim < 0.5) all *= gain;
  if (shines > 0.5) all += glow * smoothstep(0.12, 0.40, closed) * 0.85;
  else all *= 1.0 - dark * deep;
  color = vec4(toScreen(clamp(all, 0.0, 1.0)), 1.0);
}`;
