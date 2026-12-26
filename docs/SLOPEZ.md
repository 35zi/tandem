# SlopeZ

One script, `game/scripts/SlopeZ.js`, owns the flow: lobby, resort map, run, results. Everything else is a module in `game/scripts/slopez/`.

| File | What |
|---|---|
| `maps.js` | The six runs. Length, bends, steepness, sky and `feats`: `kick(s, u, length, height, width)`, `rail(s, u, length, kind, height)`, `roll`, `isle` (trees). A new run = a new entry here |
| `terrain.js` `snow.js` `props.js` | Slope shape, snow shader, trees, rocks, rails, houses, lift, lamps, northern lights |
| `rider.js` | Physics, rails, crashes, points and the body pose. Feel is tuned in `TUNE` |
| `tricks.js` | The tricks on E. A new trick = a new line here |
| `character.js` `fabric.js` | The figure, cloth simulation and cloth material |
| `skins.js` `gear.js` | Skins, colours, boards and skis. A new skin = a new entry here |
| `spray.js` | Powder, falling snow and tracks |
| `resort.js` `ui.js` `sound.js` `portraits.js` `poses.js` | Map screen, menus and HUD, sound and music, locker pictures, lobby pose |

**Coordinates:** `s` = metres down the run (`-z`), `u` = metres to the right of the middle.

**Models:** sources in `game/assets/source/slopez/*.bl` (Blend), 1 unit = 10 cm for body and clothes.

**Map pictures:** `game/assets/slopez/shot_<id>.jpg`, 640 x 344. Take a new one when a run changes look.

## Testing
`./tandem.cmd eval "slopez.go('run','park')"` opens a run (`skog park topp kveld juv tun`). `slopez.bot = slopez.makeBot(1)` rides by itself. `slopez.lib` has `Terrain, Props, Rider, MAPS` for simulating a run without pictures.

Test menus with real mouse clicks too, not only `slopez.act(...)`.
