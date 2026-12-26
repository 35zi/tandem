import * as THREE from 'three';
import { BUILD, loadModel, readyModel } from './visuals.js';
import { Physics, initPhysics } from './physics.js';
import { Emitter, setParticleHeight } from './particles.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { COMPONENTS, environment, withDefaults } from './schema.js';
import { overlay, same, vec } from './util.js';

const RAD = Math.PI / 180;

/** Base class for every script. Fill in only the functions you need. */
export class Script {
  /** @type {Entity} */ entity;
  /** @type {Game} */ game;
  start() {} // once, when the object appears
  // update(dt)            every frame
  // lateUpdate(dt)        every frame, after all update() calls (cameras)
  // fixedUpdate(dt)       60 times per second, together with physics
  // onTrigger(other) onTriggerExit(other)       a sensor is involved
  // onCollide(other) onCollideEnd(other)        solid bodies touch
  // onTouch(other, normal) onLand(speed)        this character bumps into something / lands
  // onTouched(character, normal)                a character bumps into this
  // onDestroy()
  get input() { return this.game.input; }
  get audio() { return this.game.audio; }
  get ui() { return this.game.ui; }
  /** Run fn after some seconds, unless this object is gone by then. */
  after(seconds, fn) { return this.game.after(seconds, () => { if (!this.entity.dead) fn.call(this); }); }
}

export class Entity {
  constructor(game, id, raw, data) { this.game = game; this.id = id; this.raw = raw; this.data = data; this.name = data.name || id; this.tags = new Set(data.tags || []); this.obj = new THREE.Group(); this.obj.userData.entity = this; this.parts = {}; this.scripts = {}; this.dead = false; this.active = data.active !== false; this.phys = null; /** Walking controls when it has a character component. */ this.character = null; }
  /** Position relative to the parent. Change it freely, also on physics bodies. */
  get position() { return this.obj.position; }
  set position(p) { this.obj.position.copy(vec(p)); }
  get rotation() { return this.obj.rotation; }
  get scale() { return this.obj.scale; }
  get worldPosition() { return this.obj.getWorldPosition(new THREE.Vector3()); }
  /** The way it faces: -Z. */
  get forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.obj.getWorldQuaternion(new THREE.Quaternion())); }
  get parent() { return this.obj.parent?.userData.entity || null; }
  get children() { return this.obj.children.map(c => c.userData.entity).filter(Boolean); }
  child(name) { let r = null; this.obj.traverse(o => { const e = o.userData.entity; if (!r && e && e !== this && e.name === name) r = e; }); return r; }
  has(tag) { return this.tags.has(tag); }
  /** entity.script('Health') gives the running script, or undefined. */
  script(name) { return this.scripts[name]; }
  /** Call a function on every script that has it: enemy.call('damage', 10). */
  call(fn, ...args) { this.game._send(this, fn, ...args); }
  addScript(name, props = {}) { return this.game._addScript(this, name, props, true); }
  distanceTo(o) { return this.worldPosition.distanceTo(o.worldPosition || o); }
  /** Turn so the front (-Z) points at a spot. */
  lookAt(p) { const t = (p.worldPosition || vec(p)).clone(), me = this.worldPosition; this.obj.lookAt(me.multiplyScalar(2).sub(t)); }
  /** Speed of a dynamic body. Set it with a vector or [x, y, z]. */
  get velocity() { return this.character ? this.character.velocity.clone() : new THREE.Vector3().copy(this.phys?.body.linvel() || { x: 0, y: 0, z: 0 }); }
  set velocity(v) { this.phys?.body.setLinvel(vec(v), true); }
  impulse(x, y, z) { this.phys?.body.applyImpulse(vec(x, y, z), true); }
  spin(x, y, z) { this.phys?.body.setAngvel(vec(x, y, z), true); }
  /** Colour of its mesh. Only this object changes. */
  set color(c) { const m = this.parts.mesh?.obj; if (!m) return; if (!m.userData.own) { m.material = m.material.clone(); m.userData.own = true; } m.material.color.set(c); if (m.material.emissiveIntensity && m.material.emissive.getHex()) m.material.emissive.set(c); }
  set visible(v) { this.obj.visible = v; }
  get visible() { return this.obj.visible; }
  /** Animation of its model: entity.play('Run'). */
  play(name, o) { return this.parts.model?.play(name, o); }
  setActive(on) { this.game._setActive(this, on); }
  destroy() { this.game.destroy(this); }
}

