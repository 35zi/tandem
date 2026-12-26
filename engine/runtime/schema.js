// Every built-in component and its settings. The editor builds the Inspector from this list,
// and `tandem components` prints it, so this file is the single source of truth.
const n = (def, min, max, step, hint) => ({ t: 'number', def, min, max, step, hint });
const c = (def, hint) => ({ t: 'color', def, hint });
const b = (def, hint) => ({ t: 'bool', def, hint });
const e = (def, options, hint) => ({ t: 'enum', def, options, hint });
const v = (def, hint) => ({ t: 'vec3', def, hint });
const s = (def, hint) => ({ t: 'text', def, hint });
const a = (kind, hint) => ({ t: 'asset', def: '', kind, hint });
const ref = hint => ({ t: 'entity', def: '', hint });

export const MATERIALS = ['plain', 'grid', 'checker', 'grass', 'dirt', 'sand', 'rock', 'bricks', 'tiles', 'planks', 'metal', 'concrete', 'snow', 'lava', 'ice', 'glass'];

export const COMPONENTS = {
  mesh: { label: 'Mesh', about: 'A basic shape with a material.', fields: {
    shape: e('box', ['box', 'rounded', 'sphere', 'cylinder', 'cone', 'capsule', 'plane', 'wedge', 'torus', 'crystal']),
    size: v([1, 1, 1], 'Metres. Sphere: x is the width. Capsule/cylinder: x width, y height'),
    material: e('plain', MATERIALS), color: c('#ffffff', 'Multiplied with the material'),
    tile: n(2, 0.1, 50, 0.1, 'Metres per texture repeat'), roughness: n(-1, -1, 1, 0.01, '-1 = what the material uses'), metalness: n(-1, -1, 1, 0.01, '-1 = what the material uses'),
    glow: n(0, 0, 20, 0.1, 'Lights up in its own colour and blooms'), opacity: n(1, 0, 1, 0.01), flat: b(false, 'Hard facets instead of smooth shading'), shadow: b(true) } },
  model: { label: 'Model', about: 'A .glb file from assets/.', fields: {
    src: a('model'), tint: c('#ffffff'), anim: s('', 'Animation to loop from the start'), glow: n(0, 0, 20, 0.1), offset: v([0, 0, 0]), scale: n(1, 0.01, 100, 0.01), turn: n(0, -180, 180, 1, 'Extra turn in degrees, if the model faces the wrong way'), shadow: b(true) } },
  body: { label: 'Physics body', about: 'Makes it solid. fixed = never moves, dynamic = falls and bounces, kinematic = moved by scripts and pushes others.', fields: {
    type: e('fixed', ['fixed', 'dynamic', 'kinematic']), shape: e('auto', ['auto', 'box', 'sphere', 'capsule', 'cylinder', 'hull', 'mesh'], 'mesh = exact, for fixed things only'),
    sensor: b(false, 'Things pass through, scripts get onTrigger'), mass: n(1, 0.01, 1000, 0.1), friction: n(0.7, 0, 2, 0.05), bounce: n(0, 0, 1, 0.05), gravity: n(1, -2, 5, 0.1), drag: n(0, 0, 10, 0.05), lockRotation: b(false) } },
  character: { label: 'Character', about: 'Walks, jumps, climbs steps and slopes. Scripts use entity.character.', fields: {
    height: n(1.8, 0.2, 10, 0.05), radius: n(0.4, 0.1, 5, 0.05), gravity: n(2.2, 0, 10, 0.1), slope: n(50, 0, 89, 1, 'Steepest slope it can climb'), step: n(0.35, 0, 2, 0.05, 'Highest step it can climb'), push: b(true, 'Pushes dynamic bodies') } },
  light: { label: 'Light', about: 'A lamp. The sun lives in the scene settings.', fields: {
    type: e('point', ['point', 'spot']), color: c('#ffd9a0'), power: n(30, 0, 2000, 1), range: n(14, 0, 200, 0.5), angle: n(40, 1, 89, 1, 'Spot only'), shadow: b(false, 'Costs speed, use for few lights') } },
  camera: { label: 'Camera', about: 'What the player sees. The game uses the first active camera, or game.camera.use(entity).', fields: {
    fov: n(60, 10, 130, 1), near: n(0.1, 0.01, 10, 0.01), far: n(2000, 10, 20000, 10) } },
  particles: { label: 'Particles', about: 'Smoke, fire, sparks, magic.', fields: {
    rate: n(30, 0, 1000, 1, 'Per second'), life: n(1.5, 0.05, 20, 0.05), speed: n(2, 0, 50, 0.1), spread: n(25, 0, 180, 1, 'Degrees around up'), area: v([0.2, 0.2, 0.2], 'Size of the box they start in'),
    size: n(0.3, 0.01, 10, 0.01), sizeEnd: n(0, 0, 10, 0.01), color: c('#ffb347'), colorEnd: c('#ff3b1f'), opacity: n(1, 0, 1, 0.01), gravity: n(0, -30, 30, 0.1, 'Positive falls down'), drag: n(0, 0, 10, 0.1), glow: n(1, 0, 10, 0.1), additive: b(true), local: b(false, 'Follow the object') } },
  sound: { label: 'Sound', about: 'Plays a file from assets/, or a built-in one such as sfx:coin.', fields: {
    src: a('audio'), volume: n(1, 0, 2, 0.01), loop: b(true), autoplay: b(true), range: n(20, 0, 500, 1, '0 = heard everywhere') } },
  text: { label: '3D text', about: 'Text floating in the world.', fields: {
    text: s('Hello'), size: n(0.6, 0.05, 20, 0.05), color: c('#ffffff'), outline: c('#000000'), billboard: b(true, 'Always faces the camera'), glow: n(0, 0, 10, 0.1) } },
  terrain: { label: 'Terrain', about: 'Hills made from a seed. Already solid, needs no body.', fields: {
    size: n(200, 10, 2000, 10), height: n(18, 0, 400, 1), detail: n(128, 16, 256, 8, 'Squares along each side'), seed: n(1, 1, 9999, 1), scale: n(60, 4, 600, 1, 'Width of the hills'), rough: n(5, 1, 7, 1), flat: n(0, 0, 500, 1, 'Radius of level ground in the middle'), island: b(false, 'Edges sink below zero'), 
    low: c('#d8c58a'), mid: c('#5f9a3c'), high: c('#8b8378'), peak: c('#f2f5f7') } },
  water: { label: 'Water', about: 'A moving water surface. Not solid.', fields: {
    size: n(1500, 1, 8000, 1), color: c('#1d7f9c'), deep: c('#08344a'), waves: n(0.25, 0, 5, 0.05), speed: n(1, 0, 5, 0.05), opacity: n(0.88, 0, 1, 0.01) } },
  scatter: { label: 'Scatter', about: 'Many copies on the ground, drawn in one go: grass, trees, rocks.', fields: {
    kind: e('grass', ['grass', 'model', 'mesh']), src: a('model', 'For kind = model'), shape: e('crystal', ['box', 'sphere', 'cone', 'crystal'], 'For kind = mesh'), count: n(2000, 1, 60000, 1), area: v([40, 0, 40]), round: b(false, 'Circle instead of square'), clear: n(0, 0, 500, 0.5, 'Empty radius in the middle'), seed: n(1, 1, 9999, 1),
    min: n(0.7, 0.01, 50, 0.01), max: n(1.3, 0.01, 50, 0.01), color: c('#6fae3f'), color2: c('#3f7d2a'), wind: n(0.3, 0, 3, 0.05), on: ref('Ground to stand on, for example the terrain'), maxSlope: n(35, 0, 90, 1), minY: n(-1000, -1000, 1000, 0.5), shadow: b(false) } },
};

