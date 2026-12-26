import * as THREE from 'three';
import RAPIER from 'rapier';
import { withDefaults } from './schema.js';

let ready; export const initPhysics = () => (ready ||= RAPIER.init());
const STEP = 1 / 60, F = RAPIER.QueryFilterFlags, V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();

/** All triangles of an entity's own visuals, in the entity's space with its scale applied. */
function triangles(e, scale) {
  const P = [], I = [], inv = e.obj.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  for (const k of ['mesh', 'model']) e.parts[k]?.obj?.traverse(o => { if (!o.isMesh) return; m.multiplyMatrices(inv, o.matrixWorld); const a = o.geometry.attributes.position, off = P.length / 3; for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i).applyMatrix4(m).multiply(scale); P.push(V.x, V.y, V.z); } const ix = o.geometry.index; if (ix) for (let i = 0; i < ix.count; i++) I.push(ix.getX(i) + off); else for (let i = 0; i < a.count; i++) I.push(i + off); });
  return { P: new Float32Array(P), I: new Uint32Array(I) };
}

export class Physics {
  constructor(game) { this.game = game; this.world = new RAPIER.World({ x: 0, y: -game.env.gravity, z: 0 }); this.world.timestep = STEP; this.q = new RAPIER.EventQueue(true); this.by = new Map(); this.items = new Set(); this.acc = 0; this.touching = new Map(); }

