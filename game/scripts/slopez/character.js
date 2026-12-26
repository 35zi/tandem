// The rider: a skeleton posed with IK, clothes that are really simulated (every point of the garment is a
// particle pushed by wind), loose strings and hair, and rigid gear.
import { THREE, loadModel, clamp, lerp } from 'tandem';
import { fabric, print, NOISE } from './fabric.js';
import { makeBoard, makeSki, makePole } from './gear.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), S = 0.1;
export const REST = { pelvis: V(0, 0.93, 0.01), spine: V(0, 1.08, 0.01), chest: V(0, 1.24, 0.01), neck: V(0, 1.5, 0.012), hip: V(0.095, 0.89, 0.006), knee: V(0.15, 0.505, -0.002), ankle: V(0.178, 0.135, 0.014), shoulder: V(0.185, 1.39, 0.012), elbow: V(0.335, 1.195, 0.012), wrist: V(0.5, 1.03, 0.006) };
const mir = (v, s) => V(v.x * s, v.y, v.z);
const THIGH = REST.hip.distanceTo(REST.knee), SHIN = REST.knee.distanceTo(REST.ankle), UARM = REST.shoulder.distanceTo(REST.elbow), FARM = REST.elbow.distanceTo(REST.wrist);
export const LEG = THIGH + SHIN;
// bones: 0 pelvis 1 spine 2 chest 3 head, then right (4 upper arm 5 forearm 6 thigh 7 shin) and left (8..11)
const BONES = 12;
const basis = (o, dir, pole) => { const y = dir.clone().normalize(), x = pole.clone().cross(y).normalize(), z = x.clone().cross(y); return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o); };
const restInv = []; { const add = (i, a, b, pole) => (restInv[i] = basis(a, b.clone().sub(a), pole).invert()); for (const [s, o] of [[1, 4], [-1, 8]]) { add(o, mir(REST.shoulder, s), mir(REST.elbow, s), V(0, 0, 1)); add(o + 1, mir(REST.elbow, s), mir(REST.wrist, s), V(0, 0, 1)); add(o + 2, mir(REST.hip, s), mir(REST.knee, s), V(0, 0, -1)); add(o + 3, mir(REST.knee, s), mir(REST.ankle, s), V(0, 0, -1)); } }

export const newPose = () => ({ pel: V(0, 0.93, 0), qP: new THREE.Quaternion(), qC: new THREE.Quaternion(), qH: new THREE.Quaternion(), foot: [mir(REST.ankle, 1), mir(REST.ankle, -1)], qF: [new THREE.Quaternion(), new THREE.Quaternion()], hand: [mir(REST.wrist, 1), mir(REST.wrist, -1)], gear: [V(), V()], qG: [new THREE.Quaternion(), new THREE.Quaternion()], pole: [V(0, -1, 0.3), V(0, -1, 0.3)] });
const LIST = p => [p.pel, p.qP, p.qC, p.qH, ...p.foot, ...p.qF, ...p.hand, ...p.gear, ...p.qG, ...p.pole];
export const packPose = p => { const o = []; for (const v of LIST(p)) { o.push(v.x, v.y, v.z); if (v.isQuaternion) o.push(v.w); } return o; };
export function unpackPose(p, a, b, t) { let i = 0; const q = new THREE.Quaternion(), r = new THREE.Quaternion(); for (const v of LIST(p)) if (v.isQuaternion) { q.set(a[i], a[i + 1], a[i + 2], a[i + 3]); r.set(b[i], b[i + 1], b[i + 2], b[i + 3]); v.copy(q).slerp(r, t); i += 4; } else { v.set(lerp(a[i], b[i], t), lerp(a[i + 1], b[i + 1], t), lerp(a[i + 2], b[i + 2], t)); i += 3; } return p; }

// ------------------------------------------------------------------ cloth
const seg = (p, a, b) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq()); return [p.distanceTo(a.clone().addScaledVector(ab, t)), t]; };
const SEG = [[REST.pelvis, V(0, 0.8, 0.01)], [V(0, 1.0, 0.01), REST.chest], [REST.chest, REST.neck], [REST.neck, V(0, 1.8, 0)]];
for (const s of [1, -1]) SEG.push([mir(REST.shoulder, s), mir(REST.elbow, s)], [mir(REST.elbow, s), mir(REST.wrist, s)], [mir(REST.hip, s), mir(REST.knee, s)], [mir(REST.knee, s), mir(REST.ankle, s).setY(0)]);
const RAD = [0.13, 0.12, 0.13, 0.08, 0.05, 0.042, 0.078, 0.058, 0.05, 0.042, 0.078, 0.058];
const wob = (x, y, z) => Math.sin(x * 1.7 + 1.3 * Math.sin(y * 1.3 + z)) * Math.sin(y * 2.1 + 1.1 * Math.sin(z * 1.9 + x)) ;

