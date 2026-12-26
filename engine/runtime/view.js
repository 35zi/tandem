import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { environment } from './schema.js';
import { setAnisotropy } from './materials.js';

const QUALITY = { low: { px: 0.8, samples: 0, shadow: 1024, ao: false }, medium: { px: 1, samples: 2, shadow: 2048, ao: true }, high: { px: 1.5, samples: 4, shadow: 4096, ao: true } };
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// Draws the world, then adds soft corner shade, colour grading and a vignette in one go.
class WorldPass extends Pass {
  constructor(view) {
    super(); this.view = view; this.needsSwap = true;
    this.ao = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { tDepth: { value: null }, P: { value: new THREE.Matrix4() }, Pi: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, radius: { value: 0.7 } }, fragmentShader: `
      varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 P, Pi; uniform vec2 res; uniform float radius;
      vec3 at(vec2 u){ vec4 v = Pi * vec4(u * 2. - 1., texture2D(tDepth, u).x * 2. - 1., 1.); return v.xyz / v.w; }
      void main(){
        if (texture2D(tDepth, vUv).x >= .99999) { gl_FragColor = vec4(1.); return; }
        vec2 px = 1. / res; vec3 p = at(vUv);
        vec3 r = at(vUv + vec2(px.x, 0.)) - p, l = p - at(vUv - vec2(px.x, 0.)), t = at(vUv + vec2(0., px.y)) - p, b = p - at(vUv - vec2(0., px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
        float R = min(.12, radius * P[1][1] * .5 / -p.z), occ = 0.;
        for (int i = 0; i < 14; i++) {
          float k = (float(i) + .5) / 14.; a += 2.39996;
          vec3 v = at(vUv + vec2(cos(a) * res.y / res.x, sin(a)) * k * R) - p; float d = dot(v, v);
          occ += max(0., dot(n, v) / sqrt(d + 1e-5) - .12 + p.z * .0008) * smoothstep(1., .2, d / (radius * radius));
        }
        gl_FragColor = vec4(vec3(clamp(1. - occ * 2.1 / 14., 0., 1.)), 1.);
      }` }));
    this.mix = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { tColor: { value: null }, tAO: { value: null }, tDepth: { value: null }, px: { value: new THREE.Vector2() }, ao: { value: 0 }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0 }, near: { value: 0.1 }, far: { value: 1000 } }, fragmentShader: `
      varying vec2 vUv; uniform sampler2D tColor, tAO, tDepth; uniform vec2 px; uniform float ao, sat, con, vig, near, far;
      float lin(vec2 u){ float z = texture2D(tDepth, u).x; return near * far / (far - z * (far - near)); }
      void main(){
        vec3 c = min(texture2D(tColor, vUv).rgb, vec3(9.));
        if (ao > 0.) {
          float d = lin(vUv), s = 0., w = 0.;
          for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 u = vUv + (vec2(x, y) + .5) * px; float k = 1. / (1e-3 + abs(lin(u) - d) / d * 40. + .05); s += texture2D(tAO, u).r * k; w += k; }
          c *= mix(1., pow(s / w, 1.3), ao * smoothstep(120., 30., d));
        }
        float l = dot(c, vec3(.2126, .7152, .0722)); c = max(vec3(0.), mix(vec3(l), c, sat)); c = pow(c / .18, vec3(con)) * .18;
        vec2 q = vUv - .5; c *= 1. - vig * smoothstep(.12, .62, dot(q, q) * 1.35);
        gl_FragColor = vec4(c, 1.);
      }` }));
  }
  setSize(w, h) {
    const s = this.view.q.samples; this.rt?.dispose(); this.rt?.depthTexture?.dispose(); this.aoRT?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: s, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.aoRT = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { depthBuffer: false });
  }
  render(r, write) {
    const { scene, camera, env, q } = this.view; r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    const useAO = q.ao && env.ao > 0, m = this.mix.material.uniforms;
    if (useAO) { const a = this.ao.material.uniforms; a.tDepth.value = this.rt.depthTexture; a.P.value.copy(camera.projectionMatrix); a.Pi.value.copy(camera.projectionMatrixInverse); a.res.value.set(this.aoRT.width, this.aoRT.height); r.setRenderTarget(this.aoRT); this.ao.render(r); }
    m.tColor.value = this.rt.texture; m.tAO.value = this.aoRT.texture; m.tDepth.value = this.rt.depthTexture; m.px.value.set(1 / this.aoRT.width, 1 / this.aoRT.height); m.ao.value = useAO ? env.ao : 0; m.sat.value = env.saturation; m.con.value = env.contrast; m.vig.value = env.vignette; m.near.value = camera.near; m.far.value = camera.far;
    r.setRenderTarget(this.renderToScreen ? null : write); this.mix.render(r);
  }
}