export const EASE = { linear: t => t, in: t => t * t, out: t => 1 - (1 - t) ** 3, inOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2, elastic: t => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * 2.094) + 1), bounce: t => { const n = 7.5625, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + 0.75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + 0.9375 : n * (t -= 2.625 / d) * t + 0.984375; } };

/** Reads project files once: scenes, prefabs and script classes. Shared by the editor and the game. */
export class Project {
  constructor(base) { this.base = base; this.info = {}; this.prefabs = {}; this.classes = {}; this.errors = {}; this.files = []; }
  async load() {
    const get = async f => { const r = await fetch(this.base + f); if (!r.ok) throw new Error(`Missing file: game/${f}`); const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error(`game/${f} is not valid JSON: ${e.message}`); } };
    this.json = get; this.files = await get('files.json'); this.info = await get('project.json');
    await Promise.all(this.files.map(async f => {
      try {
        if (/^prefabs\/.+\.json$/.test(f)) this.prefabs[f.slice(8, -5)] = await get(f);
        else if (/^scripts\/.+\.js$/.test(f)) { const n = f.slice(8, -3), m = await import(new URL(this.base + f, document.baseURI).href); if (m.default?.prototype instanceof Script) { this.classes[n] = m.default; } }
      } catch (e) { const at = e instanceof SyntaxError ? await this._where(f) : ''; this.errors[f] = `${f}${at}: ${e.message}`; console.error(this.errors[f]); }
    }));
    return this;
  }
  // A failed import() does not say which line is wrong, but a script tag does.
  _where(f) { return new Promise(done => { const s = document.createElement('script'), end = v => { removeEventListener('error', on); s.remove(); done(v); }, on = e => { e.preventDefault(); const file = (e.filename || '').split('?')[0]; end(`${file.endsWith(f) ? '' : ' (in ' + file.split('/').pop() + ')'}:${e.lineno}:${e.colno}`); }; addEventListener('error', on); s.type = 'module'; s.src = this.base + f + '?check'; document.head.append(s); setTimeout(() => end(''), 1200); }); }
  scene(name) { return this.json(`scenes/${name}.json`); }
  /** Turn {prefab: 'coin', ...changes} into full objects: [[id, raw, data], ...] with the root first. */
  expand(id, raw) {
    if (!raw.prefab) return [[id, raw, raw]]; const p = this.prefabs[raw.prefab]; if (!p) { console.error(`Prefab not found: ${raw.prefab}`); return [[id, raw, { ...raw, components: { mesh: { shape: 'box', color: '#ff00c8' } } }]]; }
    const ids = Object.keys(p.entities), root = ids.find(k => !p.entities[k].parent) || ids[0], out = [], { prefab, ...changes } = raw; const base = { ...p.entities[root] }; delete base.pos; out.push([id, raw, { ...overlay(base, changes), prefab }]);
    for (const k of ids) if (k !== root) { const e = p.entities[k]; const on = e.components?.scatter?.on, e2 = on && ids.includes(on) ? overlay(e, { components: { scatter: { on: on === root ? id : `${id}/${on}` } } }) : e; for (const [i, r, d] of this.expand(`${id}/${k}`, e2)) out.push([i, r, i === `${id}/${k}` ? { ...d, parent: !d.parent || d.parent === root ? id : `${id}/${d.parent}` } : d]); }
    return out;
  }
}

