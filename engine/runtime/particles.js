import * as THREE from 'three';
import { withDefaults } from './schema.js';

const shared = { height: { value: 800 } };
export const setParticleHeight = h => { shared.height.value = h; };
const mat = d => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: d.additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { height: shared.height },
  vertexShader: `attribute vec4 pcolor; attribute float psize; uniform float height; varying vec4 vC; void main(){ vC = pcolor; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = psize * height * projectionMatrix[1][1] * .5 / max(.05, -m.z); }`,
  fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .25, r) * vC.a; if (a < .004) discard; gl_FragColor = vec4(vC.rgb, a); }' });

/** A pool of particles. Used by the particles component and by game.burst(). */
export class Emitter {
  constructor(data, max) {
    const d = this.d = withDefaults('particles', data); this.max = Math.min(6000, max || Math.ceil(d.rate * d.life * 1.2) + 8); this.n = 0; this.acc = 0; this.on = true;
    const g = new THREE.BufferGeometry(), M = this.max; this.p = new Float32Array(M * 3); this.v = new Float32Array(M * 3); this.c = new Float32Array(M * 4); this.s = new Float32Array(M); this.t = new Float32Array(M); this.life = new Float32Array(M);
    for (const [k, a, n] of [['position', this.p, 3], ['pcolor', this.c, 4], ['psize', this.s, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    this.obj = new THREE.Points(g, mat(d)); this.obj.frustumCulled = false; this.obj.raycast = () => {}; this.a = new THREE.Color(d.color); this.b = new THREE.Color(d.colorEnd);
  }
  emit(count, m) {
    const d = this.d, dir = new THREE.Vector3(), pos = new THREE.Vector3(), cone = Math.cos(d.spread * Math.PI / 180);
    for (let k = 0; k < count && this.n < this.max; k++) {
      const i = this.n++, z = 1 - Math.random() * (1 - cone), a = Math.random() * 6.2832, r = Math.sqrt(Math.max(0, 1 - z * z)); dir.set(r * Math.cos(a), z, r * Math.sin(a));
      pos.set((Math.random() - 0.5) * d.area[0], (Math.random() - 0.5) * d.area[1], (Math.random() - 0.5) * d.area[2]); if (m) { pos.applyMatrix4(m); dir.transformDirection(m); }
      const sp = d.speed * (0.6 + Math.random() * 0.8); this.p.set([pos.x, pos.y, pos.z], i * 3); this.v.set([dir.x * sp, dir.y * sp, dir.z * sp], i * 3); this.t[i] = 0; this.life[i] = d.life * (0.7 + Math.random() * 0.6);
    }
  }
  update(dt, m) {
    const d = this.d; if (this.on && d.rate > 0) { this.acc += d.rate * dt; const n = Math.floor(this.acc); this.acc -= n; this.emit(n, d.local ? null : m); }
    const f = Math.exp(-d.drag * dt);
    for (let i = 0; i < this.n; i++) {
      this.t[i] += dt; if (this.t[i] >= this.life[i]) { const l = --this.n; if (l !== i) { this.p.copyWithin(i * 3, l * 3, l * 3 + 3); this.v.copyWithin(i * 3, l * 3, l * 3 + 3); this.t[i] = this.t[l]; this.life[i] = this.life[l]; } i--; continue; }
      const j = i * 3, k = this.t[i] / this.life[i], c = i * 4; this.v[j + 1] -= d.gravity * dt; for (let q = 0; q < 3; q++) { this.v[j + q] *= f; this.p[j + q] += this.v[j + q] * dt; }
      this.s[i] = d.size + (d.sizeEnd - d.size) * k; this.c[c] = (this.a.r + (this.b.r - this.a.r) * k) * d.glow; this.c[c + 1] = (this.a.g + (this.b.g - this.a.g) * k) * d.glow; this.c[c + 2] = (this.a.b + (this.b.b - this.a.b) * k) * d.glow; this.c[c + 3] = d.opacity * Math.min(1, k * 10) * (1 - k * k);
    }
    const g = this.obj.geometry; g.setDrawRange(0, this.n); if (this.n) for (const k in g.attributes) g.attributes[k].needsUpdate = true;
  }
  dispose() { this.obj.removeFromParent(); this.obj.geometry.dispose(); this.obj.material.dispose(); }
}