  add(e) {
    if (e.phys) this.remove(e);
    const d0 = e.data.components || {}, isC = !!d0.character, ter = e.parts.terrain; if (!d0.body && !isC && !ter) return;
    const d = withDefaults('body', d0.body), type = isC ? 'character' : ter ? 'fixed' : d.type; e.obj.updateWorldMatrix(true, false); e.obj.matrixWorld.decompose(V, Q, S); S.set(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z));
    const R = RAPIER.RigidBodyDesc, bd = (type === 'dynamic' ? R.dynamic() : type === 'fixed' ? R.fixed() : R.kinematicPositionBased()).setTranslation(V.x, V.y, V.z); if (!isC) bd.setRotation(Q);
    if (type === 'dynamic') { bd.setGravityScale(d.gravity).setLinearDamping(d.drag).setAngularDamping(d.drag + 0.05).setCcdEnabled(true); if (d.lockRotation) bd.lockRotations(); }
    const body = this.world.createRigidBody(bd), p = (e.phys = { e, type, body, cols: [], prev: { p: V.clone(), q: Q.clone() }, cur: { p: V.clone(), q: Q.clone() }, delta: new THREE.Vector3() });
    let descs;
    if (isC) { const c = withDefaults('character', d0.character), r = c.radius * Math.max(S.x, S.z), h = c.height * S.y; descs = [RAPIER.ColliderDesc.capsule(Math.max(0.01, h / 2 - r), r).setTranslation(0, h / 2, 0)]; p.char = new Character(this, p, c, h, r); e.character = p.char; }
    else descs = [this.shape(e, d, S, ter, type)].filter(Boolean);
    for (const c of descs) {
      c.setFriction(d.friction).setRestitution(d.bounce).setSensor(d.sensor && !isC).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.DEFAULT | RAPIER.ActiveCollisionTypes.KINEMATIC_FIXED | RAPIER.ActiveCollisionTypes.KINEMATIC_KINEMATIC); if (type === 'dynamic') c.setMass(d.mass);
      const col = this.world.createCollider(c, body); p.cols.push(col); this.by.set(col.handle, e);
    }
    p.written = e.obj.position.clone(); this.items.add(p);
  }
  shape(e, d, s, ter, type) {
    const C = RAPIER.ColliderDesc; if (ter) { const P = new Float32Array(ter.tri.P); for (let i = 0; i < P.length; i += 3) { P[i] *= s.x; P[i + 1] *= s.y; P[i + 2] *= s.z; } return C.trimesh(P, ter.tri.I); }
    let kind = d.shape; const m = e.data.components.mesh && withDefaults('mesh', e.data.components.mesh);
    if (kind === 'auto') kind = m ? { sphere: m.size[0] === m.size[1] && m.size[1] === m.size[2] && s.x === s.y && s.y === s.z ? 'sphere' : 'hull', cylinder: 'cylinder', capsule: 'capsule', cone: 'hull', wedge: 'hull', crystal: 'hull', torus: type === 'fixed' ? 'mesh' : 'hull' }[m.shape] || 'box' : e.data.components.model ? 'hull' : 'box';
    if (kind === 'hull' || kind === 'mesh') { const t = triangles(e, s); if (t.P.length) { const c = kind === 'mesh' ? C.trimesh(t.P, t.I) : C.convexHull(t.P); if (c) return c; } kind = 'box'; }
    const box = new THREE.Box3(); if (m) { const h = m.shape === 'plane' ? [m.size[0], 0.02, m.size[2]] : m.size; box.set(new THREE.Vector3(...h).multiplyScalar(-0.5), new THREE.Vector3(...h).multiplyScalar(0.5)); box.min.multiply(s); box.max.multiply(s); } else { const t = triangles(e, s); if (t.P.length) box.setFromArray(t.P); else box.set(s.clone().multiplyScalar(-0.5), s.clone().multiplyScalar(0.5)); }
    const z = box.getSize(new THREE.Vector3()), o = box.getCenter(new THREE.Vector3()), r = Math.max(z.x, z.z) / 2;
    return (kind === 'sphere' ? C.ball(Math.max(z.x, z.y, z.z) / 2) : kind === 'capsule' ? C.capsule(Math.max(0.01, z.y / 2 - r), r) : kind === 'cylinder' ? C.cylinder(z.y / 2, r) : C.cuboid(Math.max(0.005, z.x / 2), Math.max(0.005, z.y / 2), Math.max(0.005, z.z / 2))).setTranslation(o.x, o.y, o.z);
  }
  remove(e) { const p = e.phys; if (!p) return; for (const c of p.cols) this.by.delete(c.handle); p.char?.free(); this.world.removeRigidBody(p.body); this.items.delete(p); this.touching.delete(e); for (const s of this.touching.values()) s.delete(e); e.phys = null; e.character = null; }

  /** The object was moved by hand (script or teleport): bring the body along. */
  pull(p) { const o = p.e.obj; o.updateWorldMatrix(true, false); o.matrixWorld.decompose(V, Q, S); p.body.setTranslation(V, true); if (!p.char) p.body.setRotation(Q, true); p.prev.p.copy(V); p.cur.p.copy(V); p.prev.q.copy(Q); p.cur.q.copy(Q); p.written.copy(o.position); if (p.char) p.char.ground = null; }

  update(dt) {
    this.acc = Math.min(this.acc + dt, STEP * 5); const g = this.game;
    while (this.acc >= STEP) {
      this.acc -= STEP; g.fixedTime += STEP; g._scripts('fixedUpdate', STEP);
      for (const p of this.items) if (p.type === 'kinematic') { const o = p.e.obj; o.updateWorldMatrix(true, false); o.matrixWorld.decompose(V, Q, S); p.delta.subVectors(V, p.cur.p); p.cur.p.copy(V); p.body.setNextKinematicTranslation(V); p.body.setNextKinematicRotation(Q); } else if (p.type !== 'fixed' && !p.e.obj.position.equals(p.written)) this.pull(p);
      for (const p of this.items) if (p.char && p.e.active) p.char.step(STEP);
      this.world.step(this.q);
      for (const p of this.items) if (p.type === 'dynamic' || p.char) { p.prev.p.copy(p.cur.p); p.prev.q.copy(p.cur.q); p.cur.p.copy(p.body.translation()); if (!p.char) p.cur.q.copy(p.body.rotation()); }
      this.q.drainCollisionEvents((a, b, on) => { const x = this.by.get(a), y = this.by.get(b); if (x && y) { this.report(x, y, a, b, on); this.report(y, x, b, a, on); } });
    }
    const k = this.acc / STEP;
    for (const p of this.items) if ((p.type === 'dynamic' || p.char) && p.e.obj.position.equals(p.written)) { const o = p.e.obj, par = o.parent; o.position.lerpVectors(p.prev.p, p.cur.p, k); if (!p.char) o.quaternion.slerpQuaternions(p.prev.q, p.cur.q, k); if (par !== g.scene) { par.updateWorldMatrix(true, false); par.worldToLocal(o.position); if (!p.char) o.quaternion.premultiply(par.getWorldQuaternion(Q).invert()); } p.written.copy(o.position); }
  }
  report(me, other, a, b, on) {
    if (me.dead || other.dead) return; const sensor = this.world.getCollider(a)?.isSensor() || this.world.getCollider(b)?.isSensor();
    let set = this.touching.get(me); if (!set) this.touching.set(me, (set = new Set())); if (on) set.add(other); else set.delete(other);
    this.game._send(me, sensor ? (on ? 'onTrigger' : 'onTriggerExit') : on ? 'onCollide' : 'onCollideEnd', other);
  }
  raycast(from, dir, max = 100, { ignore, sensors = false } = {}) {
    const d = V.copy(dir).normalize().clone(), skip = ignore ? new Set([].concat(ignore)) : null, h = this.world.castRayAndGetNormal(new RAPIER.Ray(from, d), max, true, sensors ? undefined : F.EXCLUDE_SENSORS, undefined, undefined, undefined, skip ? c => !skip.has(this.by.get(c.handle)) : undefined);
    if (!h) return null; const t = h.timeOfImpact; return { entity: this.by.get(h.collider.handle), distance: t, point: new THREE.Vector3().copy(from).addScaledVector(d, t), normal: new THREE.Vector3().copy(h.normal) };
  }
  overlap(at, radius) { const out = new Set(); this.world.intersectionsWithShape(at, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(radius), c => { const e = this.by.get(c.handle); if (e) out.add(e); return true; }); return [...out]; }
  lines() { return this.world.debugRender(); }
  dispose() { this.q.free(); this.world.free(); }
}