/** A running (or edited) world. */
export class Game {
  constructor({ view, project, mode = 'play', host }) {
    this.view = view; this.project = project; this.mode = mode; this.playing = mode === 'play'; this.scene = new THREE.Scene(); this.entities = new Map(); this.env = environment({}); this.time = 0; this.fixedTime = 0; this.timeScale = 1; this.paused = false; this.frame = 0;
    this._timers = []; this._tweens = []; this._bursts = []; this._events = {}; this._dead = []; this._n = 0; this._cam = new THREE.PerspectiveCamera(60, 1, 0.1, 2000); this._cam.position.set(8, 6, 10); this._cam.lookAt(0, 0, 0); this._shake = 0; const self = this;
    this.camera = { three: this._cam, entity: null, /** Look through this entity. */ use(e) { this.entity = e; }, /** Shake it: 0.2 is small, 1 is wild. */ shake(a = 0.4) { self._shake = Math.max(self._shake, a); } };
    if (this.playing) { this.input = new Input(host || view.canvas, project.info.actions); this.audio = new Audio(project.base); this.ui = new UI(host || view.canvas.parentElement); }
  }
  /** A model finished loading: things standing on it can be placed now. */
  onVisual(e) { if (!this.playing) for (const x of this.entities.values()) if (x.data.components?.scatter?.on === e.id) x.parts.scatter?.fill(); }
  url(p) { return this.project.base + p; }

  // ---- loading
  async load(data) {
    if (typeof data === 'string') { this.sceneName = data; data = await this.project.scene(data); }
    this.data = data; this.env = environment(data.environment); this.view.attach(this.scene, data.environment);
    if (this.playing) { await initPhysics(); this.physics = new Physics(this); const src = new Set(), dig = es => { for (const e of Object.values(es || {})) for (const k of ['model', 'scatter']) if (e.components?.[k]?.src) src.add(e.components[k].src); }; dig(data.entities); Object.values(this.project.prefabs).forEach(p => dig(p.entities)); await Promise.all([...src].map(s => loadModel(this.url('assets/' + s)).catch(e => console.error(e.message)))); }
    this._make(Object.entries(data.entities || {})); return this;
  }
  /** Change scene while playing. */
  async loadScene(name) { if (this._loading) return; this._loading = true; await this.ui.fade(1, 0.25); for (const e of [...this.entities.values()]) if (!e.parent) this.destroy(e); this._bury(); this.physics.dispose(); this._timers = []; this._tweens = []; this.ui.clear(); this._events = {}; this.camera.entity = null; await this.load(name); this._loading = false; this.ui.fade(0, 0.35); }

  _make(list, parent) {
    const made = [];
    for (const [id, raw] of list) for (const [i, r, d] of this.project.expand(id, raw)) { const e = new Entity(this, i, r, d); this.entities.set(i, e); made.push(e); }
    for (const e of made) { const p = e.data.parent && this.entities.get(e.data.parent); this._place(e); (p ? p.obj : parent ? parent.obj : this.scene).add(e.obj); }
    for (const e of made) { e.obj.updateWorldMatrix(true, false); this._build(e); }
    this.scene.updateMatrixWorld(true); for (const e of made) e.parts.scatter?.fill();
    if (this.playing) { for (const e of made) if (e.active) this.physics.add(e); for (const e of made) for (const n in e.data.scripts || {}) this._addScript(e, n, e.data.scripts[n]); for (const e of made) { e.parts.sound?.start(); this._begin(e); } }
    for (const e of made) if (!e.active) { e.active = true; this._setActive(e, false); }
    return made;
  }
  _place(e) { const d = e.data; e.obj.position.fromArray(d.pos || [0, 0, 0]); e.obj.rotation.set(...(d.rot || [0, 0, 0]).map(a => a * RAD), 'YXZ'); e.obj.scale.fromArray(d.scale || [1, 1, 1]); }
  _build(e) {
    for (const [k, v] of Object.entries(e.data.components || {})) {
      if (!COMPONENTS[k]) { console.error(`${e.name}: there is no component called "${k}"`); continue; } if (!BUILD[k]) continue;
      try { const p = BUILD[k](withDefaults(k, v), e, this); e.parts[k] = p; if (p.obj) e.obj.add(p.obj); } catch (x) { console.error(`${e.name}, ${k}: ${x.message}`); }
    }
    if (this.playing && e.data.components?.camera && !this.camera.entity && e.active) this.camera.entity = e;
  }
  _unbuild(e) { for (const p of Object.values(e.parts)) { p.dispose?.(); p.obj?.removeFromParent(); } e.parts = {}; }