export const ENVIRONMENT = {
  sky: e('gradient', ['gradient', 'real', 'color'], 'real = simulated atmosphere'), top: c('#2f7fd6'), horizon: c('#cfe6f5'), ground: c('#7d8a86'), clouds: n(0.5, 0, 1, 0.01), stars: n(0, 0, 1, 0.01),
  sunHeight: n(48, -10, 90, 1, 'Degrees over the horizon'), sunTurn: n(35, -180, 180, 1), sunColor: c('#fff1d6'), sunPower: n(3.6, 0, 20, 0.1), skyLight: n(1, 0, 5, 0.05, 'Light from the sky in the shadows'), shadowRange: n(60, 5, 500, 1),
  fog: b(true), fogColor: c('#cfe6f5'), fogStart: n(60, 0, 5000, 1), fogEnd: n(400, 1, 10000, 1),
  exposure: n(0.9, 0.1, 4, 0.01), bloom: n(0.35, 0, 3, 0.01), bloomFrom: n(1.7, 0, 8, 0.05, 'Brightness where glow starts'), ao: n(0.8, 0, 2, 0.05, 'Soft shade in corners'), saturation: n(1.06, 0, 2, 0.01), contrast: n(1.04, 0.5, 2, 0.01), vignette: n(0.2, 0, 1, 0.01),
  tone: e('aces', ['agx', 'aces', 'neutral', 'none']), gravity: n(9.81, -50, 100, 0.1),
};

export const defaults = fields => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, structuredClone(f.def)]));
const DEF = Object.fromEntries(Object.entries(COMPONENTS).map(([k, d]) => [k, defaults(d.fields)]));
export const withDefaults = (kind, data) => ({ ...DEF[kind], ...data });
const ENV = defaults(ENVIRONMENT);
export const environment = data => ({ ...ENV, ...data });
