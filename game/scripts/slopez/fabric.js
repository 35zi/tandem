// Cloth that looks like cloth: weave, seams, colour blocks, patterns and prints. The pattern is glued to the
// garment's rest shape (attribute "rest", metres), so it follows every fold.
import { THREE } from 'tandem';

export const PATTERNS = ['solid', 'stripes', 'camo', 'tiedye', 'flames', 'checker', 'leopard', 'galaxy', 'topo', 'plaid', 'splatter', 'fade', 'waves', 'knit'];

export const NOISE = `
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float f3(vec3 p){ return n3(p) * .5 + n3(p * 2.03 + 3.1) * .27 + n3(p * 4.1 + 7.7) * .15 + n3(p * 8.3) * .08; }`;

const PATTERN = `
vec3 paint(vec3 p, vec3 m){
  vec3 a = c1, b = c2, c = c3; float px = max(fwidth(p.x) + fwidth(p.y) + fwidth(p.z), 1e-4);
  vec3 q = p * patScale; vec3 col = a;
  #if PAT == 1
    float s = fract(q.y * 7.); col = s < .5 ? a : (s < .62 ? c : b);
  #elif PAT == 2
    float n1 = f3(q * 9.), n2 = f3(q * 9. + 20.), n4 = f3(q * 11. + 40.); col = a; col = mix(col, b, smoothstep(.5, .5 + px * 14., n1)); col = mix(col, c, smoothstep(.56, .56 + px * 14., n2)); col = mix(col, b * .3, smoothstep(.62, .62 + px * 14., n4));
  #elif PAT == 3
    vec2 d = vec2(q.x, q.y - 1.12 * patScale); float an = atan(d.y, d.x), r = length(vec3(d, q.z * .6)); float w = f3(q * 7.) * 1.4, s = sin(an * 2. + r * 30. + w * 3.), s2 = sin(an * 3. - r * 21. + w * 4. + 1.); col = mix(a, b, smoothstep(-.55, .55, s)); col = mix(col, c, smoothstep(.1, .8, s2)); col = mix(col, vec3(1.), .55 * smoothstep(.62, .75, f3(q * 16.)));
  #elif PAT == 4
    float base = patBase; float y = (q.y - base) * 3.2; float tongue = n3(vec3(q.x * 11., q.y * 3.5, q.z * 11.)) * .75 + n3(vec3(q.x * 25., q.y * 7., q.z * 25.)) * .25; float f = tongue - y * .85 + .12; col = a; col = mix(col, c, smoothstep(.3, .3 + px * 20., f)); col = mix(col, b, smoothstep(.42, .42 + px * 20., f)); col = mix(col, vec3(1., .93, .55), smoothstep(.62, .75, f));
  #elif PAT == 5
    vec2 g = vec2(atan(p.x - sign(p.x) * m.y, p.z) * .16 + p.x, p.y) * patScale * 13.; vec2 t = abs(fract(g) - .5) - .25; float e = fwidth(g.x) + fwidth(g.y); col = mix(a, b, smoothstep(-e, e, t.x * t.y * 8.));
  #elif PAT == 6
    vec3 g = q * 17.; vec3 i = floor(g); float d1 = 9.; float id = 0.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 o = vec3(x, y, z), r = vec3(h31(i + o), h31(i + o + 9.1), h31(i + o + 17.7)); float d = length((o + r * .8 + .1 - fract(g)) * vec3(1., 1.25, 1.)); if (d < d1) { d1 = d; id = r.x; } }
    float ring = d1 + (n3(g * 3.) - .5) * .2; col = mix(a, b, smoothstep(.46, .42, ring)); col = mix(col, c, smoothstep(.27, .22, ring)); col = mix(col, c, .0);
  #elif PAT == 7
    float n1 = f3(q * 5.), n2 = f3(q * 8. + 11.); col = mix(a, b, smoothstep(.38, .68, n1)); col = mix(col, c, smoothstep(.5, .74, n2)); float st = h31(floor(q * 210.)); col += vec3(1.) * step(.9965, st) * 1.4 + step(.9992, h31(floor(q * 90. + 3.))) * 1.6;
  #elif PAT == 8
    float n = f3(q * 4.5) * 13.; float l = abs(fract(n) - .5); float w = fwidth(n); col = mix(b, a, smoothstep(.05, .05 + w * 1.4, l)); float l5 = abs(fract(n / 4.) - .5) * 4.; col = mix(c, col, smoothstep(.1, .1 + w * 1.6, l5));
  #elif PAT == 9
    vec2 g = vec2(p.x * 1.15 + p.z, p.y) * patScale * 6.5; vec2 f = fract(g); float v = smoothstep(.0, .02, f.x) * smoothstep(.45, .43, f.x), h = smoothstep(.0, .02, f.y) * smoothstep(.45, .43, f.y); col = mix(a, b, (v + h) * .5); col = mix(col, c, .8 * max(step(abs(f.x - .72), .018), step(abs(f.y - .72), .018))); col *= .93 + .07 * sin((g.x + g.y) * 190.);
  #elif PAT == 10
    float n1 = f3(q * 13.), n2 = f3(q * 17. + 9.); col = mix(a, b, smoothstep(.6, .6 + px * 18., n1)); col = mix(col, c, smoothstep(.62, .62 + px * 18., n2)); col = mix(col, vec3(.98), smoothstep(.655, .655 + px * 18., f3(q * 21. + 30.)));
  #elif PAT == 11
    float t = clamp((q.y - patBase) * 1.9 + (f3(q * 9.) - .5) * .12, 0., 1.); col = t < .5 ? mix(b, c, t * 2.) : mix(c, a, t * 2. - 1.);
  #elif PAT == 12
    float w = sin(q.x * 16. + q.z * 9.) * .22 + sin(q.x * 7. - q.z * 5.) * .3; float s = fract(q.y * 6. + w), e = fwidth(q.y * 6. + w); col = mix(a, b, smoothstep(.0, e, s) * smoothstep(.34 + e, .34, s)); col = mix(col, c, smoothstep(.34, .34 + e, s) * smoothstep(.5 + e, .5, s));
  #elif PAT == 13
    float r = fract(q.y * 6.); vec2 g = vec2(atan(p.x, p.z) * 5., q.y * 28.); float z = abs(fract(g.x) - .5) * 2.; col = a; if (r < .5) col = step(z, abs(fract(q.y * 6.) * 4. - 1.)) > .5 ? b : a; if (r > .62 && r < .7) col = c;
  #endif
  return col;
}`;

