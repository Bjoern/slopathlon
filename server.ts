// Vibeathlon — Minimal Zero-Dependency Deno Server
// Run: deno task start  (or deno run --allow-net --allow-read --allow-write --allow-sys --allow-env server.ts)

const IS_STANDALONE = Boolean(Deno.build.standalone);

function safeEnvGet(key: string): string | undefined {
  try {
    return Deno.env.get(key);
  } catch {
    return undefined;
  }
}

function parseCliArgs(args: string[]) {
  let port: number | undefined;
  let host: string | undefined;
  let dataDir: string | undefined;
  let noBrowser = false;
  let openBrowser = false;
  let showHelp = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-h" || a === "--help") {
      showHelp = true;
    } else if (a === "--no-browser") {
      noBrowser = true;
    } else if (a === "--open") {
      openBrowser = true;
    } else if ((a === "-p" || a === "--port") && args[i + 1]) {
      port = Number(args[++i]);
    } else if (a.startsWith("--port=")) {
      port = Number(a.slice("--port=".length));
    } else if (a === "--host" && args[i + 1]) {
      host = args[++i];
    } else if (a.startsWith("--host=")) {
      host = a.slice("--host=".length);
    } else if (a === "--data-dir" && args[i + 1]) {
      dataDir = args[++i];
    } else if (a.startsWith("--data-dir=")) {
      dataDir = a.slice("--data-dir=".length);
    }
  }
  return { port, host, dataDir, noBrowser, openBrowser, showHelp };
}

function stripTrailingSep(p: string): string {
  return p.length > 1 ? p.replace(/[\\/]+$/, "") : p;
}

function parentDir(filePath: string): string {
  const clean = stripTrailingSep(filePath);
  const idx = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
  if (idx <= 0) return Deno.cwd();
  // Preserve Windows drive root like "C:/"
  if (idx === 2 && /^[a-zA-Z]:/.test(clean)) return clean.slice(0, 3);
  return clean.slice(0, idx);
}

function isReadOnlyInstallDir(dir: string): boolean {
  const norm = dir.replace(/\\/g, "/");
  return (
    /\.app\/Contents\//i.test(norm) ||
    /AppTranslocation/i.test(norm) ||
    /^\/(usr|bin|sbin|opt|nix|Applications)(\/|$)/.test(norm) ||
    /^[a-z]:\/Program Files( \(x86\))?(\/|$)/i.test(norm)
  );
}

function canWriteDirectory(dir: string): boolean {
  try {
    const probe = `${stripTrailingSep(dir)}/.vibeathlon-write-test-${Date.now()}`;
    Deno.writeTextFileSync(probe, "");
    Deno.removeSync(probe);
    return true;
  } catch {
    return false;
  }
}

function osUserDataDir(): string {
  if (Deno.build.os === "windows") {
    const base = safeEnvGet("LOCALAPPDATA") || safeEnvGet("USERPROFILE") || Deno.cwd();
    return `${stripTrailingSep(base)}/Vibeathlon/data`;
  }
  if (Deno.build.os === "darwin") {
    const home = safeEnvGet("HOME") || Deno.cwd();
    return `${stripTrailingSep(home)}/Library/Application Support/Vibeathlon/data`;
  }
  const xdg = safeEnvGet("XDG_DATA_HOME");
  if (xdg) return `${stripTrailingSep(xdg)}/vibeathlon/data`;
  const home = safeEnvGet("HOME") || Deno.cwd();
  return `${stripTrailingSep(home)}/.local/share/vibeathlon/data`;
}

function resolveDataDir(override?: string): string {
  const explicit =
    override ||
    safeEnvGet("VIBEATHLON_DATA_DIR") ||
    safeEnvGet("SLOPATHLON_DATA_DIR") ||
    safeEnvGet("DATA_DIR");
  if (explicit && explicit.trim()) {
    return stripTrailingSep(explicit.trim());
  }
  if (!IS_STANDALONE) {
    return `${stripTrailingSep(Deno.cwd())}/data`;
  }
  try {
    const execDir = parentDir(Deno.execPath());
    if (!isReadOnlyInstallDir(execDir) && canWriteDirectory(execDir)) {
      return `${stripTrailingSep(execDir)}/data`;
    }
  } catch {
    // Fall through to OS user data directory
  }
  return osUserDataDir();
}

const CLI = parseCliArgs(Deno.args);
const rawPort = CLI.port ?? Number(safeEnvGet("PORT") || "8000");
const PORT = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? Math.round(rawPort) : 8000;
const HOST = CLI.host || safeEnvGet("HOST") || "0.0.0.0";

const ASSETS_DIR = stripTrailingSep(import.meta.dirname || Deno.cwd());
const DATA_DIR = resolveDataDir(CLI.dataDir);
const EVENTS_DIR = `${DATA_DIR}/events`;
const STATE_FILE = `${DATA_DIR}/state.json`;
const PUBLIC_DIR = `${ASSETS_DIR}/public`;
const STARTER_DIR = `${ASSETS_DIR}/starter-kit`;
const DEMO_GAMES_DIR = `${ASSETS_DIR}/demo-games`;

const RANK_POINTS = [10, 7, 5, 3];
const PARTICIPATION_POINTS = 1;

interface Player {
  id: string;
  name: string;
  emoji: string;
  color: string;
  createdAt: string;
}

interface GameMeta {
  id: string;
  title: string;
  author: string;
  playerMode: string;
  minPlayers?: number;
  maxPlayers?: number;
  file: string;
  uploadedAt: string;
}

interface TournamentMatch {
  id: string;
  gameId: string;
  gameTitle: string;
  playerIds: string[];
  status: "pending" | "completed" | "skipped";
  runId?: string | null;
}

interface TournamentState {
  status: "running" | "paused" | "finished";
  startedAt: string;
  finishedAt?: string;
  currentIndex: number;
  matches: TournamentMatch[];
}

interface EventSettings {
  powerTier: number; // 0..5
  machineNote?: string;
  stylePreset?: string;
  themeNote?: string;
  maxDurationSeconds?: number; // 30..600, default 120
  maxParallelPlayers?: number; // 1..8, default 2
}

interface EventData {
  id: string;
  name: string;
  createdAt: string;
  status: "active" | "archived";
  clonedFrom?: string;
  settings?: EventSettings;
  players: Player[];
  games: GameMeta[];
  tournament?: TournamentState | null;
}

interface ScoreEntry {
  playerId: string;
  playerIndex: number;
  score: number;
}

interface ScoreRun {
  id: string;
  gameId: string;
  timestamp: string;
  entries: ScoreEntry[];
  winnerPlayerId: string | null;
  summary: string;
  override: boolean;
}

interface GameRating {
  gameId: string;
  playerId: string;
  stars: number; // 1..5
  updatedAt: string;
}

interface ScoresFile {
  runs: ScoreRun[];
  ratings?: GameRating[];
}

interface AppState {
  activeEventId: string;
}

// ============================================================
// Process Safety (prevent dropped LAN sockets from crashing server)
// ============================================================
globalThis.addEventListener("unhandledrejection", (e) => {
  e.preventDefault();
  console.error("[Vibeathlon Unhandled Rejection]", e.reason);
});

// ============================================================
// SSE Broadcast Hub
// ============================================================
interface SseClient {
  controller: ReadableStreamDefaultController<Uint8Array>;
  closed: boolean;
}

const sseClients = new Set<SseClient>();
const textEncoder = new TextEncoder();

function safeEnqueue(client: SseClient, chunk: Uint8Array) {
  if (client.closed) {
    sseClients.delete(client);
    return;
  }
  try {
    // Drop slow/stalled clients instead of building unbounded backpressure
    if (
      client.controller.desiredSize !== null &&
      client.controller.desiredSize <= 0
    ) {
      return;
    }
    client.controller.enqueue(chunk);
  } catch {
    client.closed = true;
    sseClients.delete(client);
  }
}

function broadcastUpdate(reason: string, eventId?: string) {
  const payload = JSON.stringify({
    type: "refresh",
    reason,
    eventId: eventId || null,
    ts: Date.now(),
  });
  const chunk = textEncoder.encode(`data: ${payload}\n\n`);
  for (const client of Array.from(sseClients)) {
    safeEnqueue(client, chunk);
  }
}

// Periodic keepalive so connections stay healthy across LAN proxies/browsers
const keepAliveTimer = setInterval(() => {
  const ping = textEncoder.encode(": ping\n\n");
  for (const client of Array.from(sseClients)) {
    safeEnqueue(client, ping);
  }
}, 20000);
Deno.unrefTimer(keepAliveTimer);

// ============================================================
// Utilities
// ============================================================
function slugify(input: string, fallback = "item"): string {
  const s = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || fallback;
}

function isSafeId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);
}

function randomId(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}_${Date.now().toString(36)}_${rand[0].toString(36)}${rand[1].toString(36).slice(0, 4)}`;
}

async function exists(path: string): Promise<boolean> {
  try {
    await Deno.stat(path);
    return true;
  } catch {
    return false;
  }
}

async function readJson<T>(path: string): Promise<T> {
  const txt = await Deno.readTextFile(path);
  return JSON.parse(txt) as T;
}

async function writeJson(path: string, data: unknown): Promise<void> {
  await Deno.writeTextFile(path, JSON.stringify(data, null, 2) + "\n");
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message }, status);
}

function getContentType(path: string): string {
  if (path.endsWith(".html") || path.endsWith(".htm")) return "text/html; charset=utf-8";
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript; charset=utf-8";
  if (path.endsWith(".json")) return "application/json; charset=utf-8";
  if (path.endsWith(".md")) return "text/markdown; charset=utf-8";
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".ico")) return "image/x-icon";
  return "application/octet-stream";
}

function getLanUrls(port: number): string[] {
  const ranked: { url: string; priority: number }[] = [];
  try {
    const ifaces = Deno.networkInterfaces();
    for (const iface of ifaces) {
      if (iface.family !== "IPv4") continue;
      const addr = iface.address;
      if (addr.startsWith("127.") || addr.startsWith("169.254.")) continue;

      const name = (iface.name || "").toLowerCase();
      const isVirtual = /^(utun|tun|tap|wg|docker|br-|veth|bridge|awdl|llw|lo)/.test(name);
      const isPrimaryNic = /^(en0|en1|wlan0|eth0|wi-fi|ethernet)/.test(name);
      const isPrivate =
        addr.startsWith("192.168.") ||
        addr.startsWith("10.") ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(addr);

      let priority = 50;
      if (isPrimaryNic && isPrivate) priority = 1;
      else if (isPrivate && !isVirtual) priority = 10;
      else if (isPrivate) priority = 30;
      else if (!isVirtual) priority = 40;

      ranked.push({ url: `http://${addr}:${port}`, priority });
    }
  } catch {
    // Fallback if networkInterfaces is unavailable
  }
  ranked.sort((a, b) => a.priority - b.priority);
  const urls = Array.from(new Set(ranked.map((r) => r.url)));
  if (urls.length === 0) {
    urls.push(`http://localhost:${port}`);
  }
  return urls;
}

