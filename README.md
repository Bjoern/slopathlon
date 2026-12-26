# 🕹️ Slopathlon

**A local couch-gaming tournament platform & AI game-jam hub.**

Friends gather in your living room, use AI coding agents (Claude Code, Codex, Gemini, Cursor, etc.) to whip up wild 2-minute single-file HTML arcade games, upload them straight to your TV over Wi-Fi, and battle it out with Xbox controllers (or keyboards) for the championship crown.

Built to run on a **Raspberry Pi 500** hooked up to a living-room TV — or **any Windows, macOS, or Linux computer** — with **zero external dependencies** and **100% offline** support.

---

## ✨ Highlights

- **Zero Setup, 100% Offline:** Minimal Deno HTTP server (`Deno.serve`) + vanilla HTML/CSS/JS + offline Canvas QR code generator + Web Audio API 8-bit sound effects. No Node.js, no `npm install`, no databases, no CDNs.
- **TV-First Arcade Launcher (`/`):** High-contrast 1080p UI navigable end-to-end with **Xbox controllers** (D-Pad/Stick, `A`, `B`, `Select+Start`) or **Keyboard** (`Arrows`, `Enter`, `Esc`).
- **Guided Full-Screen Tournament Mode (`🏁 Start Tournament`):** Pick which games and players to include (with live estimated duration), then run a kid-proof full-screen flow that clearly announces who's up next, waits for players to confirm they have the controllers (`A` / `Space` / `Enter`), auto-advances between matches, and finishes with an **Animated Victory Podium** (rising pillars, Canvas confetti, 8-bit chiptune fanfare & bonus awards). Press **`Esc`** or hold **`Select+Start`** anytime for the **Host Meta Menu** to pause for Free Play (resumable later), reorder/jump matches, or enter Judge's Override scores.
- **Guest Add-Games & Join Portal (`/upload`):** Guests scan the QR code (or copy the LAN URL with one click) to download a customized **Starter Kit `.zip`** (`AGENTS.md`, `CLAUDE.md`, `slop-sdk.js` pre-configured for the host's target machine & event theme), upload single-file `.html` games live to the TV via SSE, and join or edit the Player Roster with 84 categorized avatars + custom emoji support.
- **Standalone Offline Export (Zero Server Needed):** Export the entire tournament (choosing exactly which games, players, and scores to include) as a single self-contained `.html` file that guests can take home and double-click in any browser — complete with games, Xbox controller support, full tournament mode, and `localStorage` persistence. Individual games can also be downloaded as standalone `.html` files with `slop-sdk.js` inlined.
- **Multi-Event & Archive Support:** Run multiple events (e.g., *Christmas 2026*, *Summer Jam*), browse past events to replay old games, or click **Replay Event** to clone all games into a fresh tournament with a clean leaderboard.
- **Fair Cross-Game Scoring + Judge's Override:** Normalizes raw scores into Tournament Points (`1st = 10`, `2nd = 7`, `3rd = 5`, `4th = 3`, `5th+ = 1`) so a game scoring in the millions doesn't drown out a game scoring 0–10. Includes manual **Judge's Override** score entry if a game crashes or forgets to report its score.
- **Remappable Keyboard Controls Built Into the SDK:** Press **`F2`** inside any game (or click **⌨️ Keys** on the TV / Pause menu) to rebind P1 and P2 keys across every game automatically.

---

## 🚀 Quick Start

### Option A: Download Standalone App (No Deno Required)

Download the pre-compiled standalone app for your OS from the [**GitHub Releases**](https://github.com/Bjoern/slopathlon/releases/latest) page — everything (UI, Starter Kit, SDK, and demo games) is bundled into a single executable:

| Platform | Architecture | Download |
| --- | --- | --- |
| **Windows** | 64-bit (Intel / AMD) | `slopathlon-windows-x64.exe` |
| **Windows** | ARM64 (Snapdragon / Copilot+ PC) | `slopathlon-windows-arm64.exe` |
| **macOS** | Apple Silicon (M1 / M2 / M3 / M4) | `slopathlon-macos-arm64.zip` |
| **macOS** | Intel | `slopathlon-macos-x64.zip` |
| **Linux** | 64-bit (x86_64) | `slopathlon-linux-x64.tar.gz` |
| **Linux (ARM64)** | Raspberry Pi 500 / Pi 4 / Pi 5 (64-bit OS) | `slopathlon-linux-arm64.tar.gz` |

- **Windows:** Double-click `slopathlon-windows-x64.exe` (click **More info → Run anyway** if SmartScreen prompts) and allow Private Network firewall access. Your browser opens automatically to `http://localhost:8000/`.
- **macOS:** Unzip and double-click `slopathlon`. On first launch, allow it in **System Settings → Privacy & Security → Open Anyway** (or run `xattr -d com.apple.quarantine ./slopathlon`).
- **Linux / Raspberry Pi:** Extract with `tar -xzf slopathlon-linux-arm64.tar.gz` and run `./slopathlon`.
- **Optional CLI flags:** `--port 3000`, `--data-dir ./my-data`, `--no-browser`, `--help`.

### Option B: Run from Source (with Deno)

#### 1. Install Deno
Install [Deno](https://deno.com/) on the **host computer** (Raspberry Pi 500, laptop, or desktop):

- **macOS / Linux / Raspberry Pi:**
  ```bash
  curl -fsSL https://deno.land/install.sh | sh
  ```
- **Windows (PowerShell):**
  ```powershell
  irm https://deno.land/install.ps1 | iex
  ```

#### 2. Run Slopathlon
Clone this repository and start the server:

```bash
git clone https://github.com/Bjoern/slopathlon.git
cd slopathlon
deno task start
```

*(You can also build a local standalone executable anytime with `deno task compile`. Optionally set `PORT=3000` if you want a different port. On Windows, allow Deno/Slopathlon through the Private Network firewall prompt so friends on Wi-Fi can connect.)*

### Open the Screens
- **On the TV / Host Machine:** Open `http://localhost:8000/` (F11 for fullscreen).
- **On Guests' Laptops / Phones (same Wi-Fi):** Scan the QR code shown in the top-right of the TV (or click **`📋 Copy URL`**), or visit `http://<host-lan-ip>:8000/upload`.

> On first run, Slopathlon automatically seeds a **"Test Slopathlon"** event with 2 sample players and 3 playable 1–2P demo games from `./demo-games/` (**Neon Meteor Dodge**, **Alpenblitz**, and **Figure Skating**) so you can test controllers, Practice vs. Official runs, uploads, and the Victory Podium immediately. Local runtime data in `./data/` is gitignored.

---

## 🔥 Firewall & LAN Access Notes

If `http://localhost:8000/` works on the host machine but **other laptops/phones on your Wi-Fi cannot load `http://<host-lan-ip>:8000/upload`**, the host OS firewall is almost always blocking inbound connections on port `8000`:

- **Windows (Windows Defender Firewall):**
  - Make sure your Wi-Fi/Ethernet network profile is set to **Private** (Settings → Network & internet → Properties).
  - If the Windows Firewall popup didn't appear (or was dismissed), allow TCP port `8000` once in **PowerShell (Run as Administrator)**:
    ```powershell
    New-NetFirewallRule -DisplayName "Slopathlon (Port 8000)" -Direction Inbound -Protocol TCP -LocalPort 8000 -Profile Private -Action Allow
    ```
  - *(Or via GUI: Windows Security → Firewall & network protection → Allow an app through firewall → allow `deno.exe` on **Private** networks.)*
- **macOS (Application Firewall):**
  - Open **System Settings → Network → Firewall → Options…** and make sure `deno` is set to **Allow incoming connections** (and **Block all incoming connections** is turned off).
  - On macOS Sequoia (15+), also check **System Settings → Privacy & Security → Local Network** if your terminal app prompts for Local Network access.
- **Linux / Raspberry Pi:**
  - If `ufw` is enabled, run: `sudo ufw allow 8000/tcp`
  - If `firewalld` is enabled, run: `sudo firewall-cmd --add-port=8000/tcp`
- **Router / Wi-Fi Note:** Make sure guests are on your main home Wi-Fi rather than a **Guest Wi-Fi** network (guest networks usually enable AP/client isolation, which prevents devices from talking to each other).

---

## 🎉 How to Run a Slopathlon Party

1. **Hook up the host machine to your TV** (Raspberry Pi 500 or any laptop/PC), plug in 1–2 Xbox controllers (or share a keyboard), and run `deno task start`.
2. **Create your Event:** Click **`📂 Events`** on the TV Launcher → enter an event name (e.g., *Christmas 2026*) → set the **Target Machine Power slider** (from *8-Bit Retro* to *Raspberry Pi 500* up to *High-End Gaming Rig*, plus an optional custom description of your host machine) and an optional **Visual Style / Jam Theme**.
3. **Have friends build games:** Guests scan the TV QR code (or click **`➕ ADD GAMES`**) to open `/upload`:
   - Type an optional **Game Name** (e.g., `Neon Tank Chaos`) and click **Download `neon-tank-chaos.zip`**.
   - Unzip it — you get a ready-to-use `neon-tank-chaos/` folder containing `AGENTS.md`, `CLAUDE.md` (pre-filled with the host's target machine & event theme!), and `slop-sdk.js`.
   - Open that folder in **Claude Code, Codex, Gemini, Cursor**, or any AI coding tool and prompt it to build a 2-minute couch arcade game!
4. **Upload & Join Roster:** Guests drag-and-drop their finished single-file `.html` game into `/upload` (it appears on the TV immediately!) and join the **Player Roster** with an emoji avatar. Anyone can join as a player without building a game.
5. **Arrange & Launch the Tournament:**
   - Drag and drop game cards on the TV (or rows on `/upload`) to set your desired lineup order.
   - Click **`🏁 Start Tournament`** to pick which games & players to include and enter Guided Full-Screen Tournament Mode — Slopathlon announces who's up next, waits for controller confirmation, auto-advances between matches, and finishes with **`🏆 CROWN THE WINNER!`** on the animated Victory Podium. Press **`Esc`** or hold **`Select+Start`** anytime for the Host Meta Menu (pause for Free Play, reorder queue, or Judge's Override).
6. **Take Games Home:** Click **`📦 Export HTML`** (in **Events**, on the **Victory Podium**, or on **`/upload`**) to select which games, players, and scores to bundle into a single zero-server offline `.html` file, or click **`⬇️`** on any game to download it standalone.

---

## 🎮 Controls

| Action | Xbox Controller | Keyboard (Default) |
| --- | --- | --- |
| Navigate TV Launcher | D-Pad / Left Stick | Arrow Keys |
| Select / Confirm | `A` | `Enter` / `Space` |
| Back / Close Modal | `B` | `Esc` |
| In-Game Pause / Help | `Start` | `P` / `1` |
| Exit Running Game / Judge Override | Hold `Select + Start` | `Esc` |
| Reconfigure Keyboard Controls | — | `F2` (anytime in-game) or **⌨️ Keys** |
| **In-Game P1** | Gamepad 1 (`Stick/D-Pad`, `A`, `B`, `Start`) | `WASD` + `Space` (`A`) / `L-Shift` (`B`) |
| **In-Game P2** | Gamepad 2 (`Stick/D-Pad`, `A`, `B`, `Start`) | `Arrows` + `Enter` (`A`) / `R-Shift` (`B`) |

---

## 🏆 Cross-Game Scoring

To keep wildly different games fair, each player's **best official raw score** per game is ranked and converted into **Tournament Points**:

| Rank in Game | Tournament Points |
| --- | --- |
| 🥇 1st Place | **10 pts** |
| 🥈 2nd Place | **7 pts** |
| 🥉 3rd Place | **5 pts** |
| 4th Place | **3 pts** |
| 5th+ (Participation) | **1 pt** |

---

## 🧰 The Slopathlon Game SDK (`slop-sdk.js`)

Games are single self-contained `.html` files that import `<script src="/slop-sdk.js"></script>` (with a tiny standalone fallback for local testing):

```js
// Normalized input: { x: -1..1, y: -1..1, a, b, start }
const p1 = Slop.getInput(0);
const p2 = Slop.getInput(1);

// Instant retro Web Audio API sound effects
Slop.playBeep(660, 0.08, 'square');

// Built-in keyboard remapping modal (also triggered via F2)
Slop.openKeyConfig();
const keys = Slop.getKeyBindings();

// Report official results back to the TV Launcher
Slop.finish({
  scores: [
    { playerIndex: 0, score: 1450 },
    { playerIndex: 1, score: 1120 },
  ],
  winnerIndex: 0,
  summary: 'Survived 1:42 — 14 orbs collected',
});
```

See [starter-kit/AGENTS.md](starter-kit/AGENTS.md) for the full agent specification.

---

## 💾 Data Storage & Hosting Notes

All data persists as plain files under `./data/`:

```text
data/
├── state.json                         # Active event ID
└── events/
    └── <event-id>/
        ├── event.json                 # Event settings, players, games & tournament queue
        ├── scores.json                # All official run records
        └── games/
            └── <game-id>.html         # Uploaded single-file HTML games
```

- **Local Party (Recommended):** Run on one computer/Pi 500 on your home Wi-Fi; guests only need a browser.
- **Remote Server Hosting:** Works on any VPS or container platform running Deno — just mount persistent storage to `./data/` so uploaded games and scores survive redeploys.
