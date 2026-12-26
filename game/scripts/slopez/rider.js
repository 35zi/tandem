// How it rides: gravity, edges, jumps, rails, crashes, tricks and points, plus the body pose for all of it.
import { THREE, clamp, lerp, damp } from 'tandem';
import { newPose, packPose } from './character.js';
import { TRICKS, spinPoints } from './tricks.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), DEG = Math.PI / 180, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const TUNE = { gravity: 11.2, drag: 0.0046, tuckDrag: 0.0032, glide: 0.028, grip: 24, turn: 2.1, brake: 8, popMin: 3.1, popMax: 7.4, chargeTime: 0.85, spin: 7.4, flip: 5.6, landAngle: 58, upright: 0.42 };

export class Rider {
  constructor(terrain, props, gear, on) {
    this.t = terrain; this.props = props; this.gear = gear; this.on = on; this.pos = V(); this.vel = V(); this.q = Q(); this.n = V(0, 1, 0); this.pose = newPose(); this.rec = []; this.tricks = TRICKS[gear]; this.pick = 0; this.best = { air: 0, trick: '', trickPts: 0, speed: 0 }; this.reset();
  }
  reset(s = 4, u = 0) {
    const p = this.props.at(s, u); this.pos.copy(p); this.vel.set(0, 0, 0); this.yaw = Math.atan2(-(this.t.cx(s + 6) - this.t.cx(s)), 6); this.state = 'gate'; this.edge = 0; this.slip = 0; this.charge = 0; this.air = 0; this.crouch = 0.25; this.press = 0; this.pressV = 0; this.spinV = 0; this.flipV = 0; this.spun = 0; this.flipped = 0; this.trick = null; this.trickT = 0; this.combo = []; this.comboT = 0; this.switchRide = false; this.rail = null; this.railCool = 0; this.score = 0; this.time = 0; this.rag = null; this.lean = 0; this.look = 0; this.arm = [V(), V()]; this.grabK = 0; this.tilt = 0; this.sway = 0; this.fin = 0; this.auto = null; this.dead = 0; this.rec = []; this.recT = 0; this.landed = 9; this.groundY = p.y; this.n.copy(this.t.normal(p.x, p.z)); this.align(1); this.body(1 / 60); return this;
  }
  start() { if (this.state === 'gate') { this.state = 'ground'; const f = this.fwd(); this.vel.copy(f).multiplyScalar(5.5); this.on('start'); } }
  fwd() { return V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  align(k) { // stand on the snow: up = surface, front = yaw
    const f = this.fwd(); f.addScaledVector(this.n, -f.dot(this.n)).normalize(); const r = f.clone().cross(this.n), m = new THREE.Matrix4().makeBasis(r, this.n, f.clone().negate()); this.q.slerp(Q().setFromRotationMatrix(m), k);
  }
  get speed() { return this.vel.length(); }
  get s() { return -this.pos.z; }
  get airborne() { return this.state === 'air'; }
  get riding() { return this.state === 'ground' || this.state === 'air' || this.state === 'rail'; }

  /** in: { x, y, jump, jumpDown, jumpUp, trick, trickDown } */
  step(dt, inp) {
    this.inp = inp; if (this.state === 'gate') { if (inp.jumpDown || inp.y > 0.3) this.start(); this.crouch = damp(this.crouch, 0.3 + 0.08 * Math.sin(performance.now() / 600), 4, dt); this.align(1); this.body(dt); return; }
    if (this.state !== 'done') this.time += dt; this.landed += dt; this.railCool = Math.max(0, this.railCool - dt);
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { if (this.state === 'ground' || this.state === 'done') this.ride(h); else if (this.state === 'air') this.fly(h); else if (this.state === 'rail') this.grind(h); else if (this.state === 'crash') this.tumble(h); }
    this.pressV += (-this.press * 260 - this.pressV * 17) * dt; this.press += this.pressV * dt;
    if (this.combo.length && this.state === 'ground') { this.comboT -= dt; if (this.comboT <= 0) this.bank(); }
    if (this.riding && this.s > this.t.len && this.state === 'ground') { this.bank(); this.state = 'done'; this.on('finish'); }
    this.best.speed = Math.max(this.best.speed, this.speed); if (this.state !== 'crash') this.body(dt); this.recT += dt; while (this.recT >= 1 / 30) { this.recT -= 1 / 30; this.rec.push(packPose(this.pose)); }
  }
  gravity(h) { this.vel.y -= TUNE.gravity * h; }
  ride(h) {
    const { inp, vel, pos, t } = this, done = this.state === 'done', x = done ? 0 : inp.x, back = done ? 1 : Math.max(0, -inp.y), tuck = done ? 0 : Math.max(0, inp.y), v = vel.length();
    this.gravity(h); t.normal(pos.x, pos.z, this.n); vel.addScaledVector(this.n, -vel.dot(this.n)); // stay on the surface
    // edges: lean in, and the sidecut turns the board. slow = pivot on the spot
    this.edge = damp(this.edge, x, 7.5, h); const rate = TUNE.turn * (0.55 + 0.45 * clamp(9 / Math.max(4, v))) * (1 - 0.35 * tuck) * (1 + back * 0.5); this.yaw -= this.edge * rate * h;
    const f = this.fwd(); f.addScaledVector(this.n, -f.dot(this.n)).normalize(); const side = f.clone().cross(this.n), dir = vel.dot(f) >= -0.2 ? 1 : -1, vf = vel.dot(f), vs = vel.dot(side); if (dir < 0 && v > 2) { this.yaw += Math.PI; this.switchRide = !this.switchRide; this.flipQ(); }
    if (Math.abs(x) < 0.1 && v > 3 && !done) { const want = Math.atan2(-vel.x, -vel.z); this.yaw += wrap(want - this.yaw) * 1.6 * h; }
    const grip = TUNE.grip * (this.map.powder ? 0.8 : 1) * h, dv = clamp(-vs, -grip, grip); vel.addScaledVector(side, dv); if (Math.abs(vf) > 1) vel.addScaledVector(f, Math.sign(vf) * Math.abs(dv) * 0.34); // a carved turn keeps most of its speed
    this.slip = damp(this.slip, clamp(Math.abs(vs) / 6 + Math.abs(this.edge) * v * 0.022 + back * clamp(v / 9), 0, 1.6), 12, h);
    const deep = this.map.powder ? 0.02 : this.map.ice ? 0.03 : 0, off = clamp((Math.abs(this.u) - this.map.width) / 6), dr = (tuck ? lerp(TUNE.drag, TUNE.tuckDrag, tuck) : TUNE.drag) * v * v + TUNE.gravity * (TUNE.glide + deep + off * 0.07) + back * TUNE.brake + (done ? 3 : 0); if (v > 0.01) vel.multiplyScalar(Math.max(0, 1 - (dr * h) / v)); this.brake = damp(this.brake || 0, back, 9, h);
    // jump: hold to load, let go to fly
    if (!done) { if (inp.jump) this.charge = Math.min(1, this.charge + h / TUNE.chargeTime); else if (this.charge > 0) { this.pop(); if (this.state === 'air') return; } }
    if (v < 1.2 && !done && !inp.jump && back < 0.5) vel.addScaledVector(f, 5 * h);
    pos.addScaledVector(vel, h); this.walls(h, v); const g = t.height(pos.x, pos.z), gap = pos.y - g; this.groundY = g;
    if (gap > 0.0) { this.float = damp(this.float || 0, gap / (TUNE.gravity * h * h), 11, h); if (gap > 0.35 || this.float > 1.7) { this.float = 0; this.lift(); return; } } else { this.float = damp(this.float || 0, 0, 11, h); if (gap < -0.9) { this.crash("vegg"); return; } } pos.y = g; this.align(1 - Math.exp(-18 * h)); this.tryRail();
  }
  get map() { return this.t.map; }
  get u() { return this.pos.x - this.t.cx(this.s); }
  flipQ() { this.q.multiply(Q().setFromAxisAngle(UP, Math.PI)); }
  pop() { const k = this.charge; this.charge = 0; const p = lerp(TUNE.popMin, TUNE.popMax, k ** 0.85); this.vel.addScaledVector(this.n.clone().lerp(UP, 0.55).normalize(), p); this.pos.y += 0.04; this.on('pop', k); this.lift(); this.pressV += 2.5; }
  lift() { this.state = 'air'; this.air = 0; this.spun = 0; this.flipped = 0; this.spinV = this.edge * -1.6; this.flipV = 0; this.auto = null; this.trick = null; this.grabs = []; this.takeoff = this.pos.clone(); this.top = this.pos.y; this.eta = this.airtime(); this.startYaw = this.yaw; this.coyote = 0.12; this.offAxis = 0; }
  /** Seconds until the snow, by throwing a stone ahead. */
  airtime() { const p = this.pos.clone(), v = this.vel.clone(); let T = 0; while (T < 6) { v.y -= TUNE.gravity * 0.04; p.addScaledVector(v, 0.04); T += 0.04; if (p.y < this.t.height(p.x, p.z)) break; } return T; }
  fly(h) {
    const { inp, pos, vel } = this; this.air += h; this.gravity(h); vel.multiplyScalar(1 - 0.0012 * vel.length() * h); { const s = this.s + vel.length() * 0.35, cx = this.t.cx.bind(this.t), want = -vel.z * (cx(s + 3) - cx(s - 3)) / 6 - (Math.abs(this.u) > this.map.width * 0.45 ? this.u * 0.35 : 0); vel.x += clamp(want - vel.x, -9, 9) * 1.15 * h; } // the wind-lip follows the run, so a bend never throws you into the trees
    if (this.coyote > 0) { this.coyote -= h; if (this.charge > 0 && !inp.jump) { this.coyote = 0; const a = this.air; this.pop(); this.air = a; return; } } if (inp.jump && this.coyote <= 0) this.charge = Math.min(0.6, this.charge + h * 0.5); else if (!inp.jump) this.charge = 0;
    const left = this.airtimeLeft(h), near = clamp(1 - left / 0.42), auto = this.auto;
    // spin with A/D, flip with W/S. The body speeds up fast and stops when you let go
    let sv = -inp.x * TUNE.spin, fv = -inp.y * TUNE.flip; if (Math.abs(inp.x) > 0.1) sv *= 1 + 0.12 * (this.grabK || 0);
    if (auto) { const T = auto.time; auto.t += h; const k = clamp(auto.t / T); const ease = k < 1 ? 1.0 + 0.45 * Math.sin(k * Math.PI) - 0.286 : 0; sv = (auto.spin / T) * ease * DEG; fv = (auto.flip / T) * ease * DEG; this.spinV = sv; this.flipV = fv; if (k >= 1) { this.settle(); this.auto = null; this.spinV = this.flipV = 0; } }
    else { // help with the landing: turn to the nearest straight position when nothing is pressed
      if (Math.abs(inp.x) < 0.1) { const travel = Math.atan2(-vel.x, -vel.z), e = wrap((travel - this.yawOf()) * 2) / 2; sv = clamp(e * 7, -5, 5) * (0.25 + 0.75 * near); if (Math.abs(this.spinV) > 3 && near < 0.2) sv = this.spinV * 0.35; }
      if (Math.abs(inp.y) < 0.1) { const e = this.pitchError(); fv = Math.abs(e) < 2.2 ? clamp(e * 5, -5, 5) : Math.sign(this.flipV || 1) * TUNE.flip * 0.8; }
      this.spinV = damp(this.spinV, sv, 7, h); this.flipV = damp(this.flipV, fv, 7, h);
    }
    const ds = this.spinV * h, df = this.flipV * h; this.spun += ds / DEG; this.flipped += df / DEG; this.yaw += ds;
    if (Math.abs(df) > 1e-6) this.q.multiply(Q().setFromAxisAngle(V(1, 0, 0).applyQuaternion(Q().setFromAxisAngle(UP, -wrap(this.yaw - this.startYaw))), df)); this.q.multiply(Q().setFromAxisAngle(UP, ds)); this.q.normalize();
    if (inp.trickDown && !this.auto) this.begin(this.tricks[this.pick]); if (this.trick) { this.trickT += h; const T = this.trick; if (T.flip) { if (!this.auto) this.trick = null; } else if (!inp.trick && this.trickT > 0.35) this.end(); }
    this.grabK = damp(this.grabK, this.trick ? 1 : 0, this.trick ? 11 : 9, h); this.tuckK = damp(this.tuckK || 0, this.trick ? this.trick.tuck ?? 0 : Math.abs(this.flipV) > 2 ? 0.6 : 0.12, 9, h);
    pos.addScaledVector(vel, h); this.top = Math.max(this.top, pos.y); this.walls(h, vel.length()); this.tryRail(); if (this.state !== 'air') return; const g = this.t.height(pos.x, pos.z); this.groundY = g; if (pos.y <= g) { pos.y = g; this.land(); }
  }
  airtimeLeft(h) { this.probeT = (this.probeT || 0) - h; if (this.probeT <= 0 || this.leftT === undefined || this.air < h * 1.5) { this.leftT = this.airtime(); this.probeT = 0.1; } else this.leftT -= h; return this.leftT; }
  yawOf() { const f = V(0, 0, -1).applyQuaternion(this.q); return Math.abs(f.y) > 0.9 ? this.yaw : Math.atan2(-f.x, -f.z); }
  upNow() { return V(0, 1, 0).applyQuaternion(this.q); }
  pitchError() { // signed angle around the body's own flip axis back to the slope
    const ax = V(1, 0, 0).applyQuaternion(Q().setFromAxisAngle(UP, -wrap(this.yaw - this.startYaw))).applyQuaternion(this.q), up = this.upNow(), n = this.t.normal(this.pos.x + this.vel.x * 0.2, this.pos.z + this.vel.z * 0.2, V(), 1.5).lerp(UP, 0.35).normalize(), a = up.clone().addScaledVector(ax, -up.dot(ax)).normalize(), b = n.addScaledVector(ax, -n.dot(ax)).normalize(); return Math.atan2(a.clone().cross(b).dot(ax), a.dot(b));
  }
  settle() { const n = Math.round(this.flipped / 360) * 360; this.flipped = Math.abs(this.flipped - n) < 30 ? n : this.flipped; }
  begin(T) { if (this.trick) this.end(); if (T.flip) { const left = this.airtimeLeft(0) - 0.12, need = T.need || 0.75; if (left < need * 0.72) { this.on('short', T); return; } this.auto = { t: 0, time: clamp(left * 0.86, need * 0.7, 1.55), flip: T.flip, spin: (T.spin || 0) * (this.inp.x > 0.1 ? -1 : 1) }; } this.trick = T; this.trickT = 0; this.on('trick', T); if (!this.grabs.includes(T)) this.grabs.push(T); T.held = 0; }
  end() { if (this.trick) { this.trick.held = this.trickT; this.trick = null; } }
  land() {
    const n = this.t.normal(this.pos.x, this.pos.z), vn = -this.vel.dot(n), up = this.upNow(), off = up.angleTo(n) / DEG, half = !!this.auto; if (this.trick) this.end(); this.auto = null; const airT = this.air, travel = Math.atan2(-this.vel.x, -this.vel.z); let e = wrap(this.yawOf() - travel), sw = false; if (Math.abs(e) > Math.PI / 2) { sw = true; e = wrap(e + Math.PI); }
    this.vel.addScaledVector(n, vn); this.pressV += clamp(vn, 0, 16) * 1.0; if (off > TUNE.landAngle || (vn > (this.map.powder ? 28 : 25) && airT > 0.5) || (Math.abs(e) > 1.15 && this.speed > 6 && airT > 0.35)) { this.crash('fall', vn); return; }
    if (airT > 0.3) this.on('land', vn); this.yaw = this.yawOf() + (sw ? Math.PI : 0); if (sw) { this.switchRide = !this.switchRide; this.flipQ(); } this.state = 'ground'; this.lastG = undefined; this.n.copy(n); this.landed = 0; this.edge *= 0.3; this.tuckK = 0; const k = Math.abs(e); if (k > 0.45) this.vel.multiplyScalar(1 - (k - 0.45) * 0.45); this.judge(airT, k, half);
  }
  judge(T, off) { // what did the player just do?
    const spin = Math.round(Math.abs(this.spun) / 180) * 180, flips = Math.round(Math.abs(this.flipped) / 360), parts = []; let p = 0; this.best.air = Math.max(this.best.air, T); if (T < 0.35 && !spin) { return; }
    const autos = this.grabs.filter(g => g.flip), hand = this.grabs.filter(g => !g.flip); let done = false; for (const a of autos) if (a.spin && flips) { parts.push(a.name); p += a.pts; done = true; }
    if (!done && flips) { const nm = (this.flipped > 0 ? 'Backflip' : 'Frontflip'); parts.push((flips > 1 ? { 2: 'Dobbel ', 3: 'Trippel ' }[flips] || flips + 'x ' : '') + nm); p += 700 * flips * (1 + 0.35 * (flips - 1)); } if (!done && spin) { parts.push((this.spun > 0 ? 'FS ' : 'BS ') + spin); p += spinPoints(spin); }
    for (const g of hand) { parts.push(g.name + (g.held > 1 ? ' holdt' : '')); p += g.pts + Math.min(2.5, g.held || 0) * 160; } if (T > 0.9) { p += Math.round((T * 130) / 10) * 10; if (!parts.length) parts.push(T > 1.8 ? 'Kjempehopp' : 'Hopp'); } else if (!parts.length && T > 0.5) { parts.push('Ollie'); p += 60; }
    if (!p) return; const clean = off < 0.2; if (clean && p > 150) { p *= 1.2; } if (this.switchRide && parts.length && p > 200) p *= 1.05; this.add(parts.join(' + '), p, clean && p > 250);
  }
  add(name, pts, clean) { pts = Math.round(pts / 10) * 10; this.combo.push({ name, pts }); this.comboT = 2.6; if (pts > this.best.trickPts) { this.best.trickPts = pts; this.best.trick = name; } this.on('points', { name, pts, clean, mult: this.mult }); }
  get mult() { return Math.min(5, 1 + Math.max(0, this.combo.length - 1) * 0.5); }
  bank() { if (!this.combo.length) return; const sum = this.combo.reduce((a, c) => a + c.pts, 0), t = Math.round((sum * this.mult) / 10) * 10; this.score += t; this.on('bank', { total: t, mult: this.mult, n: this.combo.length }); this.combo = []; }

  // ---- rails
  tryRail() {
    if (this.railCool > 0) return; const { pos, vel } = this; if (this.speed < 3) return;
    for (const r of this.props.rails) { if (pos.z > r.p[0].z + 0.9 || pos.z < r.p.at(-1).z + 0.8) continue; let i = 0; while (i < r.p.length - 2 && r.p[i + 1].z > pos.z) i++; const a = r.p[i], b = r.p[i + 1], k = clamp((pos.z - a.z) / (b.z - a.z)), x = lerp(a.x, b.x, k), y = lerp(a.y, b.y, k) + r.top, dy = pos.y - y, dx = Math.abs(pos.x - x); if (dx < (this.airborne ? 0.95 : 0.7) && dy > -0.4 && dy < 0.45 && vel.y < 4.5 && (this.state === 'air' || dy > -0.3)) { if (this.airborne && this.upNow().y < 0.55) continue; this.onRail(r, r.d[i] + k * (r.d[i + 1] - r.d[i])); return; } }
  }
  railAt(r, d) { let i = 0; while (i < r.p.length - 2 && r.d[i + 1] < d) i++; const k = clamp((d - r.d[i]) / (r.d[i + 1] - r.d[i])), p = r.p[i].clone().lerp(r.p[i + 1], k); p.y += r.top; return { p, dir: r.p[i + 1].clone().sub(r.p[i]).normalize() }; }
  onRail(r, d) { const from = this.airborne ? { T: this.air, spun: this.spun } : null; if (this.trick) this.end(); if (from && from.T > 0.35) { this.grabs ||= []; this.judge(from.T, 0); } const a = this.railAt(r, d); this.rail = { r, d, t: 0, from: this.pos.clone().sub(a.p), v: Math.max(5, this.vel.dot(a.dir)), turn: 0, startYaw: this.yaw, pts: 0, bal: 0 }; const travel = Math.atan2(-a.dir.x, -a.dir.z); this.rail.rel = wrap(this.yaw - travel); this.state = 'rail'; this.auto = null; this.charge = 0; this.grabK = 0; this.on('rail', r); }
  grind(h) {
    const R = this.rail, { inp } = this; R.t += h; const a = this.railAt(R.r, R.d); R.v += (-a.dir.y * TUNE.gravity - 0.35 - 0.002 * R.v * R.v) * h; R.v = Math.max(4, R.v); R.d += R.v * h; if (R.d >= R.r.len) { this.vel.copy(a.dir).multiplyScalar(R.v); this.vel.y += 0.6; this.offRail(); return; }
    const b = this.railAt(R.r, R.d), k = Math.exp(-14 * h); R.from.multiplyScalar(k); this.pos.copy(b.p).add(R.from); this.vel.copy(b.dir).multiplyScalar(R.v); if (Math.abs(inp.x) > 0.1) R.rel -= inp.x * 5.2 * h; else { const snap = Math.round(R.rel / (Math.PI / 2)) * (Math.PI / 2); R.rel = damp(R.rel, snap, 7, h); } this.yaw = Math.atan2(-b.dir.x, -b.dir.z) + R.rel;
    const nn = V(0, 1, 0).addScaledVector(b.dir, -b.dir.y).normalize(); this.n.copy(nn); this.align(1 - Math.exp(-16 * h)); R.pts += 260 * h * (Math.abs(Math.sin(R.rel)) > 0.6 ? 1.35 : 1); R.slide = Math.max(R.slide || 0, Math.abs(Math.sin(R.rel))); if (inp.jump) this.charge = Math.min(1, this.charge + h / 0.6); else if (this.charge > 0) { const c = this.charge; this.charge = 0; this.vel.y += lerp(3, 6, c); this.on('pop', c); this.offRail(); }
  }
  offRail() { const R = this.rail; this.rail = null; this.railCool = 0.3; this.pos.y += 0.05; const nm = { round: 'Rail', flat: 'Flat rail', box: 'Box', log: 'Tømmerrail', rainbow: 'Rainbow rail', kink: 'Kink rail' }[R.r.kind]; if (R.t > 0.25) this.add((R.slide > 0.75 ? 'Boardslide ' : '50-50 ').replace('Boardslide', this.gear === 'ski' ? 'Railslide' : 'Boardslide') + nm, 120 + R.pts, false); this.lift(); this.on('offrail'); }

  // ---- hitting things
  walls(h, v) {
    const u = this.u, lim = this.map.width + (this.map.pipe ? 6 : 15); if (Math.abs(u) > lim) { const k = Math.abs(u) - lim; this.vel.x -= Math.sign(u) * k * 26 * h; if (k > 3) { this.pos.x -= Math.sign(u) * (k - 3); if (this.vel.x * u > 0) this.vel.x *= 0.5; } }
    for (const o of this.props.near(this.pos.z)) { const dx = this.pos.x - o.x, dz = this.pos.z - o.z, d = Math.hypot(dx, dz), R = o.r + 0.32; if (d >= R || this.pos.y > this.t.base(o.x, o.z) + o.h) continue; const nx = dx / (d || 1), nz = dz / (d || 1), vn = -(this.vel.x * nx + this.vel.z * nz); this.pos.x = o.x + nx * R; this.pos.z = o.z + nz * R; if (vn > 0) { this.vel.x += nx * vn * 1.25; this.vel.z += nz * vn * 1.25; } if (vn > 5.5 && this.state !== 'crash') { this.crash('tre', vn); return; } if (vn > 1) { this.vel.multiplyScalar(0.8); this.on('bump', vn); } }
  }
  crash(why, hit = 6) {
    if (this.state === 'crash') return; this.combo = []; this.trick = null; this.auto = null; this.rail = null; this.charge = 0; this.state = 'crash'; this.dead = 0; this.on('crash', why); const p = this.pose, q = p.qC, sh = s => V(0.185 * s, 0.15, 0).applyQuaternion(q).add(p.pel).add(V(0, 0.31, 0).applyQuaternion(p.qP)); const P = { pel: p.pel.clone(), chest: p.pel.clone().add(V(0, 0.36, 0).applyQuaternion(q)), head: p.pel.clone().add(V(0, 0.72, 0).applyQuaternion(q)), s0: sh(1), s1: sh(-1), h0: p.hand[0].clone(), h1: p.hand[1].clone(), f0: p.foot[0].clone(), f1: p.foot[1].clone() };
    const L = [], link = (a, b, l, k = 1, rope) => L.push([a, b, l ?? P[a].distanceTo(P[b]), k, rope]); link('pel', 'chest', 0.36); link('chest', 'head', 0.36); link('pel', 'head', 0.7, 0.3); link('chest', 's0', 0.24); link('chest', 's1', 0.24); link('s0', 's1', 0.37); link('pel', 's0', 0.5, 0.5); link('pel', 's1', 0.5, 0.5); link('s0', 'h0', 0.46, 1, true); link('s1', 'h1', 0.46, 1, true); link('pel', 'f0', 0.74, 1, true); link('pel', 'f1', 0.74, 1, true); if (this.gear === 'board') link('f0', 'f1', 0.54); else link('f0', 'f1', 0.55, 0.3, true);
    const O = {}; for (const k in P) { const w = V(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(1.6), sp = V(1, 0, 0).applyQuaternion(this.q).multiplyScalar(-Math.min(6, 2 + this.speed * 0.18)).cross(P[k].clone().sub(p.pel)); O[k] = this.vel.clone().multiplyScalar(0.9).add(w).add(sp).add(V(0, Math.min(3, hit * 0.2), 0)); } this.rag = { P, O, L, cool: 0 };
  }
  tumble(h) {
    const { P, O, L } = this.rag, R = { pel: 0.13, chest: 0.14, head: 0.12, s0: 0.08, s1: 0.08, h0: 0.05, h1: 0.05, f0: 0.13, f1: 0.13 }; this.dead += h; const prev = {}; for (const k in P) { prev[k] = P[k].clone(); O[k].y -= TUNE.gravity * h; P[k].addScaledVector(O[k], h); }
    for (let i = 0; i < 6; i++) { for (const [a, b, l, k, rope] of L) { const d = P[b].clone().sub(P[a]), q = d.length() || 1e-4; if (rope && q < l) { const mn = l * 0.42; if (q > mn) continue; d.multiplyScalar(((q - mn) / q) * 0.5 * k); } else d.multiplyScalar(((q - l) / q) * 0.5 * k); P[a].add(d); P[b].sub(d); } for (const k in P) { const g = this.t.height(P[k].x, P[k].z) + R[k]; if (P[k].y < g) P[k].y = g; } }
    let hitV = 0; for (const k in P) { const nv = P[k].clone().sub(prev[k]).divideScalar(h), g = this.t.height(P[k].x, P[k].z) + R[k] + 0.012; if (P[k].y <= g) { const n = this.t.normal(P[k].x, P[k].z), vn = nv.dot(n), t = nv.clone().addScaledVector(n, -vn), s = t.length(); hitV = Math.max(hitV, O[k].distanceTo(nv)); t.multiplyScalar(Math.max(0, 1 - (5.2 * h) / (s || 1)) * (1 - 0.55 * h)); nv.copy(t).addScaledVector(n, Math.max(0, vn) * 0.6); } O[k].copy(nv).clampLength(0, 45); }
    this.rag.cool -= h; if (hitV > 2.5 && this.rag.cool <= 0) { this.rag.cool = 0.11; this.on('thud', { v: hitV, p: P.pel }); } this.pos.copy(P.pel); this.pos.y = Math.max(this.t.height(this.pos.x, this.pos.z), P.pel.y - 0.4); this.vel.copy(O.pel); this.walls(h, 0); if (Math.abs(this.pos.x - P.pel.x) > 0.001) { const dx = this.pos.x - P.pel.x, dz = this.pos.z - P.pel.z; for (const k in P) { P[k].x += dx; P[k].z += dz; O[k].multiplyScalar(0.6); } }
    const p = this.pose, right = P.s0.clone().sub(P.s1).normalize(), up = P.chest.clone().sub(P.pel).normalize(), z = right.clone().cross(up).normalize(), r2 = up.clone().cross(z), q = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r2, up, z)), uh = P.head.clone().sub(P.chest).normalize(), qh = Q().setFromUnitVectors(up, uh).multiply(q); p.pel.copy(P.pel); p.qP.slerp(q, 0.5); p.qC.copy(q); p.qH.copy(qh); p.hand[0].copy(P.h0); p.hand[1].copy(P.h1); p.foot[0].copy(P.f0); p.foot[1].copy(P.f1); const kn = P.pel.clone().sub(P.f0.clone().add(P.f1).multiplyScalar(0.5)).normalize();
    if (this.gear === 'board') { const ax = P.f0.clone().sub(P.f1).normalize().multiplyScalar(this.stance()), u2 = kn.addScaledVector(ax, -kn.dot(ax)).normalize(), m = new THREE.Matrix4().makeBasis(u2.clone().cross(ax), u2, ax), qb = Q().setFromRotationMatrix(m); p.qG[0].copy(qb); p.gear[0].copy(P.f0).add(P.f1).multiplyScalar(0.5).addScaledVector(u2, -0.165); this.feetQ(qb); } else for (const i of [0, 1]) { const u2 = P.pel.clone().sub(P['f' + i]).normalize(), f = V(0, 0, -1).applyQuaternion(q); f.addScaledVector(u2, -f.dot(u2)).normalize(); const qb = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(u2), u2, f.clone().negate())); p.qF[i].copy(qb); p.qG[i].copy(qb); p.gear[i].copy(P['f' + i]).addScaledVector(u2, -0.158); }
    if (this.dead > 1.5 && (O.pel.length() < 2.5 || this.dead > 3.2)) this.rise();
  }
  rise() { const s = this.s, u = clamp(this.u, -this.map.width + 2, this.map.width - 2), sc = this.score, tm = this.time, rec = this.rec, p = this.props.at(s, u); for (const o of this.props.near(p.z)) if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + 1) { p.x = this.t.cx(s); break; } this.pos.copy(p); this.pos.y = this.t.height(p.x, p.z); this.yaw = Math.atan2(-(this.t.cx(s + 6) - this.t.cx(s)), 6); this.state = 'ground'; this.vel.copy(this.fwd()).multiplyScalar(4); this.rag = null; this.n.copy(this.t.normal(p.x, p.z)); this.lastG = undefined; this.switchRide = false; this.align(1); this.crouch = 0.9; this.edge = 0; this.on('rise'); this.score = sc; this.time = tm; this.rec = rec; }
  /** +1: right foot at the back. The board's own nose always points the way we go. */
  stance() { return this.switchRide ? -1 : 1; }

  // ---- body language
  feetQ(qb) { const p = this.pose, st = this.stance(), face = -Math.PI / 2 * st; for (const i of [0, 1]) p.qF[i].copy(qb).multiply(Q().setFromAxisAngle(UP, face + (i ? 0.2 : -0.2))); }
  body(dt) {
    const p = this.pose, { gear, inp = { x: 0, y: 0 } } = this, st = this.stance(), v = this.speed, air = this.airborne, rail = this.state === 'rail', T = this.trick, G = this.grabK = air ? this.grabK : damp(this.grabK, 0, 12, dt), time = (this.clock = (this.clock || 0) + dt), F = T || this.lastT; if (T) this.lastT = T; const tw = F || {};
    const tuck = !air && !rail ? Math.max(0, inp.y) : 0, wantC = this.state === 'done' ? 0.15 : clamp((air ? 0.3 + 0.7 * (this.tuckK || 0) : rail ? 0.5 : 0.3 + tuck * 0.42 + Math.abs(this.edge) * 0.2) + this.charge * 0.55); this.crouch = damp(this.crouch, wantC, air ? 9 : 11, dt); const c = clamp(this.crouch + this.press * 0.85, 0, 1.12);
    // lean into the turn as far as the speed asks for
    const wantL = air || rail ? 0 : clamp(this.edge * (0.16 + v * 0.031), -0.98, 0.98); this.lean = damp(this.lean, wantL, 9, dt); this.br = damp(this.br || 0, !air && !rail ? this.brake || 0 : 0, 8, dt); const br = this.br * clamp(v / 4);
    const N = V(0, 1, 0).applyQuaternion(this.q), front = V(0, 0, -1).applyQuaternion(this.q), base = this.pos.clone(); if (air) base.addScaledVector(N, (0.32 * (c - 0.3)) );
    this.tilt = damp(this.tilt, air && T && tw.tilt ? tw.tilt : 0, 9, dt); this.hs = damp(this.hs || 0, br, 9, dt); const qb = this.q.clone(); if (this.hs > 0.01) qb.multiply(Q().setFromAxisAngle(UP, -this.hs * 1.25 * (gear === 'ski' ? 0.95 : 1) * (this.hsS = Math.abs(this.edge) > 0.3 ? Math.sign(this.edge) : this.hsS || 1))); const roll = Q().setFromAxisAngle(V(0, 0, 1), -this.lean * 0.95), ed = Q().setFromAxisAngle(V(0, 0, 1), this.hs * 0.3 * (this.hsS || 1)); qb.multiply(roll).multiply(ed); if (Math.abs(this.tilt) > 0.001) qb.multiply(Q().setFromAxisAngle(V(1, 0, 0), this.tilt));
    // up for the body: partly the slope, partly straight up, tipped into the turn
    const bu = air ? N.clone() : N.clone().lerp(UP, TUNE.upright).normalize(), sideR = front.clone().cross(bu).normalize(), fr = bu.clone().cross(sideR).normalize(); bu.addScaledVector(sideR, Math.tan(clamp(this.lean, -0.95, 0.95)) * 0.92).normalize(); if (!air && !rail) bu.addScaledVector(fr, -this.hs * 0.22).normalize(); const lookN = clamp(-inp.x, -1, 1);
    this.look = damp(this.look, lookN, 6, dt); this.sway += (Math.sin(time * 1.7) * 0.02 - this.sway) * dt; const H = lerp(0.79, 0.36, Math.min(1, c)), jig = clamp(v / 26) * (air ? 0.3 : 1) * 0.012, jit = V(Math.sin(time * 31) * jig, Math.sin(time * 43 + 1) * jig, 0);
    const hands = [V(), V()]; let qB, ank;
    if (gear === 'board') {
      const boneUp = 0.012 + 0.018 + 0.135, lift = Math.abs(Math.sin(this.lean)) * 0.12; p.gear[0].copy(base).addScaledVector(N, lift); p.qG[0].copy(qb); if (st < 0) p.qG[0].multiply(Q().setFromAxisAngle(UP, Math.PI)); ank = p.gear[0].clone().add(V(0, boneUp, 0).applyQuaternion(qb)); for (const i of [0, 1]) p.foot[i].copy(p.gear[0]).add(V(0, boneUp, 0.27 * (i ? -1 : 1) * st).applyQuaternion(qb)); this.feetQ(qb);
      const f = V(1, 0, 0).applyQuaternion(qb).multiplyScalar(st), rt = V(), m = new THREE.Matrix4(); f.addScaledVector(bu, -f.dot(bu)).normalize(); rt.copy(f).cross(bu); m.makeBasis(rt, bu, f.clone().negate()); qB = Q().setFromRotationMatrix(m); const arch = (tw.arch || 0) * G; // body faces sideways, head looks where we go
      p.pel.copy(ank).addScaledVector(bu, H).addScaledVector(f, -0.13 * c + arch * 0.16).add(jit); const bend = 0.12 + c * 0.62 + tuck * 0.15 + G * 0.38 * (1 - arch) - arch * 0.5 + (tw.at ? G * 0.1 : 0), twist = lerp(0.42 + this.look * 0.25, 0.1 + (tw.twist || 0), G) + (rail ? -0.25 : 0) + (air ? clamp(this.spinV * 0.07, -0.5, 0.5) : this.charge * -this.look * -0.5); p.qP.copy(qB).multiply(Q().setFromEuler(new THREE.Euler(-0.12 - c * 0.28 + arch * 0.35, 0.2 * (1 - G), 0)));
      const dipS = tw.at ? clamp(-tw.at[2] / 0.76, -1, 1) * 0.5 * G : 0; p.qC.copy(qB).multiply(Q().setFromEuler(new THREE.Euler(-bend, twist * st, dipS * st + (this.lean * 0.12), 'YXZ'))); const hy = lerp(1.25, 0.85, G) + this.look * 0.35 + (air ? clamp(this.spinV * 0.1, -0.5, 0.5) : 0); p.qH.copy(qB).multiply(Q().setFromEuler(new THREE.Euler(-0.05 - G * 0.25, hy * st, 0, 'YXZ')));
      const fly = air ? 0.12 + 0.08 * Math.min(1, this.air) : 0; hands[0].set(0.46 + fly, -0.28 + c * 0.1 + fly * 1.3, -0.14 - tuck * 0.05); hands[1].set(-0.5 - fly, -0.2 + c * 0.1 + fly * 1.6 + this.look * 0.06, -0.12); if (rail) { hands[0].y += 0.24; hands[1].y += 0.26; hands[0].x += 0.1; hands[1].x -= 0.1; } if (this.charge) { hands[0].y -= 0.1 * this.charge; hands[1].y -= 0.1 * this.charge; hands[0].z += 0.12 * this.charge; hands[1].z += 0.1 * this.charge; }
    } else {
      const ey = (tw.eagle || 0) * G, da = (tw.daffy || 0) * G, cr = (tw.cross || 0) * G, w = 0.125 + 0.03 * c + ey * 0.42; const sw = this.switchRide ? Q().setFromAxisAngle(UP, Math.PI) : Q(), qr = this.q.clone().multiply(sw); qb.multiply(sw); const f0 = fr.clone().multiplyScalar(st), rt = V(), m = new THREE.Matrix4(); rt.copy(f0).cross(bu).normalize(); f0.copy(bu).cross(rt); m.makeBasis(rt, bu, f0.clone().negate()); qB = Q().setFromRotationMatrix(m); ank = V();
      for (const i of [0, 1]) { const s = i ? -1 : 1, q = qb.clone().multiply(Q().setFromEuler(new THREE.Euler(da * (i ? 1.05 : -0.75) , -ey * s * 0.42 + cr * s, ey * s * 0.35))), loc = V(w * s, 0, 0.05 * s * this.edge * -1 + da * (i ? -0.42 : 0.42)), o = p.gear[i]; o.copy(base).add(loc.applyQuaternion(qr)); o.addScaledVector(N, Math.max(0, Math.sin(this.lean) * -s * st) * 0.10 + Math.abs(this.lean) * 0.02 + ey * 0.12 + da * 0.2 + cr * (i ? 0.05 : 0)); p.qG[i].copy(q); p.qF[i].copy(q); p.foot[i].copy(o).add(V(0, 0.153, 0).applyQuaternion(q)); ank.addScaledVector(p.foot[i], 0.5); }
      p.pel.copy(ank).addScaledVector(bu, H - ey * 0.1).addScaledVector(f0, -0.15 * c * (1 - da)).add(jit); const bend = 0.16 + c * 0.62 + tuck * 0.38 + G * 0.3 * (tw.at ? 1.2 : 0); p.qP.copy(qB).multiply(Q().setFromEuler(new THREE.Euler(-0.16 - c * 0.35, 0, -this.lean * 0.12 * st))); const reach = tw.at ? G * 0.42 * (tw.hand ? 1 : -1) : 0; p.qC.copy(qB).multiply(Q().setFromEuler(new THREE.Euler(-bend, (st < 0 ? 0.55 : 0) + this.look * 0.12 + (air ? clamp(this.spinV * 0.08, -0.6, 0.6) : 0), -this.lean * 0.3 * st + reach * 0.9, 'YXZ'))); p.qH.copy(qB).multiply(Q().setFromEuler(new THREE.Euler(-0.05, (st < 0 ? 1.7 : 0) + this.look * 0.4 + (air ? clamp(this.spinV * 0.12, -0.7, 0.7) : 0), 0, 'YXZ')));
      const fl = air ? 0.14 : 0; for (const i of [0, 1]) { const s = i ? -1 : 1; hands[i].set((0.3 + fl + ey * 0.3 - tuck * 0.16) * s, -0.3 + fl * 1.4 + tuck * 0.1 + ey * 0.3, -0.3 - tuck * 0.1 + fl * 0.8 + this.charge * 0.1); if (rail) hands[i].add(V(0.22 * s, 0.25, 0.1)); if (da) hands[i].z += (i ? 0.25 : -0.25) * da; }
      for (const i of [0, 1]) { const s = i ? -1 : 1, d = V(0.18 * s + ey * 0.5 * s, -0.8 + tuck * 0.55, 0.55 + tuck * 0.5 + (air ? 0.25 : 0)).applyQuaternion(qB); (this.pd ||= [V(0, -1, 0.3), V(0, -1, 0.3)])[i].lerp(d, 1 - Math.exp(-8 * dt)); p.pole[i].copy(this.pd[i]); }
    }
    // hands: springs in chest space, then pulled to the grab point
    const chest = p.pel.clone().add(V(0, 0.31, 0).applyQuaternion(p.qC)); for (const i of [0, 1]) { const w = hands[i], a = this.arm[i]; if (!a.lengthSq()) a.copy(w); w.x += Math.sin(time * 2.1 + i * 2) * 0.012; w.y += Math.sin(time * 1.6 + i) * 0.014 - this.press * 0.35 + (air ? 0 : Math.sin(time * 19 + i) * clamp(v / 30) * 0.006); a.x = damp(a.x, w.x, 9, dt); a.y = damp(a.y, w.y, 9, dt); a.z = damp(a.z, w.z, 9, dt); const q = p.qP.clone().slerp(p.qC, 0.7); p.hand[i].copy(chest).add(V(0, 0.14, 0).applyQuaternion(p.qC)).add(a.clone().applyQuaternion(q)); if (tw.at && tw.hand === (gear === "board" && st < 0 ? 1 - i : i) && G > 0.02) { const at = V(tw.at[0] * (gear === 'board' ? st : 1), tw.at[1] + 0.03, tw.at[2]).applyQuaternion(gear === "ski" ? p.qG[0] : qb).add(gear === 'ski' ? p.gear[0].clone().add(p.gear[1]).multiplyScalar(0.5) : p.gear[0]); p.hand[i].lerp(at, G * G * (3 - 2 * G)); if (gear === 'ski' && this.pd) p.pole[i].lerp(V(0, 0.2, 1).applyQuaternion(qB), G * 0.8); } }
  }
}
