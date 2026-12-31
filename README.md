<p align="center">
  <img src="docs/pictures/icon.png" width="128" alt="">
</p>

# CubeForge

**[Open CubeForge in your browser](https://hsteven0.github.io/CubeForge/)** · **[Newest release for Windows](https://github.com/hsteven0/CubeForge/releases/latest)**

<p align="center">
  <img src="docs/pictures/solve.png" alt="The Solve page with a scramble, the 3D cube, the timer and a session of times">
</p>

---

## Technical Highlights

A few cubing words first: a *scramble* is a list of moves that mixes up the cube. The *cross* is four edges around one center, usually the first step of a solve. An
*X-Cross* is a cross that also solves one *pair*, which is a corner and the edge that belongs next to it. An *XX-Cross* solves two.

### Search

* **Two-phase solver** after Herbert Kociemba, written from scratch in TypeScript. It searches with iterative deepening (IDA*) and four pruning tables with about 4 million
  entries, which are computed at startup in about a second
* **Scrambles from random cube states:** a state is drawn with `crypto.getRandomValues` and rejection sampling, so that each of the 43 quintillion is equally likely. The scramble is a solution of that
  state, backwards. Only states less than two moves from solved are left out
* **Targeted scrambles** lead to one specific case at one specific angle, with everything that doesn't matter for it randomized. They are checked so that they don't give the answer away
* **Optimal cross solver:** two tables with the exact distance of all 190,080 cross and 72,990,720 X-Cross positions. A turn changes a distance by at most 1, so storing it
  modulo 3 in 2 bits is enough. That makes 73 million positions fit into 18 MB
* **XX-Cross** is an IDA* search. The larger of its two exact X-Cross distances is a lower bound, so the first solution found is a shortest one
* All of it runs in Web Workers, so the timer and the cube never wait for a search

### Rendering

* **WebGL2 renderer without a 3D library.** Pieces, black layer fillings and all colors go to the graphics card as one instanced draw call
* **Per-pixel lighting** in GLSL, with reflections of studio lights. Soft shadows and ambient occlusion come from marching through a signed distance field of the cube, also in the middle of a turn
* **16 cube styles.** For 15 of them, the shader takes a list of numbers. The 16th is drawn with plain 2D canvas and takes over when WebGL2 isn't available
* **Pieces that glow through the cube,** in extra passes with a separable blur
* Frames are only drawn when something changes. When the graphics card can't keep up, a moving cube is drawn at a lower resolution, and at full resolution again once it stands still

### Smart cube over Bluetooth

A *smart cube* has sensors inside and reports its turns over Bluetooth. CubeForge works with the GAN i4.

* **Decoding:** packets are AES-128-CBC encrypted with a key that depends on the cube's Bluetooth address. The Rust side only passes bytes, and TypeScript does all the decoding
* **Lost packets:** every turn has a serial number. Gaps are noticed, requested again from the cube's own history, and put back in order. The state the cube reports is used as a check
* **Two clocks:** solves are timed by the cube's own clock, matched to the one of the PC, so a late packet doesn't change a time
* **How the cube is held:** the cube only knows which of its own sides turned. There are 24 ways to hold it, and each turn of the scramble rules out the ones it doesn't fit, usually until one is
  left after two moves
* **Rotations during a solve** come from noisy motion sensor samples. A dynamic program finds the most likely path through the 24 orientations, and corrects the drift of the sensor on the way

### Splitting a solve into steps

* A recorded solve is split into cross, pairs and last layer, only from the positions after every turn
* The rule follows each of the 12 pieces of the first two layers by itself. It finds the resting moments between inserts, and groups the pieces that go in between the same two. So it also handles an
  X-Cross and two pairs that are solved at once
* The replay uses the same groups to show which pieces go in next

### Architecture

* **One codebase for Windows and the web.** Everything that differs is behind one platform interface: SQLite in a Rust backend on Windows, IndexedDB in the browser
* **Cube logic without dependencies.** The solvers, the renderer, the timer and the statistics are plain TypeScript. The app has four runtime packages from npm
* **Safe data:** changes are saved in transactions, there are daily backups, and a restore can be interrupted at any moment without mixing old and new data
* **Backup files** are streamed as gzipped JSON lines, so a large one never has to be in memory at once

### Tests

* About 290 logic tests in Node's own test runner, and 18 in Rust
* Random tests against a second, independent model of the cube, and shortest solutions compared with a search that doesn't use the tables
* A simulated smart cube with lost, late and repeated packets, and with a motion sensor that is right, missing, stuck, wrong or drifting
* Scripts that use the finished Windows app and the website in Chrome, Edge and Firefox like a person would, and compare pictures pixel by pixel

---

## Features

### Solve

A timer with sessions, averages, and the usual penalties (+2 seconds, or DNF for a solve that doesn't count). With a smart cube, the first turn starts it and the last one stops it. Solves that were recorded completely can be
replayed step by step.

![A replay: the pieces that go in next glow, and each step has its time and moves](docs/pictures/replay.png)

### Cross

The Planner finds shortest solutions for a cross with up to two pairs, and gives hints for finding them yourself. The Trainer times you, with inspection.

![A solved X-Cross in the Planner](docs/pictures/cross.png)

### Algorithms and Trainers

All 41 F2L cases (pairs), 57 OLL cases and 21 PLL cases (the two steps of the last layer), played on the cube. You can add your own algorithms, and CubeForge works out which case they solve. The
Trainers give you scrambles for exactly the cases you want to practice.

![An OLL case in light mode](docs/pictures/algorithms.png)

### More

* Turning the cube with the keyboard
* Dark and light mode, 12 accent colors, 16 cube styles, your own sticker colors and your own font
* Import from and export to csTimer, export as CSV, and backup files that work on Windows and on the website

![Cube styles in Settings](docs/pictures/styles.png)

---

## Technologies

| Category | Technology |
| --- | --- |
| Languages | TypeScript, Rust, GLSL |
| Interface | React, CSS |
| Windows app | Tauri 2, WebView2 |
| Rendering | WebGL2, Canvas 2D |
| Search | Two-phase algorithm, IDA*, pruning tables |
| Bluetooth | btleplug, aes-js |
| Data | SQLite, IndexedDB |
| Building | Vite, Cargo, NSIS |
| Tests | Node's test runner, Playwright |
| Website | GitHub Actions, GitHub Pages |

---

## Project Structure

| Folder | What's in it |
| --- | --- |
| `app/src/cube` | The cube as stickers and as pieces, moves and notation |
| `app/src/scramble`, `app/src/cross` | The two-phase solver, scrambles, and the cross solver |
| `app/src/cube3d` | Both renderers, the camera and the cube styles |
| `app/src/smart` | The smart cube: protocol, clocks, orientation, steps and replay |
| `app/src/cases`, `app/src/algorithms` | F2L, OLL and PLL cases, and the check for your own algorithms |
| `app/src/timer`, `app/src/state`, `app/src/storage`, `app/src/data` | Timer and averages, app state, saving, import and export |
| `app/src/pages`, `app/src/components`, `app/src/theme` | The interface |
| `app/src/platform` | Everything that differs between Windows and the web |
| `app/src-tauri` | The Rust backend and the installer |
| `app/tables` | The two tables of the cross solver |
| `app/test`, `app/tools` | Logic tests, and scripts that use the finished app |

---

## Installing

### On Windows

You need Windows 10 or 11 with 64 bits.

1. Download the setup file from the [newest release](https://github.com/hsteven0/CubeForge/releases/latest).
2. Open it and follow the steps.

### In your browser

Open **https://hsteven0.github.io/CubeForge/**. There is nothing to install. It needs a keyboard and works in current versions of Chrome, Edge and Firefox. Smart cubes only work in the Windows app for now.

Your data stays in your browser, and there are no accounts and no tracking. Clearing your browser's data also deletes your solves, so save a backup now and then.

---

## Building From Source

You need [Node.js](https://nodejs.org) 24 or newer.

```
cd app
npm ci
npm test
npm run dev
```

`npm run dev` opens the website at http://localhost:1420. `npm run build` puts the finished website into `app/dist`.

The Windows app also needs [Rust](https://rustup.rs) and Microsoft's C++ build tools. This makes the setup file, in `app/src-tauri/target/release/bundle/nsis`:

```
cd app
npm run tauri build
```

The tables of the cross solver are in the repository. If they are missing, the app builds them itself.

---

## Motivation

CubeForge started as a small Cross trainer. It then grew into a desktop application in C# and WPF, with a 3D cube, a solver, trainers and sessions. Version 2.0 is a complete rewrite in TypeScript and Rust, so that
the same code runs on Windows and in the browser.

It is also a way for me to explore search algorithms, graphics programming, Bluetooth protocols and application architecture, while building a tool I want to use myself.

The C# version is in the branch [`legacy`](https://github.com/hsteven0/CubeForge/tree/legacy). Next is a mode for beginners.

---

## License and Credits

CubeForge is released under the [MIT License](LICENSE).

* The two-phase algorithm is by [Herbert Kociemba](https://kociemba.org/cube.htm). The code here is my own.
* Reading GAN cubes is adapted from [gan-web-bluetooth](https://github.com/afedotov/gan-web-bluetooth) and [smartcube-web-bluetooth](https://github.com/poliva/smartcube-web-bluetooth) (both MIT).
* The rating of the Cross solutions is adapted from [algSpeed](https://github.com/trangium/trangium.github.io) by trangium (MIT).
* The font is [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).
* The ideas for some of the celebrations after a new best time come from public pens on CodePen. Their names are in [`pieces.ts`](app/src/celebrations/pieces.ts), and the code is my own.
* The installer is made with [NSIS](https://nsis.sourceforge.io) (zlib/libpng license) and a changed copy of [Tauri](https://tauri.app)'s installer script (MIT or Apache-2.0).
* All packages that are built in, with their licenses, are in [`app/public/licenses`](app/public/licenses).