function weld(geo) {
  const p = geo.attributes.position, c = geo.attributes.color, ix = geo.index, map = new Map(), id = new Int32Array(p.count), P = [], C = [], N = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) * S, y = p.getY(i) * S, z = p.getZ(i) * S, k = `${Math.round(x * 2e4)},${Math.round(y * 2e4)},${Math.round(z * 2e4)}`; let j = map.get(k); if (j === undefined) { j = N.length; map.set(k, j); P.push(x, y, z); C.push(0, 0, 0); N.push(0); } if (c) { C[j * 3] += c.getX(i); C[j * 3 + 1] += c.getY(i); C[j * 3 + 2] += c.getZ(i); } else C[j * 3] += 1; N[j]++; id[i] = j; }
  const I = [], n = ix ? ix.count : p.count; for (let i = 0; i < n; i += 3) { const a = id[ix ? ix.getX(i) : i], b = id[ix ? ix.getX(i + 1) : i + 1], d = id[ix ? ix.getX(i + 2) : i + 2]; if (a !== b && b !== d && a !== d) I.push(a, b, d); }
  for (let j = 0; j < N.length; j++) { const m = Math.max(C[j * 3], C[j * 3 + 1], C[j * 3 + 2], 1e-6); for (let k = 0; k < 3; k++) C[j * 3 + k] /= m; }
  return { P: new Float32Array(P), C: new Float32Array(C), I: new Uint32Array(I) };
}
function normals(P, I, N) {
  N.fill(0); for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; }
  for (let i = 0; i < N.length; i += 3) { const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
}
const cache = new Map();
/** Everything that does not change between two riders wearing the same garment. */
function prepare(name, kind, geo) {
  if (cache.has(name)) return cache.get(name);
  const { P, C, I } = weld(geo), n = P.length / 3, legs = kind === 'legs', N = new Float32Array(P.length); normals(P, I, N);
  const B = new Uint8Array(n * 4), W = new Float32Array(n * 4), D = new Float32Array(n), cap = new Uint8Array(n), v = V(), use = legs ? [0, 6, 7, 10, 11] : kind === 'tee' ? [0, 1] : [0, 1, 2, 4, 5, 8, 9];
  for (let i = 0; i < n; i++) {
    v.fromArray(P, i * 3); const side = v.x >= 0 ? 1 : -1, w = [];
    for (const b of use) { if (legs && b > 0 && (b < 8) !== side > 0 && Math.abs(v.x) > 0.03) continue; if (!legs && b > 3 && (b < 8) !== side > 0) continue; const [d] = seg(v, SEG[b][0], SEG[b][1]); let k = 1 / Math.max(1e-3, d / (b < 4 ? 1.55 : 1)) ** 5; if (legs && b > 0 && (b < 8) !== side > 0) k *= 0.5 - Math.abs(v.x) / 0.06; if (legs && b === 0) k *= v.y > 0.86 ? 1.6 : clamp((v.y - 0.72) / 0.14); w.push([k, b]); }
    w.sort((a, b) => b[0] - a[0]); const s = w.slice(0, 4).reduce((t, x) => t + x[0], 0) || 1; w.slice(0, 4).forEach(([k, b], j) => { B[i * 4 + j] = b; W[i * 4 + j] = k / s; }); cap[i] = w[0]?.[1] ?? 0;
    const y = v.y, ax = Math.abs(v.x), trim = C[i * 3 + 2] > 0.8 && C[i * 3] < 0.6;
    if (legs) D[i] = 0.004 + 0.075 * clamp((0.88 - y) / 0.5) + 0.05 * clamp((0.4 - y) / 0.3);
    else if (kind === 'tee') D[i] = 0.01 + 0.2 * clamp((0.74 - y) / 0.22);
    else { const [, t] = seg(v, mir(REST.shoulder, side), mir(REST.wrist, side)), arm = cap[i] > 3; D[i] = arm ? 0.012 + 0.062 * clamp((t - 0.12) / 0.45) * (trim ? 0.3 : 1) : 0.006 + 0.13 * clamp((1.24 - y) / 0.5) ** 1.3; if (y > 1.28 && v.z > 0.09 && ax < 0.2) D[i] = 0.05; if (kind === 'puffer') D[i] *= 0.5; }
    // soft folds that are always there: cloth bunches up at elbows, knees and ankles
    const F = kind === 'puffer' ? 0.004 : legs ? 0.012 + 0.010 * clamp((0.45 - y) / 0.3) : 0.011, q = legs ? wob(v.x * 14 + v.z * 9, y * 26, v.z * 14) : wob(v.x * 17 + y * 6, y * 17 + ax * 14, v.z * 15), k = F * q * (trim ? 0.3 : 1) * clamp(D[i] * 40); for (let j = 0; j < 3; j++) P[i * 3 + j] += N[i * 3 + j] * k;
  }
  const seen = new Set(), E = [], L = []; for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) { const lo = Math.min(a, b), hi = Math.max(a, b), k = lo * 65536 + hi; if (seen.has(k)) continue; seen.add(k); const l = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); E.push(a, b); L.push(l * (kind === 'puffer' ? 1 : 1.05)); }
  const r = { P, C, I, B, W, D, cap, n, E: new Uint32Array(E), L: new Float32Array(L), kind }; cache.set(name, r); return r;
}