// ============================================================
// Pure-JS Uncompressed PKZIP Builder (Zero Dependencies)
// ============================================================
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression method: STORE
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra len
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true); // Local header offset
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + file.data.length;
  }

  let centralSize = 0;
  for (const cp of centralParts) centralSize += cp.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

// ============================================================
// Event & Score Storage Layer
// ============================================================
function eventDir(eventId: string): string {
  return `${EVENTS_DIR}/${eventId}`;
}

function eventFile(eventId: string): string {
  return `${eventDir(eventId)}/event.json`;
}

function scoresFile(eventId: string): string {
  return `${eventDir(eventId)}/scores.json`;
}

function gamesDir(eventId: string): string {
  return `${eventDir(eventId)}/games`;
}

async function ensureDataDirs(): Promise<void> {
  await Deno.mkdir(EVENTS_DIR, { recursive: true });
}

const DEMO_SEED_GAMES: Omit<GameMeta, "uploadedAt">[] = [
  {
    id: "alpenblitz",
    title: "Alpenblitz",
    author: "Björn",
    playerMode: "1-2P",
    file: "alpenblitz.html",
  },
  {
    id: "figure-skating",
    title: "Figure Skating",
    author: "Björn",
    playerMode: "1-2P",
    file: "figure-skating.html",
  },
];

async function ensureSeededDemoEvent(): Promise<void> {
  await ensureDataDirs();
  const existing = await listEventIds();
  if (existing.length > 0) return;

  const now = new Date().toISOString();
  const demoId = "test-vibeathlon";
  await Deno.mkdir(gamesDir(demoId), { recursive: true });

  const games: GameMeta[] = [];
  for (const g of DEMO_SEED_GAMES) {
    const src = `${DEMO_GAMES_DIR}/${g.file}`;
    if (await exists(src)) {
      const bytes = await Deno.readFile(src);
      await Deno.writeFile(`${gamesDir(demoId)}/${g.file}`, bytes);
      games.push({ ...g, uploadedAt: now });
    }
  }

  const demoEvent: EventData = {
    id: demoId,
    name: "Test Vibeathlon",
    createdAt: now,
    status: "active",
    settings: {
      powerTier: 2,
      machineNote: "",
      stylePreset: "freeform",
      themeNote: "",
      maxDurationSeconds: 120,
      maxParallelPlayers: 2,
    },
    players: [
      { id: "p_raccoon", name: "Raccoon", emoji: "🦝", color: "#00f5d4", createdAt: now },
      { id: "p_dino", name: "Dino", emoji: "🦖", color: "#ff4d6d", createdAt: now },
    ],
    games,
  };

  await saveEvent(demoEvent);
  await saveScores(demoId, { runs: [], ratings: [] });
  await saveState({ activeEventId: demoId });
  console.log(`✨ Seeded starter event "Test Vibeathlon" with ${games.length} demo game(s).`);
}

async function getState(): Promise<AppState> {
  if (await exists(STATE_FILE)) {
    try {
      const state = await readJson<AppState>(STATE_FILE);
      if (state.activeEventId && (await exists(eventFile(state.activeEventId)))) {
        return state;
      }
    } catch {
      // Fallback below
    }
  }
  const all = await listEventIds();
  const activeEventId = all[0] || "";
  if (activeEventId) {
    await saveState({ activeEventId });
  }
  return { activeEventId };
}

async function saveState(state: AppState): Promise<void> {
  await writeJson(STATE_FILE, state);
}

async function listEventIds(): Promise<string[]> {
  await ensureDataDirs();
  const ids: string[] = [];
  for await (const entry of Deno.readDir(EVENTS_DIR)) {
    if (entry.isDirectory && isSafeId(entry.name)) {
      if (await exists(eventFile(entry.name))) {
        ids.push(entry.name);
      }
    }
  }
  return ids;
}

async function loadEvent(eventId: string): Promise<EventData | null> {
  if (!isSafeId(eventId)) return null;
  const path = eventFile(eventId);
  if (!(await exists(path))) return null;
  return await readJson<EventData>(path);
}

async function saveEvent(event: EventData): Promise<void> {
  await Deno.mkdir(gamesDir(event.id), { recursive: true });
  await writeJson(eventFile(event.id), event);
}

async function loadScores(eventId: string): Promise<ScoresFile> {
  const path = scoresFile(eventId);
  if (!(await exists(path))) return { runs: [], ratings: [] };
  try {
    const data = await readJson<ScoresFile>(path);
    return {
      runs: Array.isArray(data.runs) ? data.runs : [],
      ratings: Array.isArray(data.ratings) ? data.ratings : [],
    };
  } catch {
    return { runs: [], ratings: [] };
  }
}

async function saveScores(eventId: string, scores: ScoresFile): Promise<void> {
  await writeJson(scoresFile(eventId), scores);
}

function clampMaxDuration(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 120;
  return Math.max(30, Math.min(600, Math.round(n)));
}

function clampMaxParallel(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 2;
  return Math.max(1, Math.min(8, Math.round(n)));
}

function normalizePlayerRange(
  playerMode?: string,
  minPlayers?: unknown,
  maxPlayers?: unknown
): { minPlayers: number; maxPlayers: number; playerMode: string } {
  let minP = Number(minPlayers);
  let maxP = Number(maxPlayers);

  if (!Number.isFinite(minP) || !Number.isFinite(maxP)) {
    const raw = String(playerMode || "").trim().toUpperCase().replace(/[–—]/g, "-");
    const rangeMatch = raw.match(/(\d+)\s*-\s*(\d+)/);
    const singleMatch = raw.match(/(\d+)/);
    if (rangeMatch) {
      minP = Number(rangeMatch[1]);
      maxP = Number(rangeMatch[2]);
    } else if (singleMatch) {
      minP = Number(singleMatch[1]);
      maxP = Number(singleMatch[1]);
    } else {
      minP = 1;
      maxP = 2;
    }
  }

  minP = Math.max(1, Math.min(8, Math.round(minP)));
  maxP = Math.max(minP, Math.min(8, Math.round(maxP)));
  const label = minP === maxP ? `${minP}P` : `${minP}-${maxP}P`;
  return { minPlayers: minP, maxPlayers: maxP, playerMode: label };
}

function extractMetaTag(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(
    `<meta\\b[^>]*\\bname\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`,
    "i"
  );
  const m1 = html.match(re1);
  if (m1 && m1[1].trim()) return m1[1].trim();
  const re2 = new RegExp(
    `<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\bname\\s*=\\s*["']${escaped}["'][^>]*>`,
    "i"
  );
  const m2 = html.match(re2);
  if (m2 && m2[1].trim()) return m2[1].trim();
  return null;
}

function extractGameMetaFromHtml(html: string): {
  title?: string;
  author?: string;
  playerMode?: string;
  minPlayers?: number;
  maxPlayers?: number;
} {
  const out: {
    title?: string;
    author?: string;
    playerMode?: string;
    minPlayers?: number;
    maxPlayers?: number;
  } = {};
  const metaTitle = extractMetaTag(html, "vibe:title") || extractMetaTag(html, "slop:title");
  if (metaTitle) {
    out.title = metaTitle.slice(0, 64);
  } else {
    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleTag && titleTag[1].trim()) {
      out.title = titleTag[1]
        .trim()
        .replace(/\s*[—–-]\s*(?:Vibeathlon|Slopathlon).*$/i, "")
        .trim()
        .slice(0, 64);
    }
  }
  const metaAuthor = extractMetaTag(html, "vibe:author") || extractMetaTag(html, "slop:author");
  if (metaAuthor) out.author = metaAuthor.slice(0, 40);

  const metaPlayers = extractMetaTag(html, "vibe:players") || extractMetaTag(html, "slop:players");
  if (metaPlayers) {
    const r = normalizePlayerRange(metaPlayers);
    out.playerMode = r.playerMode;
    out.minPlayers = r.minPlayers;
    out.maxPlayers = r.maxPlayers;
  }
  return out;
}

function buildTournamentMatches(
  event: EventData,
  opts: { shuffleGames?: boolean; gameIds?: string[]; playerIds?: string[] } = {}
): TournamentMatch[] {
  let games = [...event.games];
  if (Array.isArray(opts.gameIds) && opts.gameIds.length > 0) {
    const allowG = new Set(opts.gameIds);
    games = games.filter((g) => allowG.has(g.id));
  }
  if (opts.shuffleGames) {
    for (let i = games.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [games[i], games[j]] = [games[j], games[i]];
    }
  }

  let players = [...event.players];
  if (Array.isArray(opts.playerIds) && opts.playerIds.length > 0) {
    const allowP = new Set(opts.playerIds);
    players = players.filter((p) => allowP.has(p.id));
  }
  const matches: TournamentMatch[] = [];
  if (games.length === 0 || players.length === 0) return matches;

  const hostCap = clampMaxParallel(event.settings?.maxParallelPlayers ?? 2);

  for (let gIdx = 0; gIdx < games.length; gIdx++) {
    const game = games[gIdx];
    const range = normalizePlayerRange(game.playerMode, game.minPlayers, game.maxPlayers);
    const offset = gIdx % players.length;
    const rotated = [...players.slice(offset), ...players.slice(0, offset)];

    const groupCap = Math.max(1, Math.min(range.maxPlayers, hostCap));

    if (groupCap === 1 || rotated.length === 1) {
      for (const p of rotated) {
        matches.push({
          id: randomId("m"),
          gameId: game.id,
          gameTitle: game.title,
          playerIds: [p.id],
          status: "pending",
        });
      }
      continue;
    }

    // Distribute players into balanced heats (e.g., 9 players with cap 4 -> [3, 3, 3])
    const numHeats = Math.ceil(rotated.length / groupCap);
    const baseSize = Math.floor(rotated.length / numHeats);
    const extra = rotated.length % numHeats;
    let cursor = 0;

    for (let h = 0; h < numHeats; h++) {
      const size = baseSize + (h < extra ? 1 : 0);
      const heat = rotated.slice(cursor, cursor + size).map((p) => p.id);
      cursor += size;

      // Pad short heats if the game strictly requires minPlayers (e.g. 2P-only with 3 players)
      const targetMin = Math.min(range.minPlayers, groupCap, rotated.length);
      for (let k = 0; heat.length < targetMin && k < rotated.length; k++) {
        if (!heat.includes(rotated[k].id)) {
          heat.push(rotated[k].id);
        }
      }

      matches.push({
        id: randomId("m"),
        gameId: game.id,
        gameTitle: game.title,
        playerIds: heat,
        status: "pending",
      });
    }
  }

  return matches;
}

function advanceTournamentPointer(tournament: TournamentState): void {
  const nextIdx = tournament.matches.findIndex((m) => m.status === "pending");
  if (nextIdx === -1) {
    tournament.currentIndex = tournament.matches.length;
    tournament.status = "finished";
    tournament.finishedAt = new Date().toISOString();
  } else {
    tournament.currentIndex = nextIdx;
  }
}

