import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Smoothly move a towards b. Same feel at any frame rate. Higher speed = faster. */
export const damp = (a, b, speed, dt) => lerp(b, a, Math.exp(-speed * dt));
export const dampAngle = (a, b, speed, dt) => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * (1 - Math.exp(-speed * dt));
};
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = list => list[Math.floor(Math.random() * list.length)];
export const vec = (x = 0, y = 0, z = 0) => (Array.isArray(x) ? new THREE.Vector3(...x) : x && x.isVector3 ? x.clone() : new THREE.Vector3(x, y, z));

/** Repeatable random numbers: the same seed always gives the same list. */
export function seeded(seed = 1) {
  let s = (Math.floor(seed * 7919) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 974634777);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth 2D noise, 0..1. With wrap set, it tiles every `wrap` units. */
export function noise2(x, y, seed = 1, wrap = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const m = n => (wrap ? ((n % wrap) + wrap) % wrap : n);
  const a = hash(m(xi), m(yi), seed), b = hash(m(xi + 1), m(yi), seed), c = hash(m(xi), m(yi + 1), seed), d = hash(m(xi + 1), m(yi + 1), seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y, seed = 1, octaves = 5, wrap = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < octaves; i++) { s += a * noise2(x, y, seed + i, wrap); n += a; a *= 0.5; x *= 2; y *= 2; wrap *= 2; }
  return s / n;
}

export const isPlain = v => v && typeof v === 'object' && !Array.isArray(v);
/** Deep merge used for prefab + changes on one copy of it. null removes a key. */
export function overlay(base, top) {
  if (top === undefined) return structuredClone(base);
  if (!isPlain(base) || !isPlain(top)) return structuredClone(top);
  const out = structuredClone(base);
  for (const k in top) { if (top[k] === null) delete out[k]; else out[k] = overlay(base[k], top[k]); }
  return out;
}
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