class Cloth {
  constructor(d, material) {
    this.d = d; this.x = Float32Array.from(d.P); this.v = new Float32Array(d.P.length); this.t = new Float32Array(d.P.length); this.old = new Float32Array(d.P.length); this.nrm = new Float32Array(d.P.length); this.first = true; this.time = Math.random() * 9;
    const g = (this.geo = new THREE.BufferGeometry()); this.pos = new THREE.BufferAttribute(this.x, 3).setUsage(THREE.DynamicDrawUsage); this.na = new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('normal', this.na); g.setAttribute('rest', new THREE.BufferAttribute(d.P, 3)); g.setAttribute('mask', new THREE.BufferAttribute(d.C, 3)); g.setIndex(new THREE.BufferAttribute(d.I, 1));
    this.mesh = new THREE.Mesh(g, material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }
  step(dt, M, caps, wind, acc, iters) {
    const { d, x, v, t, old, nrm } = this, { P, B, W, D, cap, n, E, L } = d; this.time += dt;
    for (let i = 0; i < n; i++) { // where the garment would be if it were stiff
      const i3 = i * 3, i4 = i * 4, px = P[i3], py = P[i3 + 1], pz = P[i3 + 2]; let X = 0, Y = 0, Z = 0;
      for (let k = 0; k < 4; k++) { const w = W[i4 + k]; if (w < 0.004) continue; const e = M[B[i4 + k]].elements; X += w * (e[0] * px + e[4] * py + e[8] * pz + e[12]); Y += w * (e[1] * px + e[5] * py + e[9] * pz + e[13]); Z += w * (e[2] * px + e[6] * py + e[10] * pz + e[14]); }
      t[i3] = X; t[i3 + 1] = Y; t[i3 + 2] = Z;
    }
    if (this.first) { x.set(t); v.fill(0); normals(x, d.I, nrm); this.first = false; }
    old.set(x); const sp = Math.hypot(wind.x, wind.y, wind.z), wx = wind.x / (sp || 1), wy = wind.y / (sp || 1), wz = wind.z / (sp || 1), press = Math.min(150, 0.8 * sp + 0.17 * sp * sp), T = this.time, fr = 9 + sp * 0.9, drag = Math.exp(-(2.2 + sp * 0.12) * dt);
    for (let i = 0; i < n; i++) { // air pushes on cloth that faces it, and ripples run along with the wind
      const m = D[i], i3 = i * 3; if (m < 0.008) continue; const a = nrm[i3], b = nrm[i3 + 1], c = nrm[i3 + 2], f = a * wx + b * wy + c * wz, along = x[i3] * wx + x[i3 + 1] * wy + x[i3 + 2] * wz, side = P[i3] * 23 + P[i3 + 1] * 17 + P[i3 + 2] * 13;
      const flap = Math.sin(along * 34 - T * fr * 2.1 + side * 0.35) * 0.6 + Math.sin(along * 61 - T * fr * 3.7 - side) * 0.4, lee = 0.5 - 0.5 * f, k = press * (f * (f > 0 ? 0.55 : 0.8) + flap * (0.16 + 0.42 * lee)), ax = acc.x + a * k + wx * press * 0.2, ay = acc.y + b * k + wy * press * 0.2, az = acc.z + c * k + wz * press * 0.2;
      v[i3] = (v[i3] + ax * dt) * drag; v[i3 + 1] = (v[i3 + 1] + ay * dt) * drag; v[i3 + 2] = (v[i3 + 2] + az * dt) * drag; x[i3] += v[i3] * dt; x[i3 + 1] += v[i3 + 1] * dt; x[i3 + 2] += v[i3 + 2] * dt;
    }
    for (let it = 0; it < iters; it++) {
      for (let e = 0, l = 0; l < L.length; e += 2, l++) { const a = E[e] * 3, b = E[e + 1] * 3, wa = D[E[e]] < 0.008 ? 0 : 1, wb = D[E[e + 1]] < 0.008 ? 0 : 1, w = wa + wb; if (!w) continue; const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], q = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, s = ((q - L[l]) / q / w) * (q > L[l] ? 0.9 : 0.35); if (wa) { x[a] += dx * s; x[a + 1] += dy * s; x[a + 2] += dz * s; } if (wb) { x[b] -= dx * s; x[b + 1] -= dy * s; x[b + 2] -= dz * s; } }
      for (let i = 0; i < n; i++) {
        const i3 = i * 3, m = D[i]; if (m < 0.008) { x[i3] = t[i3]; x[i3 + 1] = t[i3 + 1]; x[i3 + 2] = t[i3 + 2]; continue; }
        const pull = m > 0.05 ? 0.012 : 0.05; let dx = x[i3] - t[i3], dy = x[i3 + 1] - t[i3 + 1], dz = x[i3 + 2] - t[i3 + 2]; dx *= 1 - pull; dy *= 1 - pull; dz *= 1 - pull; const q = Math.sqrt(dx * dx + dy * dy + dz * dz), s = q > m ? m / q : 1; let X = t[i3] + dx * s, Y = t[i3 + 1] + dy * s, Z = t[i3 + 2] + dz * s;
        const lo = !(d.kind === 'legs') && P[i3 + 1] < 0.9 && cap[i] < 4 ? 2 : 1; for (let h = 0; h < lo; h++) { const c = caps[lo === 2 ? (h ? 10 : 6) : cap[i]], tt = clamp(((X - c[0]) * c[3] + (Y - c[1]) * c[4] + (Z - c[2]) * c[5]) / c[6]), ox = X - c[0] - c[3] * tt, oy = Y - c[1] - c[4] * tt, oz = Z - c[2] - c[5] * tt, r = c[7], rr = lo === 2 ? 0.137 : r, l2 = ox * ox + oy * oy + oz * oz; if (l2 < rr * rr && l2 > 1e-8) { const k = rr / Math.sqrt(l2) - 1; X += ox * k; Y += oy * k; Z += oz * k; } }
        x[i3] = X; x[i3 + 1] = Y; x[i3 + 2] = Z;
      }
    }
    const inv = 1 / dt; for (let i = 0; i < x.length; i++) v[i] = clamp((x[i] - old[i]) * inv, -14, 14);
    normals(x, d.I, nrm); this.pos.needsUpdate = this.na.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); }
}

