// SLOPATHLON — Offline Standalone Runtime Adapter
// Embedded automatically inside exported zero-server tournament HTML files.
(function (global) {
  'use strict';

  const bundle = global.__SLOP_BUNDLE__;
  if (!bundle || !bundle.event) return;

  const RANK_POINTS = [10, 7, 5, 3];
  const PARTICIPATION_POINTS = 1;
  const STORAGE_KEY = 'slopathlon_standalone_v2_' + bundle.event.id + '_' + String(bundle.exportedAt || '').replace(/[^a-z0-9]/gi, '').slice(0, 16);

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function randomId(prefix) {
    return (
      prefix +
      '_' +
      Date.now().toString(36) +
      '_' +
      Math.random().toString(36).slice(2, 10)
    );
  }

  function slugify(input, fallback) {
    const s = String(input || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return s || fallback || 'item';
  }

  function loadPersistedState() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.event && parsed.scores) {
          return parsed;
        }
      }
    } catch (_err) {
      // Ignore storage restrictions on file:// in strict browsers
    }
    return {
      event: deepClone(bundle.event),
      scores: deepClone(bundle.scores || { runs: [] }),
    };
  }

  let memState = loadPersistedState();

  function persistState() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(memState));
      }
    } catch (_err) {
      // In-memory state still works for the session
    }
  }

  function pointsForRank(rank) {
    if (rank >= 1 && rank <= RANK_POINTS.length) return RANK_POINTS[rank - 1];
    return PARTICIPATION_POINTS;
  }

  function computeStandings(ev, scores) {
    const playerMap = new Map();
    for (const p of ev.players) playerMap.set(p.id, p);

    const perGame = {};
    const playerTotals = new Map();

    for (const p of ev.players) {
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

    const runs = Array.isArray(scores.runs) ? scores.runs : [];

    for (const game of ev.games) {
      const gameRuns = runs.filter((r) => r.gameId === game.id);
      const bestByPlayer = new Map();

      for (const run of gameRuns) {
        for (const entry of run.entries || []) {
          if (!playerMap.has(entry.playerId)) continue;
          const scoreVal = Number(entry.score) || 0;
          const prev = bestByPlayer.get(entry.playerId);
          if (!prev) {
            bestByPlayer.set(entry.playerId, { bestScore: scoreVal, runsCount: 1 });
          } else {
            prev.runsCount += 1;
            if (scoreVal > prev.bestScore) prev.bestScore = scoreVal;
          }
        }
      }

      const sorted = Array.from(bestByPlayer.entries()).sort((a, b) => {
        if (b[1].bestScore !== a[1].bestScore) return b[1].bestScore - a[1].bestScore;
        const pa = playerMap.get(a[0])?.name || '';
        const pb = playerMap.get(b[0])?.name || '';
        return pa.localeCompare(pb);
      });

      const rankings = [];
      let currentRank = 1;
      for (let i = 0; i < sorted.length; i++) {
        const [playerId, stats] = sorted[i];
        if (i > 0 && stats.bestScore < sorted[i - 1][1].bestScore) {
          currentRank = i + 1;
        }
        const pts = pointsForRank(currentRank);
        const p = playerMap.get(playerId);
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

      perGame[game.id] = {
        gameId: game.id,
        gameTitle: game.title,
        rankings,
        totalRuns: gameRuns.length,
      };
    }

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
      return Object.assign({}, row, { rank: overallRank });
    });

    const bonusAwards = [];
    const maxFirst = Math.max(0, ...leaderboard.map((p) => p.firstPlaces));
    if (maxFirst > 0) {
      const winners = leaderboard.filter((p) => p.firstPlaces === maxFirst);
      bonusAwards.push({
        title: 'Most 1st-Place Finishes',
        icon: '🥇',
        winners: winners.map((w) => `${w.emoji} ${w.name}`),
        stat: `${maxFirst} Gold${maxFirst === 1 ? '' : 's'}`,
      });
    }
    const maxGames = Math.max(0, ...leaderboard.map((p) => p.gamesPlayed));
    if (maxGames > 0) {
      const winners = leaderboard.filter((p) => p.gamesPlayed === maxGames);
      bonusAwards.push({
        title: 'Most Games Played',
        icon: '🎮',
        winners: winners.map((w) => `${w.emoji} ${w.name}`),
        stat: `${maxGames} Game${maxGames === 1 ? '' : 's'}`,
      });
    }
    const maxRuns = Math.max(0, ...leaderboard.map((p) => p.totalRuns));
    if (maxRuns > 0) {
      const winners = leaderboard.filter((p) => p.totalRuns === maxRuns);
      bonusAwards.push({
        title: 'Arcade Grinder',
        icon: '🔥',
        winners: winners.map((w) => `${w.emoji} ${w.name}`),
        stat: `${maxRuns} Official Run${maxRuns === 1 ? '' : 's'}`,
      });
    }
    const maxPodiums = Math.max(0, ...leaderboard.map((p) => p.podiumFinishes));
    if (maxPodiums > 0) {
      const winners = leaderboard.filter((p) => p.podiumFinishes === maxPodiums);
      bonusAwards.push({
        title: 'Podium Regular',
        icon: '🏅',
        winners: winners.map((w) => `${w.emoji} ${w.name}`),
        stat: `${maxPodiums} Top-3 Finish${maxPodiums === 1 ? '' : 'es'}`,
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
      bonusAwards,
      totalRuns: runs.length,
    };
  }

  function buildTournamentMatches(ev, opts) {
    let games = ev.games.slice();
    if (Array.isArray(opts.gameIds) && opts.gameIds.length > 0) {
      const allowG = new Set(opts.gameIds);
      games = games.filter((g) => allowG.has(g.id));
    }
    if (opts.shuffleGames) {
      for (let i = games.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = games[i];
        games[i] = games[j];
        games[j] = tmp;
      }
    }
    let players = ev.players.slice();
    if (Array.isArray(opts.playerIds) && opts.playerIds.length > 0) {
      const allowP = new Set(opts.playerIds);
      players = players.filter((p) => allowP.has(p.id));
    }
    const matches = [];
    if (games.length === 0 || players.length === 0) return matches;

    for (let gIdx = 0; gIdx < games.length; gIdx++) {
      const game = games[gIdx];
      const offset = gIdx % players.length;
      const rotated = players.slice(offset).concat(players.slice(0, offset));

      if (game.playerMode === '1P' || rotated.length === 1) {
        for (const p of rotated) {
          matches.push({
            id: randomId('m'),
            gameId: game.id,
            gameTitle: game.title,
            playerIds: [p.id],
            status: 'pending',
          });
        }
      } else if (game.playerMode === '1-2P') {
        for (let i = 0; i < rotated.length; i += 2) {
          const pair = rotated[i + 1] ? [rotated[i].id, rotated[i + 1].id] : [rotated[i].id];
          matches.push({
            id: randomId('m'),
            gameId: game.id,
            gameTitle: game.title,
            playerIds: pair,
            status: 'pending',
          });
        }
      } else {
        for (let i = 0; i < rotated.length; i += 2) {
          const pA = rotated[i].id;
          const pB = rotated[i + 1] ? rotated[i + 1].id : rotated[0].id;
          matches.push({
            id: randomId('m'),
            gameId: game.id,
            gameTitle: game.title,
            playerIds: [pA, pB],
            status: 'pending',
          });
        }
      }
    }
    return matches;
  }

  function advanceTournamentPointer(tournament) {
    const nextIdx = tournament.matches.findIndex((m) => m.status === 'pending');
    if (nextIdx === -1) {
      tournament.currentIndex = tournament.matches.length;
      tournament.status = 'finished';
      tournament.finishedAt = new Date().toISOString();
    } else {
      tournament.currentIndex = nextIdx;
    }
  }

  function escapeInlineScript(js) {
    return String(js || '').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  }

  function safeJson(obj) {
    return JSON.stringify(obj)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');
  }

  function buildGameHtmlWithSdk(rawHtml, config) {
    const sdk = bundle.slopSdkSource || '';
    const cfgScript = config
      ? `<script>window.__SLOP_CONFIG__=${safeJson(config)};</script>\n`
      : '';
    const inlineTag = `${cfgScript}<script>\n${escapeInlineScript(sdk)}\n</script>`;
    const sdkRe = /<script\b[^>]*\bsrc\s*=\s*["'](?:\.?\/)?slop-sdk\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi;
    if (sdkRe.test(rawHtml)) {
      return rawHtml.replace(sdkRe, () => inlineTag);
    }
    if (/<\/head>/i.test(rawHtml)) {
      return rawHtml.replace(/<\/head>/i, () => `${inlineTag}\n</head>`);
    }
    if (/<body\b[^>]*>/i.test(rawHtml)) {
      return rawHtml.replace(/<body\b[^>]*>/i, (m) => `${m}\n${inlineTag}`);
    }
    return `${inlineTag}\n${rawHtml}`;
  }

  function buildGameSrcdoc(game, config) {
    const rawHtml = (bundle.gameFiles && bundle.gameFiles[game.file]) || '';
    if (!rawHtml) {
      return '<!DOCTYPE html><html><body style="background:#080a12;color:#fff;font-family:sans-serif;padding:40px;"><h2>Game file missing from standalone bundle.</h2></body></html>';
    }
    return buildGameHtmlWithSdk(rawHtml, config);
  }

  function triggerBlobDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  }

  function downloadSingleGame(game) {
    const rawHtml = (bundle.gameFiles && bundle.gameFiles[game.file]) || '';
    if (!rawHtml) return false;
    const standalone = buildGameHtmlWithSdk(rawHtml, null);
    triggerBlobDownload(`${slugify(game.title, game.id)}.html`, standalone, 'text/html;charset=utf-8');
    return true;
  }

  function resetToOriginalSnapshot() {
    memState = {
      event: deepClone(bundle.event),
      scores: deepClone(bundle.scores || { runs: [] }),
    };
    persistState();
  }

  function clearScoresForFreshPlay() {
    memState.scores = { runs: [] };
    memState.event.tournament = null;
    memState.event.status = 'active';
    persistState();
  }

  async function localApi(path, opts) {
    const method = ((opts && opts.method) || 'GET').toUpperCase();
    let body = {};
    if (opts && opts.body && typeof opts.body === 'string') {
      try { body = JSON.parse(opts.body); } catch (_e) {}
    }

    const ev = memState.event;
    const scores = memState.scores;

    if (method === 'GET' && path === '/api/info') {
      return {
        port: 0,
        lanUrls: [],
        activeEventId: ev.id,
        powerTiers: bundle.powerTiers || [],
        stylePresets: bundle.stylePresets || [],
        standalone: true,
        exportedAt: bundle.exportedAt,
      };
    }

    if (method === 'GET' && path === '/api/events') {
      return {
        activeEventId: ev.id,
        events: [
          {
            id: ev.id,
            name: ev.name,
            createdAt: ev.createdAt,
            status: ev.status || 'active',
            clonedFrom: ev.clonedFrom || null,
            settings: ev.settings || { powerTier: 2, stylePreset: 'freeform' },
            playerCount: ev.players.length,
            gameCount: ev.games.length,
            runCount: scores.runs.length,
            isActive: true,
          },
        ],
      };
    }

    const m = path.match(/^\/api\/events\/([^/]+)(?:\/(.*))?$/);
    if (!m) throw new Error('Unsupported offline endpoint: ' + path);
    const sub = m[2] || '';

    if (method === 'GET' && sub === '') {
      const standings = computeStandings(ev, scores);
      return Object.assign(
        {
          event: deepClone(ev),
          isActive: true,
          recentRuns: scores.runs.slice(-20).reverse(),
        },
        standings
      );
    }

    if (method === 'POST' && sub === 'activate') {
      return { ok: true, activeEventId: ev.id };
    }

    if (method === 'POST' && sub === 'status') {
      if (body.status === 'active' || body.status === 'archived') {
        ev.status = body.status;
        persistState();
      }
      return { ok: true, event: deepClone(ev) };
    }

    // Players CRUD
    if (method === 'POST' && sub === 'players') {
      const name = String(body.name || '').trim().slice(0, 24);
      if (!name) throw new Error('Player name is required');
      const player = {
        id: randomId('p'),
        name,
        emoji: String(body.emoji || '👾').trim().slice(0, 8) || '👾',
        color: /^#[0-9a-f]{6}$/i.test(String(body.color || '')) ? String(body.color) : '#00f5d4',
        createdAt: new Date().toISOString(),
      };
      ev.players.push(player);
      persistState();
      return { player: deepClone(player) };
    }

    const pMatch = sub.match(/^players\/([^/]+)$/);
    if (pMatch && method === 'PUT') {
      const pid = decodeURIComponent(pMatch[1]);
      const p = ev.players.find((x) => x.id === pid);
      if (!p) throw new Error('Player not found');
      if (typeof body.name === 'string' && body.name.trim()) p.name = body.name.trim().slice(0, 24);
      if (typeof body.emoji === 'string' && body.emoji.trim()) p.emoji = body.emoji.trim().slice(0, 8);
      if (typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color)) p.color = body.color;
      persistState();
      return { player: deepClone(p) };
    }

    if (pMatch && method === 'DELETE') {
      const pid = decodeURIComponent(pMatch[1]);
      ev.players = ev.players.filter((x) => x.id !== pid);
      if (ev.tournament && ev.tournament.status !== 'finished') {
        const cleaned = [];
        for (const tm of ev.tournament.matches) {
          if (tm.status !== 'pending') { cleaned.push(tm); continue; }
          const rem = tm.playerIds.filter((id) => id !== pid);
          const game = ev.games.find((g) => g.id === tm.gameId);
          if (rem.length === 0) continue;
          if (game && game.playerMode === '2P' && rem.length < 2) continue;
          cleaned.push(Object.assign({}, tm, { playerIds: rem }));
        }
        ev.tournament.matches = cleaned;
        advanceTournamentPointer(ev.tournament);
      }
      persistState();
      return { ok: true };
    }

    // Games reorder / edit / delete
    if (method === 'POST' && sub === 'games/reorder') {
      const order = Array.isArray(body.gameIds) ? body.gameIds.map(String) : [];
      const byId = new Map(ev.games.map((g) => [g.id, g]));
      const reordered = [];
      const seen = new Set();
      for (const gid of order) {
        const g = byId.get(gid);
        if (g && !seen.has(gid)) { reordered.push(g); seen.add(gid); }
      }
      for (const g of ev.games) if (!seen.has(g.id)) reordered.push(g);
      ev.games = reordered;
      persistState();
      return { ok: true, games: deepClone(ev.games) };
    }

    const gMatch = sub.match(/^games\/([^/]+)$/);
    if (gMatch && method === 'PUT') {
      const gid = decodeURIComponent(gMatch[1]);
      const target = ev.games.find((g) => g.id === gid);
      if (!target) throw new Error('Game not found');
      if (typeof body.title === 'string' && body.title.trim()) target.title = body.title.trim().slice(0, 64);
      if (typeof body.author === 'string' && body.author.trim()) target.author = body.author.trim().slice(0, 40);
      if (body.playerMode === '1P' || body.playerMode === '2P' || body.playerMode === '1-2P') {
        target.playerMode = body.playerMode;
      }
      if (typeof body.html === 'string' && body.html.trim() && bundle.gameFiles) {
        bundle.gameFiles[target.file] = body.html;
      }
      persistState();
      return { game: deepClone(target) };
    }

    if (gMatch && method === 'DELETE') {
      const gid = decodeURIComponent(gMatch[1]);
      ev.games = ev.games.filter((g) => g.id !== gid);
      if (ev.tournament && ev.tournament.status !== 'finished') {
        ev.tournament.matches = ev.tournament.matches.filter(
          (tm) => !(tm.gameId === gid && tm.status === 'pending')
        );
        advanceTournamentPointer(ev.tournament);
      }
      persistState();
      return { ok: true };
    }

    // Tournament controls
    if (method === 'POST' && sub === 'tournament/start') {
      const matches = buildTournamentMatches(ev, {
        shuffleGames: Boolean(body.shuffleGames),
        gameIds: Array.isArray(body.gameIds) ? body.gameIds : undefined,
        playerIds: Array.isArray(body.playerIds) ? body.playerIds : undefined,
      });
      if (matches.length === 0) throw new Error('Select at least 1 game and 1 player');
      ev.tournament = {
        status: 'running',
        startedAt: new Date().toISOString(),
        currentIndex: 0,
        matches,
      };
      persistState();
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/pause') {
      if (ev.tournament && ev.tournament.status !== 'finished') {
        ev.tournament.status = 'paused';
        persistState();
      }
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/resume') {
      if (ev.tournament) {
        const cur = ev.tournament.matches[ev.tournament.currentIndex];
        if (!cur || cur.status !== 'pending') advanceTournamentPointer(ev.tournament);
        if (ev.tournament.status !== 'finished') ev.tournament.status = 'running';
        persistState();
      }
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/jump') {
      if (!ev.tournament) throw new Error('No tournament active');
      const idx = ev.tournament.matches.findIndex((x) => x.id === body.matchId);
      if (idx < 0) throw new Error('Match not found');
      if (body.replay || ev.tournament.matches[idx].status !== 'pending') {
        ev.tournament.matches[idx].status = 'pending';
      }
      ev.tournament.currentIndex = idx;
      ev.tournament.status = 'running';
      persistState();
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/reorder') {
      if (!ev.tournament) throw new Error('No tournament active');
      const order = Array.isArray(body.matchIds) ? body.matchIds.map(String) : [];
      const byId = new Map(ev.tournament.matches.map((x) => [x.id, x]));
      const next = [];
      const seen = new Set();
      for (const mid of order) {
        const x = byId.get(mid);
        if (x && !seen.has(mid)) { next.push(x); seen.add(mid); }
      }
      for (const x of ev.tournament.matches) if (!seen.has(x.id)) next.push(x);
      ev.tournament.matches = next;
      advanceTournamentPointer(ev.tournament);
      persistState();
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/skip') {
      if (!ev.tournament) throw new Error('No tournament active');
      const cur = ev.tournament.matches[ev.tournament.currentIndex];
      if (cur && cur.status === 'pending') cur.status = 'skipped';
      advanceTournamentPointer(ev.tournament);
      persistState();
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/finish') {
      if (!ev.tournament) throw new Error('No tournament active');
      ev.tournament.status = 'finished';
      ev.tournament.finishedAt = new Date().toISOString();
      ev.tournament.currentIndex = ev.tournament.matches.length;
      persistState();
      return { tournament: deepClone(ev.tournament) };
    }

    if (method === 'POST' && sub === 'tournament/stop') {
      ev.tournament = null;
      persistState();
      return { ok: true };
    }

    // Scores
    if (method === 'POST' && sub === 'scores') {
      const validEntries = (body.entries || []).map((e, i) => ({
        playerId: e.playerId,
        playerIndex: typeof e.playerIndex === 'number' ? e.playerIndex : i,
        score: Number(e.score) || 0,
      }));
      let winnerPlayerId = body.winnerPlayerId || null;
      if (!winnerPlayerId && validEntries.length > 0) {
        const sorted = validEntries.slice().sort((a, b) => b.score - a.score);
        if (sorted.length === 1 || sorted[0].score > sorted[1].score) {
          winnerPlayerId = sorted[0].playerId;
        }
      }

      const replaceId = body.replaceRunId || null;
      const existingIdx = replaceId ? scores.runs.findIndex((r) => r.id === replaceId) : -1;
      let savedRun;
      if (existingIdx >= 0) {
        savedRun = Object.assign({}, scores.runs[existingIdx], {
          entries: validEntries,
          winnerPlayerId,
          summary: String(body.summary || scores.runs[existingIdx].summary || '').slice(0, 160),
          override: Boolean(body.override),
          timestamp: new Date().toISOString(),
        });
        scores.runs[existingIdx] = savedRun;
      } else {
        savedRun = {
          id: randomId('run'),
          gameId: body.gameId,
          timestamp: new Date().toISOString(),
          entries: validEntries,
          winnerPlayerId,
          summary: String(body.summary || '').slice(0, 160),
          override: Boolean(body.override),
        };
        scores.runs.push(savedRun);
      }

      if (body.tournamentMatchId && ev.tournament) {
        const tm = ev.tournament.matches.find((x) => x.id === body.tournamentMatchId);
        if (tm) {
          const wasPending = tm.status === 'pending';
          tm.status = 'completed';
          tm.runId = savedRun.id;
          if (wasPending) advanceTournamentPointer(ev.tournament);
        }
      }

      persistState();
      const standings = computeStandings(ev, scores);
      return Object.assign(
        { run: deepClone(savedRun), tournament: deepClone(ev.tournament || null) },
        standings
      );
    }

    throw new Error('Unsupported offline operation: ' + method + ' ' + path);
  }

  global.__SLOP_STANDALONE__ = {
    isStandalone: true,
    exportedAt: bundle.exportedAt,
    api: localApi,
    buildGameSrcdoc: buildGameSrcdoc,
    downloadSingleGame: downloadSingleGame,
    resetToOriginalSnapshot: resetToOriginalSnapshot,
    clearScoresForFreshPlay: clearScoresForFreshPlay,
  };
})(window);
