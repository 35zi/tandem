import * as THREE from 'three';
import { clamp, fbm, lerp, noise2 } from './util.js';

// Each recipe gives a height (0..1) and a shade per texel. Colour, normal and roughness maps come from that.
const N = 512;
const cell = (u, v, k, seed) => { // distance to nearest and second nearest point, tiles
  const x = u * k, y = v * k, xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9, id = 0;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const cx = ((xi + i) % k + k) % k, cy = ((yi + j) % k + k) % k;
    const px = xi + i + noise2(cx * 7.3 + 0.5, cy * 3.1 + 0.5, seed), py = yi + j + noise2(cx * 2.7 + 0.5, cy * 9.7 + 0.5, seed + 9);
    const d = Math.hypot(px - x, py - y);
    if (d < a) { b = a; a = d; id = cx * 31 + cy * 17; } else if (d < b) b = d;
  }
  return [a, b, id];
};
const T = (u, v, k, s, o = 5) => fbm(u * k, v * k, s, o, k);
const edge = (d, w) => clamp(d / w);

const RECIPES = {
  grid: { color: '#b9bcc2', rough: 0.85, bump: 1, f: (u, v) => { const g = k => Math.min(Math.abs(((u * k) % 1) - 0.5), Math.abs(((v * k) % 1) - 0.5)); const big = Math.min(u, 1 - u, v, 1 - v) < 0.008, small = 0.5 - Math.max(Math.abs((u * 4 % 1) - 0.5), Math.abs((v * 4 % 1) - 0.5)) < 0.012; return [0.5, big ? 0.55 : small ? 0.8 : 0.93]; } },
  checker: { color: '#d0d0d0', rough: 0.8, bump: 1, f: (u, v) => [0.5, (Math.floor(u * 2) + Math.floor(v * 2)) % 2 ? 0.95 : 0.62] },
  grass: { color: '#6a9c3f', rough: 0.95, bump: 5, f: (u, v) => { const blades = fbm(u * 128, v * 32, 3, 3, 32) * 0.5 + fbm(u * 32, v * 128, 8, 3, 32) * 0.5, patch = T(u, v, 4, 5); return [blades, 0.55 + blades * 0.5 + (patch - 0.5) * 0.5]; } },
  dirt: { color: '#80593c', rough: 0.95, bump: 6, f: (u, v) => { const h = T(u, v, 8, 2, 6), [d] = cell(u, v, 22, 4); const peb = clamp(1 - d * 2.6); return [h * 0.7 + peb * 0.5, 0.6 + h * 0.6 + peb * 0.16]; } },
  sand: { color: '#e2c88f', rough: 0.95, bump: 2.5, f: (u, v) => { const w = Math.sin((v * 14 + T(u, v, 4, 3) * 3) * 6.283) * 0.5 + 0.5, g = noise2(u * 256, v * 256, 7, 256); return [w * 0.6 + g * 0.18, 0.84 + w * 0.1 + g * 0.09]; } },
  rock: { color: '#8a8782', rough: 0.88, bump: 9, f: (u, v) => { const w = T(u, v, 6, 9) * 0.12, [a, b] = cell((u + w) % 1, (v + w) % 1, 5, 3), crack = edge(b - a, 0.14), h = T(u, v, 8, 1, 6); return [h * 0.65 + crack * 0.35, 0.5 + h * 0.55 + crack * 0.14]; } },
  bricks: { color: '#a9583f', rough: 0.9, bump: 7, f: (u, v) => { const row = Math.floor(v * 8), x = u * 4 + (row % 2) * 0.5, y = v * 8, fx = x % 1, fy = y % 1, e = Math.min(Math.min(fx, 1 - fx) * 2, Math.min(fy, 1 - fy)), m = edge(e - 0.05, 0.07), id = noise2(Math.floor(x) % 4 * 5.7 + 0.5, row * 3.3 + 0.5, 6), n = T(u, v, 32, 4, 4); return [m * 0.75 + n * 0.25, m > 0.3 ? 0.68 + id * 0.34 + n * 0.16 : 1.12 + n * 0.1, m > 0.3 ? null : '#b5aca0']; } },
  tiles: { color: '#d9d6cf', rough: 0.35, bump: 5, f: (u, v) => { const fx = u * 4 % 1, fy = v * 4 % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy), m = edge(e - 0.012, 0.02), id = noise2(Math.floor(u * 4) * 3.7 + 0.5, Math.floor(v * 4) * 5.1 + 0.5, 2); return [m, m > 0.3 ? 0.88 + id * 0.12 + T(u, v, 8, 3) * 0.06 : 0.5]; } },
  planks: { color: '#a87445', rough: 0.75, bump: 4, f: (u, v) => { const i = Math.floor(u * 5), fx = u * 5 % 1, off = noise2(i * 7.7 + 0.5, 1.5, 3), e = Math.min(fx, 1 - fx), end = Math.abs(((v + off) % 1) - 0.5), m = Math.min(edge(e - 0.012, 0.03), edge(end - 0.004, 0.006)), g = fbm(u * 64, v * 4 + i * 11, 5, 4, 0) , ring = Math.sin((g * 9 + fx * 3) * 5) * 0.5 + 0.5; return [m * 0.8 + ring * 0.12, (0.62 + off * 0.28 + ring * 0.13 + g * 0.16) * (0.35 + 0.65 * m)]; } },
  metal: { color: '#b9bec4', rough: 0.35, metal: 1, bump: 1.5, f: (u, v) => { const s = fbm(u * 4, v * 256, 3, 2, 0) , p = T(u, v, 6, 8); return [s, 0.84 + s * 0.12 + p * 0.1]; } },
  concrete: { color: '#b4b2ad', rough: 0.9, bump: 2.5, f: (u, v) => { const h = T(u, v, 6, 6, 6), [d] = cell(u, v, 14, 8), hole = d < 0.1 ? 0.4 : 0; return [h - hole, 0.78 + h * 0.34 - hole * 0.5]; } },
  snow: { color: '#f4f8fc', rough: 0.75, bump: 2.5, f: (u, v) => { const h = T(u, v, 5, 2, 6); return [h, 0.94 + h * 0.08]; } },
  lava: { color: '#ffffff', rough: 0.9, bump: 8, emissive: true, f: (u, v) => { const w = T(u, v, 5, 4) * 0.2, [a, b] = cell((u + w) % 1, (v + w * 0.7) % 1, 5, 5), k = edge(b - a, 0.22); return [k, 0.1 + k * 0.1 * T(u, v, 16, 3), null, Math.pow(1 - k, 2.2)]; } },
  ice: { color: '#bfe6f5', rough: 0.12, bump: 1.5, f: (u, v) => { const w = T(u, v, 5, 3) * 0.15, [a, b] = cell((u + w) % 1, (v + w) % 1, 4, 7), k = edge(b - a, 0.05); return [k, 0.82 + k * 0.12 + T(u, v, 5, 6) * 0.1]; } },
};