/** Loose strings, scarf tails, braids: chains of points drawn as soft tubes or ribbons. */
class Ropes {
  constructor(list, material) {
    this.list = list.map(r => ({ ...r, n: r.n || 7, p: [], o: [] })); const seg = (this.seg = 7), P = [], I = [], Rr = [], Mk = []; let v = 0;
    for (const r of this.list) { for (let i = 0; i < r.n; i++) { r.p.push(V()); r.o.push(V()); for (let k = 0; k < seg; k++) { P.push(0, 0, 0); Rr.push(r.at.x + k * 0.01, r.at.y - (i / r.n) * r.len, r.at.z); Mk.push(1, 0, 0); if (i < r.n - 1) { const a = v + i * seg + k, b = v + i * seg + ((k + 1) % seg); I.push(a, a + seg, b, b, a + seg, b + seg); } } } v += r.n * seg; }
    this.geo = new THREE.BufferGeometry(); this.pos = new THREE.Float32BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('position', this.pos); this.geo.setAttribute('normal', new THREE.Float32BufferAttribute(P, 3)); this.geo.setAttribute('rest', new THREE.Float32BufferAttribute(Rr, 3)); this.geo.setAttribute('mask', new THREE.Float32BufferAttribute(Mk, 3)); this.geo.setIndex(I); this.mesh = new THREE.Mesh(this.geo, material); this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.first = true; this.time = 0;
  }
  step(dt, M, caps, wind, acc) {
    const a = this.pos.array, up = V(), side = V(), d = V(), q = V(); let o = 0; this.time += dt; const sp = wind.length();
    this.list.forEach((r, ri) => {
      const L = r.len / (r.n - 1), m = M[r.bone]; q.copy(r.at).applyMatrix4(m); if (this.first) r.p.forEach((p, i) => { p.copy(r.at).setY(r.at.y - i * L).applyMatrix4(m); r.o[i].copy(p); });
      r.p.forEach((p, i) => { if (!i) { p.copy(q); return; } d.copy(p).sub(r.o[i]).multiplyScalar(Math.exp(-2.5 * dt)); r.o[i].copy(p); const f = Math.min(130, sp * (r.air || 3)), w = Math.sin(this.time * (13 + sp) + i * 1.1 + ri * 2.3); p.add(d.clampLength(0, 0.12)); p.x += (acc.x + (wind.x / (sp || 1)) * f + w * f * 0.35 * (wind.z / (sp || 1))) * dt * dt; p.y += (acc.y + (wind.y / (sp || 1)) * f + Math.cos(this.time * (11 + sp) + i + ri) * f * 0.3) * dt * dt; p.z += (acc.z + (wind.z / (sp || 1)) * f - w * f * 0.35 * (wind.x / (sp || 1))) * dt * dt; });
      for (let it = 0; it < 5; it++) for (let i = 1; i < r.n; i++) { const p = r.p[i], b = r.p[i - 1]; d.copy(p).sub(b); const k = (d.length() - L) / (d.length() || 1); if (i > 1) { p.addScaledVector(d, -k * 0.5); b.addScaledVector(d, k * 0.5); } else p.addScaledVector(d, -k); for (const c of r.hit || [2]) { const e = caps[c]; d.set(p.x - e[0], p.y - e[1], p.z - e[2]); const t = clamp((d.x * e[3] + d.y * e[4] + d.z * e[5]) / e[6]); d.set(d.x - e[3] * t, d.y - e[4] * t, d.z - e[5] * t); const l = d.length(), R = r.keep || e[7] + 0.045; if (l < R) p.addScaledVector(d, R / (l || 1) - 1); } }
      side.setFromMatrixColumn(m, 0); for (let i = 0; i < r.n; i++) { d.copy(r.p[Math.min(r.n - 1, i + 1)]).sub(r.p[Math.max(0, i - 1)]).normalize(); up.copy(side).cross(d).normalize(); const s2 = d.clone().cross(up), tip = i / (r.n - 1), w = r.r * (r.tip === undefined ? 1 : lerp(1, r.tip, tip)) * (r.knots ? 1 + 0.25 * Math.sin(i * 2.6) : 1); for (let k = 0; k < this.seg; k++) { const an = (k / this.seg) * 6.2832, c = Math.cos(an) * w * (r.flat || 1), s = Math.sin(an) * w; a[o++] = r.p[i].x + s2.x * c + up.x * s; a[o++] = r.p[i].y + s2.y * c + up.y * s; a[o++] = r.p[i].z + s2.z * c + up.z * s; } }
    }); this.first = false; this.pos.needsUpdate = true; normals(a, this.geo.index.array, this.geo.attributes.normal.array); this.geo.attributes.normal.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ building a rider
const HOLO = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, tint: { value: new THREE.Color('#38d9ff') }, power: { value: 1 } },
  vertexShader: `varying vec3 vN, vV; varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec4 mv = viewMatrix * w; vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * normal); vV = normalize(-mv.xyz); vY = w.y; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float time, power; uniform vec3 tint; varying vec3 vN, vV; varying float vY; void main(){ float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.7); float l = .62 + .38 * sin(vY * 190. - time * 9.); float band = smoothstep(.96, 1., sin(vY * 2.2 - time * 2.6)); gl_FragColor = vec4(tint * (f * 1.5 + .10 + band * .5) * l * power, 1.); }` });