  // ---- editing: apply new scene data and rebuild only what changed
  apply(data) {
    const old = this.data, now = new Map(); if (!same(old.environment, data.environment)) { this.env = environment(data.environment); if (this.view.scene === this.scene) this.view.setEnv(data.environment); } this.data = data;
    for (const [id, raw] of Object.entries(data.entities || {})) for (const [i, r, d] of this.project.expand(id, raw)) now.set(i, [r, d]);
    const drop = [...this.entities.values()].filter(e => !now.has(e.id)); for (const e of drop) { for (const c of e.children) if (now.has(c.id)) this.scene.add(c.obj); this._unbuild(e); e.obj.removeFromParent(); this.entities.delete(e.id); }
    const build = [], ground = new Set(drop.map(e => e.id));
    for (const [i, [r, d]] of now) { let e = this.entities.get(i), b = false; if (!e) { e = new Entity(this, i, r, d); this.entities.set(i, e); b = true; } else { b = !same(e.data.components, d.components) || !same(e.data.scale, d.scale); if (b || !same(e.data.pos, d.pos) || !same(e.data.rot, d.rot)) ground.add(i); } Object.assign(e, { raw: r, data: d, name: d.name || i, tags: new Set(d.tags || []), active: d.active !== false }); if (b) build.push(e); }
    for (const e of this.entities.values()) { const p = this.entities.get(e.data.parent); const po = p ? p.obj : this.scene; if (e.obj.parent !== po) po.add(e.obj); this._place(e); e.obj.visible = e.active; }
    this.scene.updateMatrixWorld(true); for (const e of build) { this._unbuild(e); this._build(e); } this.scene.updateMatrixWorld(true);
    for (const e of this.entities.values()) if (e.parts.scatter && (build.includes(e) || ground.has(e.id) || ground.has(e.data.components.scatter.on))) e.parts.scatter.fill();
  }

  // ---- scripts
  _addScript(e, name, props, now) {
    const C = this.project.classes[name]; if (!C) { console.error(this.project.errors[`scripts/${name}.js`] ? `${e.name}: ${name} has an error and is off` : `${e.name}: script not found: scripts/${name}.js`); return; }
    let s; try { s = new C(); } catch (x) { this._fail(name, x); return; } s.entity = e; s.game = this; const defs = C.props || {};
    for (const k in defs) { const d = defs[k], o = d && typeof d === 'object' && !Array.isArray(d), v = props?.[k] ?? (o ? d.def : d); s[k] = o && d.type === 'entity' ? null : structuredClone(v); if (o && d.type === 'entity') s._refs = { ...s._refs, [k]: v }; }
    for (const k in props) if (!(k in defs)) s[k] = props[k]; s._name = name; e.scripts[name] = s; if (now) this._begin(e); return s;
  }
  _begin(e) { for (const s of Object.values(e.scripts)) if (!s._on) { s._on = true; for (const k in s._refs) s[k] = this.find(s._refs[k]); this._try(s, 'start'); } }
  _fail(name, x) { const at = (x.stack || '').match(/scripts\/([\w-]+\.js)[^:]*:(\d+)/); console.error(`${at ? at[1] + ':' + at[2] : name}: ${x.message}`); }
  _try(s, fn, ...a) { if (s._off || typeof s[fn] !== 'function') return; try { const r = s[fn](...a); if (r?.catch) r.catch(x => this._fail(s._name, x)); } catch (x) { this._fail(s._name, x); s._bad = (s._bad || 0) + 1; if (s._bad >= 5) { s._off = true; console.error(`${s._name} on "${s.entity.name}" is turned off after 5 errors`); } } }
  _scripts(fn, dt) { for (const e of [...this.entities.values()]) if (e.active && !e.dead) for (const k in e.scripts) if (e.scripts[k]._on) this._try(e.scripts[k], fn, dt); }
  _send(e, fn, ...a) { if (!e.dead) for (const k in e.scripts) this._try(e.scripts[k], fn, ...a); }

