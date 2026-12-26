# Slopathlon Game Development Guide

You are building a couch-arcade game for **Slopathlon**, a local living-room tournament running on a **Raspberry Pi 500** (or host PC) hooked up to a **1080p TV** with Xbox controllers (and keyboard fallback).

## 1. Deliverable Format & Self-Announced Metadata
- Build a **single, self-contained HTML file** (e.g., `index.html` or `<your-game>.html`) with all CSS and JavaScript inline.
- **Self-Announce Game Metadata in `<head>` (Recommended):** Include these `<meta>` tags so Slopathlon automatically detects your game's title, author, and supported parallel player counts on upload:
  ```html
  <meta name="slop:title" content="Your Game Title" />
  <meta name="slop:author" content="Your Name" />
  <meta name="slop:players" content="1-2" /> <!-- e.g. "1", "2", "1-2", "1-4", "2-4", "1-8" -->
  ```
- Import the Slopathlon SDK via:
  ```html
  <script src="/slop-sdk.js"></script>
  ```
- **Graceful Local Fallback:** Include a tiny inline fallback right after `<script src="/slop-sdk.js"></script>` so the game still works if opened directly as a local file (`file://`) without the server running:
  ```html
  <script>
    if (!window.Slop) {
      const keys = {};
      addEventListener('keydown', e => { keys[e.code] = true; });
      addEventListener('keyup', e => { keys[e.code] = false; });
      window.Slop = {
        getInput(p = 0) {
          if (p === 0) return { x: (keys.KeyD?1:0)-(keys.KeyA?1:0), y: (keys.KeyS?1:0)-(keys.KeyW?1:0), a: !!keys.Space, b: !!keys.ShiftLeft, start: !!keys.Digit1 };
          return { x: (keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0), y: (keys.ArrowDown?1:0)-(keys.ArrowUp?1:0), a: !!keys.Enter, b: !!keys.ShiftRight, start: !!keys.Digit2 };
        },
        finish(res) { console.log('SLOP_RESULT (standalone):', res); },
        playBeep() {},
        getConfig() {
          return {
            mode: 'standalone',
            players: null,
            maxDuration: 120,
            p1Name: 'P1',
            p2Name: 'P2',
            p1Color: '#00f5d4',
            p2Color: '#ff4d6d',
            playerList: [
              { name: 'P1', color: '#00f5d4', emoji: '👾' },
              { name: 'P2', color: '#ff4d6d', emoji: '👾' },
            ],
          };
        }
      };
    }
  </script>
  ```

## 2. Graphics & Performance
- **Prefer 2D HTML5 Canvas by default**, or lightweight retro 3D (wireframe vectors, raycasting, pseudo-3D racers) if the game concept calls for it.
- **100% Procedural & Offline:** Do **NOT** use any external images, 3D models, audio files, fonts, or CDN libraries (no Three.js CDN, no Google Fonts, no external sprite URLs). Draw everything procedurally on Canvas/SVG and synthesize audio with `Slop.playBeep()` or Web Audio API.
- **60 FPS on Target Hardware:** Keep rendering crisp and lightweight (`requestAnimationFrame` with delta-time clamping). Avoid expensive full-screen blur filters or huge per-frame allocations.
- Fill the viewport cleanly (`100vw x 100vh`, `overflow: hidden`) and scale cleanly to **1920x1080**.

## 3. Gameplay & TV UX Rules
- **Clear Start Screen:** Start on an attract/title screen with a big, obvious **"PRESS A / SPACE TO START"** prompt and clear control icons.
  - Read `Slop.getConfig().players` (`1..8` or `null`). If `null`, let players choose the player count on the title screen; if set during an Official/Tournament Run, lock to that exact player count and display each player's name & color from `Slop.getConfig().playerList`!
- **Pause / Help Menu (Required):** Every game must include a **Pause / Menu** button (e.g., `Start` on Xbox controller, `P` / `1` on keyboard, or a clickable HUD button) that pauses gameplay and **shows the controls & how-to-play instructions again**, with a clear way to Resume (and optionally a button calling `Slop.openKeyConfig()` to reconfigure keyboard controls).
- **Couch-Readable HUD:** Design for **3 meters away** on a 1080p living-room TV. Use large bold sans/monospace text (minimum 24–36px equivalent for HUD, 64px+ for titles/banners) and high-contrast colors.
- **Configurable Max Time Limit (`Slop.getConfig().maxDuration`):**
  - Read `const MAX_TIME = Slop.getConfig().maxDuration || 120;` (in seconds; defaults to 120s / 2:00 unless the event specifies a shorter/longer match length).
  - Always show a visible countdown timer counting down to `0:00`.
  - Rounds should end naturally earlier on death, knockout, or win condition.
  - When the timer hits `0:00`, trigger sudden death or **TIME'S UP!** and immediately call `Slop.finish(...)`.
