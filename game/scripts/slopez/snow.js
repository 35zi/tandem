// The snow surface: groomed corduroy, wind-packed powder, blue light inside, glitter, rock on steep faces.
import { THREE, fbm } from 'tandem';

let tex; // r,g = slope of the surface, b = height, a = fine grain. Tiles.
export function noiseTexture() {
  if (tex) return tex; const N = 512, H = new Float32Array(N * N), D = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = fbm(x / 64, y / 64, 5, 5, 8);
  const at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; D[i] = Math.max(0, Math.min(255, 128 + (at(x + 1, y) - at(x - 1, y)) * 1700)); D[i + 1] = Math.max(0, Math.min(255, 128 + (at(x, y + 1) - at(x, y - 1)) * 1700)); D[i + 2] = H[y * N + x] * 255; D[i + 3] = Math.random() * 255; }
  tex = new THREE.DataTexture(D, N, N); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; return tex;
}
const live = new Set(); export const snowTime = (t, wind) => { for (const m of live) { m.userData.u.time.value = t; } };
/** o: { ice, tint, rock }. Attributes on the mesh: groom (0..1), glow (lamp light), run (metres down, metres across). */
export function snowMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.78, metalness: 0, side: o.side || THREE.FrontSide }), u = { tN: { value: noiseTexture() }, time: { value: 0 }, rockCol: { value: new THREE.Color(o.rock || '#4a4a50') }, iceK: { value: o.ice || 0 }, lampCol: { value: new THREE.Color('#ffd9a0') }, drift: { value: o.drift ?? 0.5 } }; m.userData.u = u; live.add(m); m.addEventListener('dispose', () => live.delete(m));
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 info; varying vec3 vW, vNw; varying vec4 vInfo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 ww = vec4(position, 1.); vec3 nn = normal;\n#ifdef USE_INSTANCING\nww = instanceMatrix * ww; nn = mat3(instanceMatrix) * nn;\n#endif\nvW = (modelMatrix * ww).xyz; vNw = normalize(mat3(modelMatrix) * nn); vInfo = info;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW, vNw; varying vec4 vInfo; uniform sampler2D tN; uniform float time, iceK, drift; uniform vec3 rockCol, lampCol; float gSnow, gGlint, gThin;
      float hs(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 N = normalize(vNw); float dist = length(vViewPosition); vec2 xz = vW.xz;
      vec4 n1 = texture2D(tN, xz / 23.), n2 = texture2D(tN, xz / 5.3 + .37), n3 = texture2D(tN, xz / 1.25 + .71), nBig = texture2D(tN, xz / 160.);
      float groom = vInfo.x; vec2 sl = (n1.rg - .5) * mix(.62, .10, groom) + (n2.rg - .5) * mix(.55, .10, groom) * smoothstep(160., 30., dist) + (n3.rg - .5) * mix(.34, .16, groom) * smoothstep(40., 8., dist);
      float cv = vInfo.w * 6.2831853 / .16, fade = smoothstep(1.4, .3, fwidth(cv)) * groom; sl.x += cos(cv) * .34 * fade; float grv = .5 + .5 * sin(cv);
      float steepN = N.y + (nBig.b - .5) * .34 + (n1.b - .5) * .26; gSnow = vInfo.z > .5 ? 1. : smoothstep(.60, .69, steepN);
      #ifdef FAR
        vec4 f1 = texture2D(tN, xz / 2100.), f2 = texture2D(tN, vec2(vW.x + vW.z * .6, vW.y * 1.6 - vW.z * .4) / 640.), f3 = texture2D(tN, vec2(vW.x - vW.z, vW.y * 2.2) / 170.); sl = (f1.rg - .5) * .5 + (f2.rg - .5) * 1.5 + (f3.rg - .5) * .8; gSnow = smoothstep(.50, .60, N.y + (f2.b - .5) * .75 + (f3.b - .5) * .5);
      #endif 
      vec3 rk = rockCol * (.55 + .9 * texture2D(tN, vec2(vW.x + vW.z, vW.y * 2.4) / 14.).b) * (.75 + .5 * texture2D(tN, vec2(vW.x - vW.z, vW.y * 5.) / 3.1).b); rk *= .7 + .6 * texture2D(tN, vec2(vW.x * 1.3 + vW.z, vW.y * 2.) / 1.1).b; vec2 rs = (texture2D(tN, vec2(vW.x + vW.z, vW.y * 1.7) / 6.).rg - .5) * 1.5;
      vec3 white = mix(vec3(.90, .935, .985), vec3(.955, .97, .99), n1.b); white *= mix(1., .965 + .035 * grv, fade); white *= 1. - .07 * (1. - groom) * smoothstep(.55, .3, n2.b);
      float ice = iceK * smoothstep(.93, .72, N.y) * smoothstep(.40, .58, texture2D(tN, vec2(vW.x + vW.z, vW.y * 3.) / 19.).b + .1); white = mix(white, vec3(.36, .72, .88), ice * .75);
      // snow blown along the ground
      float st = texture2D(tN, vec2(xz.x * .016 + time * .055, xz.y * .07 + time * .02)).b * texture2D(tN, vec2(xz.x * .035 + time * .10, xz.y * .11)).b; white += drift * smoothstep(.30, .46, st) * .07;
      diffuseColor.rgb = mix(rk, white, gSnow); N = normalize(N + vec3(sl.x, 0., sl.y) * gSnow + vec3(rs.x, rs.y, -rs.x) * (1. - gSnow)); gThin = gSnow;
      // glitter: a few grains in every patch happen to mirror the sun
      float lv = max(0., floor(log2(max(dist, 1.) / 2.6))), cs = 190. / exp2(lv); vec3 cell = floor(vW * cs); float h = hs(cell); vec3 rv = normalize(vec3(h, hs(cell + 7.7), hs(cell + 19.1)) - .5); vec3 Vw = normalize(cameraPosition - vW); gGlint = step(.955, h) * pow(max(0., dot(normalize(rv + N * .7), normalize(Vw + vec3(.2, .6, .1)))), 90.) * gSnow * smoothstep(60., 6., dist);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(.92, mix(.74, .22, ice), gSnow);`)
      .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix * vec4(N, 0.)).xyz);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float nl = dot(normal, directionalLights[0].direction); vec3 sunC = directionalLights[0].color; // light that wanders inside the snow
        reflectedLight.indirectDiffuse += gThin * sunC * diffuseColor.rgb * vec3(.05, .10, .17) * .32 * smoothstep(-.5, .25, nl) * (1. - smoothstep(.2, .9, nl) * .6);
        reflectedLight.directSpecular += gGlint * sunC * vec3(1., .97, .92) * 2.4 * smoothstep(0., .2, nl) * step(.12, dot(reflectedLight.directDiffuse, vec3(.33)));
      #endif
      reflectedLight.indirectDiffuse += diffuseColor.rgb * lampCol * vInfo.y * .62;`);
  };
  if (o.far) m.defines = { ...m.defines, FAR: 1 }; m.customProgramCacheKey = () => "snow" + !!o.far; return m;
}
