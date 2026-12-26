// One mountain: height field, jumps, and fast "how high is the snow here" lookups for the physics.
import { THREE, clamp, lerp, noise2, fbm, seeded } from 'tandem';
import { snowMaterial } from './snow.js';

const sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const ridge = (x, y, seed) => { let s = 0, a = 0.55, w = 1; for (let i = 0; i < 5; i++) { let n = 1 - Math.abs(noise2(x, y, seed + i) * 2 - 1); n *= n * w; w = clamp(n * 1.6); s += n * a; a *= 0.5; x *= 2.07; y *= 2.07; } return s; };
export class Terrain {
  constructor(map) {
    this.map = map; this.len = map.len; const rnd = seeded(map.seed); this.group = new THREE.Group(); this.kicks = map.feats.filter(f => f.t === 'kick'); this.rolls = map.feats.filter(f => f.t === 'roll'); this.before = 150; this.after = 240; this.dz = 1.25;
    const [A, La, B, Lb] = map.bend, p1 = rnd() * 6, p2 = rnd() * 6; this.cx = s => { const k = sm(20, 160, s); return (A * (Math.sin((s / La) * 6.283 + p1) - Math.sin(p1)) + B * Math.sin((s / Lb) * 6.283 + p2)) * k; };
    // height along the run, added up from the slope
    this.rows = Math.round((map.len + this.before + this.after) / this.dz); this.prof = new Float32Array(this.rows + 1); let y = 0; const slope = s => (s < 8 ? 0.02 : lerp(0.02, map.steep[0] + map.steep[1] * Math.sin(s / 47 + p1) * Math.sin(s / 113 + p2), sm(8, 34, s)) * (1 - sm(map.len - 10, map.len + 70, s) * 0.985)) + (s < -20 ? -0.25 * sm(-20, -80, s) : 0);
    const i0 = Math.round(this.before / this.dz); for (let i = i0; i <= this.rows; i++) { this.prof[i] = y; y -= slope(i * this.dz - this.before) * this.dz; } y = 0; for (let i = i0; i >= 0; i--) { this.prof[i] = y; y += slope(i * this.dz - this.before) * this.dz; } this.bottom = this.prof[this.rows];
    const w = map.width, off = []; for (let x = 0; x < w + 9; x += 0.85) off.push(x); let d = 0.95; while (off.at(-1) < 235) { d *= 1.115; off.push(off.at(-1) + d); } this.off = [...off.slice(1).reverse().map(v => -v), ...off]; this.cols = this.off.length; const C = this.cols, R = this.rows + 1; this.H = new Float32Array(C * R); this.cxs = new Float32Array(R); this.colOf = new Int16Array(2000); for (let i = 0, j = 0; i < 2000; i++) { const x = -250 + i * 0.25; while (j < C - 2 && this.off[j + 1] <= x) j++; this.colOf[i] = j; }
    for (let r = 0; r < R; r++) { const s = r * this.dz - this.before; this.cxs[r] = this.cx(s); for (let c = 0; c < C; c++) this.H[r * C + c] = this.prof[r] + this.cross(s, this.off[c], this.cxs[r]); }
  }
  cross(s, u, cx) {
    const m = this.map, a = Math.abs(u), w = m.width, x = cx + u; let h = 0; const end = sm(m.len - 40, m.len + 40, s), sd = u < 0 ? m.side[0] : m.side[1];
    if (m.pipe) { const k = sm(60, 130, s) * (1 - sm(m.len - 130, m.len - 50, s)), f = 3.2, r = m.pipe.r; const t = clamp((a - f) / (r - f)); h += k * m.pipe.h * (1 - Math.sqrt(1 - Math.min(0.985, t * t) )) * 1.12; if (a > r) h += k * sm(r, r + 5, a) * 1.1; }
    const out = Math.max(0, a - w), bank = sm(0, 9, out); h += bank * 1.2 + Math.max(0, sd) * (out ** 1.13) * 0.8 * (1 - end * 0.6) + (sd < 0 ? sd * Math.max(0, out - 14) ** 1.25 : 0);
    h += (fbm(x / 34, s / 34, m.seed, 3) - 0.5) * 9 * sm(2, 40, out) + (fbm(x / 95, s / 95, m.seed + 9, 3) - 0.5) * 46 * sm(20, 170, out); if (sd > 0.45) h += ridge(x / 170, s / 170, m.seed + 4) * 95 * sm(30, 190, out);
    h += (fbm(x / 13, s / 13, m.seed + 3, 2) - 0.5) * m.bump * 1.7 * sm(30, 80, s) * (1 - end); h += (noise2(x / 3.1, s / 3.1, m.seed + 5) - 0.5) * 0.35 * sm(0, 8, out);
    for (const r of this.rolls) { const t = (s - r.s) / r.L; if (t > -0.6 && t < 1.6) h += r.H * Math.exp(-(((t - 0.5) / 0.32) ** 2)) * (1 - sm(w + 4, w + 16, a)); }
    return h;
  }
  /** Height of a snow jump on top of the ground. */
  kickAt(s, u) { let h = 0; for (const k of this.kicks) { const t = (s - k.s) / k.L; if (t <= 0 || t > 1) continue; const e = k.W / 2 - Math.abs(u - k.u); if (e < -1.1) continue; h = Math.max(h, k.H * t ** 1.75 * sm(-1.1, 0.15, e)); } return h; }
  base(x, z) {
    const f = clamp((-z + this.before) / this.dz, 0, this.rows - 0.001), r = Math.floor(f), t = f - r, C = this.cols, at = r => { const u = x - this.cxs[r], j = this.colOf[clamp(Math.floor((u + 250) * 4), 0, 1999)]; let c = j; while (c < C - 2 && this.off[c + 1] < u) c++; const a = this.off[c], k = clamp((u - a) / (this.off[c + 1] - a)); return lerp(this.H[r * C + c], this.H[r * C + c + 1], k); }; return lerp(at(r), at(r + 1), t);
  }
  height(x, z) { const s = -z; return this.base(x, z) + this.kickAt(s, x - this.cx(s)); }
  normal(x, z, o = new THREE.Vector3(), e = 0.35) { const s = -z, u = x - this.cx(s), k = (a, b) => this.base(x + a, z + b) + this.kickAt(Math.min(s - b, this.lipOf(s, u)), u + a); return o.set(k(-e, 0) - k(e, 0), 2 * e, k(0, -e) - k(0, e)).normalize(); }
  lipOf(s, u) { for (const k of this.kicks) if (s >= k.s && s <= k.s + k.L && Math.abs(u - k.u) < k.W / 2 + 1) return k.s + k.L; return 1e9; }
  far(x, z) { // mountains around the run
    const s = clamp(-z, 0, this.len), dx = x - this.cx(s), dz = z + s, d = Math.hypot(dx, dz), low = this.map.side[dx < 0 ? 0 : 1] < 0, edge = this.prof[Math.round((s + this.before) / this.dz)] + this.cross(s, clamp(dx, -235, 235), this.cx(s)), m = this.bottom - 90 + ridge(x / 1500 + 3, z / 1500 + 7, this.map.seed + 20) * 1500 * (low ? 0.75 : 1) * sm(200, 2100, d) + 30 * fbm(x / 200, z / 200, 3, 3); return lerp(edge, m, sm(210, 900, d)) + (d > 260 ? 0 : -1.5);
  }
  build(lamps = []) {
    const C = this.cols, R = this.rows + 1, m = this.map, mat = (this.mat = snowMaterial({ ice: m.ice, rock: m.ice ? '#41525e' : '#4b484a', drift: m.air })), glow = (x, y, z) => { let g = 0; for (const l of lamps) { const dz = z - l.z; if (dz > 40 || dz < -40) continue; g += 1 / (1 + ((x - l.x) ** 2 + dz * dz + (y - l.y) ** 2 * 0.3) / 110) ** 1.7; } return 1.15 * (1 - Math.exp(-g * 1.5)); };
    const step = 128; for (let r0 = 0; r0 < R - 1; r0 += step) {
      const r1 = Math.min(R - 1, r0 + step), n = r1 - r0 + 1, P = new Float32Array(n * C * 3), N = new Float32Array(n * C * 3), F = new Float32Array(n * C * 4), I = new Uint32Array((n - 1) * (C - 1) * 6);
      for (let r = r0; r <= r1; r++) for (let c = 0; c < C; c++) { const i = (r - r0) * C + c, s = r * this.dz - this.before, u = this.off[c], x = this.cxs[r] + u, h = (a, b) => this.H[clamp(a, 0, R - 1) * C + clamp(b, 0, C - 1)], y = h(r, c); P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = -s; const ca = Math.max(0, c - 1), cb = Math.min(C - 1, c + 1), gx = (h(r, cb) - h(r, ca)) / (this.off[cb] - this.off[ca]), ra = Math.max(0, r - 1), rb = Math.min(R - 1, r + 1), gs = (h(rb, c) - h(ra, c)) / ((rb - ra) * this.dz) - (gx * (this.cxs[rb] - this.cxs[ra])) / ((rb - ra) * this.dz), l = Math.hypot(gx, 1, gs); N[i * 3] = -gx / l; N[i * 3 + 1] = 1 / l; N[i * 3 + 2] = gs / l; F[i * 4] = (m.powder ? 0 : 1) * (1 - sm(m.width - 2.5, m.width + 1.5, Math.abs(u) + (noise2(s / 9, u / 9, 3) - 0.5) * 3)); F[i * 4 + 1] = lamps.length ? glow(x, y, -s) : 0; F[i * 4 + 2] = m.pipe && Math.abs(u) < m.pipe.r + 5 && s > 40 && s < m.len ? 1 : 0; F[i * 4 + 3] = u; }
      let q = 0; for (let r = 0; r < n - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c; I[q++] = a; I[q++] = a + 1; I[q++] = a + C; I[q++] = a + 1; I[q++] = a + C + 1; I[q++] = a + C; }
      this.add(P, N, F, I, mat);
    }
    // jumps are drawn on their own, so the lip can be sharp
    for (const k of this.kicks) {
      const nu = 22, ns = 26, P = [], F = [], I = [], W = k.W / 2 + 1.1; for (let j = 0; j <= ns + 1; j++) for (let i = 0; i <= nu; i++) { const s = k.s + (Math.min(j, ns) / ns) * k.L * 0.9999, u = k.u - W + (i / nu) * 2 * W, x = this.cx(s) + u, b = this.base(x, -s), y = b + this.kickAt(s, u) * (j > ns ? 0 : 1) - (j > ns ? 0.3 : 0) + (j && i && i < nu ? 0.012 : -0.03); P.push(x, y, -s - (j > ns ? 0.12 : 0)); F.push(m.powder ? 0.35 : 1, lamps.length ? glow(x, y, -s) : 0, 1, u); }
      for (let j = 0; j <= ns; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } const g = this.add(new Float32Array(P), null, new Float32Array(F), new Uint32Array(I), mat); g.castShadow = true;
      // blue paint line that shows the lip
      const L = [], q = []; for (let i = 0; i <= 14; i++) for (const e of [0.28, 0.06]) { const s = k.s + k.L - e, u = k.u - k.W / 2 + 0.3 + (i / 14) * (k.W - 0.6), x = this.cx(s) + u; L.push(x, this.base(x, -s) + this.kickAt(s, u) + 0.03, -s); if (i < 14 && e > 0.1) { const a = i * 2; q.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); } } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); lg.setIndex(q); lg.computeVertexNormals(); this.group.add(new THREE.Mesh(lg, (this.paint ||= new THREE.MeshStandardMaterial({ color: m.night ? '#ff5aa0' : '#1d5fd6', roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }))));
    }
    // far mountains
    const K = 420, J = 84, P = [], F = [], I = [], L = this.len, per = 2 * L + 1; for (let j = 0; j <= J; j++) { const d = 231 * (7200 / 231) ** (j / J); for (let i = 0; i < K; i++) { const t = (i / K) * (4 + 4); let x, z; const a = t < 2 ? 0 : t; if (t < 3) { x = d; z = -lerp(0, L, t / 3); } else if (t < 4) { const g = ((t - 3) / 1) * Math.PI; x = Math.cos(g) * d; z = -L - Math.sin(g) * d; } else if (t < 7) { x = -d; z = -lerp(L, 0, (t - 4) / 3); } else { const g = (t - 7) * Math.PI; x = -Math.cos(g) * d; z = Math.sin(g) * d; } x += this.cx(clamp(-z, 0, L)); P.push(x, this.far(x, z), z); F.push(0, 0, 0, 0); if (j < J) { const p = j * K + i, q = j * K + ((i + 1) % K); I.push(p, p + K, q, q, p + K, q + K); } } }
    this.farMat = snowMaterial({ rock: m.night ? '#2a3040' : "#5e6068", drift: 0, far: true }); const f = this.add(new Float32Array(P), null, new Float32Array(F), new Uint32Array(I), this.farMat); f.receiveShadow = false; f.material.side = THREE.DoubleSide; return this.group;
  }
  add(P, N, F, I, mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('info', new THREE.BufferAttribute(F, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); if (N) g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); else g.computeVertexNormals(); const h = new THREE.Mesh(g, mat); h.receiveShadow = true; this.group.add(h); return h; }
  dispose() { this.group.traverse(o => { o.geometry?.dispose(); }); this.mat?.dispose(); this.farMat?.dispose(); this.paint?.dispose(); this.group.removeFromParent(); }
}