// ============================================================
// Standalone HTML Export Builders (Zero-Server Offline Mode)
// ============================================================
function escapeInlineScript(js: string): string {
  return js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
}

function escapeInlineStyle(css: string): string {
  return css.replace(/<\/style/gi, "<\\/style");
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function inlineVibeSdkIntoGameHtml(gameHtml: string, sdkSource: string): string {
  const inlineTag = `<script>\n/* Vibeathlon SDK (Inlined for Standalone Offline Play) */\n${escapeInlineScript(sdkSource)}\n</script>`;
  const sdkRe = /<script\b[^>]*\bsrc\s*=\s*["'](?:\.?\/)?(?:vibe|slop)-sdk\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi;
  if (sdkRe.test(gameHtml)) {
    return gameHtml.replace(sdkRe, () => inlineTag);
  }
  if (/<\/head>/i.test(gameHtml)) {
    return gameHtml.replace(/<\/head>/i, () => `${inlineTag}\n</head>`);
  }
  if (/<body\b[^>]*>/i.test(gameHtml)) {
    return gameHtml.replace(/<body\b[^>]*>/i, (m) => `${m}\n${inlineTag}`);
  }
  return `${inlineTag}\n${gameHtml}`;
}

interface ExportOptions {
  gameIds?: string[] | null; // null/undefined = all games
  playerIds?: string[] | null; // null/undefined = all players, [] = 0 players
  includeScores?: boolean;
}

async function buildStandaloneEventHtml(event: EventData, opts: ExportOptions = {}): Promise<string> {
  const [indexHtml, tvCss, tvJs, sdkJs, adapterJs, rawScores] = await Promise.all([
    Deno.readTextFile(`${PUBLIC_DIR}/index.html`),
    Deno.readTextFile(`${PUBLIC_DIR}/tv.css`),
    Deno.readTextFile(`${PUBLIC_DIR}/tv.js`),
    Deno.readTextFile(`${STARTER_DIR}/vibe-sdk.js`),
    Deno.readTextFile(`${PUBLIC_DIR}/standalone-adapter.js`),
    loadScores(event.id),
  ]);

  const selectedGames =
    opts.gameIds != null
      ? event.games.filter((g) => opts.gameIds!.includes(g.id))
      : [...event.games];
  const selectedPlayers =
    opts.playerIds != null
      ? event.players.filter((p) => opts.playerIds!.includes(p.id))
      : [...event.players];

  const gameIdSet = new Set(selectedGames.map((g) => g.id));
  const playerIdSet = new Set(selectedPlayers.map((p) => p.id));
  const includeScores = opts.includeScores !== false;
  const isFullExport =
    selectedGames.length === event.games.length &&
    selectedPlayers.length === event.players.length &&
    includeScores;

  const filteredRuns: ScoreRun[] = includeScores
    ? rawScores.runs
        .filter((r) => gameIdSet.has(r.gameId))
        .map((r) => {
          const entries = r.entries.filter((e) => playerIdSet.has(e.playerId));
          const winnerPlayerId =
            r.winnerPlayerId && playerIdSet.has(r.winnerPlayerId)
              ? r.winnerPlayerId
              : null;
          return { ...r, entries, winnerPlayerId };
        })
        .filter((r) => r.entries.length > 0)
    : [];

  const filteredRatings: GameRating[] = includeScores
    ? (rawScores.ratings || []).filter(
        (r) => gameIdSet.has(r.gameId) && playerIdSet.has(r.playerId)
      )
    : [];

  const exportedEvent: EventData = {
    ...event,
    games: selectedGames,
    players: selectedPlayers,
    tournament: isFullExport ? (event.tournament || null) : null,
  };

  const gameFiles: Record<string, string> = {};
  for (const g of selectedGames) {
    const fpath = `${gamesDir(event.id)}/${g.file}`;
    if (await exists(fpath)) {
      gameFiles[g.file] = await Deno.readTextFile(fpath);
    }
  }

  const bundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    event: exportedEvent,
    scores: { runs: filteredRuns, ratings: filteredRatings },
    gameFiles,
    vibeSdkSource: sdkJs,
    powerTiers: POWER_TIERS,
    stylePresets: Object.entries(STYLE_PRESETS).map(([id, v]) => ({ id, label: v.label })),
  };

  let out = indexHtml;
  // Update document title
  out = out.replace(
    /<title>[\s\S]*?<\/title>/i,
    () => `<title>${exportedEvent.name.replace(/[<>&]/g, "")} — Vibeathlon Offline Edition</title>`
  );
  // Inline stylesheet
  out = out.replace(
    /<link\b[^>]*href=["']\/tv\.css["'][^>]*>/i,
    () => `<style>\n${escapeInlineStyle(tvCss)}\n</style>`
  );
  // Replace external script tags with embedded bundle + standalone adapter + inlined SDK + TV app
  const combinedScripts = [
    `<script>window.__VIBE_BUNDLE__ = ${safeJsonForScript(bundle)};</script>`,
    `<script>\n${escapeInlineScript(sdkJs)}\n</script>`,
    `<script>\n${escapeInlineScript(adapterJs)}\n</script>`,
    `<script>\n${escapeInlineScript(tvJs)}\n</script>`,
  ].join("\n");

  out = out.replace(
    /<script\s+src=["']\/(?:vibe|slop)-sdk\.js["']><\/script>\s*<script\s+src=["']\/qr\.js["']><\/script>\s*<script\s+src=["']\/tv\.js["']><\/script>/i,
    () => combinedScripts
  );

  return out;
}

// ============================================================
// Fair Cross-Game Scoring Engine
// ============================================================
function pointsForRank(rank: number): number {
  if (rank >= 1 && rank <= RANK_POINTS.length) {
    return RANK_POINTS[rank - 1];
  }
  return PARTICIPATION_POINTS;
}

function computeStandings(event: EventData, scores: ScoresFile) {
  const playerMap = new Map<string, Player>();
  for (const p of event.players) {
    playerMap.set(p.id, p);
  }

  const allRatings = Array.isArray(scores.ratings) ? scores.ratings : [];

  // Per-game leaderboards: best raw score per player per game + star ratings
  const perGame: Record<
    string,
    {
      gameId: string;
      gameTitle: string;
      rankings: {
        playerId: string;
        name: string;
        emoji: string;
        color: string;
        bestScore: number;
        rank: number;
        points: number;
        runsCount: number;
      }[];
      totalRuns: number;
      rating: {
        averageStars: number | null;
        voteCount: number;
        totalStars: number;
        votes: {
          playerId: string;
          name: string;
          emoji: string;
          color: string;
          stars: number;
        }[];
      };
    }
  > = {};

  const playerTotals = new Map<
    string,
    {
      playerId: string;
      name: string;
      emoji: string;
      color: string;
      totalPoints: number;
      firstPlaces: number;
      podiumFinishes: number;
      gamesPlayed: number;
      totalRuns: number;
      breakdown: {
        gameId: string;
        gameTitle: string;
        bestScore: number;
        rank: number;
        points: number;
      }[];
    }
  >();

  for (const p of event.players) {
    playerTotals.set(p.id, {
      playerId: p.id,
      name: p.name,
      emoji: p.emoji,
      color: p.color,
      totalPoints: 0,
      firstPlaces: 0,
      podiumFinishes: 0,
      gamesPlayed: 0,
      totalRuns: 0,
      breakdown: [],
    });
  }

  for (const game of event.games) {
    const gameRuns = scores.runs.filter((r) => r.gameId === game.id);
    const bestByPlayer = new Map<string, { bestScore: number; runsCount: number }>();

    for (const run of gameRuns) {
      for (const entry of run.entries) {
        if (!playerMap.has(entry.playerId)) continue;
        const scoreVal = Number(entry.score) || 0;
        const prev = bestByPlayer.get(entry.playerId);
        if (!prev) {
          bestByPlayer.set(entry.playerId, { bestScore: scoreVal, runsCount: 1 });
        } else {
          prev.runsCount += 1;
          if (scoreVal > prev.bestScore) {
            prev.bestScore = scoreVal;
          }
        }
      }
    }

    // Sort descending by bestScore
    const sorted = Array.from(bestByPlayer.entries()).sort((a, b) => {
      if (b[1].bestScore !== a[1].bestScore) return b[1].bestScore - a[1].bestScore;
      const pa = playerMap.get(a[0])?.name || "";
      const pb = playerMap.get(b[0])?.name || "";
      return pa.localeCompare(pb);
    });

    const rankings: {
      playerId: string;
      name: string;
      emoji: string;
      color: string;
      bestScore: number;
      rank: number;
      points: number;
      runsCount: number;
    }[] = [];

    let currentRank = 1;
    for (let i = 0; i < sorted.length; i++) {
      const [playerId, stats] = sorted[i];
      if (i > 0 && stats.bestScore < sorted[i - 1][1].bestScore) {
        currentRank = i + 1;
      }
      const pts = pointsForRank(currentRank);
      const p = playerMap.get(playerId)!;

      rankings.push({
        playerId,
        name: p.name,
        emoji: p.emoji,
        color: p.color,
        bestScore: stats.bestScore,
        rank: currentRank,
        points: pts,
        runsCount: stats.runsCount,
      });

      const agg = playerTotals.get(playerId);
      if (agg) {
        agg.totalPoints += pts;
        agg.gamesPlayed += 1;
        agg.totalRuns += stats.runsCount;
        if (currentRank === 1) agg.firstPlaces += 1;
        if (currentRank <= 3) agg.podiumFinishes += 1;
        agg.breakdown.push({
          gameId: game.id,
          gameTitle: game.title,
          bestScore: stats.bestScore,
          rank: currentRank,
          points: pts,
        });
      }
    }

    // Aggregate game ratings (latest vote per player)
    const ratingByPlayer = new Map<string, number>();
    for (const r of allRatings) {
      if (r.gameId !== game.id || !playerMap.has(r.playerId)) continue;
      const s = Math.round(Number(r.stars));
      if (s >= 1 && s <= 5) {
        ratingByPlayer.set(r.playerId, s);
      }
    }
    const votes = Array.from(ratingByPlayer.entries()).map(([playerId, stars]) => {
      const p = playerMap.get(playerId)!;
      return {
        playerId,
        name: p.name,
        emoji: p.emoji,
        color: p.color,
        stars,
      };
    });
    const totalStars = votes.reduce((acc, v) => acc + v.stars, 0);
    const voteCount = votes.length;
    const averageStars = voteCount > 0 ? Math.round((totalStars / voteCount) * 100) / 100 : null;

    perGame[game.id] = {
      gameId: game.id,
      gameTitle: game.title,
      rankings,
      totalRuns: gameRuns.length,
      rating: {
        averageStars,
        voteCount,
        totalStars,
        votes,
      },
    };
  }

  // Build overall Game Rankings sorted by averageStars -> voteCount -> totalRuns -> title
  const rawGameRankings = event.games.map((g) => {
    const pg = perGame[g.id];
    const rt = pg?.rating || { averageStars: null, voteCount: 0, totalStars: 0, votes: [] };
    return {
      gameId: g.id,
      gameTitle: g.title,
      author: g.author,
      playerMode: g.playerMode,
      averageStars: rt.averageStars,
      voteCount: rt.voteCount,
      totalStars: rt.totalStars,
      votes: rt.votes,
      totalRuns: pg?.totalRuns || 0,
    };
  });

  rawGameRankings.sort((a, b) => {
    const aRated = a.voteCount > 0;
    const bRated = b.voteCount > 0;
    if (aRated !== bRated) return aRated ? -1 : 1;
    if (aRated && bRated) {
      if ((b.averageStars || 0) !== (a.averageStars || 0)) {
        return (b.averageStars || 0) - (a.averageStars || 0);
      }
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      if (b.totalRuns !== a.totalRuns) return b.totalRuns - a.totalRuns;
    }
    return a.gameTitle.localeCompare(b.gameTitle);
  });

  let gameRank = 1;
  const gameRankings = rawGameRankings.map((row, idx) => {
    if (row.voteCount === 0) {
      return { ...row, rank: null as number | null };
    }
    if (
      idx > 0 &&
      rawGameRankings[idx - 1].voteCount > 0 &&
      (row.averageStars !== rawGameRankings[idx - 1].averageStars ||
        row.voteCount !== rawGameRankings[idx - 1].voteCount)
    ) {
      gameRank = idx + 1;
    }
    return { ...row, rank: gameRank as number | null };
  });

  const leaderboard = Array.from(playerTotals.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.firstPlaces !== a.firstPlaces) return b.firstPlaces - a.firstPlaces;
    if (b.podiumFinishes !== a.podiumFinishes) return b.podiumFinishes - a.podiumFinishes;
    if (b.gamesPlayed !== a.gamesPlayed) return b.gamesPlayed - a.gamesPlayed;
    return a.name.localeCompare(b.name);
  });

  let overallRank = 1;
  const rankedLeaderboard = leaderboard.map((row, idx) => {
    if (
      idx > 0 &&
      (row.totalPoints < leaderboard[idx - 1].totalPoints ||
        row.firstPlaces < leaderboard[idx - 1].firstPlaces)
    ) {
      overallRank = idx + 1;
    }
    return { ...row, rank: overallRank };
  });

  // Bonus Callouts for Victory Podium
  const bonusAwards: { title: string; icon: string; winners: string[]; stat: string }[] = [];

  const maxFirst = Math.max(0, ...leaderboard.map((p) => p.firstPlaces));
  if (maxFirst > 0) {
    const winners = leaderboard.filter((p) => p.firstPlaces === maxFirst);
    bonusAwards.push({
      title: "Most 1st-Place Finishes",
      icon: "🥇",
      winners: winners.map((w) => `${w.emoji} ${w.name}`),
      stat: `${maxFirst} Gold${maxFirst === 1 ? "" : "s"}`,
    });
  }

  const maxGames = Math.max(0, ...leaderboard.map((p) => p.gamesPlayed));
  if (maxGames > 0) {
    const winners = leaderboard.filter((p) => p.gamesPlayed === maxGames);
    bonusAwards.push({
      title: "Most Games Played",
      icon: "🎮",
      winners: winners.map((w) => `${w.emoji} ${w.name}`),
      stat: `${maxGames} Game${maxGames === 1 ? "" : "s"}`,
    });
  }

  const maxRuns = Math.max(0, ...leaderboard.map((p) => p.totalRuns));
  if (maxRuns > 0) {
    const winners = leaderboard.filter((p) => p.totalRuns === maxRuns);
    bonusAwards.push({
      title: "Arcade Grinder",
      icon: "🔥",
      winners: winners.map((w) => `${w.emoji} ${w.name}`),
      stat: `${maxRuns} Official Run${maxRuns === 1 ? "" : "s"}`,
    });
  }

  const maxPodiums = Math.max(0, ...leaderboard.map((p) => p.podiumFinishes));
  if (maxPodiums > 0) {
    const winners = leaderboard.filter((p) => p.podiumFinishes === maxPodiums);
    bonusAwards.push({
      title: "Podium Regular",
      icon: "🏅",
      winners: winners.map((w) => `${w.emoji} ${w.name}`),
      stat: `${maxPodiums} Top-3 Finish${maxPodiums === 1 ? "" : "es"}`,
    });
  }

  const ratedGames = gameRankings.filter((g) => g.voteCount > 0);
  if (ratedGames.length > 0) {
    const topGame = ratedGames[0];
    const topGames = ratedGames.filter((g) => g.rank === 1);
    bonusAwards.push({
      title: "Game of the Night",
      icon: "⭐",
      winners: topGames.map((g) => g.gameTitle),
      stat: `${(topGame.averageStars || 0).toFixed(1)} ★ (${topGame.voteCount} vote${topGame.voteCount === 1 ? "" : "s"})`,
    });
  }

  return {
    scoringRule: {
      first: RANK_POINTS[0],
      second: RANK_POINTS[1],
      third: RANK_POINTS[2],
      fourth: RANK_POINTS[3],
      participation: PARTICIPATION_POINTS,
    },
    leaderboard: rankedLeaderboard,
    perGame,
    gameRankings,
    bonusAwards,
    totalRuns: scores.runs.length,
    totalVotes: ratedGames.reduce((acc, g) => acc + g.voteCount, 0),
  };
}