const cache = new Map();
let anisotropy = 8;
export const setAnisotropy = a => { anisotropy = Math.min(8, a); };

function maps(name) {
  if (cache.has(name)) return cache.get(name);
  const r = RECIPES[name], H = new Float32Array(N * N), col = new Uint8ClampedArray(N * N * 4), nor = new Uint8ClampedArray(N * N * 4), em = r.emissive && new Uint8ClampedArray(N * N * 4);
  const c = new THREE.Color();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, [h, s, other, glow] = r.f(x / N, y / N);
    H[i] = h; c.set('#ffffff'); if (other) c.set(other);
    const rel = other ? new THREE.Color(r.color) : null;
    col[i * 4] = 255 * s * (rel ? c.r / Math.max(0.05, rel.r) * 0.6 : 1); col[i * 4 + 1] = 255 * s * (rel ? c.g / Math.max(0.05, rel.g) * 0.35 : 1); col[i * 4 + 2] = 255 * s * (rel ? c.b / Math.max(0.05, rel.b) * 0.3 : 1); col[i * 4 + 3] = 255;
    if (em) { em[i * 4] = 255 * clamp(glow * 1.6); em[i * 4 + 1] = 255 * clamp(glow * 0.62); em[i * 4 + 2] = 255 * clamp(glow * glow * 0.25); em[i * 4 + 3] = 255; }
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, at = (a, b) => H[((y + b + N) % N) * N + ((x + a + N) % N)];
    const dx = (at(1, 0) - at(-1, 0)) * r.bump, dy = (at(0, 1) - at(0, -1)) * r.bump, l = 1 / Math.hypot(dx, dy, 1);
    nor[i * 4] = 127.5 - dx * l * 127.5; nor[i * 4 + 1] = 127.5 - dy * l * 127.5; nor[i * 4 + 2] = 127.5 + l * 127.5; nor[i * 4 + 3] = 255;
  }
  const tex = (d, srgb) => { const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const out = { recipe: r, map: tex(col, true), normalMap: tex(nor), emissiveMap: em ? tex(em, true) : null };
  cache.set(name, out); return out;
}

/** Makes a material from the settings of a mesh component. */
export function makeMaterial(d) {
  const color = new THREE.Color(d.color); if (!d.glow && d.material !== 'snow') color.multiplyScalar(0.88); const p = { color, roughness: 0.6, metalness: 0, flatShading: d.flat };
  if (RECIPES[d.material]) {
    const m = maps(d.material); p.map = m.map; p.normalMap = m.normalMap; p.roughness = m.recipe.rough; p.metalness = m.recipe.metal || 0;
    p.color = color.multiply(new THREE.Color(m.recipe.color));
    if (m.emissiveMap) { p.emissiveMap = m.emissiveMap; p.emissive = new THREE.Color(d.color); p.emissiveIntensity = d.glow || 3; }
  }
  if (d.roughness >= 0) p.roughness = d.roughness;
  if (d.metalness >= 0) p.metalness = d.metalness;
  if (d.glow > 0 && !p.emissiveMap) { p.emissive = new THREE.Color(d.color); p.emissiveIntensity = d.glow; }
  let opacity = d.opacity;
  if (d.material === 'glass') { p.roughness = d.roughness >= 0 ? d.roughness : 0.05; opacity = d.opacity < 1 ? d.opacity : 0.28; }
  if (opacity < 1) { p.transparent = true; p.opacity = opacity; p.depthWrite = opacity > 0.6; }
  return new THREE.MeshStandardMaterial(p);
}