const KEYS = ['hoodie', 'anorak', 'puffer', 'pants', 'head', 'gloves', 'boot', 'skiboot', 'goggles', 'helmet', 'beanie', 'hood', 'hoodfox', 'viking', 'cosmo', 'binding'];
const models = {};
export async function loadCharacter(game) { await Promise.all(KEYS.map(async k => { models[k] = {}; const g = await loadModel(game.url(`assets/slopez/${k}.glb`)); g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) { const q = o.geometry.clone().applyMatrix4(o.matrixWorld); models[k][o.name.replace(/_\d+$/, '')] = q; } }); })); }
const rigidCache = new Map();
function rigidGeo(k, part) { const id = k + part; if (!rigidCache.has(id)) { const { P, C, I } = weld(models[k][part] || Object.values(models[k])[0]), N = new Float32Array(P.length); normals(P, I, N); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('rest', new THREE.BufferAttribute(P, 3)); g.setAttribute('mask', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); rigidCache.set(id, g); } return rigidCache.get(id); }
let teeGeo; const tee = () => { if (!teeGeo) { const R = 13, K = 46, P = [], I = []; for (let j = 0; j <= R; j++) for (let i = 0; i < K; i++) { const a = (i / K) * Math.PI * 2, y = lerp(0.8, 0.515, j / R), f = 1 + 0.06 * (j / R) * Math.sin(a * 9); P.push((Math.cos(a) * 0.212 * f) / S, y / S, (Math.sin(a) * 0.152 * f + 0.01) / S); if (j < R) { const p = j * K + i, q = j * K + ((i + 1) % K); I.push(p, q, p + K, q, q + K, p + K); } } teeGeo = new THREE.BufferGeometry(); teeGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); teeGeo.setIndex(I); } return teeGeo; };