  // ---- for scripts
  /** Find by name or id. */
  find(n) { if (!n) return null; return this.entities.get(n) || [...this.entities.values()].find(e => e.name === n && !e.dead) || null; }
  withTag(t) { return [...this.entities.values()].filter(e => e.tags.has(t) && !e.dead); }
  /** Make a new object: spawn('coin', {pos: [0, 1, 0]}) for a prefab, or spawn({components: {...}}) from data. */
  spawn(what, o = {}) { const { parent, ...rest } = o; for (const k of ['pos', 'rot', 'scale']) if (rest[k]?.isVector3) rest[k] = rest[k].toArray(); const raw = typeof what === 'string' ? { ...rest, prefab: what } : { ...what, ...rest }; if (typeof what === 'string' && !this.project.prefabs[what]) { console.error(`Prefab not found: ${what}`); return null; } return this._make([[`${typeof what === 'string' ? what : 'spawn'}#${++this._n}`, raw]], parent)[0]; }
  destroy(e) { if (!e || e.dead) return; for (const c of e.children) this.destroy(c); this._send(e, 'onDestroy'); e.dead = true; e.obj.visible = false; this._dead.push(e); }
  _bury() { for (const e of this._dead) { this.physics?.remove(e); this._unbuild(e); e.obj.removeFromParent(); this.entities.delete(e.id); if (this.camera.entity === e) this.camera.entity = null; } this._dead = []; }
  _setActive(e, on) { if (e.active === on) return; e.active = on; e.obj.visible = on; e.parts.particles?.sleep(!on); if (this.playing) { if (on) this.physics.add(e); else this.physics.remove(e); } for (const c of e.children) this._setActive(c, on && c.data.active !== false); }
  after(s, fn) { const t = { at: this.time + s, fn }; this._timers.push(t); return () => { t.fn = null; }; }
  every(s, fn) { let stop = false; const go = () => { if (!stop) { fn(); this.after(s, go); } }; this.after(s, go); return () => { stop = true; }; }
  wait(s) { return new Promise(r => this.after(s, r)); }
  /** tween(entity.position, {y: 5}, 0.5, 'out'). Easings: linear in out inOut back elastic bounce. */
  tween(o, to, s = 0.4, ease = 'out') { return new Promise(done => { this._tweens = this._tweens.filter(t => t.o !== o || !Object.keys(to).some(k => k in t.to)); this._tweens.push({ o, to, from: Object.fromEntries(Object.keys(to).map(k => [k, o[k]])), t: 0, s, e: EASE[ease] || EASE.out, done }); }); }
  /** One puff of particles: burst(position, {count: 30, color: '#fff', speed: 6}). */
  burst(at, o = {}) { const n = o.count || 24, em = new Emitter({ rate: 0, spread: 180, speed: 5, life: 0.6, size: 0.25, gravity: 6, drag: 1.5, area: [0.2, 0.2, 0.2], glow: 2, ...o, colorEnd: o.colorEnd || o.color }, n); em.emit(n, new THREE.Matrix4().setPosition(at.worldPosition || vec(at))); this.scene.add(em.obj); this._bursts.push(em); }
  on(name, fn) { (this._events[name] ||= []).push(fn); return () => { this._events[name] = (this._events[name] || []).filter(f => f !== fn); }; }
  emit(name, ...a) { for (const f of [...(this._events[name] || [])]) try { f(...a); } catch (x) { this._fail('event ' + name, x); } }
  /** First solid thing along a line: {entity, point, normal, distance} or null. */
  raycast(from, dir, max, o) { return this.physics.raycast(vec(from), vec(dir), max, o); }
  overlap(at, r) { return this.physics.overlap(vec(at), r); }
  /** What is under the mouse, or under a point on the screen (-1..1). */
  pick(max = 200, m = this.input.mouse, o) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(m.x, m.y), this._cam); return this.raycast(r.ray.origin, r.ray.direction, max, o); }
  _key(k) { return `tandem:${this.project.info.name || 'game'}:${k}`; }
  /** Remember something on this PC. */
  save(k, v) { try { localStorage.setItem(this._key(k), JSON.stringify(v)); } catch (e) { console.warn('Could not save: ' + e.message); } }
  saved(k, def = null) { try { const v = localStorage.getItem(this._key(k)); return v === null ? def : JSON.parse(v); } catch { return def; } }

  // ---- every frame
  tick(real) {
    real = Math.min(real, 0.1); this.frame++; const go = this.playing && !this.paused && !this._loading, dt = go ? real * this.timeScale : this.playing ? 0 : real;
    if (go) {
      this.input._begin(real); this.time += dt; this.physics.update(dt); this._scripts('update', dt);
      for (const t of this._timers) if (t.fn && this.time >= t.at) { const f = t.fn; t.fn = null; try { f(); } catch (x) { this._fail('timer', x); } } this._timers = this._timers.filter(t => t.fn);
      for (const t of [...this._tweens]) { t.t = Math.min(1, t.t + dt / t.s); const k = t.e(t.t); for (const p in t.to) t.o[p] = t.from[p] + (t.to[p] - t.from[p]) * k; if (t.t >= 1) { this._tweens.splice(this._tweens.indexOf(t), 1); t.done(); } }
      this._scripts('lateUpdate', dt); this.input._end(); this._bury();
    }
    if (dt > 0) { this.scene.updateMatrixWorld(); for (const e of this.entities.values()) if (e.active) for (const k in e.parts) e.parts[k].update?.(dt); for (const b of [...this._bursts]) { b.update(dt); if (!b.n) { b.dispose(); this._bursts.splice(this._bursts.indexOf(b), 1); } } }
    if (this.playing) this._look(real);
  }
  _look(dt) {
    const c = this._cam, e = this.camera.entity; if (e && !e.dead) { const d = withDefaults('camera', e.data.components?.camera); e.obj.updateWorldMatrix(true, false); e.obj.matrixWorld.decompose(c.position, c.quaternion, new THREE.Vector3()); const fov = e.fov ?? d.fov; if (c.fov !== fov || c.near !== d.near || c.far !== d.far) { c.fov = fov; c.near = d.near; c.far = d.far; c.updateProjectionMatrix(); } }
    if (this._shake > 0.001) { const t = performance.now() / 1000, a = this._shake; c.position.x += Math.sin(t * 71) * a * 0.25; c.position.y += Math.sin(t * 83 + 1) * a * 0.25; c.rotateZ(Math.sin(t * 61 + 2) * a * 0.03); this._shake *= Math.exp(-7 * dt); }
    c.updateMatrixWorld(); this.audio._update(c);
  }
  render(camera, dt) { setParticleHeight(this.view.renderer.domElement.height); this.view.render(camera || this._cam, dt); }
  dispose() { for (const e of this.entities.values()) this._unbuild(e); this._bursts.forEach(b => b.dispose()); this.entities.clear(); this.physics?.dispose(); this.input?.dispose(); this.audio?.dispose(); this.ui?.dispose(); if (this.view.scene === this.scene) this.view.detach(); }
}