const white = (() => { let t; return () => (t ||= Object.assign(new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1), { needsUpdate: true })); })();

/** o: { c1, c2, c3 (colours), body (use c1 on the main part), pattern, on: 'main'|'all', scale, base, print, kind: 'soft'|'shell'|'knit'|'hard', legs } */
export function fabric(o) {
  const kind = o.kind || 'soft', pat = Math.max(0, PATTERNS.indexOf(o.pattern || 'solid')), col = c => new THREE.Color(c);
  const m = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: { soft: 0.93, shell: 0.72, knit: 0.95, hard: 0.24 }[kind], metalness: 0, sheen: kind === 'hard' ? 0 : 0.55, sheenRoughness: 0.55, sheenColor: col(o.c1).lerp(col('#fff'), 0.5), clearcoat: kind === 'hard' ? 0.8 : 0, clearcoatRoughness: 0.18, side: o.side || THREE.FrontSide });
  const u = { c1: { value: col(o.c1) }, c2: { value: col(o.c2) }, c3: { value: col(o.c3) }, p1: { value: col(o.p1 || o.c1) }, p2: { value: col(o.p2 || o.c2) }, p3: { value: col(o.p3 || o.c3) }, patScale: { value: o.scale || 1 }, patBase: { value: o.base ?? 0.65 }, tPrint: { value: o.print || white() }, hasPrint: { value: o.print ? 1 : 0 }, printY: { value: o.printY ?? 1.1 }, printCol: { value: col('#fff') } };
  m.defines = { ...m.defines, PAT: pat }; m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { mc1: u.c1, mc2: u.c2, mc3: u.c3, c1: u.p1, c2: u.p2, c3: u.p3, patScale: u.patScale, patBase: u.patBase, tPrint: u.tPrint, hasPrint: u.hasPrint, printY: u.printY });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest, mask; varying vec3 vRest, vMask;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vMask = mask;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest, vMask; uniform vec3 mc1, mc2, mc3, c1, c2, c3; uniform float patScale, patBase, hasPrint, printY; uniform sampler2D tPrint; float gH;
      ${NOISE} ${PATTERN}
      vec3 bump(vec3 n, float h, float k){ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1) * (gl_FrontFacing ? 1. : -1.); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - k * g); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 k = vMask; float gg = smoothstep(-.12, .12, k.g - max(k.r, k.b)), bb = smoothstep(-.12, .12, k.b - max(k.r, k.g)); float e2 = fwidth(k.g - k.r) + 1e-3, e3 = fwidth(k.b - max(k.r, k.g)) + 1e-3; gg = smoothstep(-e2, e2, k.g - max(k.r, k.b)); bb = smoothstep(-e3, e3, k.b - max(k.r, k.g));
        vec3 base = paint(vRest, vec3(0., ${(o.legs ? 0.16 : 0).toFixed(2)}, 0.)); ${o.on === 'all' ? '' : 'base = mix(base, mc2, gg);'} base = mix(base, mc3, bb);
        float seam = min(abs(k.g - k.r) / e2, 9.) * step(.05, min(k.g, k.r)); float edge = smoothstep(2.2, .8, seam) * (1. - bb);
        ${o.legs ? `
        vec3 p = vRest; float ax = abs(p.x); if (hasPrint > .5 && ax > .17) { vec2 uv = vec2(sign(p.x) * -p.z / .20 + .5, (p.y - .14) / .62); vec4 t = texture2D(tPrint, vec2(.5 + uv.y * .5, .02 + (1. - uv.x) * .22)); vec2 q = abs(uv - .5); if (max(q.x, q.y) < .485) { base = mix(base, t.rgb / max(t.a, .01), t.a * step(.235, ax)); } }
        float st = min(abs(ax - .245), 9.);` : `
        vec3 p = vRest; if (hasPrint > .5) { if (abs(p.z) > .06) { vec2 uB = vec2(.5 + p.x / .38, (p.y - .74) / .5), uF = vec2(.5 - p.x / .30, (p.y - printY) / .15); vec4 tb = texture2D(tPrint, vec2(uB.x * .5, uB.y)), tf = texture2D(tPrint, vec2(.5 + uF.x * .5, .5 + uF.y * .5)); vec2 q = p.z > 0. ? uB : uF; vec4 t = p.z > 0. ? tb : tf; q = abs(q - .5); if (max(q.x, q.y) < .485) base = mix(base, t.rgb / max(t.a, .01), t.a); } }`}
        base *= 1. - .35 * edge; gH = -edge * .5;
        ${kind === 'hard' ? '' : kind === 'knit' ? 'float r = sin(atan(vRest.x, vRest.z) * 46.), w = sin(vRest.y * 620. + abs(r) * 2.4); gH += r * .55 + w * .3; base *= .86 + .14 * (r * .5 + .5);' : `
        vec3 w = vRest * ${kind === 'shell' ? '1500.' : '1150.'}; float far = smoothstep(.0011, .0002, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z)); float wv = sin(w.x + w.z) * sin(w.y); gH += wv * far * ${kind === 'shell' ? '.10' : '.22'}; base *= 1. + wv * far * .05; float wr = f3(vRest * vec3(26., 15., 26.)); gH += wr * ${kind === 'shell' ? '2.6' : '1.9'}; base *= .93 + .14 * wr;
        if (bb > .5) { float rb = sin((abs(vRest.x) > .4 ? atan(vRest.y - 1., vRest.z) * 30. : atan(vRest.x, vRest.z) * 70.)); gH += rb * .5; base *= .9 + .1 * rb; }`}
        diffuseColor.rgb = base; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = bump(normal, gH, ${kind === 'hard' ? '.0004' : '.0016'});`);
  };
  m.customProgramCacheKey = () => `fabric${pat}${kind}${!!o.legs}${o.on === 'all'}`;
  return m;
}

// ---- prints: left half = big back print, right top = chest, right bottom = trouser leg
const FONT = '"Bahnschrift", "Arial Narrow", Impact, sans-serif';
const text = (x, s, cx, cy, size, o = {}) => { x.save(); x.translate(cx, cy); x.rotate(o.rot || 0); x.transform(1, 0, o.skew ?? -0.18, 1, 0, 0); x.scale(o.wide || 1, 1); x.font = `${o.weight || 700} ${size}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; if (o.line) { x.lineWidth = o.line; x.lineJoin = 'round'; x.strokeStyle = o.stroke; x.strokeText(s, 0, 0); } x.fillText(s, 0, 0); x.restore(); };
const poly = (x, p) => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); };
const peak = (x, cx, cy, s, snow) => { poly(x, [[cx - s, cy + s * 0.6], [cx - s * 0.18, cy - s * 0.75], [cx + s * 0.16, cy - s * 0.22], [cx + s * 0.4, cy - s * 0.5], [cx + s, cy + s * 0.6]]); x.fillStyle = snow; poly(x, [[cx - s * 0.18, cy - s * 0.75], [cx + s * 0.03, cy - s * 0.42], [cx - s * 0.08, cy - s * 0.2], [cx - s * 0.22, cy - s * 0.34], [cx - s * 0.36, cy - s * 0.14], [cx - s * 0.46, cy - s * 0.28]]); };
const ART = {
  logo(x, a, b) { x.fillStyle = a; text(x, 'SLOPE', 256, 190, 190, {}); x.fillStyle = b; text(x, 'Z', 256, 370, 260, { wide: 1.9 }); },
  peak(x, a, b) { x.fillStyle = b; x.beginPath(); x.arc(256, 190, 128, 0, 7); x.fill(); x.fillStyle = a; peak(x, 256, 250, 200, b); x.fillStyle = a; text(x, 'SLOPEZ', 256, 432, 118); },
  bolt(x, a, b) { x.fillStyle = b; poly(x, [[300, 30], [120, 290], [235, 290], [180, 490], [400, 200], [275, 200]]); x.fillStyle = a; text(x, 'FULL SEND', 256, 256, 82, { line: 14, stroke: b }); },
  smile(x, a, b) { x.fillStyle = b; x.beginPath(); x.arc(256, 220, 165, 0, 7); x.fill(); x.fillStyle = a; x.beginPath(); x.roundRect(110, 140, 292, 100, 48); x.fill(); x.fillStyle = b; x.globalAlpha = 0.5; poly(x, [[150, 225], [200, 150], [230, 150], [180, 225]]); x.globalAlpha = 1; x.strokeStyle = a; x.lineWidth = 18; x.lineCap = 'round'; x.beginPath(); x.arc(256, 255, 80, 0.35, 2.8); x.stroke(); x.fillStyle = a; text(x, 'GOOD SNOW', 256, 445, 84); },
  flake(x, a, b) { x.save(); x.translate(256, 256); x.strokeStyle = a; x.lineCap = 'round'; for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.lineWidth = 22; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -210); x.moveTo(0, -120); x.lineTo(56, -176); x.moveTo(0, -120); x.lineTo(-56, -176); x.stroke(); } x.fillStyle = b; x.beginPath(); x.arc(0, 0, 40, 0, 7); x.fill(); x.restore(); },
  eye(x, a, b) { x.fillStyle = a; x.beginPath(); x.moveTo(20, 250); x.quadraticCurveTo(256, 40, 492, 250); x.quadraticCurveTo(256, 460, 20, 250); x.fill(); x.fillStyle = b; x.beginPath(); x.arc(256, 250, 98, 0, 7); x.fill(); x.fillStyle = a; peak(x, 256, 262, 76, b); },
  number(x, a, b) { x.fillStyle = b; text(x, '35', 262, 268, 400, { wide: 1.05, line: 34, stroke: a }); },
  wave(x, a, b) { x.lineWidth = 20; for (let i = 0; i < 9; i++) { x.strokeStyle = i % 2 ? a : b; x.beginPath(); for (let t = 0; t <= 40; t++) { const X = 26 + t * 11.5, k = Math.exp(-(((t - 20) / 9) ** 2)); const Y = 440 - i * 34 - k * (90 + i * 9) * (0.7 + 0.3 * Math.sin(i * 2)); t ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); } },
};
const prints = new Map();
export function print(art, a, b, leg = 'SLOPEZ') {
  const k = [art, a, b, leg].join(); if (prints.has(k)) return prints.get(k);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); x.save(); ART[art](x, a, b); x.restore();
  x.fillStyle = a; text(x, 'SLOPE', 742, 128, 150); x.fillStyle = b; text(x, 'Z', 945, 128, 150); x.fillStyle = a; if (leg) text(x, leg, 768, 442, 124, { wide: 1.12 });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = true; prints.set(k, t); return t;
}
export { FONT, text, poly, peak };