/** Walking body. Scripts call move() every frame and jump() when they like; the engine does the rest. */
class Character {
  constructor(ph, p, d, h, r) { this.ph = ph; this.p = p; this.d = d; this.height = h; this.radius = r; this.wish = new THREE.Vector3(); this.kick = new THREE.Vector3(); this.velocity = new THREE.Vector3(); this.grounded = false; this.airTime = 0; this.ground = null; this.gravity = d.gravity;
    const c = (this.c = ph.world.createCharacterController(0.02)); c.setMaxSlopeClimbAngle(d.slope * Math.PI / 180); c.setMinSlopeSlideAngle(d.slope * Math.PI / 180); if (d.step > 0) c.enableAutostep(d.step, r * 0.4, false); c.setApplyImpulsesToDynamicBodies(d.push); c.setCharacterMass(8); this.snap = Math.max(0.15, d.step); }
  /** Speed in metres per second along x and z. */
  move(x, z) { this.wish.set(x, 0, z); }
  /** Jump, or launch upwards, at this speed. */
  jump(speed = 9) { this.velocity.y = speed; this.grounded = false; this.airTime = Math.max(this.airTime, 0.2); }
  /** Knock it away. Fades by itself. */
  push(x, y, z) { this.kick.x += x; this.kick.z += z; if (y) this.jump(y); }
  step(dt) {
    const v = this.velocity, b = this.p.body, col = this.p.cols[0], t = b.translation(); v.y = Math.max(-60, v.y - this.ph.game.env.gravity * this.gravity * dt); this.kick.multiplyScalar(Math.exp(-5 * dt));
    v.x = this.wish.x + this.kick.x; v.z = this.wish.z + this.kick.z; const g = this.ground && this.ground.phys, ride = this.grounded && g?.type === 'kinematic' ? g.delta : null;
    const want = { x: v.x * dt + (ride?.x || 0), y: v.y * dt + (ride?.y || 0), z: v.z * dt + (ride?.z || 0) }; if (v.y > 0) this.c.disableSnapToGround(); else this.c.enableSnapToGround(this.snap);
    this.c.computeColliderMovement(col, want, F.EXCLUDE_SENSORS); const m = this.c.computedMovement(); const was = this.grounded; this.grounded = this.c.computedGrounded() && v.y <= 0;
    if (v.y > 0 && m.y < want.y * 0.4) v.y = 0; const fall = v.y; if (this.grounded && v.y < 0) v.y = 0; this.airTime = this.grounded ? 0 : this.airTime + dt;
    b.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    const h = this.grounded ? this.ph.raycast({ x: t.x + m.x, y: t.y + m.y + this.radius, z: t.z + m.z }, V.set(0, -1, 0), this.radius + 0.4, { ignore: this.p.e }) : null; this.ground = h?.entity || null; this.groundNormal = h?.normal || null;
    const e = this.p.e, game = this.ph.game; if (this.grounded && !was) game._send(e, 'onLand', -fall);
    for (let i = 0; i < this.c.numComputedCollisions(); i++) { const k = this.c.computedCollision(i), o = k?.collider && this.ph.by.get(k.collider.handle); if (o && !o.dead) { const n = new THREE.Vector3().copy(k.normal1); game._send(e, 'onTouch', o, n); game._send(o, 'onTouched', e, n); } }
  }
  free() { this.ph.world.removeCharacterController(this.c); }
}