// ============================================================
// Event Target Machine Power Tiers (0-5 Slider) & Style Presets
// ============================================================
const POWER_TIERS: {
  tier: number;
  id: string;
  label: string;
  examples: string;
  guidance: string;
}[] = [
  {
    tier: 0,
    id: "8bit-retro",
    label: "8-Bit Retro Mode",
    examples: "NES / C64 / Master System",
    guidance:
      "Render to a crisp low-resolution internal pixel buffer (e.g., 256x240 or 320x180) scaled cleanly with `image-rendering: pixelated`. Use a bold 8-to-16-color palette, chunky procedural pixel sprites, tight arcade loops, and punchy square/triangle/noise chiptune SFX.",
  },
  {
    tier: 1,
    id: "classic-computer",
    label: "Classic Computer / Handheld",
    examples: "Amiga / DOS / Pi Zero / Old Tablet",
    guidance:
      "Keep rendering ultra-lightweight: 2D Canvas (640x360 to 720p), crisp retro pixel or vector art, minimal particle counts, no heavy blur/shadow filters, and lively arpeggiated Web Audio synth SFX at a rock-solid 60 FPS.",
  },
  {
    tier: 2,
    id: "pi500",
    label: "Raspberry Pi 500 / Everyday Laptop",
    examples: "Raspberry Pi 500 / Chromebook / Mini PC",
    guidance:
      "Target smooth 1080p 60 FPS using 2D HTML5 Canvas by default, or lightweight retro 3D (wireframe vectors, raycasting, pseudo-3D racers). Avoid expensive full-screen blur filters or heavy WebGL shaders.",
  },
  {
    tier: 3,
    id: "modern-console",
    label: "Modern Laptop / Console",
    examples: "Modern Laptop / MacBook / Switch-class",
    guidance:
      "Target crisp 1080p 60 FPS with rich 2D Canvas (layered lighting, generous particles, parallax) OR lightweight procedural WebGL 3D with clean low-poly geometry and flat/toon shading.",
  },
  {
    tier: 4,
    id: "gaming-pc",
    label: "Gaming Laptop / Desktop",
    examples: "Mid-Range Gaming PC / Steam Deck+",
    guidance:
      "You have dedicated GPU headroom — feel free to use full 1080p procedural WebGL 3D, dynamic lighting, physics, custom GLSL shaders, and dense particle systems while staying 100% self-contained in one HTML file.",
  },
  {
    tier: 5,
    id: "high-end-rig",
    label: "High-End Gaming Rig",
    examples: "High-End Desktop GPU (RTX / RX)",
    guidance:
      "Go wild with full-resolution procedural WebGL 3D, complex custom GLSL shaders, raymarching, rich physics, massive particle systems, and post-processing effects — still 100% self-contained in a single HTML file with zero external CDN assets.",
  },
];

const STYLE_PRESETS: Record<string, { label: string; guidance: string }> = {
  "retro-8bit": {
    label: "Retro 8-Bit Pixel",
    guidance:
      "Use crisp procedural pixel art on an integer pixel grid (`image-rendering: pixelated`), retro arcade HUD typography, and playful 8-bit chiptune sound effects.",
  },
  "synthwave": {
    label: "Synthwave / Neon Vector",
    guidance:
      "Use a deep midnight backdrop with glowing neon cyan, magenta, and gold vector geometry, perspective horizon grids, laser trails, and punchy retro synth audio.",
  },
  "crt-terminal": {
    label: "Lo-Fi CRT / Phosphor Terminal",
    guidance:
      "Use a glowing phosphor-green or amber CRT monochrome aesthetic with subtle scanlines, crisp wireframe vectors or ASCII/block visuals, and tactile vintage terminal beeps.",
  },
  "cartoon-pop": {
    label: "Cartoon / Pop Arcade",
    guidance:
      "Use bright saturated colors, bold dark outlines, bouncy squash-and-stretch animations, readable expressive characters, and cheerful arcade sound effects.",
  },
  "dark-minimal": {
    label: "Dark Minimal / Geometric",
    guidance:
      "Use stark high-contrast geometric forms, clean negative space, dramatic motion trails, sharp impact flashes, and crisp modern minimalist typography.",
  },
};

function clampPowerTier(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 2;
  return Math.max(0, Math.min(POWER_TIERS.length - 1, Math.round(n)));
}

