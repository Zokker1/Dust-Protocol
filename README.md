# DUST PROTOCOL

A browser FPS that looks like a comic book, built with Three.js and Node.js.

- **Team Battle**: you and your bots against the red team, first to 50 (offline)
- **Solo vs Bots**: everyone is after you, first to 30 (offline)
- **Online Deathmatch**: up to 8 players on the same server
- **Zombies**: round after round, on easy, normal or hard. Alone it runs entirely in the browser; with friends, up to
  8 players on the same server

There are two maps to choose from: **Dustette**, a sunny desert town, and **Funfair**, an amusement park with a big top,
a fun house and a ghost train.

## Put it on your own website

Everything you play alone works from any plain web host: there is nothing to build and no server to run. Upload
`index.html`, `src/`, `lib/` and `assets/` to a folder of your site and open that folder. The page must come over
`http://` or `https://`; opening the file from the disk does not work.

The two modes for several players need the Node.js server below, so a plain website leaves their buttons out.

To embed the game in another page, let the frame use the full screen and sound, and do not give it a
`sandbox`, which would keep it from the mouse:

```html
<iframe src="/dust-protocol/" width="1280" height="720" allow="fullscreen; autoplay"></iframe>
```

The game needs a keyboard, a mouse and WebGL, and says so if one is missing. It lowers its own resolution when a
computer cannot keep up; Settings has a fixed choice too.

## Run locally

Install Node.js, then double-click `start.bat` on Windows. On the first run,
it installs the locked dependencies. Open the localhost URL printed in the terminal.

Alternatively:

```sh
npm ci --omit=dev
npm start
```

The default URL is `http://localhost:8137`. If that port is in use, the server
tries the next available port and prints its URL. Set `PORT` to choose a port.
Players connecting to the same server can join online matches together.

## Controls

See How to Play in the main menu for all controls. The ones worth knowing:

- Crouch while running to **slide**. Jump out of a slide to keep the speed.
- Jump towards a crate or a container and keep running at it to **climb** up.
- Hold the right mouse button to **aim down the sights**: steadier shots, slower feet.
- Maps have **power-ups**: health, armor, speed, and double damage. They come back after a while.

In Zombies:

- Zombies raise their arms before they strike. **Step back and the blow misses.** Rings on the ground show where acid,
  or a Titan's fist, is about to land.
- Knock-outs earn cash. Buy guns, armor and ammo, **perks** (more health, faster reloads, faster feet, a second chance)
  and **forge** upgrades that multiply a gun's damage. `E` buys, revives and repairs barricades.
- The radar shows the shops: in colour when you can afford what they sell, grey when you cannot. The forge, and perks
  within your means, stay at its edge when they are farther away. A door drawn in red needs repair.
- From the third round on, a round comes in two or three **waves**. Afterwards a card shows how it went and what you
  earned for it: a round without a scratch, many headshots, good aim and a quick finish all pay. Press `X` when you do
  not need the rest of the break.
- Every fifth round brings a **Titan**. Jump over its slam, or lure it into a wall while it charges.
- Every tenth round brings the boss, **DJ Rigor**. Jump over his rings of bass and run out of the spotlights. Twice he
  hides behind a shield: smash his three speakers, marked on the radar, and give him everything while he is stunned.
  He leaves you his **Bass Cannon** (key `4`), which throws back whatever stands in front of it.
- The mystery box holds two guns nobody sells: the **Thumper**, which lobs grenades, and the **Zapper**, whose lightning
  jumps from one zombie to the next.
- Playing earns levels and finishes **challenges**. They unlock paints for your guns, which change nothing but the looks.
  All of it is kept in your browser.
- Your health comes back when you stay out of reach for a few seconds.
- Zombies drop ammo and first aid, and now and then insta-kill, double points, max ammo, or a bomb
  that clears the field.
- Short tips come up in your first games, each when it matters. Turn them off, or on again from the start, in Settings.
- Whoever starts the match picks the map and the difficulty. The menu remembers your best round on each.

## Project layout

- `src/`: game logic, rendering, audio, and network client
  - maps: `maps/` lists what is solid on each map and where players, zombies, shops and power-ups go. The client and
    the server share it. To add a map, write its file there, add it to `maps/index.js`, and give it a look in `world.js`.
  - look of the maps: `world.js` (builds the map, sky, light), `surfaces.js` (materials), `textures.js`, `decor.js` and
    `funfair-decor.js` (decorations that never collide or stop bullets), `props.js` (barricades, buy stations, pick-ups)
  - look of guns and people: `gunModels.js`, `characters.js` (detailed models on top of plain hit boxes),
    `geo.js` (modelling helpers). Everything is generated in code; there are no image or model files.
  - the drawn look: `toon.js` (stepped light, ink outlines), `effects.js` (smoke, stars, words in the air)
  - Zombies: `zombieRules.js` (all the numbers: zombies, rounds, waves, difficulty, prices, the boss),
    `zombies.js` (how zombies look and move), `hazards.js` (acid, slams, rings, spotlights and their warnings),
    `coach.js` (the tips for the first games), `career.js` (levels, challenges, gun paints)
  - the rules of a match: `host/` runs them, on the server for everybody or in the browser for a player alone.
    `match.js` (players, shots, messages), `zombieGame.js` (rounds, zombies, buying, reviving), `boss.js` (DJ Rigor),
    `zombieNav.js` (how zombies find their way)
  - power-ups: `powerups.js` (rules, shared with the server), `pickups.js` (how they look and work in the game)
- `server.mjs`: serves the files and connects the players of a match
- `lib/`: bundled Three.js library
- `assets/audio/`: menu music, and in `sfx/` the sound effects (made with ElevenLabs; `audio.js` sets their balance and
  falls back to synthesized sounds when a file is missing)

## Screenshots

![Main menu: a drawn desert town behind the mode buttons](docs/screenshots/menu.jpg)
![Team Battle: two blue teammates and the player fighting the red team](docs/screenshots/team-battle.jpg)
![A grenade goes off with a BOOM! between two opponents](docs/screenshots/grenade.jpg)
![Aiming down the sights of the AK-47 at three opponents](docs/screenshots/aiming.jpg)
![Funfair: two blue teammates by the carousel, with game stalls and the fun house behind](docs/screenshots/funfair.jpg)
![Zombies: the boss DJ Rigor sends out a ring of bass](docs/screenshots/boss.jpg)
![Zombies at the Funfair: a Titan about to slam the ground, and other zombies closing in](docs/screenshots/zombie-co-op.jpg)