- **Distinct Numeric Scores:** Report meaningful numeric scores for each participating player (e.g., points, survival score, goals, distance) so the tournament leaderboard can rank players cleanly across runs.

## 4. Slopathlon SDK API (`window.Slop`)

### `Slop.getInput(playerIndex)`
Returns normalized input for any player index `0`, `1`, `2`, `3`, ...:
```js
const p1 = Slop.getInput(0); // { x, y, a, b, start }
const p2 = Slop.getInput(1); // { x, y, a, b, start }
// For 3-4+ player games: Slop.getInput(2), Slop.getInput(3), ...
```
- `x`, `y`: floats in `[-1, 1]` (Xbox Left Stick with deadzone + D-Pad + Keyboard).
- `a`, `b`, `start`: booleans.
- Automatic mappings:
  - **P1 (`0`):** Gamepad 0 (`Stick/D-Pad`, `A`, `B`, `Start`) or Keyboard (`WASD` + `Space` / `Left Shift`).
  - **P2 (`1`):** Gamepad 1 (`Stick/D-Pad`, `A`, `B`, `Start`) or Keyboard (`Arrows` + `Enter` / `Right Shift`).
  - **P3 (`2`):** Gamepad 2 or Keyboard (`IJKL` + `U` / `O`).
  - **P4 (`3`):** Gamepad 3 or Keyboard (`Numpad 8456` + `Numpad 0` / `Numpad .`).
  - **P5+ (`4..7`):** Gamepads 4..7.

### `Slop.finish({ scores, winnerIndex, summary })`
Call **once** when the round ends to send the official result to the Slopathlon TV Launcher via `window.parent.postMessage`:
```js
Slop.finish({
  scores: [
    { playerIndex: 0, score: 1450 },
    { playerIndex: 1, score: 1120 } // include one entry per active player
  ],
  winnerIndex: 0, // 0..N-1 (or null for tie)
  summary: "Survived 1:42 — 14 orbs collected"
});
```
*(In 1-player games, pass a 1-element `scores` array: `[{ playerIndex: 0, score }]` and `winnerIndex: 0`.)*

### `Slop.playBeep(freq, duration, type)`
Plays a quick retro Web Audio API sound effect:
```js
Slop.playBeep(660, 0.08, 'square');   // pickup / blip
Slop.playBeep(180, 0.25, 'sawtooth'); // explosion / hit
Slop.playBeep(880, 0.15, 'triangle'); // powerup / chime
```
- `freq`: frequency in Hz (default `440`)
- `duration`: duration in seconds (default `0.1`)
- `type`: `'square' | 'sawtooth' | 'triangle' | 'sine'`

### `Slop.getConfig()`
Returns:
```js
{
  mode: 'practice' | 'official' | 'standalone',
  players: 1..8 | null,     // locked player count during Official/Tournament runs
  maxDuration: 120,         // event's configured max match length in seconds
  p1Name, p2Name,           // convenience fields for 1-2P games
  p1Color, p2Color,
  playerList: [{ name, color, emoji }, ...] // full list for 1..N players
}
```

### Remappable Keyboard Controls *(built-in!)*
`slop-sdk.js` includes built-in keyboard remapping (persisted in `localStorage` across all games):
- Players can press **`F2`** anytime in-game (or use the Pause menu / TV Launcher) to reconfigure P1 and P2 keys automatically.
- Optional API helpers if your game wants to show the user's actual bound keys or a "Keys" button:
  - `Slop.openKeyConfig()` — opens the built-in keyboard reconfiguration modal.
  - `Slop.getKeyBindings()` — returns `{ p1: { up, down, left, right, a, b, start }, p2: { ... } }`.
  - `Slop.formatKeyCode(code)` — formats e.g. `'KeyW'` → `'W'`, `'ShiftLeft'` → `'L-Shift'`, `'ArrowUp'` → `'↑'`.
  - `Slop.setKeyBinding(playerIndex, action, code)` / `Slop.resetKeyBindings()`.

## 5. Quick Checklist Before Finishing
1. Single `.html` file, zero external URLs or CDN links.
2. Includes `<meta name="slop:title">`, `<meta name="slop:author">`, and `<meta name="slop:players">` in `<head>`.
3. Uses `<script src="/slop-sdk.js"></script>` with standalone fallback.
4. Big **"Press A / Space to Start"** screen, readable from 3 meters away.
5. Built-in **Pause / Menu** button (`Start` / `P`) that pauses the game and shows the instructions & controls again.
6. Supports Xbox controllers + remappable keyboard controls via `Slop.getInput()`.
7. Visible countdown timer respecting `Slop.getConfig().maxDuration`; calls `Slop.finish()` cleanly on game over or time's up.
8. Smooth 60 FPS with juicy retro feedback (`Slop.playBeep`, particles, screen shake).