async function buildCustomizedInstructions(url: URL): Promise<{
  markdown: string;
  folderName: string;
}> {
  const baseMd = await Deno.readTextFile(`${STARTER_DIR}/AGENTS.md`);
  const rawName = (url.searchParams.get("name") || "").trim().slice(0, 64);
  const eventIdParam = (url.searchParams.get("eventId") || "").trim();

  // Load event settings if eventId provided (or fallback to active event)
  let ev: EventData | null = null;
  if (eventIdParam && isSafeId(eventIdParam)) {
    ev = await loadEvent(eventIdParam);
  } else {
    const st = await getState();
    if (st.activeEventId) ev = await loadEvent(st.activeEventId);
  }

  const evSettings: EventSettings = ev?.settings || { powerTier: 2 };
  const powerParam = url.searchParams.get("power");
  const powerTier = powerParam !== null ? clampPowerTier(powerParam) : clampPowerTier(evSettings.powerTier);
  const tierObj = POWER_TIERS[powerTier] || POWER_TIERS[2];

  const styleKey = (url.searchParams.get("style") || evSettings.stylePreset || "freeform").trim();
  const stylePreset = STYLE_PRESETS[styleKey] || null;
  const machineNote = (url.searchParams.get("machineNote") ?? evSettings.machineNote ?? "").trim().slice(0, 160);
  const themeNote = (url.searchParams.get("themeNote") ?? evSettings.themeNote ?? "").trim().slice(0, 160);
  const maxDurationSeconds = clampMaxDuration(
    url.searchParams.get("maxDuration") ?? evSettings.maxDurationSeconds ?? 120
  );
  const maxParallelPlayers = clampMaxParallel(
    url.searchParams.get("maxPlayers") ?? evSettings.maxParallelPlayers ?? 2
  );

  const folderName = rawName ? slugify(rawName, "vibeathlon-game") : "vibeathlon-starter-kit";

  const customLines: string[] = [];
  if (ev) {
    customLines.push(`- **Vibeathlon Event:** ${ev.name}`);
  }
  if (rawName) {
    customLines.push(`- **Game Title:** ${rawName}`);
    customLines.push(`- **Suggested Output File:** \`${folderName}.html\` (single self-contained HTML file)`);
  }
  const mins = Math.floor(maxDurationSeconds / 60);
  const secs = maxDurationSeconds % 60;
  const durLabel = mins > 0 ? `${mins}:${String(secs).padStart(2, "0")} (${maxDurationSeconds}s)` : `${maxDurationSeconds}s`;
  customLines.push(
    `- **Target Max Match Length:** ${durLabel} — read \`Vibe.getConfig().maxDuration || ${maxDurationSeconds}\` so the game adapts if replayed in other events.`
  );
  customLines.push(
    `- **Host Parallel Player Capacity:** Up to **${maxParallelPlayers} player${maxParallelPlayers === 1 ? "" : "s"} simultaneously** — declare supported player counts in \`<meta name="vibe:players" content="1-${maxParallelPlayers}" />\`.`
  );
  // Always include Target Machine if customized away from default Pi 500 or if a custom note was provided
  if (powerTier !== 2 || machineNote) {
    customLines.push(
      `- **Target Machine Tier (${tierObj.label} — ${tierObj.examples}):** ${tierObj.guidance}`
    );
  }
  if (machineNote) {
    customLines.push(`- **Host Machine Details:** ${machineNote}`);
  }
  if (stylePreset) {
    customLines.push(`- **Event Style Preset (${stylePreset.label}):** ${stylePreset.guidance}`);
  }
  if (themeNote) {
    customLines.push(`- **Event Theme / Jam Prompt:** ${themeNote}`);
  }

  if (customLines.length === 0) {
    return { markdown: baseMd, folderName };
  }

  const customBlock =
    `\n---\n\n## Event & Project Brief\n\n` +
    customLines.join("\n") +
    `\n`;

  return { markdown: baseMd + customBlock, folderName };
}

// ============================================================
// HTTP Request Router
// ============================================================
async function serveStaticFile(filePath: string, downloadName?: string): Promise<Response> {
  try {
    const bytes = await Deno.readFile(filePath);
    const headers: Record<string, string> = {
      "content-type": getContentType(filePath),
      "cache-control": "no-cache",
    };
    if (downloadName) {
      headers["content-disposition"] = `attachment; filename="${downloadName}"`;
    }
    return new Response(bytes, { status: 200, headers });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}

export async function handleRequest(req: Request): Promise<Response> {
  const method = req.method.toUpperCase();
  const url = new URL(req.url);
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
        "access-control-allow-headers": "content-type",
      },
    });
  }
  try {
    const res = await routeRequest(req);
    if (method !== "GET" && method !== "HEAD") {
      console.log(`[${method}] ${url.pathname} -> ${res.status}`);
    }
    return res;
  } catch (err) {
    console.error("[Vibeathlon Server Error]", method, url.pathname, err);
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(`Server error: ${msg}`, 500);
  }
}

