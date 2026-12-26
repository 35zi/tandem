# Writing scripts

One file per script in `game/scripts/`. The file name is the script name. Every object that uses it gets its own copy.

```js
import { Script, damp, vec, rand } from 'tandem';

export default class Door extends Script {
  static props = { height: 3, seconds: 0.6, key: { type: 'entity', def: '' } };  // shown in the Inspector as this.height ...

  start() { this.shut = this.entity.position.y; }
  onTrigger(other) {
    if (!other.has('player')) return;
    this.audio.play('sfx:powerup', { at: this.entity });
    this.game.tween(this.entity.position, { y: this.shut + this.height }, this.seconds, 'out');
  }
}
```

Property types: a number, text, `true/false`, `[x, y, z]` or `'#rrggbb'` is guessed from the default. Or write `{ type, def, min, max, step, options, hint }` with type `number text bool color vec3 enum asset entity`. An `entity` property holds the real object when the script runs.

## Functions you can fill in
| | |
|---|---|
| `start()` | once |
| `update(dt)` `lateUpdate(dt)` | every frame. Cameras belong in lateUpdate |
| `fixedUpdate(dt)` | 60 times a second, with physics. Move kinematic things here |
| `onTrigger(other)` `onTriggerExit(other)` | one of the two is a sensor |
| `onCollide(other)` `onCollideEnd(other)` | solid bodies touch |
| `onTouch(other, normal)` `onLand(speed)` | on a character: it bumped into something / landed |
| `onTouched(character, normal)` | a character bumped into this |
| `onDestroy()` | |

## this.entity
`position rotation scale` (three.js vectors, relative to the parent; rotation in radians, order YXZ), `worldPosition`, `forward` (the front is **-Z**), `lookAt(point)`, `distanceTo(other)`, `name`, `has('tag')`, `parent`, `children`, `child('Name')`, `script('Name')`, `call('damage', 10)`, `addScript('Name', props)`, `color = '#f00'`, `visible`, `setActive(false)`, `destroy()`, `play('Run', { fade, loop, speed })` for model animations.

- Dynamic body: `velocity` (get and set), `impulse(x, y, z)`, `spin(x, y, z)`.
- Character: `character.move(vx, vz)` every frame, `character.jump(speed)`, `character.push(x, y, z)` for knockback, `character.grounded`, `airTime`, `velocity`, `ground` (what it stands on).
- Setting `position` on a body teleports it. That is fine.

## this.game
- Objects: `find('Name or id')`, `withTag('enemy')`, `spawn('Prefab', { pos, rot, scale })`, `spawn({ components: {...} })`, `destroy(entity)`
- Time: `time`, `after(s, fn)`, `every(s, fn)` (returns a stop function), `await wait(s)`, `timeScale`, `paused`, `tween(object, { x: 1 }, seconds, easing)` with linear in out inOut back elastic bounce. In a script use `this.after(s, fn)`: it is cancelled when the object is gone
- World: `raycast(from, dir, max, { ignore })`, `overlap(point, radius)`, `pick()` (what the mouse points at)
- Feel: `burst(where, { count, color, speed, size, life, gravity })`, `camera.shake(0.4)`, `camera.use(entity)`
- Messages between scripts: `on('name', fn)`, `emit('name', ...values)`
- Other: `loadScene('level2')`, `save(key, value)`, `saved(key, fallback)`

## this.input
`move` (`{x, y}` from WASD, arrows or gamepad), `look`, `down('w')`, `pressed('jump')`, `released('jump')`, `mouse`, `lock()`. Ready actions: jump fire aim sprint dash use pause. Add your own under `actions` in `game/project.json`: `"throw": ["f", "mouse0", "pad:2"]`. Use `pressed` in `update`, never in `fixedUpdate`.

## this.audio
`play('sfx:coin', { volume, pitch, loop, at, range })` or `play('file.mp3')` from assets, `music('song.mp3')`. Built in: jump double land coin gem powerup win lose hit hurt explosion laser dash spring step click checkpoint splash.

## this.ui
`text(id, text, { at, size, color, css })`, `bar(id, 0..1, { label, color })`, `button(id, text, onClick)`, `html(id, html)`, `toast(text)`, `remove(id)`, `fade(1)`. Places: top-left top top-right left center right bottom-left bottom bottom-right. Call it again with the same id to change it.

Helpers: `clamp lerp damp dampAngle rand pick vec seeded noise2 fbm THREE`. `damp(a, b, speed, dt)` is the right way to smooth something.