const HEADS = { helmet: ['helmet'], beanie: ['beanie'], bear: ['hood'], fox: ['hoodfox'], viking: ['viking'], cosmo: ['cosmo'], none: [] };
const lensMat = (a, b) => { const m = new THREE.MeshPhysicalMaterial({ color: a, metalness: 0.85, roughness: 0.09, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.7 }); m.onBeforeCompile = s => { s.uniforms.cb = { value: new THREE.Color(b) }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 cb;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nfloat fr = 1. - abs(dot(normal, normalize(vViewPosition))); diffuseColor.rgb = mix(diffuseColor.rgb, cb, smoothstep(.0, .75, fr));'); }; m.customProgramCacheKey = () => 'lens'; return m; };

export class Character {
  /** skin: see skins.js. gear: 'board' or 'ski'. holo: draw it as a hologram. */
  constructor(skin, gear = 'board', { holo = false } = {}) { this.group = new THREE.Group(); this.holo = holo ? HOLO() : null; this.mats = Array.from({ length: BONES }, () => new THREE.Matrix4()); this.caps = Array.from({ length: BONES }, (_, i) => [0, 0, 0, 0, 1, 0, 1, RAD[i]]); this.pose = newPose(); this.last = V(); this.lastV = V(); this.acc = V(0, -9.8, 0); this.dress(skin, gear); }
  dress(skin, gear) {
    this.clear(); this.skin = skin; this.gear = gear; this.cloths = []; this.ropes = []; this.solid = []; const s = skin, H = this.holo, mat = o => H || fabric(o), add = m => (this.group.add(m), m);
    const cloth = (name, kind, geo, o) => { const c = new Cloth(prepare(name, kind, geo), mat(o)); this.cloths.push(c); add(c.mesh); };
    const rigid = (geo, m, bone, o = {}) => { const h = new THREE.Mesh(geo, H || m); h.castShadow = true; h.receiveShadow = true; h.matrixAutoUpdate = false; h.frustumCulled = false; this.solid.push({ h, bone, ...o }); add(h); return h; };
    const top = s.top, leg = s.pants, pr = s.print && print(s.print[0], s.print[1], s.print[2], s.print[3]);
    cloth(top.type, top.type === 'puffer' ? 'puffer' : 'top', models[top.type].Cloth, { ...top, kind: top.type === 'hoodie' ? 'soft' : 'shell', print: pr, printY: top.type === 'anorak' ? 1.012 : 1.1 });
    cloth('pants', 'legs', models.pants.Cloth, { ...leg, kind: leg.kind || 'shell', legs: true, print: pr }); if (s.tee) cloth('tee', 'tee', tee(), { c1: s.tee, c2: s.tee, c3: s.tee, side: THREE.DoubleSide });
    // head
    const skinTone = s.tone || '#e2a57c', face = fabric({ c1: skinTone, c2: new THREE.Color(skinTone).multiply(new THREE.Color('#d9847a')).getStyle(), c3: skinTone }); face.sheen = 0.25; face.roughness = 0.62;
    if (!H) { const old = face.onBeforeCompile, mk = s.mask; face.onBeforeCompile = sh => { old(sh); sh.fragmentShader = sh.fragmentShader.replace('diffuseColor.rgb = base; }', `base = mix(mc1, mc2, smoothstep(.2, .8, vMask.g)); base *= 1. + .06 * (f3(vRest * 60.) - .5); base = mix(base, base * vec3(1.12, .82, .78), smoothstep(.055, .02, length(vRest - vec3(sign(vRest.x) * .042, 1.635, -.07)))); gH = f3(vRest * 160.) * .25; ${mk ? `{ vec3 r = vRest; float cut = r.y + max(0., r.z) * .12 - .0; if (cut < 1.655) { vec3 a = vec3(${new THREE.Color(mk[0]).toArray().map(x => x.toFixed(3))}), b = vec3(${new THREE.Color(mk[1]).toArray().map(x => x.toFixed(3))}); float n = f3(r * 44.); base = mix(a, b, smoothstep(.52, .54, n)); gH = f3(r * vec3(40., 90., 40.)) * 4. + sin(r.y * 2100.) * .2; } }` : ''} diffuseColor.rgb = base; }`); }; face.customProgramCacheKey = () => 'face' + (mk || ''); }
    rigid(rigidGeo('head', 'Skin'), face, 3); const hat = s.head || 'beanie';
    if (s.hair && hat !== 'cosmo' && hat !== 'bear' && hat !== 'fox') rigid(rigidGeo('head', 'Hair'), fabric({ c1: s.hair, c2: s.hair, c3: s.hair, kind: 'knit' }), 3);
    for (const k of HEADS[hat]) { rigid(rigidGeo(k, 'Cloth'), fabric({ ...s.hat, kind: hat === 'helmet' || hat === 'cosmo' || hat === 'viking' ? 'hard' : hat === 'beanie' ? 'knit' : 'soft' }), 3); if (hat === 'beanie' && !s.nopom) rigid(rigidGeo(k, 'Pom'), fabric({ c1: s.hat.c3, c2: s.hat.c3, c3: s.hat.c3 }), 3); if (hat === 'viking') rigid(rigidGeo(k, 'Horns'), new THREE.MeshStandardMaterial({ color: s.horns || '#e8dcc0', roughness: 0.45 }), 3); if (hat === 'cosmo') rigid(rigidGeo(k, 'Lens'), lensMat(s.lens[0], s.lens[1]), 3); }
    if (hat !== 'cosmo') { rigid(rigidGeo('goggles', 'Frame'), fabric({ c1: s.frame || '#15161a', c2: s.strap || s.frame || '#15161a', c3: '#111', kind: 'shell' }), 3, { grow: 1.07 }); rigid(rigidGeo('goggles', 'Lens'), lensMat(s.lens[0], s.lens[1]), 3, { grow: 1.075 }); }
    // hands and feet
    const gl = fabric({ ...s.gloves, kind: 'shell' }), bt = gear === 'ski' ? 'skiboot' : 'boot', bm = fabric({ ...s.boots, kind: gear === 'ski' ? 'hard' : 'shell' }), sole = new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.8 });
    for (const sd of [1, -1]) { const o = sd > 0 ? 4 : 8; rigid(rigidGeo('gloves', 'Cloth'), gl, o + 1, { mir: sd < 0 }); rigid(rigidGeo(bt, 'Cloth'), bm, 'foot', { side: sd > 0 ? 0 : 1, mir: sd < 0 }); rigid(rigidGeo(bt, 'Sole'), sole, 'foot', { side: sd > 0 ? 0 : 1, mir: sd < 0 }); }
    // gear
    const g3 = add(new THREE.Group()); g3.matrixAutoUpdate = false; this.gearObj = [g3]; const paintAll = o => { if (H) o.traverse(m => { if (m.isMesh) m.material = H; }); return o; };
    if (gear === 'ski') { g3.add(paintAll(makeSki(s.board))); const b = add(new THREE.Group()); b.matrixAutoUpdate = false; b.add(paintAll(makeSki(s.board))); this.gearObj.push(b); this.poles = [0, 1].map(() => { const p = add(paintAll(makePole(s.board))); p.matrixAutoUpdate = false; return p; }); }
    else { this.poles = null; g3.add(paintAll(makeBoard(s.board, rigidGeo('binding', 'Cloth'), H || fabric({ c1: s.boots.c3, c2: s.boots.c1, c3: '#1a1b1f', kind: 'shell' })))); }
    // loose ends
    const R = (list, o) => { const r = new Ropes(list, mat(o)); this.ropes.push(r); add(r.mesh); };
    if (top.type !== 'puffer') R([1, -1].map(k => ({ at: V(0.05 * k, 1.455, -0.118), len: 0.2, r: 0.0052, n: 7, bone: 2, hit: [2, 1], keep: 0.158, air: 2.5 })), { c1: top.c3, c2: top.c3, c3: top.c3 });
    if (s.scarf) R([[-0.02, 0.42], [0.045, 0.34]].map(([x, len]) => ({ at: V(x, 1.5, 0.12), len, r: 0.036, flat: 1, tip: 1.25, n: 9, bone: 2, hit: [2, 1], keep: 0.19, air: 4.2 })).map(r => ({ ...r, thin: true })), { c1: s.scarf[0], c2: s.scarf[1], c3: s.scarf[1], pattern: 'stripes', p1: s.scarf[0], p2: s.scarf[1], p3: s.scarf[1], scale: 2 });
    if (s.braids) { const c = s.braids; const l = []; if (s.locks) for (let i = 0; i < 11; i++) { const a = lerp(-1.25, 1.25, i / 10); l.push({ at: V(Math.sin(a) * 0.082, 1.6, 0.03 + Math.cos(a) * 0.075), len: 0.2 + 0.05 * Math.sin(i * 5), r: 0.0105, n: 7, bone: 3, hit: [2], keep: 0.13, air: 1.7, knots: true, tip: 0.7 }); } else for (const k of [1, -1]) l.push({ at: V(0.078 * k, 1.585, -0.01), len: 0.3, r: 0.0165, n: 9, bone: 3, hit: [2], keep: 0.165, air: 1.8, knots: true, tip: 0.6 }); R(l, { c1: c, c2: c, c3: c, kind: 'knit' }); }
    for (const c of this.cloths) c.first = true;
  }
  clear() { for (const c of this.cloths || []) c.dispose(); for (const r of this.ropes || []) r.geo.dispose(); this.group.traverse(o => { if (o.isMesh && o.material !== this.holo) o.material.dispose?.(); }); this.group.clear(); }
  dispose() { this.clear(); this.holo?.dispose(); this.group.removeFromParent(); }
  /** Jumped somewhere else: do not let the clothes fly after. */
  snap() { this.fresh = true; for (const c of this.cloths) c.first = true; for (const r of this.ropes) r.first = true; }

  /** Pose the body and move the clothes. air = wind in the world, m/s. detail = cloth passes. */
  update(dt, air = V(), detail = 4) {
    const p = this.pose, g = this.group, M = this.mats, T = V(), q = new THREE.Quaternion(), O = V();
    // keep the feet on the board: bring the hips closer if a leg would be too long
    const hipW = s => mir(REST.hip, s).sub(REST.pelvis).applyQuaternion(p.qP).add(p.pel); for (let k = 0; k < 3; k++) for (const s of [1, -1]) { const h = hipW(s), d = p.foot[s > 0 ? 0 : 1].clone().sub(h), l = d.length(), m = LEG * 0.985; if (l > m) p.pel.addScaledVector(d, (l - m) / l); }
    O.copy(p.pel); g.position.copy(O);
    const rot = (i, quat, at, rest) => M[i].makeRotationFromQuaternion(quat).setPosition(at).multiply(new THREE.Matrix4().makeTranslation(-rest.x, -rest.y, -rest.z)); const zero = V();
    rot(0, p.qP, zero, REST.pelvis); const sp = T.copy(REST.spine).applyMatrix4(M[0]).clone(); q.copy(p.qP).slerp(p.qC, 0.5); rot(1, q, sp, REST.spine); const ch = REST.chest.clone().applyMatrix4(M[1]); rot(2, p.qC, ch, REST.chest); const nk = REST.neck.clone().applyMatrix4(M[2]); rot(3, p.qH, nk, REST.neck);
    const limb = (i, a, end, l1, l2, pole, rp) => { const d = end.clone().sub(a); let l = d.length(); const mx = (l1 + l2) * 0.998; if (l > mx) { d.multiplyScalar(mx / l); l = mx; } if (l < Math.abs(l1 - l2) + 0.02) { l = Math.abs(l1 - l2) + 0.02; d.setLength(l); } const dir = d.clone().normalize(), c = (l1 * l1 + l * l - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(1e-6, l1 * l1 - c * c)), pp = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (pp.lengthSq() < 1e-5) pp.set(0, 0, 1).addScaledVector(dir, -dir.z); pp.normalize(); const k = a.clone().addScaledVector(dir, c).addScaledVector(pp, h), e = a.clone().add(d); M[i].copy(basis(a, k.clone().sub(a), pp)).multiply(restInv[i]); M[i + 1].copy(basis(k, e.clone().sub(k), pp)).multiply(restInv[i + 1]); return e; };
    for (const s of [1, -1]) {
      const j = s > 0 ? 0 : 1, o = s > 0 ? 4 : 8, sh = mir(REST.shoulder, s).applyMatrix4(M[2]), back = V(s * 0.55, -0.55, 0.75).applyQuaternion(p.qC); (this.wrist ||= [])[j] = limb(o, sh, p.hand[j].clone().sub(O), UARM, FARM, back);
      const hp = mir(REST.hip, s).applyMatrix4(M[0]), kn = V(s * 0.18, 0.12, -1).applyQuaternion(p.qF[j]); limb(o + 2, hp, p.foot[j].clone().sub(O), THIGH, SHIN, kn);
    }
    // capsules the clothes slide on
    const cap = (i, a, b, m) => { const c = this.caps[i], x = a.clone().applyMatrix4(M[m]), y = b.clone().applyMatrix4(M[m]).sub(x); c[0] = x.x; c[1] = x.y; c[2] = x.z; c[3] = y.x; c[4] = y.y; c[5] = y.z; c[6] = y.lengthSq() || 1; }; for (let i = 0; i < BONES; i++) cap(i, SEG[i][0], SEG[i][1], i);
    for (const { h, bone, side, mir: mi, grow } of this.solid) { if (bone === 'foot') { h.matrix.makeRotationFromQuaternion(p.qF[side]).setPosition(T.copy(p.foot[side]).sub(O)).multiply(new THREE.Matrix4().makeTranslation(mi ? 0.125 : -0.125, -0.135, 0.0)); } else { h.matrix.copy(M[bone]); if (grow) { const c = V(0, 1.68, 0); h.matrix.multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)).multiply(new THREE.Matrix4().makeScale(grow, 1.05, grow)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); } } if (mi) h.matrix.multiply(new THREE.Matrix4().makeScale(-1, 1, 1)); }
    this.gearObj.forEach((o, i) => { o.matrix.compose(T.copy(p.gear[i]).sub(O), p.qG[i], V(1, 1, 1)); });
    if (this.poles) this.poles.forEach((o, i) => { const d = p.pole[i].clone().normalize(), w = this.wrist[i], palm = V((i ? -1 : 1) * 0.61, 0.9, -0.015).applyMatrix4(M[i ? 9 : 5]); o.matrix.copy(basis(palm, d.negate(), V(0, 0, 1).applyQuaternion(p.qC))); });
    // moving air and sudden speed changes, seen from the body
    const v = T.copy(O).sub(this.last).divideScalar(Math.max(dt, 1e-3)).clone(); if (this.fresh || v.length() > 90) { v.set(0, 0, 0); this.lastV.copy(v); this.fresh = false; } this.last.copy(O); const a = v.clone().sub(this.lastV).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 45); this.lastV.copy(v); this.vel = (this.vel || V()).lerp(v, 1 - Math.exp(-14 * dt)); this.acc.lerp(V(0, -9.8, 0).addScaledVector(a, -0.7), 1 - Math.exp(-16 * dt));
    const wind = air.clone().sub(this.vel), h = clamp(dt, 1 / 240, 1 / 40); if (dt > 0) { for (const c of this.cloths) c.step(h, M, this.caps, wind, this.acc, detail); for (const r of this.ropes) r.step(h, M, this.caps, wind, this.acc); }
    if (this.holo) this.holo.uniforms.time.value += dt;
  }
}