async function routeRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();

  // --- Static Pages & Assets ---
  if (method === "GET" && (path === "/" || path === "/index.html")) {
    return serveStaticFile(`${PUBLIC_DIR}/index.html`);
  }
  if (method === "GET" && (path === "/upload" || path === "/upload/")) {
    return serveStaticFile(`${PUBLIC_DIR}/upload.html`);
  }
  if (method === "GET" && (path === "/vibe-sdk.js" || path === "/slop-sdk.js")) {
    const dlName = path === "/slop-sdk.js" ? "slop-sdk.js" : "vibe-sdk.js";
    const dl = url.searchParams.get("download") === "1" ? dlName : undefined;
    return serveStaticFile(`${STARTER_DIR}/vibe-sdk.js`, dl);
  }
  if (method === "GET" && path.startsWith("/starter-kit/")) {
    const filename = path.slice("/starter-kit/".length);
    if (filename === "AGENTS.md" || filename === "CLAUDE.md") {
      try {
        const { markdown } = await buildCustomizedInstructions(url);
        const headers: Record<string, string> = {
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "no-store",
        };
        if (url.searchParams.get("download") === "1") {
          headers["content-disposition"] = `attachment; filename="${filename}"`;
        }
        return new Response(markdown, { status: 200, headers });
      } catch (err) {
        return errorResponse(`Failed to read instructions: ${err}`, 500);
      }
    }
    if (filename === "vibe-sdk.js" || filename === "slop-sdk.js") {
      const dl = url.searchParams.get("download") === "1" ? filename : undefined;
      return serveStaticFile(`${STARTER_DIR}/vibe-sdk.js`, dl);
    }
    return new Response("Not Found", { status: 404 });
  }
  if (method === "GET" && path === "/api/starter-kit.zip") {
    try {
      const { markdown, folderName } = await buildCustomizedInstructions(url);
      const mdBytes = textEncoder.encode(markdown);
      const sdkBytes = await Deno.readFile(`${STARTER_DIR}/vibe-sdk.js`);
      const files = [
        { name: `${folderName}/AGENTS.md`, data: mdBytes },
        { name: `${folderName}/CLAUDE.md`, data: mdBytes },
        { name: `${folderName}/vibe-sdk.js`, data: sdkBytes },
      ];
      const zipBytes = buildZip(files);
      return new Response(zipBytes, {
        status: 200,
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${folderName}.zip"`,
          "cache-control": "no-store",
        },
      });
    } catch (err) {
      return errorResponse(`Failed to build starter kit zip: ${err}`, 500);
    }
  }

  // Public assets (/tv.css, /tv.js, /upload.css, /upload.js, /qr.js)
  if (
    method === "GET" &&
    /^\/[a-z0-9._-]+\.(css|js|svg|png|ico|html)$/i.test(path)
  ) {
    return serveStaticFile(`${PUBLIC_DIR}${path}`);
  }

  // Hosted Game HTML: /events/:eventId/games/:gameFile
  const gameServeMatch = path.match(/^\/events\/([a-z0-9_-]+)\/games\/([a-z0-9._-]+\.html)$/i);
  if (method === "GET" && gameServeMatch) {
    const [, eventId, gameFile] = gameServeMatch;
    if (!isSafeId(eventId) || gameFile.includes("..")) {
      return new Response("Forbidden", { status: 403 });
    }
    return serveStaticFile(`${gamesDir(eventId)}/${gameFile}`);
  }

  // --- SSE Real-Time Stream ---
  if (method === "GET" && path === "/api/stream") {
    let client: SseClient | null = null;
    const cleanup = () => {
      if (!client) return;
      client.closed = true;
      sseClients.delete(client);
      try {
        client.controller.close();
      } catch {
        // already closed
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        client = { controller, closed: false };
        sseClients.add(client);
        req.signal.addEventListener("abort", cleanup, { once: true });
        safeEnqueue(
          client,
          textEncoder.encode(`data: ${JSON.stringify({ type: "connected", ts: Date.now() })}\n\n`)
        );
      },
      cancel() {
        if (client) {
          client.closed = true;
          sseClients.delete(client);
        }
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
      },
    });
  }

  // --- API: Server Info ---
  if (method === "GET" && path === "/api/info") {
    const state = await getState();
    return jsonResponse({
      port: PORT,
      lanUrls: getLanUrls(PORT),
      activeEventId: state.activeEventId,
      powerTiers: POWER_TIERS,
      stylePresets: Object.entries(STYLE_PRESETS).map(([id, v]) => ({
        id,
        label: v.label,
      })),
    });
  }

  // --- API: Events Collection ---
  if (method === "GET" && path === "/api/events") {
    const state = await getState();
    const ids = await listEventIds();
    const summaries = [];
    for (const id of ids) {
      const ev = await loadEvent(id);
      if (!ev) continue;
      const sc = await loadScores(id);
      summaries.push({
        id: ev.id,
        name: ev.name,
        createdAt: ev.createdAt,
        status: ev.status || "active",
        clonedFrom: ev.clonedFrom || null,
        settings: {
          powerTier: clampPowerTier(ev.settings?.powerTier ?? 2),
          machineNote: ev.settings?.machineNote || "",
          stylePreset: ev.settings?.stylePreset || "freeform",
          themeNote: ev.settings?.themeNote || "",
          maxDurationSeconds: clampMaxDuration(ev.settings?.maxDurationSeconds ?? 120),
          maxParallelPlayers: clampMaxParallel(ev.settings?.maxParallelPlayers ?? 2),
        },
        playerCount: ev.players.length,
        gameCount: ev.games.length,
        runCount: sc.runs.length,
        isActive: ev.id === state.activeEventId,
      });
    }
    summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return jsonResponse({
      activeEventId: state.activeEventId,
      events: summaries,
    });
  }

  if (method === "POST" && path === "/api/events") {
    let body: {
      name?: string;
      activate?: boolean;
      powerTier?: number;
      machineNote?: string;
      stylePreset?: string;
      themeNote?: string;
      maxDurationSeconds?: number;
      maxParallelPlayers?: number;
    };
    try {
      body = await req.json();
    } catch {
      return errorResponse("Invalid JSON body");
    }
    const name = String(body.name || "").trim().slice(0, 64);
    if (!name) return errorResponse("Event name is required");

    let baseId = slugify(name, "event");
    let eventId = baseId;
    let suffix = 2;
    while (await exists(eventDir(eventId))) {
      eventId = `${baseId}-${suffix++}`;
    }

    const stylePreset =
      typeof body.stylePreset === "string" && STYLE_PRESETS[body.stylePreset]
        ? body.stylePreset
        : "freeform";

    const ev: EventData = {
      id: eventId,
      name,
      createdAt: new Date().toISOString(),
      status: "active",
      settings: {
        powerTier: clampPowerTier(body.powerTier ?? 2),
        machineNote: String(body.machineNote || "").trim().slice(0, 160),
        stylePreset,
        themeNote: String(body.themeNote || "").trim().slice(0, 160),
        maxDurationSeconds: clampMaxDuration(body.maxDurationSeconds ?? 120),
        maxParallelPlayers: clampMaxParallel(body.maxParallelPlayers ?? 2),
      },
      players: [],
      games: [],
    };
    await saveEvent(ev);
    await saveScores(eventId, { runs: [], ratings: [] });

    if (body.activate !== false) {
      await saveState({ activeEventId: eventId });
    }
    broadcastUpdate("event-created", eventId);
    return jsonResponse({ event: ev }, 201);
  }

  // --- API: Single Event Operations ---
  const eventMatch = path.match(/^\/api\/events\/([a-z0-9_-]+)(?:\/(.*))?$/i);
  if (eventMatch) {
    const eventId = eventMatch[1];
    const sub = eventMatch[2] || "";
    if (!isSafeId(eventId)) return errorResponse("Invalid event ID", 400);

    const ev = await loadEvent(eventId);
    if (!ev) return errorResponse("Event not found", 404);

    // GET /api/events/:id
    if (method === "GET" && sub === "") {
      const scores = await loadScores(eventId);
      const state = await getState();
      const standings = computeStandings(ev, scores);
      return jsonResponse({
        event: ev,
        isActive: state.activeEventId === ev.id,
        recentRuns: scores.runs.slice(-20).reverse(),
        ...standings,
      });
    }

    // POST /api/events/:id/activate
    if (method === "POST" && sub === "activate") {
      await saveState({ activeEventId: ev.id });
      broadcastUpdate("event-activated", ev.id);
      return jsonResponse({ ok: true, activeEventId: ev.id });
    }

    // PUT /api/events/:id or PUT /api/events/:id/settings (Edit event name & all parameters)
    if (method === "PUT" && (sub === "" || sub === "settings")) {
      let body: {
        name?: string;
        powerTier?: number;
        machineNote?: string;
        stylePreset?: string;
        themeNote?: string;
        maxDurationSeconds?: number;
        maxParallelPlayers?: number;
      };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      if (typeof body.name === "string") {
        const trimmedName = body.name.trim().slice(0, 64);
        if (!trimmedName) return errorResponse("Event name cannot be empty");
        ev.name = trimmedName;
      }
      const stylePreset =
        typeof body.stylePreset === "string" && STYLE_PRESETS[body.stylePreset]
          ? body.stylePreset
          : body.stylePreset === "freeform"
          ? "freeform"
          : (ev.settings?.stylePreset || "freeform");
      ev.settings = {
        powerTier: clampPowerTier(body.powerTier ?? ev.settings?.powerTier ?? 2),
        machineNote:
          body.machineNote !== undefined
            ? String(body.machineNote || "").trim().slice(0, 160)
            : (ev.settings?.machineNote || ""),
        stylePreset,
        themeNote:
          body.themeNote !== undefined
            ? String(body.themeNote || "").trim().slice(0, 160)
            : (ev.settings?.themeNote || ""),
        maxDurationSeconds: clampMaxDuration(
          body.maxDurationSeconds ?? ev.settings?.maxDurationSeconds ?? 120
        ),
        maxParallelPlayers: clampMaxParallel(
          body.maxParallelPlayers ?? ev.settings?.maxParallelPlayers ?? 2
        ),
      };
      await saveEvent(ev);
      broadcastUpdate("event-settings", ev.id);
      return jsonResponse({ ok: true, event: ev });
    }

    // POST /api/events/:id/status
    if (method === "POST" && sub === "status") {
      let body: { status?: string };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      if (body.status !== "active" && body.status !== "archived") {
        return errorResponse("Status must be 'active' or 'archived'");
      }
      ev.status = body.status;
      await saveEvent(ev);
      broadcastUpdate("event-status", ev.id);
      return jsonResponse({ ok: true, event: ev });
    }

    // POST /api/events/:id/clone ("Replay Event")
    if (method === "POST" && sub === "clone") {
      let body: { name?: string; keepPlayers?: boolean; activate?: boolean } = {};
      try {
        body = await req.json();
      } catch {
        // Optional body
      }
      const newName =
        String(body.name || "").trim() || `${ev.name} (Replay)`;
      let baseId = slugify(newName, "replay");
      let newId = baseId;
      let suffix = 2;
      while (await exists(eventDir(newId))) {
        newId = `${baseId}-${suffix++}`;
      }

      const cloned: EventData = {
        id: newId,
        name: newName,
        createdAt: new Date().toISOString(),
        status: "active",
        clonedFrom: ev.id,
        settings: ev.settings ? { ...ev.settings } : { powerTier: 2, stylePreset: "freeform" },
        players: body.keepPlayers === false
          ? []
          : ev.players.map((p) => ({ ...p })),
        games: ev.games.map((g) => ({ ...g })),
      };

      await saveEvent(cloned);
      await saveScores(newId, { runs: [], ratings: [] });

      // Copy every game HTML file cleanly
      for (const g of ev.games) {
        const src = `${gamesDir(ev.id)}/${g.file}`;
        const dst = `${gamesDir(newId)}/${g.file}`;
        if (await exists(src)) {
          await Deno.copyFile(src, dst);
        }
      }

      if (body.activate !== false) {
        await saveState({ activeEventId: newId });
      }
      broadcastUpdate("event-cloned", newId);
      return jsonResponse({ event: cloned }, 201);
    }

    // POST /api/events/:id/players
    if (method === "POST" && sub === "players") {
      let body: { name?: string; emoji?: string; color?: string };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      const name = String(body.name || "").trim().slice(0, 24);
      if (!name) return errorResponse("Player name is required");
      const emoji = String(body.emoji || "👾").trim().slice(0, 8) || "👾";
      const color = /^#[0-9a-f]{6}$/i.test(String(body.color || ""))
        ? String(body.color)
        : "#00f5d4";

      const player: Player = {
        id: randomId("p"),
        name,
        emoji,
        color,
        createdAt: new Date().toISOString(),
      };
      ev.players.push(player);
      await saveEvent(ev);
      broadcastUpdate("player-added", ev.id);
      return jsonResponse({ player }, 201);
    }

    // GET /api/events/:id/export (Standalone zero-server HTML archive; supports ?games=&players=&scores=)
    if (method === "GET" && sub === "export") {
      const gamesParam = url.searchParams.get("games");
      const playersParam = url.searchParams.get("players");
      const scoresParam = url.searchParams.get("scores");

      const gameIds =
        gamesParam === null
          ? null
          : gamesParam === "__none__" || gamesParam.trim() === ""
          ? []
          : gamesParam.split(",").map((s) => s.trim()).filter(Boolean);

      const playerIds =
        playersParam === null
          ? null
          : playersParam === "__none__" || playersParam.trim() === ""
          ? []
          : playersParam.split(",").map((s) => s.trim()).filter(Boolean);

      const includeScores = scoresParam !== "0" && scoresParam !== "false";

      const html = await buildStandaloneEventHtml(ev, {
        gameIds,
        playerIds,
        includeScores,
      });
      const filename = `${slugify(ev.name, ev.id)}-vibeathlon.html`;
      return new Response(html, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-disposition": `attachment; filename="${filename}"`,
          "cache-control": "no-store",
        },
      });
    }

    // PUT /api/events/:id/players/:playerId
    const singlePlayerMatch = sub.match(/^players\/([a-z0-9_-]+)$/i);
    if (method === "PUT" && singlePlayerMatch) {
      const pid = singlePlayerMatch[1];
      const player = ev.players.find((p) => p.id === pid);
      if (!player) return errorResponse("Player not found", 404);
      let body: { name?: string; emoji?: string; color?: string };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      if (typeof body.name === "string") {
        const trimmed = body.name.trim().slice(0, 24);
        if (!trimmed) return errorResponse("Player name cannot be empty");
        player.name = trimmed;
      }
      if (typeof body.emoji === "string" && body.emoji.trim()) {
        player.emoji = body.emoji.trim().slice(0, 8);
      }
      if (typeof body.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color)) {
        player.color = body.color;
      }
      await saveEvent(ev);
      broadcastUpdate("player-updated", ev.id);
      return jsonResponse({ player });
    }

    // DELETE /api/events/:id/players/:playerId
    if (method === "DELETE" && singlePlayerMatch) {
      const pid = singlePlayerMatch[1];
      const before = ev.players.length;
      ev.players = ev.players.filter((p) => p.id !== pid);
      if (ev.players.length === before) return errorResponse("Player not found", 404);
      // Clean pending tournament matches referencing the removed player
      if (ev.tournament && ev.tournament.status !== "finished") {
        const cleaned: TournamentMatch[] = [];
        for (const m of ev.tournament.matches) {
          if (m.status !== "pending") {
            cleaned.push(m);
            continue;
          }
          const remaining = m.playerIds.filter((id) => id !== pid);
          const game = ev.games.find((g) => g.id === m.gameId);
          const range = game ? normalizePlayerRange(game.playerMode, game.minPlayers, game.maxPlayers) : { minPlayers: 1 };
          if (remaining.length === 0) continue;
          if (remaining.length < range.minPlayers) continue;
          cleaned.push({ ...m, playerIds: remaining });
        }
        ev.tournament.matches = cleaned;
        advanceTournamentPointer(ev.tournament);
      }
      await saveEvent(ev);
      broadcastUpdate("player-removed", ev.id);
      return jsonResponse({ ok: true });
    }

    // POST /api/events/:id/games (multipart/form-data OR JSON)
    if (method === "POST" && sub === "games") {
      let title = "";
      let author = "";
      let rawPlayerMode = "";
      let rawMinP: unknown = undefined;
      let rawMaxP: unknown = undefined;
      let htmlContent = "";

      const ct = req.headers.get("content-type") || "";
      if (ct.includes("multipart/form-data")) {
        let form: FormData;
        try {
          form = await req.formData();
        } catch (err) {
          return errorResponse(`Could not parse uploaded form data: ${err instanceof Error ? err.message : err}`);
        }
        title = String(form.get("title") || "").trim();
        author = String(form.get("author") || "").trim();
        rawPlayerMode = String(form.get("playerMode") || "").trim();
        if (form.get("minPlayers")) rawMinP = form.get("minPlayers");
        if (form.get("maxPlayers")) rawMaxP = form.get("maxPlayers");

        const file = form.get("file");
        if (!file || typeof file === "string") {
          return errorResponse("HTML game file is required");
        }
        const fname = (file.name || "game.html").toLowerCase();
        if (!fname.endsWith(".html") && !fname.endsWith(".htm")) {
          return errorResponse("Game must be a single .html file");
        }
        if (file.size > 15 * 1024 * 1024) {
          return errorResponse("Game file exceeds 15 MB limit");
        }
        htmlContent = await file.text();
      } else {
        let body: {
          title?: string;
          author?: string;
          playerMode?: string;
          minPlayers?: number;
          maxPlayers?: number;
          html?: string;
        };
        try {
          body = await req.json();
        } catch {
          return errorResponse("Invalid JSON or multipart payload");
        }
        title = String(body.title || "").trim();
        author = String(body.author || "").trim();
        rawPlayerMode = String(body.playerMode || "").trim();
        rawMinP = body.minPlayers;
        rawMaxP = body.maxPlayers;
        htmlContent = String(body.html || "");
        if (htmlContent.length > 15 * 1024 * 1024) {
          return errorResponse("Game file exceeds 15 MB limit");
        }
      }

      if (!htmlContent.trim()) return errorResponse("HTML file content is empty");

      // Auto-detect metadata from <meta name="vibe:*"> (or legacy "slop:*") if omitted
      const detected = extractGameMetaFromHtml(htmlContent);
      if (!title && detected.title) title = detected.title;
      if (!author && detected.author) author = detected.author;
      if (!rawPlayerMode && rawMinP === undefined && rawMaxP === undefined && detected.playerMode) {
        rawPlayerMode = detected.playerMode;
        rawMinP = detected.minPlayers;
        rawMaxP = detected.maxPlayers;
      }

      if (!title) return errorResponse("Game title is required");
      if (!author) author = "Anonymous";

      const range = normalizePlayerRange(rawPlayerMode || "1-2P", rawMinP, rawMaxP);

      let baseGameId = slugify(title, "game");
      let gameId = baseGameId;
      let suffix = 2;
      while (ev.games.some((g) => g.id === gameId)) {
        gameId = `${baseGameId}-${suffix++}`;
      }
      const fileName = `${gameId}.html`;

      await Deno.mkdir(gamesDir(ev.id), { recursive: true });
      await Deno.writeTextFile(`${gamesDir(ev.id)}/${fileName}`, htmlContent);

      const game: GameMeta = {
        id: gameId,
        title: title.slice(0, 64),
        author: author.slice(0, 40),
        playerMode: range.playerMode,
        minPlayers: range.minPlayers,
        maxPlayers: range.maxPlayers,
        file: fileName,
        uploadedAt: new Date().toISOString(),
      };
      ev.games.push(game);
      await saveEvent(ev);
      broadcastUpdate("game-uploaded", ev.id);
      return jsonResponse({ game }, 201);
    }

    // POST /api/events/:id/games/reorder (Drag-and-drop game ordering)
    if (method === "POST" && sub === "games/reorder") {
      let body: { gameIds?: string[] };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      const order = Array.isArray(body.gameIds) ? body.gameIds.map(String) : [];
      if (order.length === 0) return errorResponse("gameIds array is required");

      const byId = new Map(ev.games.map((g) => [g.id, g]));
      const reordered: GameMeta[] = [];
      const seen = new Set<string>();
      for (const gid of order) {
        const g = byId.get(gid);
        if (g && !seen.has(gid)) {
          reordered.push(g);
          seen.add(gid);
        }
      }
      // Keep any games omitted from order at the end so nothing is ever lost
      for (const g of ev.games) {
        if (!seen.has(g.id)) reordered.push(g);
      }

      ev.games = reordered;
      await saveEvent(ev);
      broadcastUpdate("games-reordered", ev.id);
      return jsonResponse({ ok: true, games: ev.games });
    }

    // PUT /api/events/:id/games/:gameId (Admin update title/author/mode and/or replace HTML)
    const modGameMatch = sub.match(/^games\/([a-z0-9_-]+)$/i);
    if (method === "PUT" && modGameMatch) {
      const gid = modGameMatch[1];
      const target = ev.games.find((g) => g.id === gid);
      if (!target) return errorResponse("Game not found", 404);

      const ct = req.headers.get("content-type") || "";
      let nextTitle = target.title;
      let nextAuthor = target.author;
      const curRange = normalizePlayerRange(target.playerMode, target.minPlayers, target.maxPlayers);
      let nextRange = curRange;
      let nextHtml: string | null = null;

      if (ct.includes("multipart/form-data")) {
        let form: FormData;
        try {
          form = await req.formData();
        } catch (err) {
          return errorResponse(`Could not parse uploaded form data: ${err instanceof Error ? err.message : err}`);
        }
        const t = String(form.get("title") || "").trim();
        const a = String(form.get("author") || "").trim();
        const pm = String(form.get("playerMode") || "").trim();
        const minP = form.get("minPlayers");
        const maxP = form.get("maxPlayers");
        if (t) nextTitle = t.slice(0, 64);
        if (a) nextAuthor = a.slice(0, 40);
        if (pm || minP || maxP) {
          nextRange = normalizePlayerRange(pm || target.playerMode, minP ?? undefined, maxP ?? undefined);
        }

        const file = form.get("file");
        if (file && typeof file !== "string" && file.size > 0) {
          const fname = (file.name || "game.html").toLowerCase();
          if (!fname.endsWith(".html") && !fname.endsWith(".htm")) {
            return errorResponse("Game must be a single .html file");
          }
          if (file.size > 15 * 1024 * 1024) {
            return errorResponse("Game file exceeds 15 MB limit");
          }
          nextHtml = await file.text();
        }
      } else {
        let body: {
          title?: string;
          author?: string;
          playerMode?: string;
          minPlayers?: number;
          maxPlayers?: number;
          html?: string;
        };
        try {
          body = await req.json();
        } catch {
          return errorResponse("Invalid JSON or multipart payload");
        }
        if (typeof body.title === "string" && body.title.trim()) {
          nextTitle = body.title.trim().slice(0, 64);
        }
        if (typeof body.author === "string" && body.author.trim()) {
          nextAuthor = body.author.trim().slice(0, 40);
        }
        if (body.playerMode || body.minPlayers !== undefined || body.maxPlayers !== undefined) {
          nextRange = normalizePlayerRange(
            body.playerMode || target.playerMode,
            body.minPlayers,
            body.maxPlayers
          );
        }
        if (typeof body.html === "string" && body.html.trim()) {
          nextHtml = body.html;
        }
      }

      target.title = nextTitle;
      target.author = nextAuthor;
      target.playerMode = nextRange.playerMode;
      target.minPlayers = nextRange.minPlayers;
      target.maxPlayers = nextRange.maxPlayers;

      if (nextHtml !== null) {
        await Deno.mkdir(gamesDir(ev.id), { recursive: true });
        await Deno.writeTextFile(`${gamesDir(ev.id)}/${target.file}`, nextHtml);
      }

      if (ev.tournament) {
        for (const m of ev.tournament.matches) {
          if (m.gameId === target.id) m.gameTitle = target.title;
        }
      }

      await saveEvent(ev);
      broadcastUpdate("game-updated", ev.id);
      return jsonResponse({ game: target });
    }

    // GET /api/events/:id/games/:gameId/export (Standalone single-game HTML with inlined SDK)
    const exportGameMatch = sub.match(/^games\/([a-z0-9_-]+)\/export$/i);
    if (method === "GET" && exportGameMatch) {
      const gid = exportGameMatch[1];
      const target = ev.games.find((g) => g.id === gid);
      if (!target) return errorResponse("Game not found", 404);
      const gamePath = `${gamesDir(ev.id)}/${target.file}`;
      if (!(await exists(gamePath))) return errorResponse("Game file missing", 404);
      const [rawHtml, sdkJs] = await Promise.all([
        Deno.readTextFile(gamePath),
        Deno.readTextFile(`${STARTER_DIR}/vibe-sdk.js`),
      ]);
      const standaloneHtml = inlineVibeSdkIntoGameHtml(rawHtml, sdkJs);
      const dlName = `${slugify(target.title, target.id)}.html`;
      return new Response(standaloneHtml, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-disposition": `attachment; filename="${dlName}"`,
          "cache-control": "no-store",
        },
      });
    }

    // DELETE /api/events/:id/games/:gameId
    if (method === "DELETE" && modGameMatch) {
      const gid = modGameMatch[1];
      const target = ev.games.find((g) => g.id === gid);
      if (!target) return errorResponse("Game not found", 404);
      ev.games = ev.games.filter((g) => g.id !== gid);
      if (ev.tournament && ev.tournament.status !== "finished") {
        ev.tournament.matches = ev.tournament.matches.filter(
          (m) => !(m.gameId === gid && m.status === "pending")
        );
        advanceTournamentPointer(ev.tournament);
      }
      await saveEvent(ev);
      try {
        await Deno.remove(`${gamesDir(ev.id)}/${target.file}`);
      } catch {
        // Ignore if file already missing
      }
      broadcastUpdate("game-removed", ev.id);
      return jsonResponse({ ok: true });
    }

    // POST /api/events/:id/tournament/start
    if (method === "POST" && sub === "tournament/start") {
      if (ev.status === "archived") {
        return errorResponse("Cannot start a tournament on an archived event");
      }
      if (ev.games.length === 0) {
        return errorResponse("Upload at least 1 game before starting a tournament");
      }
      if (ev.players.length === 0) {
        return errorResponse("Add at least 1 player before starting a tournament");
      }
      let body: { shuffleGames?: boolean; gameIds?: string[]; playerIds?: string[] } = {};
      try {
        body = await req.json();
      } catch {
        // optional
      }
      const matches = buildTournamentMatches(ev, {
        shuffleGames: Boolean(body.shuffleGames),
        gameIds: Array.isArray(body.gameIds) ? body.gameIds.map(String) : undefined,
        playerIds: Array.isArray(body.playerIds) ? body.playerIds.map(String) : undefined,
      });
      if (matches.length === 0) {
        return errorResponse("Select at least 1 game and 1 player for the tournament");
      }
      ev.tournament = {
        status: "running",
        startedAt: new Date().toISOString(),
        currentIndex: 0,
        matches,
      };
      await saveEvent(ev);
      broadcastUpdate("tournament-started", ev.id);
      return jsonResponse({ tournament: ev.tournament }, 201);
    }

    // POST /api/events/:id/tournament/pause (Switch to Free Play while preserving progress)
    if (method === "POST" && sub === "tournament/pause") {
      if (!ev.tournament || ev.tournament.status === "finished") {
        return errorResponse("No active tournament to pause", 400);
      }
      ev.tournament.status = "paused";
      await saveEvent(ev);
      broadcastUpdate("tournament-updated", ev.id);
      return jsonResponse({ tournament: ev.tournament });
    }

    // POST /api/events/:id/tournament/resume (Return from Free Play into Tournament)
    if (method === "POST" && sub === "tournament/resume") {
      if (!ev.tournament) {
        return errorResponse("No tournament to resume", 400);
      }
      const cur = ev.tournament.matches[ev.tournament.currentIndex];
      if (!cur || cur.status !== "pending") {
        advanceTournamentPointer(ev.tournament);
      }
      if (ev.tournament.status !== "finished") {
        ev.tournament.status = "running";
      }
      await saveEvent(ev);
      broadcastUpdate("tournament-updated", ev.id);
      return jsonResponse({ tournament: ev.tournament });
    }

    // POST /api/events/:id/tournament/jump (Jump to or replay a specific match)
    if (method === "POST" && sub === "tournament/jump") {
      if (!ev.tournament) return errorResponse("No tournament active", 400);
      let body: { matchId?: string; replay?: boolean } = {};
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      const idx = ev.tournament.matches.findIndex((m) => m.id === body.matchId);
      if (idx < 0) return errorResponse("Match not found", 404);
      const target = ev.tournament.matches[idx];
      if (body.replay || target.status !== "pending") {
        target.status = "pending";
      }
      ev.tournament.currentIndex = idx;
      ev.tournament.status = "running";
      await saveEvent(ev);
      broadcastUpdate("tournament-updated", ev.id);
      return jsonResponse({ tournament: ev.tournament });
    }

    // POST /api/events/:id/tournament/reorder (Reorder matches in queue)
    if (method === "POST" && sub === "tournament/reorder") {
      if (!ev.tournament) return errorResponse("No tournament active", 400);
      let body: { matchIds?: string[] } = {};
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }
      const order = Array.isArray(body.matchIds) ? body.matchIds.map(String) : [];
      if (order.length === 0) return errorResponse("matchIds required");
      const byId = new Map(ev.tournament.matches.map((m) => [m.id, m]));
      const next: TournamentMatch[] = [];
      const seen = new Set<string>();
      for (const mid of order) {
        const m = byId.get(mid);
        if (m && !seen.has(mid)) {
          next.push(m);
          seen.add(mid);
        }
      }
      for (const m of ev.tournament.matches) {
        if (!seen.has(m.id)) next.push(m);
      }
      ev.tournament.matches = next;
      advanceTournamentPointer(ev.tournament);
      await saveEvent(ev);
      broadcastUpdate("tournament-updated", ev.id);
      return jsonResponse({ tournament: ev.tournament });
    }

    // POST /api/events/:id/tournament/skip
    if (method === "POST" && sub === "tournament/skip") {
      if (!ev.tournament || ev.tournament.status === "finished") {
        return errorResponse("No running tournament", 400);
      }
      const cur = ev.tournament.matches[ev.tournament.currentIndex];
      if (cur && cur.status === "pending") {
        cur.status = "skipped";
      }
      advanceTournamentPointer(ev.tournament);
      await saveEvent(ev);
      broadcastUpdate("tournament-updated", ev.id);
      return jsonResponse({ tournament: ev.tournament });
    }

    // POST /api/events/:id/tournament/finish (Finish early and crown winner)
    if (method === "POST" && sub === "tournament/finish") {
      if (!ev.tournament) return errorResponse("No tournament active", 400);
      ev.tournament.status = "finished";
      ev.tournament.finishedAt = new Date().toISOString();
      ev.tournament.currentIndex = ev.tournament.matches.length;
      await saveEvent(ev);
      broadcastUpdate("tournament-updated", ev.id);
      return jsonResponse({ tournament: ev.tournament });
    }

    // POST /api/events/:id/tournament/stop
    if (method === "POST" && sub === "tournament/stop") {
      ev.tournament = null;
      await saveEvent(ev);
      broadcastUpdate("tournament-stopped", ev.id);
      return jsonResponse({ ok: true });
    }

    // POST /api/events/:id/scores
    if (method === "POST" && sub === "scores") {
      let body: {
        gameId?: string;
        entries?: ScoreEntry[];
        winnerPlayerId?: string | null;
        summary?: string;
        override?: boolean;
        replaceRunId?: string | null;
        tournamentMatchId?: string | null;
      };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }

      const gameId = String(body.gameId || "");
      if (!ev.games.some((g) => g.id === gameId)) {
        return errorResponse("Game not found in this event", 404);
      }
      const rawEntries = Array.isArray(body.entries) ? body.entries : [];
      if (rawEntries.length === 0) {
        return errorResponse("At least one player score entry is required");
      }

      const validEntries: ScoreEntry[] = [];
      for (let i = 0; i < rawEntries.length; i++) {
        const e = rawEntries[i];
        if (!ev.players.some((p) => p.id === e.playerId)) {
          return errorResponse(`Unknown player ID: ${e.playerId}`, 400);
        }
        validEntries.push({
          playerId: e.playerId,
          playerIndex: typeof e.playerIndex === "number" ? e.playerIndex : i,
          score: Number(e.score) || 0,
        });
      }

      let winnerPlayerId: string | null = body.winnerPlayerId || null;
      if (!winnerPlayerId && validEntries.length > 0) {
        const sorted = [...validEntries].sort((a, b) => b.score - a.score);
        if (sorted.length === 1 || sorted[0].score > sorted[1].score) {
          winnerPlayerId = sorted[0].playerId;
        }
      }

      const scores = await loadScores(ev.id);
      const replaceId = body.replaceRunId ? String(body.replaceRunId) : null;
      let savedRun: ScoreRun;

      const existingIdx = replaceId
        ? scores.runs.findIndex((r) => r.id === replaceId)
        : -1;

      if (existingIdx >= 0) {
        savedRun = {
          ...scores.runs[existingIdx],
          entries: validEntries,
          winnerPlayerId,
          summary: String(body.summary || scores.runs[existingIdx].summary || "").slice(0, 160),
          override: Boolean(body.override),
          timestamp: new Date().toISOString(),
        };
        scores.runs[existingIdx] = savedRun;
      } else {
        savedRun = {
          id: randomId("run"),
          gameId,
          timestamp: new Date().toISOString(),
          entries: validEntries,
          winnerPlayerId,
          summary: String(body.summary || "").slice(0, 160),
          override: Boolean(body.override),
        };
        scores.runs.push(savedRun);
      }

      await saveScores(ev.id, scores);

      // Advance active guided tournament if this run was for a tournament match
      if (body.tournamentMatchId && ev.tournament) {
        const match = ev.tournament.matches.find((m) => m.id === body.tournamentMatchId);
        if (match) {
          const wasPending = match.status === "pending";
          match.status = "completed";
          match.runId = savedRun.id;
          if (wasPending) {
            advanceTournamentPointer(ev.tournament);
          }
          await saveEvent(ev);
        }
      }

      broadcastUpdate("score-recorded", ev.id);

      const standings = computeStandings(ev, scores);
      return jsonResponse({ run: savedRun, tournament: ev.tournament || null, ...standings }, 201);
    }

    // POST /api/events/:id/ratings (Record/update 1-5 star game ratings per player)
    if (method === "POST" && sub === "ratings") {
      let body: {
        gameId?: string;
        ratings?: { playerId: string; stars: number }[];
      };
      try {
        body = await req.json();
      } catch {
        return errorResponse("Invalid JSON body");
      }

      const gameId = String(body.gameId || "");
      if (!ev.games.some((g) => g.id === gameId)) {
        return errorResponse("Game not found in this event", 404);
      }

      const rawRatings = Array.isArray(body.ratings) ? body.ratings : [];
      if (rawRatings.length === 0) {
        return errorResponse("At least one rating is required");
      }

      const scores = await loadScores(ev.id);
      if (!Array.isArray(scores.ratings)) scores.ratings = [];

      const now = new Date().toISOString();
      const saved: GameRating[] = [];

      for (const item of rawRatings) {
        const pid = String(item.playerId || "");
        if (!ev.players.some((p) => p.id === pid)) {
          return errorResponse(`Unknown player ID: ${pid}`, 400);
        }
        const stars = Math.max(1, Math.min(5, Math.round(Number(item.stars))));
        if (!Number.isFinite(stars) || stars < 1 || stars > 5) {
          return errorResponse("Stars must be between 1 and 5", 400);
        }

        const entry: GameRating = {
          gameId,
          playerId: pid,
          stars,
          updatedAt: now,
        };
        const idx = scores.ratings.findIndex(
          (r) => r.gameId === gameId && r.playerId === pid
        );
        if (idx >= 0) {
          scores.ratings[idx] = entry;
        } else {
          scores.ratings.push(entry);
        }
        saved.push(entry);
      }

      await saveScores(ev.id, scores);
      broadcastUpdate("rating-recorded", ev.id);

      const standings = computeStandings(ev, scores);
      return jsonResponse({ ok: true, ratings: saved, ...standings }, 201);
    }
  }

  return new Response("Not Found", { status: 404 });
}