const domeMaterial = () => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() }, disc: { value: 1 }, clouds: { value: 0 }, stars: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; gl_Position.z *= .999999; }',
  fragmentShader: `varying vec3 d; uniform vec3 top, horizon, ground, sun, sunColor; uniform float disc, clouds, stars, time;
    float h(vec2 p){ vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
    void main(){
      vec3 v = normalize(d); float y = v.y; vec3 c = y > 0. ? mix(horizon, top, pow(smoothstep(0., .75, y), .62)) : mix(horizon, ground, smoothstep(0., .22, -y));
      float s = max(0., dot(v, sun)); c += sunColor * (pow(s, 8.) * .1 + pow(s, 90.) * .28) * smoothstep(-.12, .08, sun.y);
      if (stars > 0. && y > 0.) { vec3 q = v * 85., g = floor(q), w = fract(g * vec3(.1031, .1030, .0973)); w += dot(w, w.yxz + 33.33); w = fract((w.xxy + w.yxx) * w.zyx); float k = fract((w.x + w.y) * w.z * 7.3), r = length(fract(q) - .25 - w * .5); c += step(.9, k) * smoothstep(.10 + .12 * w.y * w.y, .02, r) * stars * smoothstep(0., .25, y) * (.35 + 1.5 * w.x * w.x) * (.75 + .25 * sin(time * 2. + w.z * 60.)) * mix(vec3(.75, .85, 1.), vec3(1., .93, .82), w.y); }
      c += sunColor * smoothstep(.9992, .9996, s) * 9. * disc * step(0., y);
      if (clouds > 0. && y > .015) { vec2 p = v.xz / (y + .16) * 1.35 + time * .006; float f = fb(p + fb(p * 1.7) * .35), k = smoothstep(1. - clouds * .78, 1.12 - clouds * .55, f + .22) * smoothstep(.015, .2, y);
        float lit = clamp((f - fb(p + sun.xz * .22)) * 2.6 + .62, 0., 1.); c = mix(c, mix(mix(horizon, top, .35) * .8, vec3(1.) * (.55 + max(0., sun.y)) + sunColor * .35, lit), k * .92); }
      gl_FragColor = vec4(c, 1.);
    }` });

