# Dry Ice Devils Hockey

Arcade 3 on 3 inline hockey with goalies, in a mid-1990s console style. It runs in the browser on a phone, a keyboard or a gamepad.

Play it at https://djgraver.github.io/dry-ice-devils-hockey/. After one visit it works offline and can go on the home screen. A push to `main` updates the site, and players see a "Tap to update" button.

- Quick games on four rinks, a beer league season with a shop and finals, four tournaments, and two players on one screen
- Three periods, face-offs, passing, shooting, dekes, picks, bursts, fire, changes on the fly, penalties. No hitting: inline is non-contact
- A power move for every player, set off from that player's own spot on the rink
- A locker room after the game: beers, banter, a tape ball fight and a chug-off. Optional, and you can leave any time
- Replays from two angles, and nine goal celebrations

Teams other than the Dry Ice Devils have made-up players, and all faces are made up.

## Controls

| | Touch | Keyboard | Gamepad |
|---|---|---|---|
| Skate | Stick | WASD or arrows | Left stick |
| Pass, or switch player | Pass | J | A |
| Shoot or dump, or block a shot | Shoot | K | X |
| Deke, or pick the puck | Deke | L | Y |
| Burst, power move or fire | Burst | Space | RT |
| Win the draw | Any button, as the ring closes on the dot | J, K or L | A, X or Y |

Learn to play, on the title screen, runs through all of it in eleven short drills.

## Running it

There is no build step. Serve the folder and open it:

```
python3 -m http.server 8000
```

Progress is saved in the browser you play in.

## What is where

| File | What it does |
|---|---|
| `js/data.js` | Teams, players, power moves, rinks, cups, and the version number |
| `js/sim.js` | The match itself: skating, puck, goalies, rivals, rules, celebrations |
| `js/moves.js` | Power moves |
| `js/match.js` | One match on screen: cameras, replays, calls, training drills |
| `js/gfx.js` | Drawing: players, poses, rinks |
| `js/art.js`, `js/crest.js` | Textures, logos, faces, the Devils crest |
| `js/audio.js` | Sound, all made in code |
| `js/input.js` | Touch, keyboard and gamepad |
| `js/meta.js` | Saves, the league and the cups |
| `js/locker.js`, `js/banter.js` | The locker room after a game, and what people say in it |
| `js/ui.js` | Menus, and which screen each address shows |
| `js/nav.js` | Keeps the browser's back and forward history in line with the menus |
| `js/offline.js`, `sw.js` | The offline copy and the update button |
| `fonts/`, `icons/`, `manifest.webmanifest` | Fonts (SIL Open Font License) and what the home screen needs |
| `tools/` | Scripts that play matches without a screen, to check balance |
| `tools/browser/` | Scripts that play the real page in Chromium and take pictures (need `npm i playwright`) |

### Before each push

Raise the version in both `js/data.js` and `sw.js`, or players keep the old copy. New files go in the list in `sw.js`. Then run:

```
node tools/offline-files.js
node tools/browser/offline.js
```

Drawing uses [three.js](https://threejs.org) r128 (MIT licence), kept in `js/three.min.js`.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.