// ============================================================
// Startup
// ============================================================
function openUrlInBrowser(url: string): void {
  try {
    if (Deno.build.os === "windows") {
      new Deno.Command("cmd", {
        args: ["/c", "start", "", url],
        stdout: "null",
        stderr: "null",
      }).spawn();
    } else if (Deno.build.os === "darwin") {
      new Deno.Command("open", {
        args: [url],
        stdout: "null",
        stderr: "null",
      }).spawn();
    } else if (safeEnvGet("DISPLAY") || safeEnvGet("WAYLAND_DISPLAY")) {
      new Deno.Command("xdg-open", {
        args: [url],
        stdout: "null",
        stderr: "null",
      }).spawn();
    }
  } catch {
    // Non-fatal on headless machines or when browser opener is unavailable
  }
}

if (import.meta.main) {
  if (CLI.showHelp) {
    console.log(`Vibeathlon — Local couch-gaming tournament server

Usage:
  vibeathlon [options]

Options:
  -p, --port <number>     Port to listen on (default: 8000, or PORT env)
      --host <address>    Bind address (default: 0.0.0.0, or HOST env)
      --data-dir <path>   Folder to store events, games & scores (or VIBEATHLON_DATA_DIR env)
      --no-browser        Do not automatically open the TV Launcher in a browser
      --open              Automatically open the TV Launcher in a browser
  -h, --help              Show this help message
`);
    Deno.exit(0);
  }

  await ensureSeededDemoEvent();
  const lanUrls = getLanUrls(PORT);
  const tvUrl = `http://localhost:${PORT}/`;
  const envNoBrowser = ["1", "true", "yes"].includes((safeEnvGet("NO_BROWSER") || "").toLowerCase());
  const shouldOpenBrowser = !CLI.noBrowser && !envNoBrowser && (IS_STANDALONE || CLI.openBrowser);

  try {
    Deno.serve(
      {
        port: PORT,
        hostname: HOST,
        onListen() {
          console.log(`\n🕹️  VIBEATHLON SERVER RUNNING`);
          console.log(`   TV Launcher:   ${tvUrl}`);
          for (const u of lanUrls) {
            console.log(`   Upload Portal: ${u}/upload`);
          }
          console.log(`   Data Folder:   ${DATA_DIR}`);
          console.log(`   Press Ctrl+C to stop.\n`);
          if (shouldOpenBrowser) {
            openUrlInBrowser(tvUrl);
          }
        },
        onError(err) {
          console.error("[Vibeathlon HTTP Error]", err);
          return errorResponse("Internal server error", 500);
        },
      },
      handleRequest
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`\n❌ Could not start Vibeathlon on ${HOST}:${PORT}: ${msg}`);
    if (err instanceof Deno.errors.AddrInUse) {
      console.error(`   Port ${PORT} is already in use — Vibeathlon may already be running at ${tvUrl}`);
      console.error(`   Or start on another port with: --port ${PORT + 1}\n`);
    }
    if (IS_STANDALONE && Deno.build.os === "windows") {
      try {
        prompt("Press Enter to close...");
      } catch {
        // non-interactive stdin
      }
    }
    Deno.exit(1);
  }
}