/** The renderer: sky, sun, shadows and post effects. One View is shared by the editor and the running game. */
export class View {
  constructor(canvas) {
    this.canvas = canvas; this.q = QUALITY.high; this.mode = 'auto'; this.env = environment({});
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.autoClear = false; setAnisotropy(r.capabilities.getMaxAnisotropy());
    this.pmrem = new THREE.PMREMGenerator(r);
    this.composer = new EffectComposer(r); this.world = new WorldPass(this); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.6, 1); this.output = new OutputPass();
    for (const p of [this.world, this.bloom, this.output]) this.composer.addPass(p);
    this.overlay = null; this.w = this.h = 0; this.slow = 0; this.fps = 60; this.time = 0;
  }
  setQuality(mode) { this.mode = mode; this.q = QUALITY[mode] || QUALITY.high; this.w = 0; this.slow = 0; if (this.sun) this._shadowSize(); }
  _shadowSize() { const s = this.sun.shadow; s.mapSize.set(this.q.shadow, this.q.shadow); s.map?.dispose(); s.map = null; }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, px = Math.min(this.q.px, Math.max(1, devicePixelRatio)) * (this.q.px < 1 ? this.q.px : 1);
    if (!w || !h || (w === this.w && h === this.h && px === this.px)) return; this.w = w; this.h = h; this.px = px;
    this.renderer.setPixelRatio(px); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(px); this.composer.setSize(w, h);
  }
  /** Connect a scene: adds sun, sky and fog to it. */
  attach(scene, env) {
    if (this.scene === scene) { this.setEnv(env); return; }
    this.detach(); this.scene = scene;
    const sun = this.sun = new THREE.DirectionalLight('#fff', 1); sun.castShadow = true; sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.04; this._shadowSize(); scene.add(sun, sun.target);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), domeMaterial()); this.dome.frustumCulled = false; this.dome.renderOrder = -1000; this.dome.raycast = () => {}; scene.add(this.dome);
    this.setEnv(env);
  }
  detach() { if (!this.scene) return; this.scene.remove(this.sun, this.sun.target, this.dome); if (this.sky) { this.scene.remove(this.sky); this.sky.dispose(); this.sky = null; } this.sun.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); this.scene = null; }
  setEnv(data) {
    const e = this.env = environment(data), s = this.scene, r = this.renderer, el = e.sunHeight * Math.PI / 180, az = e.sunTurn * Math.PI / 180;
    const dir = this.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    this.sun.color.set(e.sunColor); this.sun.intensity = e.sunPower * Math.max(0, Math.min(1, (e.sunHeight + 4) / 8)); this.sun.visible = this.sun.intensity > 0;
    const c = this.sun.shadow.camera, R = e.shadowRange; c.left = c.bottom = -R; c.right = c.top = R; c.near = 0.5; c.far = 400; c.updateProjectionMatrix(); this.sun.shadow.radius = 2.2;
    s.fog = e.fog ? new THREE.Fog(e.fogColor, e.fogStart, e.fogEnd) : null;
    const u = this.dome.material.uniforms, flat = e.sky === 'color'; u.top.value.set(e.top); u.horizon.value.set(flat ? e.top : e.horizon); u.ground.value.set(flat ? e.top : e.ground); u.sun.value.copy(dir); u.sunColor.value.set(e.sunColor).multiplyScalar(flat ? 0 : 1); u.clouds.value = flat ? 0 : e.clouds; u.stars.value = flat ? 0 : e.stars;
    if (e.sky === 'real' && !this.sky) { this.sky = new Sky(); this.sky.scale.setScalar(1000); this.sky.renderOrder = -1000; this.sky.raycast = () => {}; s.add(this.sky); }
    if (this.sky) { this.sky.visible = e.sky === 'real'; const k = this.sky.material.uniforms; k.sunPosition.value.copy(dir); k.cloudCoverage.value = e.clouds * 0.8; k.cloudDensity.value = e.clouds; }
    this.dome.visible = e.sky !== 'real';
    // Light from the sky: photograph the sky itself, so shadows and reflections match it.
    const envScene = new THREE.Scene(), ball = (e.sky === 'real' ? this.sky : this.dome), parent = ball.parent; u.disc.value = 0; if (this.sky) this.sky.material.uniforms.showSunDisc.value = 0;
    envScene.add(ball); const old = this.envRT, tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; this.envRT = this.pmrem.fromScene(envScene, 0, 0.1, 2000); r.toneMapping = tm; parent.add(ball); old?.dispose(); u.disc.value = 1; if (this.sky) this.sky.material.uniforms.showSunDisc.value = 1;
    s.environment = this.envRT.texture; s.environmentIntensity = e.skyLight * 0.55;
    r.toneMapping = { agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, none: THREE.LinearToneMapping }[e.tone]; r.toneMappingExposure = e.exposure * (e.tone === 'agx' ? 1.25 : 1);
    this.bloom.strength = e.bloom; this.bloom.threshold = e.bloomFrom; this.bloom.enabled = e.bloom > 0;
  }
  render(camera, dt) {
    if (!this.scene) return; this.resize(); if (!this.w) return; this.camera = camera; this.time += dt;
    const a = this.w / this.h; if (camera.aspect !== a) { camera.aspect = a; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // The shadow box follows the camera and moves in whole texels, so edges do not shimmer.
    const R = this.env.shadowRange, e = camera.matrixWorld.elements, f = new THREE.Vector3(e[12] - e[8] * R * 0.55, e[13] - e[9] * R * 0.55, e[14] - e[10] * R * 0.55), tx = (R * 2) / this.q.shadow;
    const m = new THREE.Matrix4().lookAt(this.sunDir, new THREE.Vector3(), Math.abs(this.sunDir.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)), inv = m.clone().invert();
    f.applyMatrix4(inv); f.x = Math.round(f.x / tx) * tx; f.y = Math.round(f.y / tx) * tx; f.applyMatrix4(m); this.sun.target.position.copy(f); this.sun.position.copy(f).addScaledVector(this.sunDir, 200);
    this.dome.material.uniforms.time.value = this.time; if (this.sky) { this.sky.position.set(e[12], e[13], e[14]); this.sky.material.uniforms.time.value = this.time; }
    this.renderer.info.reset(); this.composer.render(dt);
    if (this.overlay) { this.renderer.setRenderTarget(null); this.renderer.clearDepth(); this.renderer.render(this.overlay, camera); }
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    if (this.mode === 'auto' && document.visibilityState === 'visible' && dt < 0.2) { this.slow = this.fps < 42 ? this.slow + dt : 0; if (this.slow > 4 && this.q !== QUALITY.low) { this.q = this.q === QUALITY.high ? QUALITY.medium : QUALITY.low; this.w = 0; this.slow = 0; this._shadowSize(); console.info('Tandem: lowered the graphics to keep the game smooth'); } }
  }
  get stats() { const i = this.renderer.info; return { fps: Math.round(this.fps), calls: i.render.calls, triangles: i.render.triangles, quality: Object.keys(QUALITY).find(k => QUALITY[k] === this.q) }; }
}
