// SLOPATHLON — TV Launcher, Controller Nav, Game Runner, Judge Override & Victory Podium
(function () {
  'use strict';

  const AVATAR_EMOJIS = [
    '🦝', '🦖', '👾', '🦊', '🧙', '🤖', '🐙', '🦄',
    '🐸', '🦉', '🐉', '🦈', '🐧', '🐝', '🦁', '🐼',
    '👻', '👽', '🤠', '🥷', '🧑‍🚀', '🍄', '⚡', '🔥',
  ];

  const RING_COLORS = [
    '#00f5d4', '#ff4d6d', '#ffd60a', '#9b5de5', '#00bbf9',
    '#ff9f1c', '#2ec4b6', '#f15bb5', '#8ac926', '#ff595e',
  ];

  // ============================================================
  // State
  // ============================================================
  const state = {
    info: null,
    events: [],
    activeEventId: null,
    viewingEventId: null,
    eventPayload: null, // { event, leaderboard, perGame, bonusAwards, ... }

    // Add Player picker
    pickedEmoji: AVATAR_EMOJIS[0],
    pickedColor: RING_COLORS[0],
    returnToLaunchAfterPlayer: false,

    // Launch Modal
    selectedGame: null,
    officialPlayerCount: 1,
    pickedP1: null,
    pickedP2: null,
    deleteArmedGameId: null,

    // Admin Edit Game Modal
    editingGame: null,
    editMode: '1-2P',

    // Guided Tournament Modal
    tourneyShuffle: false,

    // Active Game Runner
    running: null, // { game, mode, players, lastRunId, lastResult, tournamentMatchId }
    hudTimer: null,

    // Victory confetti animation
    confettiRaf: null,
    victoryTimers: [],
  };

  // ============================================================
  // Retro 8-Bit Web Audio Engine
  // ============================================================
  let audioCtx = null;
  function getAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTone(freq, dur, type = 'square', vol = 0.08, delay = 0) {
    try {
      const ctx = getAudio();
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      // ignore before gesture
    }
  }

  const sfx = {
    move: () => playTone(320, 0.04, 'triangle', 0.05),
    select: () => {
      playTone(520, 0.06, 'square', 0.07, 0);
      playTone(780, 0.08, 'square', 0.07, 0.05);
    },
    back: () => playTone(220, 0.08, 'sawtooth', 0.06),
    notify: () => {
      playTone(660, 0.07, 'triangle', 0.07, 0);
      playTone(990, 0.11, 'triangle', 0.07, 0.07);
    },
    fanfare: () => {
      // Classic 8-bit victory fanfare (C major triumphant arpeggio + finale)
      const lead = [
        [523.25, 0.12, 0.00], // C5
        [659.25, 0.12, 0.13], // E5
        [783.99, 0.12, 0.26], // G5
        [1046.5, 0.28, 0.39], // C6
        [783.99, 0.12, 0.70], // G5
        [1046.5, 0.55, 0.84], // C6!
      ];
      const bass = [
        [130.81, 0.36, 0.00], // C3
        [196.00, 0.30, 0.39], // G3
        [196.00, 0.12, 0.70], // G3
        [261.63, 0.55, 0.84], // C4
      ];
      const harmony = [
        [329.63, 0.28, 0.39], // E4
        [659.25, 0.55, 0.84], // E5
      ];
      for (const [f, d, s] of lead) playTone(f, d, 'square', 0.09, s);
      for (const [f, d, s] of bass) playTone(f, d, 'triangle', 0.11, s);
      for (const [f, d, s] of harmony) playTone(f, d, 'square', 0.05, s);
    },
  };

  // ============================================================
  // Toast Helper
  // ============================================================
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  // ============================================================
  // Spatial TV Focus & Controller Navigation Engine
  // ============================================================
  let currentFocus = null;

  function getActiveContainer() {
    const layers = [
      'overlay-override',
      'overlay-result',
      'overlay-abort',
      'victory-screen',
      'modal-edit-game',
      'modal-tournament',
      'modal-player',
      'modal-launch',
      'modal-events',
      'app',
    ];
    for (const id of layers) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden')) {
        return el;
      }
    }
    return document.getElementById('app');
  }

  function isGameActivelyPlaying() {
    const runner = document.getElementById('game-runner');
    if (runner.classList.contains('hidden')) return false;
    const overlays = ['overlay-abort', 'overlay-result', 'overlay-override'];
    return overlays.every((id) =>
      document.getElementById(id).classList.contains('hidden')
    );
  }

  function getNavigables(container) {
    if (!container) return [];
    const nodes = Array.from(container.querySelectorAll('[data-nav]'));
    return nodes.filter((el) => {
      if (el.disabled) return false;
      if (el.offsetParent === null) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }

  function setFocus(el, silent = false) {
    if (currentFocus && currentFocus !== el) {
      currentFocus.classList.remove('tv-focused');
    }
    currentFocus = el || null;
    if (currentFocus) {
      currentFocus.classList.add('tv-focused');
      if (document.activeElement !== currentFocus) {
        currentFocus.focus({ preventScroll: true });
      }
      currentFocus.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      if (!silent) sfx.move();
    }
  }

  function ensureFocus(preferEl) {
    const container = getActiveContainer();
    const items = getNavigables(container);
    if (items.length === 0) {
      currentFocus = null;
      return;
    }
    if (preferEl && items.includes(preferEl)) {
      setFocus(preferEl, true);
      return;
    }
    if (currentFocus && items.includes(currentFocus)) {
      setFocus(currentFocus, true);
      return;
    }
    setFocus(items[0], true);
  }

  function moveFocus(dir) {
    const container = getActiveContainer();
    const items = getNavigables(container);
    if (items.length === 0) return;

    if (!currentFocus || !items.includes(currentFocus)) {
      setFocus(items[0]);
      return;
    }

    const from = currentFocus.getBoundingClientRect();
    const fx = from.left + from.width / 2;
    const fy = from.top + from.height / 2;

    let best = null;
    let bestScore = Infinity;

    for (const item of items) {
      if (item === currentFocus) continue;
      const r = item.getBoundingClientRect();
      const tx = r.left + r.width / 2;
      const ty = r.top + r.height / 2;
      const dx = tx - fx;
      const dy = ty - fy;

      let primary = 0;
      let secondary = 0;
      if (dir === 'right') {
        if (dx <= 6) continue;
        primary = dx;
        secondary = Math.abs(dy);
      } else if (dir === 'left') {
        if (dx >= -6) continue;
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (dir === 'down') {
        if (dy <= 6) continue;
        primary = dy;
        secondary = Math.abs(dx);
      } else if (dir === 'up') {
        if (dy >= -6) continue;
        primary = -dy;
        secondary = Math.abs(dx);
      }

      // Strongly prefer elements aligned on the movement axis
      const score = primary + secondary * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best) {
      setFocus(best);
    }
  }

  function activateFocus() {
    const container = getActiveContainer();
    const items = getNavigables(container);
    if (!currentFocus || !items.includes(currentFocus)) {
      ensureFocus();
      return;
    }
    sfx.select();
    if (currentFocus.tagName === 'INPUT') {
      currentFocus.focus();
      return;
    }
    currentFocus.click();
  }

  function handleBack() {
    sfx.back();
    if (!document.getElementById('overlay-override').classList.contains('hidden')) {
      closeOverrideOverlay();
      return;
    }
    if (!document.getElementById('overlay-result').classList.contains('hidden')) {
      exitGameRunner();
      return;
    }
    if (!document.getElementById('overlay-abort').classList.contains('hidden')) {
      resumeGame();
      return;
    }
    if (!document.getElementById('victory-screen').classList.contains('hidden')) {
      closeVictoryScreen();
      return;
    }
    if (!document.getElementById('modal-edit-game').classList.contains('hidden')) {
      closeEditGameModal();
      return;
    }
    if (!document.getElementById('modal-tournament').classList.contains('hidden')) {
      closeTournamentModal();
      return;
    }
    if (!document.getElementById('modal-player').classList.contains('hidden')) {
      closePlayerModal();
      return;
    }
    if (!document.getElementById('modal-launch').classList.contains('hidden')) {
      closeLaunchModal();
      return;
    }
    if (!document.getElementById('modal-events').classList.contains('hidden')) {
      closeEventsModal();
      return;
    }
  }

  // Keyboard Navigation
  document.addEventListener('keydown', (e) => {
    if (document.getElementById('slop-keyconfig-overlay')) return;
    if (isGameActivelyPlaying()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        openAbortOverlay();
      }
      return;
    }

    const active = document.activeElement;
    const isSelect = active && active.tagName === 'SELECT';
    const isTyping =
      active &&
      (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');

    if (e.code === 'Escape') {
      e.preventDefault();
      if (isTyping || isSelect) active.blur();
      handleBack();
      return;
    }

    if (isSelect) {
      return;
    }

    if (isTyping) {
      if (e.code === 'Enter') {
        e.preventDefault();
        if (active.id === 'input-player-name') {
          document.getElementById('btn-save-player').click();
        } else if (active.id === 'input-new-event') {
          document.getElementById('btn-create-event').click();
        } else {
          moveFocus('down');
        }
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        active.blur();
        moveFocus('down');
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        active.blur();
        moveFocus('up');
      }
      return;
    }

    if (e.code === 'ArrowUp') { e.preventDefault(); moveFocus('up'); }
    else if (e.code === 'ArrowDown') { e.preventDefault(); moveFocus('down'); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); moveFocus('left'); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); moveFocus('right'); }
    else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      activateFocus();
    }
  });

  // Mouse click syncs focus
  document.addEventListener('pointerdown', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) setFocus(nav, true);
  });

  // Xbox Controller Polling Loop (60 FPS)
  const padNav = {
    lastDir: null,
    nextRepeatAt: 0,
    prevA: false,
    prevB: false,
    abortHold: 0,
    abortTriggered: false,
  };

  function btnDown(pad, idx) {
    if (!pad || !pad.buttons || !pad.buttons[idx]) return false;
    const b = pad.buttons[idx];
    return typeof b === 'object' ? b.pressed || b.value > 0.5 : Boolean(b);
  }

  function pollGamepads() {
    const getPads = navigator.getGamepads || navigator.webkitGetGamepads;
    if (getPads) {
      const pads = getPads.call(navigator) || [];
      const connected = [];
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) connected.push(pads[i]);
      }

      // Update footer indicator
      const statusEl = document.getElementById('gamepad-status');
      if (connected.length > 0) {
        const labels = connected.slice(0, 2).map((_, idx) => `P${idx + 1}`).join(' + ');
        statusEl.textContent = `🎮 ${labels} Controller Ready`;
        statusEl.classList.add('connected');
      } else {
        statusEl.textContent = '🎮 No Controller (Keyboard Ready)';
        statusEl.classList.remove('connected');
      }

      // Check Select+Start while game is playing
      if (isGameActivelyPlaying()) {
        const combo = connected.some((p) => btnDown(p, 8) && btnDown(p, 9));
        if (combo) {
          padNav.abortHold++;
          if (padNav.abortHold >= 12 && !padNav.abortTriggered) {
            padNav.abortTriggered = true;
            openAbortOverlay();
          }
        } else {
          padNav.abortHold = 0;
          padNav.abortTriggered = false;
        }
      } else if (connected.length > 0 && !document.getElementById('slop-keyconfig-overlay')) {
        // Combine inputs from any connected controller for TV menu navigation
        let dir = null;
        let a = false;
        let b = false;

        for (const p of connected) {
          const ax = p.axes[0] || 0;
          const ay = p.axes[1] || 0;
          if (btnDown(p, 12) || ay < -0.5) dir = 'up';
          else if (btnDown(p, 13) || ay > 0.5) dir = 'down';
          else if (btnDown(p, 14) || ax < -0.5) dir = 'left';
          else if (btnDown(p, 15) || ax > 0.5) dir = 'right';
          if (btnDown(p, 0)) a = true;
          if (btnDown(p, 1)) b = true;
        }

        const now = performance.now();
        if (dir) {
          if (dir !== padNav.lastDir) {
            moveFocus(dir);
            padNav.lastDir = dir;
            padNav.nextRepeatAt = now + 300;
          } else if (now >= padNav.nextRepeatAt) {
            moveFocus(dir);
            padNav.nextRepeatAt = now + 130;
          }
        } else {
          padNav.lastDir = null;
        }

        if (a && !padNav.prevA) activateFocus();
        if (b && !padNav.prevB) handleBack();
        padNav.prevA = a;
        padNav.prevB = b;
      }
    }
    requestAnimationFrame(pollGamepads);
  }

  // ============================================================
  // API Helpers
  // ============================================================
  async function api(path, opts) {
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  async function refreshAll(preferredEventId) {
    const [info, evList] = await Promise.all([
      api('/api/info'),
      api('/api/events'),
    ]);
    state.info = info;
    state.events = evList.events || [];
    state.activeEventId = evList.activeEventId;

    const targetId =
      preferredEventId ||
      state.viewingEventId ||
      state.activeEventId ||
      (state.events[0] && state.events[0].id);

    if (targetId) {
      try {
        state.eventPayload = await api(`/api/events/${encodeURIComponent(targetId)}`);
        state.viewingEventId = targetId;
      } catch {
        if (state.activeEventId) {
          state.eventPayload = await api(`/api/events/${encodeURIComponent(state.activeEventId)}`);
          state.viewingEventId = state.activeEventId;
        }
      }
    }

    renderDashboard();
    if (!document.getElementById('modal-events').classList.contains('hidden')) {
      renderEventsModal();
    }
    if (!document.getElementById('modal-launch').classList.contains('hidden') && state.selectedGame) {
      const updated = state.eventPayload?.event?.games?.find((g) => g.id === state.selectedGame.id);
      if (updated) {
        state.selectedGame = updated;
        renderLaunchModal();
      }
    }
  }

  // ============================================================
  // Rendering: Main Dashboard & QR Code
  // ============================================================
  function getUploadUrl() {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.origin}/upload`;
    }
    const lan = state.info?.lanUrls?.[0];
    if (lan) return `${lan}/upload`;
    return `${window.location.origin}/upload`;
  }

  let lastQrUrl = '';
  function renderQr() {
    const url = getUploadUrl();
    document.getElementById('upload-url').textContent = url;
    if (url !== lastQrUrl && window.SlopQR) {
      lastQrUrl = url;
      const canvas = document.getElementById('qr-canvas');
      try {
        window.SlopQR.renderToCanvas(canvas, url, { fg: '#080a12', bg: '#ffffff', quiet: 2 });
      } catch {
        // fallback if URL unexpectedly huge
      }
    }
  }

  function renderDashboard() {
    renderQr();
    const payload = state.eventPayload;
    if (!payload || !payload.event) {
      document.getElementById('event-name').textContent = 'No Event Selected';
      return;
    }

    const ev = payload.event;
    document.getElementById('event-name').textContent = ev.name;
    const badge = document.getElementById('event-status-badge');
    if (ev.status === 'archived') {
      badge.textContent = 'ARCHIVED';
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    renderTournamentBanner(ev);

    // Games Grid
    const grid = document.getElementById('games-grid');
    document.getElementById('games-count').textContent = `${ev.games.length} Game${ev.games.length === 1 ? '' : 's'}`;
    grid.innerHTML = '';

    if (ev.games.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `No games uploaded yet!<br/><br/>Visit <strong>${escapeHtml(getUploadUrl())}</strong> on a laptop to upload a game.`;
      grid.appendChild(empty);
    } else {
      let draggedGameId = null;
      ev.games.forEach((game, idx) => {
        const card = document.createElement('button');
        card.className = 'game-card';
        card.draggable = true;
        card.setAttribute('data-nav', '');
        card.setAttribute('data-game-id', game.id);

        const gBoard = payload.perGame?.[game.id];
        const leader = gBoard?.rankings?.[0];
        const leaderHtml = leader
          ? `<div class="game-leader"><span>👑 ${escapeHtml(leader.emoji)} ${escapeHtml(leader.name)}</span><span>${formatNum(leader.bestScore)}</span></div>`
          : `<div class="game-leader unplayed"><span>Unplayed</span><span>Be #1!</span></div>`;

        card.innerHTML = `
          <div class="game-card-top">
            <div class="game-title"><span class="game-drag-num" title="Drag to reorder">⋮⋮ #${idx + 1}</span> ${escapeHtml(game.title)}</div>
            <span class="game-mode-badge mode-${game.playerMode}">${game.playerMode}</span>
          </div>
          <div class="game-author">by ${escapeHtml(game.author)}</div>
          ${leaderHtml}
        `;

        card.addEventListener('dragstart', (e) => {
          draggedGameId = game.id;
          card.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', game.id);
          }
        });
        card.addEventListener('dragend', () => {
          draggedGameId = null;
          card.classList.remove('dragging');
          grid.querySelectorAll('.game-card.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        card.addEventListener('dragover', (e) => {
          if (!draggedGameId || draggedGameId === game.id) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          card.classList.add('drag-over');
        });
        card.addEventListener('dragleave', () => {
          card.classList.remove('drag-over');
        });
        card.addEventListener('drop', async (e) => {
          e.preventDefault();
          card.classList.remove('drag-over');
          const fromId = draggedGameId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
          if (!fromId || fromId === game.id) return;
          const ids = ev.games.map((g) => g.id);
          const fromIdx = ids.indexOf(fromId);
          const toIdx = ids.indexOf(game.id);
          if (fromIdx < 0 || toIdx < 0) return;
          ids.splice(fromIdx, 1);
          ids.splice(toIdx, 0, fromId);
          try {
            await api(`/api/events/${encodeURIComponent(ev.id)}/games/reorder`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ gameIds: ids }),
            });
            sfx.move();
            showToast('Game order updated!');
            await refreshAll(ev.id);
          } catch (err) {
            showToast(`Reorder failed: ${err.message}`);
          }
        });

        card.addEventListener('click', () => openLaunchModal(game));
        grid.appendChild(card);
      });
    }

    // Leaderboard
    const lbEl = document.getElementById('leaderboard-list');
    lbEl.innerHTML = '';
    const lb = payload.leaderboard || [];
    if (lb.length === 0) {
      lbEl.innerHTML = `<div class="empty-state" style="padding:24px;font-size:17px;">Add players to begin the tournament!</div>`;
    } else {
      for (const row of lb) {
        const div = document.createElement('div');
        div.className = `lb-row rank-${row.rank}`;
        const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`;
        div.innerHTML = `
          <div class="lb-rank">${medal}</div>
          <div class="avatar-circle" style="border-color:${escapeAttr(row.color)}">${escapeHtml(row.emoji)}</div>
          <div style="min-width:0">
            <div class="lb-name">${escapeHtml(row.name)}</div>
            <div class="lb-meta">${row.gamesPlayed} game${row.gamesPlayed === 1 ? '' : 's'} · ${row.firstPlaces} gold${row.firstPlaces === 1 ? '' : 's'}</div>
          </div>
          <div class="lb-pts">${row.totalPoints} <span style="font-size:13px;opacity:0.8">PTS</span></div>
        `;
        lbEl.appendChild(div);
      }
    }

    // Roster
    const rosterEl = document.getElementById('roster-grid');
    document.getElementById('players-count').textContent = `${ev.players.length} Player${ev.players.length === 1 ? '' : 's'}`;
    rosterEl.innerHTML = '';
    for (const p of ev.players) {
      const pill = document.createElement('div');
      pill.className = 'roster-pill';
      pill.innerHTML = `
        <span class="avatar-circle" style="border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</span>
        <span>${escapeHtml(p.name)}</span>
      `;
      rosterEl.appendChild(pill);
    }

    if (!currentFocus || !document.body.contains(currentFocus)) {
      const tbPlay = document.getElementById('btn-tb-play');
      const tbVisible = !document.getElementById('tournament-banner').classList.contains('hidden');
      const firstGame = grid.querySelector('.game-card');
      ensureFocus((tbVisible && tbPlay) || firstGame || document.getElementById('btn-add-player'));
    }
  }

  // ============================================================
  // Guided Tournament Mode ("Start Event" -> Up Next -> Crown)
  // ============================================================
  function getPlayerById(ev, id) {
    return (ev?.players || []).find((p) => p.id === id) || null;
  }

  function formatMatchPlayersHtml(ev, playerIds) {
    const parts = playerIds
      .map((id) => getPlayerById(ev, id))
      .filter(Boolean)
      .map(
        (p) =>
          `<span class="roster-pill" style="padding:4px 12px 4px 5px"><span class="avatar-circle" style="width:32px;height:32px;font-size:18px;border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</span><span>${escapeHtml(p.name)}</span></span>`
      );
    return parts.join('<span class="tb-vs">VS</span>');
  }

  function formatMatchPlayersText(ev, playerIds) {
    return playerIds
      .map((id) => getPlayerById(ev, id))
      .filter(Boolean)
      .map((p) => `${p.emoji} ${p.name}`)
      .join(' vs ');
  }

  function renderTournamentBanner(ev) {
    const banner = document.getElementById('tournament-banner');
    const startBtn = document.getElementById('btn-start-tournament');
    const t = ev.tournament;

    if (!t || !Array.isArray(t.matches) || t.matches.length === 0) {
      banner.classList.add('hidden');
      startBtn.innerHTML = '<span class="btn-ico">🏁</span> Start Event';
      return;
    }

    banner.classList.remove('hidden');
    const playBtn = document.getElementById('btn-tb-play');
    const skipBtn = document.getElementById('btn-tb-skip');
    const stopBtn = document.getElementById('btn-tb-stop');

    if (t.status === 'finished') {
      startBtn.innerHTML = '<span class="btn-ico">🏆</span> Crown Winner';
      document.getElementById('tb-eyebrow').textContent = `🎉 TOURNAMENT COMPLETE · ${t.matches.length} MATCHES PLAYED`;
      document.getElementById('tb-game-title').textContent = 'Ready to Crown the Champion!';
      document.getElementById('tb-players').innerHTML = '<span style="color:var(--gold)">All uploaded games have been played!</span>';
      document.getElementById('tb-queue').textContent = '';
      playBtn.textContent = '🏆 CROWN WINNER!';
      skipBtn.classList.add('hidden');
      stopBtn.textContent = '✕ Dismiss';
      return;
    }

    const match = t.matches[t.currentIndex];
    if (!match) {
      banner.classList.add('hidden');
      return;
    }

    startBtn.innerHTML = '<span class="btn-ico">▶</span> Next Match';
    const doneCount = t.matches.filter((m) => m.status !== 'pending').length;
    document.getElementById('tb-eyebrow').textContent =
      `🏁 TOURNAMENT IN PROGRESS · MATCH ${doneCount + 1} OF ${t.matches.length}`;
    document.getElementById('tb-game-title').textContent = match.gameTitle;
    document.getElementById('tb-players').innerHTML = formatMatchPlayersHtml(ev, match.playerIds);

    const upcoming = t.matches.slice(t.currentIndex + 1).filter((m) => m.status === 'pending');
    document.getElementById('tb-queue').textContent =
      upcoming.length > 0
        ? `On deck: ${upcoming[0].gameTitle} (${formatMatchPlayersText(ev, upcoming[0].playerIds)})${upcoming.length > 1 ? ` +${upcoming.length - 1} more` : ''}`
        : 'Final match before the Victory Podium!';

    playBtn.textContent = '▶ PLAY NEXT MATCH';
    skipBtn.classList.remove('hidden');
    stopBtn.textContent = '✕ End';
  }

  function openTournamentModal() {
    const ev = state.eventPayload?.event;
    if (!ev) return;

    if (ev.tournament && ev.tournament.status === 'running') {
      launchNextTournamentMatch();
      return;
    }
    if (ev.tournament && ev.tournament.status === 'finished') {
      openVictoryScreen();
      return;
    }
    if (ev.status === 'archived') {
      showToast('Archived event — use "Replay Event" in Events to start fresh!');
      return;
    }
    if (ev.games.length === 0) {
      showToast('Upload at least 1 game first!');
      return;
    }
    if (ev.players.length === 0) {
      showToast('Add at least 1 player first!');
      return;
    }

    state.tourneyShuffle = false;
    renderTournamentPreview(ev);
    document.getElementById('modal-tournament').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-tourney-go'));
  }

  function closeTournamentModal() {
    document.getElementById('modal-tournament').classList.add('hidden');
    ensureFocus();
  }

  function renderTournamentPreview(ev) {
    document.getElementById('btn-tourney-shuffle').textContent = state.tourneyShuffle
      ? '🔀 Order: Shuffled'
      : '🔀 Order: Listed';

    // Estimate match list client-side for preview
    const players = ev.players;
    const preview = [];
    ev.games.forEach((g, gIdx) => {
      const off = gIdx % players.length;
      const rot = [...players.slice(off), ...players.slice(0, off)];
      if (g.playerMode === '1P' || rot.length === 1) {
        rot.forEach((p) => preview.push({ game: g.title, players: [p] }));
      } else if (g.playerMode === '1-2P') {
        for (let i = 0; i < rot.length; i += 2) {
          preview.push({ game: g.title, players: rot[i + 1] ? [rot[i], rot[i + 1]] : [rot[i]] });
        }
      } else {
        for (let i = 0; i < rot.length; i += 2) {
          preview.push({ game: g.title, players: [rot[i], rot[i + 1] || rot[0]] });
        }
      }
    });

    document.getElementById('tourney-summary').textContent =
      `Everyone will compete across all ${ev.games.length} game${ev.games.length === 1 ? '' : 's'} (${preview.length} total match${preview.length === 1 ? '' : 'es'}), ending with the Victory Podium!`;

    const list = document.getElementById('tourney-preview');
    list.innerHTML = '';
    preview.forEach((m, idx) => {
      const row = document.createElement('div');
      row.className = 'tourney-row';
      const who = m.players.map((p) => `${p.emoji} ${p.name}`).join(' vs ');
      row.innerHTML = `<span>#${idx + 1} · ${escapeHtml(m.game)}</span><span style="color:var(--cyan)">${escapeHtml(who)}</span>`;
      list.appendChild(row);
    });
  }

  async function confirmStartTournament() {
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ shuffleGames: state.tourneyShuffle }),
      });
      sfx.notify();
      closeTournamentModal();
      await refreshAll(state.viewingEventId);
      showToast('🏁 Tournament started! First match is ready.');
      ensureFocus(document.getElementById('btn-tb-play'));
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  function launchNextTournamentMatch() {
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    if (!t) return;
    if (t.status === 'finished') {
      openVictoryScreen();
      return;
    }
    const match = t.matches[t.currentIndex];
    if (!match) {
      openVictoryScreen();
      return;
    }
    const game = ev.games.find((g) => g.id === match.gameId);
    if (!game) {
      showToast('Game was removed — skipping match.');
      skipTournamentMatch();
      return;
    }
    const matchPlayers = match.playerIds
      .map((id) => getPlayerById(ev, id))
      .filter(Boolean);
    if (matchPlayers.length === 0) {
      showToast('Players no longer in roster — skipping match.');
      skipTournamentMatch();
      return;
    }

    state.running = {
      game,
      eventId: ev.id,
      mode: 'official',
      players: matchPlayers,
      lastRunId: null,
      lastResult: null,
      tournamentMatchId: match.id,
    };

    document.getElementById('modal-launch').classList.add('hidden');
    loadGameIntoIframe();
  }

  async function skipTournamentMatch() {
    try {
      const res = await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/skip`, {
        method: 'POST',
      });
      await refreshAll(state.viewingEventId);
      if (res.tournament?.status === 'finished') {
        showToast('All matches done! Ready to crown the winner!');
        openVictoryScreen();
      } else {
        showToast('Skipped to next match.');
      }
    } catch (err) {
      showToast(`Skip failed: ${err.message}`);
    }
  }

  async function stopTournament() {
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/stop`, {
        method: 'POST',
      });
      await refreshAll(state.viewingEventId);
      showToast('Tournament banner dismissed.');
      ensureFocus();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  // ============================================================
  // Admin Edit & Delete Game
  // ============================================================
  function openEditGameModal() {
    const game = state.selectedGame;
    if (!game) return;
    state.editingGame = game;
    state.editMode = game.playerMode || '1-2P';
    document.getElementById('edit-game-title').value = game.title;
    document.getElementById('edit-game-author').value = game.author;
    document.getElementById('edit-game-file').value = '';
    syncEditModeButtons();
    document.getElementById('modal-edit-game').classList.remove('hidden');
    ensureFocus(document.getElementById('edit-game-title'));
  }

  function closeEditGameModal() {
    document.getElementById('modal-edit-game').classList.add('hidden');
    state.editingGame = null;
    ensureFocus();
  }

  function syncEditModeButtons() {
    document.querySelectorAll('[data-edit-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-edit-mode') === state.editMode);
    });
  }

  async function saveEditGame() {
    const game = state.editingGame;
    if (!game) return;
    const title = document.getElementById('edit-game-title').value.trim();
    const author = document.getElementById('edit-game-author').value.trim();
    const fileInput = document.getElementById('edit-game-file');
    const file = fileInput.files && fileInput.files[0];
    if (!title) {
      showToast('Game title cannot be empty.');
      return;
    }

    try {
      let res;
      if (file) {
        const fd = new FormData();
        fd.append('title', title);
        fd.append('author', author || 'Anonymous');
        fd.append('playerMode', state.editMode);
        fd.append('file', file, file.name);
        res = await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/games/${encodeURIComponent(game.id)}`, {
          method: 'PUT',
          body: fd,
        });
      } else {
        res = await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/games/${encodeURIComponent(game.id)}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title, author: author || 'Anonymous', playerMode: state.editMode }),
        });
      }
      state.selectedGame = res.game;
      sfx.notify();
      showToast(`Updated "${res.game.title}"!`);
      closeEditGameModal();
      await refreshAll(state.viewingEventId);
    } catch (err) {
      showToast(`Update failed: ${err.message}`);
    }
  }

  async function handleDeleteSelectedGame() {
    const game = state.selectedGame;
    if (!game) return;
    const delBtn = document.getElementById('btn-launch-delete');
    if (state.deleteArmedGameId !== game.id) {
      state.deleteArmedGameId = game.id;
      delBtn.textContent = '⚠️ Confirm Delete';
      showToast('Press Delete again to remove this game.');
      return;
    }
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/games/${encodeURIComponent(game.id)}`, {
        method: 'DELETE',
      });
      state.deleteArmedGameId = null;
      sfx.back();
      showToast(`Removed "${game.title}".`);
      closeLaunchModal();
      await refreshAll(state.viewingEventId);
    } catch (err) {
      showToast(`Delete failed: ${err.message}`);
    }
  }

  // ============================================================
  // Add Player Modal (Quick Avatar Picker)
  // ============================================================
  function buildAvatarPickers() {
    const emojiGrid = document.getElementById('emoji-grid');
    emojiGrid.innerHTML = '';
    for (const emoji of AVATAR_EMOJIS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emoji-btn';
      btn.textContent = emoji;
      btn.setAttribute('data-nav', '');
      btn.addEventListener('click', () => {
        state.pickedEmoji = emoji;
        syncAvatarPreview();
      });
      emojiGrid.appendChild(btn);
    }

    const colorGrid = document.getElementById('color-grid');
    colorGrid.innerHTML = '';
    for (const color of RING_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.style.background = color;
      btn.setAttribute('data-nav', '');
      btn.setAttribute('aria-label', color);
      btn.addEventListener('click', () => {
        state.pickedColor = color;
        syncAvatarPreview();
      });
      colorGrid.appendChild(btn);
    }
  }

  function syncAvatarPreview() {
    const prev = document.getElementById('avatar-preview');
    prev.textContent = state.pickedEmoji;
    prev.style.borderColor = state.pickedColor;

    document.querySelectorAll('#emoji-grid .emoji-btn').forEach((b) => {
      b.classList.toggle('selected', b.textContent === state.pickedEmoji);
    });
    document.querySelectorAll('#color-grid .color-swatch').forEach((b, idx) => {
      b.classList.toggle('selected', RING_COLORS[idx] === state.pickedColor);
    });
  }

  function randomizeAvatar() {
    state.pickedEmoji = AVATAR_EMOJIS[Math.floor(Math.random() * AVATAR_EMOJIS.length)];
    state.pickedColor = RING_COLORS[Math.floor(Math.random() * RING_COLORS.length)];
    syncAvatarPreview();
    sfx.select();
  }

  function openPlayerModal(fromLaunch = false) {
    state.returnToLaunchAfterPlayer = fromLaunch;
    document.getElementById('input-player-name').value = '';
    randomizeAvatar();
    document.getElementById('modal-player').classList.remove('hidden');
    ensureFocus(document.getElementById('input-player-name'));
  }

  function closePlayerModal() {
    document.getElementById('modal-player').classList.add('hidden');
    if (state.returnToLaunchAfterPlayer && state.selectedGame) {
      state.returnToLaunchAfterPlayer = false;
      renderLaunchModal();
      ensureFocus(document.getElementById('btn-launch-official'));
    } else {
      ensureFocus();
    }
  }

  async function submitNewPlayer() {
    const nameInput = document.getElementById('input-player-name');
    const name = nameInput.value.trim();
    if (!name) {
      showToast('Enter a player name first!');
      ensureFocus(nameInput);
      return;
    }
    try {
      const res = await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/players`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          emoji: state.pickedEmoji,
          color: state.pickedColor,
        }),
      });
      sfx.notify();
      showToast(`${res.player.emoji} ${res.player.name} joined!`);
      await refreshAll(state.viewingEventId);
      closePlayerModal();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  // ============================================================
  // Game Launch Modal (Practice vs Official)
  // ============================================================
  function openLaunchModal(game) {
    state.selectedGame = game;
    state.deleteArmedGameId = null;
    document.getElementById('btn-launch-delete').textContent = '🗑️ Delete';
    const players = state.eventPayload?.event?.players || [];
    state.officialPlayerCount = game.playerMode === '2P' ? 2 : 1;
    state.pickedP1 = players[0]?.id || null;
    state.pickedP2 = players[1]?.id || null;

    document.getElementById('modal-launch').classList.remove('hidden');
    renderLaunchModal();
    ensureFocus(document.getElementById('btn-launch-practice'));
  }

  function closeLaunchModal() {
    document.getElementById('modal-launch').classList.add('hidden');
    state.selectedGame = null;
    ensureFocus();
  }

  function renderLaunchModal() {
    const game = state.selectedGame;
    const ev = state.eventPayload?.event;
    if (!game || !ev) return;

    document.getElementById('launch-title').textContent = game.title;
    document.getElementById('launch-meta').textContent = `BY ${game.author.toUpperCase()} · ${game.playerMode}`;

    const isArchived = ev.status === 'archived';
    document.getElementById('official-archived-note').classList.toggle('hidden', !isArchived);
    document.getElementById('official-controls').classList.toggle('hidden', isArchived);

    const toggleEl = document.getElementById('player-count-toggle');
    if (game.playerMode === '1-2P') {
      toggleEl.classList.remove('hidden');
      document.getElementById('btn-count-1p').classList.toggle('active', state.officialPlayerCount === 1);
      document.getElementById('btn-count-2p').classList.toggle('active', state.officialPlayerCount === 2);
    } else {
      toggleEl.classList.add('hidden');
      state.officialPlayerCount = game.playerMode === '2P' ? 2 : 1;
    }

    const players = ev.players || [];
    if (!players.some((p) => p.id === state.pickedP1)) {
      state.pickedP1 = players[0]?.id || null;
    }
    if (!players.some((p) => p.id === state.pickedP2) || state.pickedP2 === state.pickedP1) {
      state.pickedP2 = players.find((p) => p.id !== state.pickedP1)?.id || null;
    }

    renderPlayerChips('picker-p1', players, state.pickedP1, (id) => {
      state.pickedP1 = id;
      if (state.pickedP2 === id) {
        state.pickedP2 = players.find((p) => p.id !== id)?.id || null;
      }
      renderLaunchModal();
    });

    const slot2 = document.getElementById('slot-p2');
    slot2.classList.toggle('hidden', state.officialPlayerCount < 2);
    if (state.officialPlayerCount === 2) {
      renderPlayerChips('picker-p2', players, state.pickedP2, (id) => {
        state.pickedP2 = id;
        if (state.pickedP1 === id) {
          state.pickedP1 = players.find((p) => p.id !== id)?.id || null;
        }
        renderLaunchModal();
      });
    }

    const launchBtn = document.getElementById('btn-launch-official');
    const enoughPlayers =
      state.officialPlayerCount === 1
        ? Boolean(state.pickedP1)
        : Boolean(state.pickedP1 && state.pickedP2 && state.pickedP1 !== state.pickedP2);
    launchBtn.disabled = isArchived || !enoughPlayers;

    // Mini High Scores for this game
    const scoresEl = document.getElementById('launch-game-scores');
    scoresEl.innerHTML = '';
    const gRankings = state.eventPayload?.perGame?.[game.id]?.rankings || [];
    if (gRankings.length === 0) {
      scoresEl.innerHTML = `<div style="color:var(--muted);text-align:center;padding:30px 10px;font-size:17px;">No official runs yet.<br/>Set the first record!</div>`;
    } else {
      for (const r of gRankings) {
        const row = document.createElement('div');
        row.className = 'mini-score-row';
        row.innerHTML = `
          <span>#${r.rank} ${escapeHtml(r.emoji)} ${escapeHtml(r.name)}</span>
          <span class="mini-score-val">${formatNum(r.bestScore)} <small style="color:var(--cyan)">(+${r.points}pt)</small></span>
        `;
        scoresEl.appendChild(row);
      }
    }
  }

  function renderPlayerChips(containerId, players, selectedId, onPick) {
    const el = document.getElementById(containerId);
    el.innerHTML = '';
    if (players.length === 0) {
      el.innerHTML = `<span style="color:var(--muted);font-size:15px;">No players yet — click Add Player below.</span>`;
      return;
    }
    for (const p of players) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `player-chip${p.id === selectedId ? ' selected' : ''}`;
      btn.setAttribute('data-nav', '');
      btn.innerHTML = `
        <span class="avatar-circle" style="border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</span>
        <span>${escapeHtml(p.name)}</span>
      `;
      btn.addEventListener('click', () => onPick(p.id));
      el.appendChild(btn);
    }
  }

  // ============================================================
  // Game Runner, SLOP_RESULT & Judge's Override
  // ============================================================
  function startGameRun(mode) {
    const game = state.selectedGame;
    const ev = state.eventPayload?.event;
    if (!game || !ev) return;

    const selectedPlayers = [];
    if (mode === 'official') {
      const p1 = ev.players.find((p) => p.id === state.pickedP1);
      if (!p1) {
        showToast('Pick Player 1 first!');
        return;
      }
      selectedPlayers.push(p1);
      if (state.officialPlayerCount === 2) {
        const p2 = ev.players.find((p) => p.id === state.pickedP2);
        if (!p2 || p2.id === p1.id) {
          showToast('Pick two different players for 2P Official Run!');
          return;
        }
        selectedPlayers.push(p2);
      }
    }

    state.running = {
      game,
      eventId: ev.id,
      mode,
      players: selectedPlayers,
      lastRunId: null,
      lastResult: null,
      tournamentMatchId: null,
    };

    document.getElementById('modal-launch').classList.add('hidden');
    loadGameIntoIframe();
  }

  function loadGameIntoIframe() {
    const run = state.running;
    if (!run) return;

    run.lastRunId = null;
    run.lastResult = null;

    const params = new URLSearchParams();
    params.set('mode', run.mode);
    if (run.mode === 'official') {
      params.set('players', String(run.players.length));
      if (run.players[0]) {
        params.set('p1', run.players[0].name);
        params.set('p1Color', run.players[0].color);
      }
      if (run.players[1]) {
        params.set('p2', run.players[1].name);
        params.set('p2Color', run.players[1].color);
      }
    }
    params.set('_t', String(Date.now()));

    const src = `/events/${encodeURIComponent(run.eventId)}/games/${encodeURIComponent(run.game.file)}?${params.toString()}`;
    const runner = document.getElementById('game-runner');
    const frame = document.getElementById('game-frame');
    const hud = document.getElementById('runner-hud');
    const hudLabel = document.getElementById('runner-hud-label');

    document.getElementById('overlay-abort').classList.add('hidden');
    document.getElementById('overlay-result').classList.add('hidden');
    document.getElementById('overlay-override').classList.add('hidden');

    if (run.mode === 'official') {
      const names = run.players.map((p) => `${p.emoji} ${p.name}`).join(' vs ');
      hudLabel.textContent = `🏆 OFFICIAL: ${names}`;
    } else {
      hudLabel.textContent = `🕹️ PRACTICE: ${run.game.title}`;
    }

    hud.classList.remove('dim');
    clearTimeout(state.hudTimer);
    state.hudTimer = setTimeout(() => hud.classList.add('dim'), 4000);

    runner.classList.remove('hidden');
    frame.src = src;
    setTimeout(() => {
      try { frame.focus(); } catch {}
    }, 120);
  }

  function openAbortOverlay() {
    const run = state.running;
    if (!run) return;
    document.getElementById('abort-game-title').textContent = run.game.title;
    const isOfficial = run.mode === 'official';
    document.getElementById('btn-abort-override').classList.toggle('hidden', !isOfficial);
    document.getElementById('abort-subtitle').textContent = isOfficial
      ? "Game crashed or didn't report a score? Use Judge's Override to record scores manually."
      : 'Practice run paused — resume or head back to the arcade.';

    document.getElementById('overlay-abort').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-resume-game'));
  }

  function resumeGame() {
    document.getElementById('overlay-abort').classList.add('hidden');
    const frame = document.getElementById('game-frame');
    try {
      if (frame && frame.contentWindow && window.Slop && window.Slop.getKeyBindings) {
        frame.contentWindow.postMessage(
          { type: 'SLOP_KEYBINDS_UPDATED', bindings: window.Slop.getKeyBindings() },
          '*'
        );
      }
      frame.focus();
    } catch {}
  }

  function exitGameRunner() {
    const frame = document.getElementById('game-frame');
    frame.src = 'about:blank';
    document.getElementById('game-runner').classList.add('hidden');
    document.getElementById('overlay-abort').classList.add('hidden');
    document.getElementById('overlay-result').classList.add('hidden');
    document.getElementById('overlay-override').classList.add('hidden');
    state.running = null;
    refreshAll(state.viewingEventId).then(() => ensureFocus());
  }

  async function handleSlopResult(msg) {
    const run = state.running;
    if (!run) return;

    const rawScores = Array.isArray(msg.scores) ? msg.scores : [];
    const summary = typeof msg.summary === 'string' ? msg.summary : '';
    const winnerIndex = typeof msg.winnerIndex === 'number' ? msg.winnerIndex : null;

    run.lastResult = { scores: rawScores, winnerIndex, summary };

    if (run.mode === 'official') {
      const entries = run.players.map((player, idx) => {
        const match =
          rawScores.find((s) => Number(s.playerIndex) === idx) || rawScores[idx];
        return {
          playerId: player.id,
          playerIndex: idx,
          score: match ? Number(match.score) || 0 : 0,
        };
      });

      const winnerPlayerId =
        winnerIndex !== null && run.players[winnerIndex]
          ? run.players[winnerIndex].id
          : null;

      try {
        const saved = await api(`/api/events/${encodeURIComponent(run.eventId)}/scores`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            gameId: run.game.id,
            entries,
            winnerPlayerId,
            summary,
            override: false,
            tournamentMatchId: run.tournamentMatchId || null,
          }),
        });
        run.lastRunId = saved.run?.id || null;
        await refreshAll(run.eventId);
      } catch (err) {
        showToast(`Failed to save score: ${err.message}`);
      }
    }

    showResultOverlay(run, rawScores, winnerIndex, summary, false);
  }

  function showResultOverlay(run, rawScores, winnerIndex, summary, wasOverride) {
    sfx.notify();
    const badge = document.getElementById('result-badge');
    if (run.mode === 'official') {
      badge.textContent = wasOverride
        ? "⚖️ JUDGE'S OVERRIDE SAVED"
        : '🏆 OFFICIAL RESULT RECORDED';
      badge.classList.remove('practice');
    } else {
      badge.textContent = '🕹️ PRACTICE COMPLETE (NOT RECORDED)';
      badge.classList.add('practice');
    }

    document.getElementById('result-game-title').textContent = run.game.title;
    document.getElementById('result-summary').textContent = summary || '';

    const container = document.getElementById('result-scores');
    container.innerHTML = '';

    if (run.mode === 'official') {
      const entries = run.players.map((p, idx) => {
        const m = rawScores.find((s) => Number(s.playerIndex) === idx) || rawScores[idx];
        return { player: p, idx, score: m ? Number(m.score) || 0 : 0 };
      });
      const maxScore = Math.max(...entries.map((e) => e.score));
      for (const item of entries) {
        const isWin =
          winnerIndex !== null
            ? item.idx === winnerIndex
            : item.score === maxScore && entries.length > 0;
        const card = document.createElement('div');
        card.className = `result-score-card${isWin ? ' winner' : ''}`;
        card.innerHTML = `
          <div class="avatar-circle" style="width:62px;height:62px;font-size:34px;border-color:${escapeAttr(item.player.color)}">${escapeHtml(item.player.emoji)}</div>
          <div style="font-size:22px;font-weight:900">${isWin ? '👑 ' : ''}${escapeHtml(item.player.name)}</div>
          <div class="result-score-num">${formatNum(item.score)}</div>
        `;
        container.appendChild(card);
      }
    } else {
      const list = rawScores.length > 0 ? rawScores : [{ playerIndex: 0, score: 0 }];
      const maxScore = Math.max(...list.map((s) => Number(s.score) || 0));
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const pIdx = typeof s.playerIndex === 'number' ? s.playerIndex : i;
        const val = Number(s.score) || 0;
        const isWin = winnerIndex !== null ? pIdx === winnerIndex : val === maxScore;
        const card = document.createElement('div');
        card.className = `result-score-card${isWin ? ' winner' : ''}`;
        card.innerHTML = `
          <div style="font-size:22px;font-weight:900">${isWin && list.length > 1 ? '👑 ' : ''}Player ${pIdx + 1}</div>
          <div class="result-score-num">${formatNum(val)}</div>
        `;
        container.appendChild(card);
      }
    }

    document.getElementById('btn-result-override').classList.toggle('hidden', run.mode !== 'official');

    // Tournament progression button on results overlay
    const nextBtn = document.getElementById('btn-result-next');
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    if (run.tournamentMatchId && t) {
      nextBtn.classList.remove('hidden');
      if (t.status === 'finished') {
        nextBtn.textContent = '🏆 CROWN THE WINNER!';
      } else {
        const nextM = t.matches[t.currentIndex];
        const who = nextM ? formatMatchPlayersText(ev, nextM.playerIds) : '';
        nextBtn.textContent = nextM ? `▶ Next: ${nextM.gameTitle} (${who})` : '🏆 CROWN THE WINNER!';
      }
    } else {
      nextBtn.classList.add('hidden');
    }

    document.getElementById('overlay-abort').classList.add('hidden');
    document.getElementById('overlay-override').classList.add('hidden');
    document.getElementById('overlay-result').classList.remove('hidden');
    ensureFocus(
      !nextBtn.classList.contains('hidden')
        ? nextBtn
        : document.getElementById('btn-result-done')
    );
  }

  function openOverrideOverlay() {
    const run = state.running;
    if (!run || run.mode !== 'official') return;

    const container = document.getElementById('override-inputs');
    container.innerHTML = '';

    run.players.forEach((p, idx) => {
      const prev =
        run.lastResult?.scores?.find((s) => Number(s.playerIndex) === idx)?.score ?? 0;
      const row = document.createElement('div');
      row.className = 'override-row';
      row.innerHTML = `
        <div class="override-player">
          <span class="avatar-circle" style="border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</span>
          <span>${escapeHtml(p.name)}</span>
        </div>
        <input class="tv-input override-score-input" type="number" step="any" data-player-idx="${idx}" value="${prev}" data-nav />
      `;
      container.appendChild(row);
    });

    document.getElementById('override-summary').value =
      run.lastResult?.summary || "Judge's manual override";
    document.getElementById('overlay-override').classList.remove('hidden');
    const firstInput = container.querySelector('.override-score-input');
    ensureFocus(firstInput || document.getElementById('btn-override-save'));
  }

  function closeOverrideOverlay() {
    document.getElementById('overlay-override').classList.add('hidden');
    ensureFocus();
  }

  async function saveJudgeOverride() {
    const run = state.running;
    if (!run || run.mode !== 'official') return;

    const inputs = Array.from(document.querySelectorAll('.override-score-input'));
    const entries = run.players.map((p, idx) => {
      const val = Number(inputs[idx]?.value) || 0;
      return { playerId: p.id, playerIndex: idx, score: val };
    });

    const summary =
      document.getElementById('override-summary').value.trim() ||
      "Judge's manual override";

    let winnerIdx = null;
    if (entries.length === 1) {
      winnerIdx = 0;
    } else if (entries.length >= 2) {
      if (entries[0].score > entries[1].score) winnerIdx = 0;
      else if (entries[1].score > entries[0].score) winnerIdx = 1;
    }

    try {
      const saved = await api(`/api/events/${encodeURIComponent(run.eventId)}/scores`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          gameId: run.game.id,
          entries,
          winnerPlayerId: winnerIdx !== null ? run.players[winnerIdx].id : null,
          summary,
          override: true,
          replaceRunId: run.lastRunId,
          tournamentMatchId: run.tournamentMatchId || null,
        }),
      });
      run.lastRunId = saved.run?.id || run.lastRunId;
      const rawScores = entries.map((e) => ({ playerIndex: e.playerIndex, score: e.score }));
      run.lastResult = { scores: rawScores, winnerIndex: winnerIdx, summary };
      await refreshAll(run.eventId);
      showResultOverlay(run, rawScores, winnerIdx, summary, true);
    } catch (err) {
      showToast(`Override failed: ${err.message}`);
    }
  }

  window.addEventListener('message', (e) => {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'SLOP_RESULT') {
      handleSlopResult(e.data);
    } else if (e.data.type === 'SLOP_ABORT') {
      if (isGameActivelyPlaying()) {
        openAbortOverlay();
      }
    } else if (e.data.type === 'SLOP_KEYBINDS_UPDATED') {
      const frame = document.getElementById('game-frame');
      if (frame && frame.contentWindow && e.source !== frame.contentWindow) {
        try { frame.contentWindow.postMessage(e.data, '*'); } catch {}
      }
    }
  });

  const POWER_TIER_UI = [
    { icon: '🕹️', label: '8-Bit Retro Mode', desc: 'NES / C64 / Master System — Crisp low-res pixel canvas & chiptune SFX' },
    { icon: '🖥️', label: 'Classic Computer / Handheld', desc: 'Amiga / DOS / Pi Zero / Old Tablet — Ultra-lightweight 2D Canvas' },
    { icon: '🍓', label: 'Raspberry Pi 500 / Everyday Laptop', desc: 'Pi 500 / Chromebook / Mini PC — 1080p 2D Canvas or lightweight retro 3D' },
    { icon: '🎮', label: 'Modern Laptop / Console', desc: 'Modern Laptop / MacBook / Switch-class — Rich 1080p 2D or low-poly WebGL 3D' },
    { icon: '⚡', label: 'Gaming Laptop / Desktop', desc: 'Mid-Range Gaming PC / Steam Deck+ — Full WebGL 3D, lighting & GLSL shaders' },
    { icon: '🚀', label: 'High-End Gaming Rig', desc: 'High-End Desktop GPU — Uncapped procedural WebGL 3D, shaders & post-processing' },
  ];

  // ============================================================
  // Multi-Event Manager & Archive Modal
  // ============================================================
  function syncPowerSliderUI() {
    const slider = document.getElementById('input-power-slider');
    if (!slider) return;
    const tier = Math.max(0, Math.min(5, Number(slider.value) || 0));
    const info = POWER_TIER_UI[tier];
    document.getElementById('power-tier-readout').textContent = `${info.icon} ${info.label}`;
    document.getElementById('power-tier-desc').textContent = info.desc;
    document.querySelectorAll('#power-ticks .power-tick').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.getAttribute('data-tier')) === tier);
    });
  }

  function openEventsModal() {
    document.getElementById('input-new-event').value = '';
    document.getElementById('input-power-slider').value = '2';
    document.getElementById('input-machine-note').value = '';
    document.getElementById('input-event-style').value = 'freeform';
    document.getElementById('input-event-theme').value = '';
    syncPowerSliderUI();
    document.getElementById('modal-events').classList.remove('hidden');
    renderEventsModal();
    ensureFocus(document.getElementById('input-new-event'));
  }

  function closeEventsModal() {
    document.getElementById('modal-events').classList.add('hidden');
    ensureFocus();
  }

  function renderEventsModal() {
    const list = document.getElementById('events-list');
    list.innerHTML = '';

    for (const ev of state.events) {
      const item = document.createElement('div');
      item.className = `event-item${ev.id === state.viewingEventId ? ' is-active' : ''}`;
      const badges = [];
      if (ev.isActive) badges.push('<span class="pill-count" style="font-size:12px">ACTIVE</span>');
      if (ev.status === 'archived') badges.push('<span class="status-badge" style="font-size:12px">ARCHIVED</span>');

      const tierIdx = Math.max(0, Math.min(5, Number(ev.settings?.powerTier ?? 2)));
      const tierInfo = POWER_TIER_UI[tierIdx];
      const specParts = [`${tierInfo.icon} ${tierInfo.label}`];
      if (ev.settings?.themeNote) specParts.push(`🎨 ${ev.settings.themeNote}`);
      else if (ev.settings?.stylePreset && ev.settings.stylePreset !== 'freeform') {
        specParts.push(`✨ ${ev.settings.stylePreset}`);
      }

      item.innerHTML = `
        <div>
          <div class="event-item-title">${escapeHtml(ev.name)} ${badges.join(' ')}</div>
          <div class="event-item-meta">${ev.gameCount} games · ${ev.playerCount} players · ${ev.runCount} official runs · ${escapeHtml(specParts.join(' · '))}</div>
        </div>
        <div class="event-item-actions"></div>
      `;

      const actions = item.querySelector('.event-item-actions');

      const btnOpen = document.createElement('button');
      btnOpen.className = 'arcade-btn btn-sm btn-cyan';
      btnOpen.setAttribute('data-nav', '');
      btnOpen.textContent = ev.status === 'archived' ? '👁️ Browse' : '▶ Switch';
      btnOpen.addEventListener('click', async () => {
        if (ev.status !== 'archived') {
          await api(`/api/events/${encodeURIComponent(ev.id)}/activate`, { method: 'POST' });
        }
        await refreshAll(ev.id);
        showToast(`Viewing "${ev.name}"`);
        closeEventsModal();
      });
      actions.appendChild(btnOpen);

      const btnClone = document.createElement('button');
      btnClone.className = 'arcade-btn btn-sm btn-gold';
      btnClone.setAttribute('data-nav', '');
      btnClone.textContent = '🔁 Replay Event';
      btnClone.title = 'Clone all games into a fresh tournament with a clean leaderboard';
      btnClone.addEventListener('click', async () => {
        try {
          const res = await api(`/api/events/${encodeURIComponent(ev.id)}/clone`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ keepPlayers: true, activate: true }),
          });
          sfx.notify();
          showToast(`Cloned "${res.event.name}" with a clean leaderboard!`);
          await refreshAll(res.event.id);
          closeEventsModal();
        } catch (err) {
          showToast(`Clone failed: ${err.message}`);
        }
      });
      actions.appendChild(btnClone);

      const btnStatus = document.createElement('button');
      btnStatus.className = 'arcade-btn btn-sm btn-secondary';
      btnStatus.setAttribute('data-nav', '');
      btnStatus.textContent = ev.status === 'archived' ? '🔓 Reopen' : '📦 Archive';
      btnStatus.addEventListener('click', async () => {
        const nextStatus = ev.status === 'archived' ? 'active' : 'archived';
        await api(`/api/events/${encodeURIComponent(ev.id)}/status`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });
        await refreshAll(state.viewingEventId);
        renderEventsModal();
      });
      actions.appendChild(btnStatus);

      list.appendChild(item);
    }
  }

  async function createEventFromModal() {
    const input = document.getElementById('input-new-event');
    const name = input.value.trim();
    if (!name) {
      showToast('Enter an event name (e.g. Christmas 2026)');
      ensureFocus(input);
      return;
    }
    const powerTier = Number(document.getElementById('input-power-slider').value);
    const machineNote = document.getElementById('input-machine-note').value.trim();
    const stylePreset = document.getElementById('input-event-style').value;
    const themeNote = document.getElementById('input-event-theme').value.trim();

    try {
      const res = await api('/api/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          activate: true,
          powerTier,
          machineNote,
          stylePreset,
          themeNote,
        }),
      });
      sfx.notify();
      showToast(`Created "${res.event.name}"!`);
      await refreshAll(res.event.id);
      closeEventsModal();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  // ============================================================
  // Animated Victory Podium + Confetti + 8-Bit Fanfare
  // ============================================================
  function openVictoryScreen() {
    const payload = state.eventPayload;
    if (!payload || !payload.event) return;

    const ev = payload.event;
    const lb = payload.leaderboard || [];
    document.getElementById('victory-event-title').textContent = ev.name.toUpperCase();

    const archiveBtn = document.getElementById('btn-victory-archive');
    archiveBtn.classList.toggle('hidden', ev.status === 'archived');

    // Build Podium (visual order: 2nd, 1st, 3rd)
    const stage = document.getElementById('podium-stage');
    stage.innerHTML = '';

    const top3 = [
      { place: 2, entry: lb[1] || null },
      { place: 1, entry: lb[0] || null },
      { place: 3, entry: lb[2] || null },
    ];

    const colByPlace = {};
    for (const slot of top3) {
      if (!slot.entry) continue;
      const col = document.createElement('div');
      col.className = `podium-col place-${slot.place}`;
      col.innerHTML = `
        <div class="podium-player">
          ${slot.place === 1 ? '<div class="podium-crown">👑</div>' : ''}
          <div class="avatar-circle podium-avatar" style="border-color:${escapeAttr(slot.entry.color)}">${escapeHtml(slot.entry.emoji)}</div>
          <div class="podium-name">${escapeHtml(slot.entry.name)}</div>
          <div class="podium-pts" data-target-pts="${slot.entry.totalPoints}">0 PTS</div>
        </div>
        <div class="podium-pillar">#${slot.place}</div>
      `;
      stage.appendChild(col);
      colByPlace[slot.place] = col;
    }

    if (lb.length === 0) {
      stage.innerHTML = `<div class="empty-state" style="max-width:600px">No players registered in this event yet!</div>`;
    }

    // Bonus Callouts
    const bonusEl = document.getElementById('bonus-callouts');
    bonusEl.innerHTML = '';
    const bonuses = payload.bonusAwards || [];
    for (const b of bonuses.slice(0, 4)) {
      const card = document.createElement('div');
      card.className = 'bonus-card';
      card.innerHTML = `
        <div class="bonus-title">${escapeHtml(b.icon)} ${escapeHtml(b.title)}</div>
        <div class="bonus-winner">${escapeHtml(b.winners.join(', '))}</div>
        <div class="bonus-stat">${escapeHtml(b.stat)}</div>
      `;
      bonusEl.appendChild(card);
    }

    document.getElementById('victory-screen').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-victory-close'));

    // Staggered dramatic reveal: 3rd -> 2nd -> 1st
    clearVictoryTimers();
    const revealOrder = [
      { place: 3, delay: 250 },
      { place: 2, delay: 750 },
      { place: 1, delay: 1300 },
    ];
    for (const step of revealOrder) {
      const col = colByPlace[step.place];
      if (!col) continue;
      const t = setTimeout(() => {
        col.classList.add('revealed');
        animatePoints(col.querySelector('.podium-pts'));
        if (step.place === 1) {
          sfx.fanfare();
          burstConfetti();
        } else {
          playTone(step.place === 3 ? 392 : 494, 0.14, 'square', 0.08);
        }
      }, step.delay);
      state.victoryTimers.push(t);
    }

    // If only 1 player, reveal immediately with fanfare
    if (lb.length === 1 && colByPlace[1]) {
      clearVictoryTimers();
      state.victoryTimers.push(
        setTimeout(() => {
          colByPlace[1].classList.add('revealed');
          animatePoints(colByPlace[1].querySelector('.podium-pts'));
          sfx.fanfare();
          burstConfetti();
        }, 250)
      );
    }

    startConfettiLoop();
  }

  function animatePoints(el) {
    if (!el) return;
    const target = Number(el.getAttribute('data-target-pts')) || 0;
    const start = performance.now();
    const dur = 750;
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const val = Math.round(target * (1 - Math.pow(1 - p, 3)));
      el.textContent = `${val} PTS`;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function clearVictoryTimers() {
    for (const t of state.victoryTimers) clearTimeout(t);
    state.victoryTimers = [];
  }

  function closeVictoryScreen() {
    clearVictoryTimers();
    stopConfettiLoop();
    document.getElementById('victory-screen').classList.add('hidden');
    ensureFocus();
  }

  // Lightweight 60 FPS Canvas Confetti
  let confettiPieces = [];
  function burstConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    const w = canvas.width || window.innerWidth;
    const h = canvas.height || window.innerHeight;
    const colors = ['#ffd60a', '#00f5d4', '#ff2e93', '#8b5cf6', '#38bdf8', '#4ade80', '#ffffff'];
    for (let i = 0; i < 160; i++) {
      const fromSide = i % 3;
      const x = fromSide === 0 ? w * 0.15 : fromSide === 1 ? w * 0.85 : w * 0.5;
      const y = fromSide === 2 ? h * 0.25 : h * 0.72;
      const angle =
        fromSide === 0
          ? -Math.PI * 0.35 + (Math.random() - 0.5) * 0.7
          : fromSide === 1
          ? -Math.PI * 0.65 + (Math.random() - 0.5) * 0.7
          : Math.random() * Math.PI * 2;
      const speed = 5 + Math.random() * 13;
      confettiPieces.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3,
        size: 7 + Math.random() * 9,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        life: 1,
      });
    }
  }

  function startConfettiLoop() {
    stopConfettiLoop();
    const canvas = document.getElementById('confetti-canvas');
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    confettiPieces = [];
    burstConfetti();

    const ctx = canvas.getContext('2d');
    let frame = 0;
    function loop() {
      frame++;
      if (frame % 180 === 0 && confettiPieces.length < 240) {
        burstConfetti();
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = confettiPieces.length - 1; i >= 0; i--) {
        const p = confettiPieces[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22;
        p.vx *= 0.992;
        p.rot += p.vrot;
        if (p.y > canvas.height + 40) {
          confettiPieces.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
        ctx.restore();
      }
      state.confettiRaf = requestAnimationFrame(loop);
    }
    state.confettiRaf = requestAnimationFrame(loop);
  }

  function stopConfettiLoop() {
    if (state.confettiRaf) {
      cancelAnimationFrame(state.confettiRaf);
      state.confettiRaf = null;
    }
    confettiPieces = [];
  }

  // ============================================================
  // SSE Real-Time Sync + Lightweight Fallback Polling
  // ============================================================
  function connectSSE() {
    const ssePill = document.getElementById('sse-status');
    try {
      const es = new EventSource('/api/stream');
      es.onopen = () => {
        ssePill.textContent = '● LIVE SYNC';
        ssePill.classList.add('live');
      };
      es.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'refresh') {
            if (msg.reason === 'game-uploaded') {
              sfx.notify();
              showToast('🎮 New game uploaded! Added to the cabinet.');
            } else if (msg.reason === 'player-added') {
              showToast('👤 New player joined the roster!');
            }
            const nextId =
              msg.reason === 'event-activated' ||
              msg.reason === 'event-created' ||
              msg.reason === 'event-cloned'
                ? msg.eventId
                : state.viewingEventId;
            refreshAll(nextId);
          }
        } catch {}
      };
      es.onerror = () => {
        ssePill.textContent = '○ RECONNECTING';
        ssePill.classList.remove('live');
      };
    } catch {
      ssePill.textContent = '● POLLING';
    }

    // Lightweight 15s fallback poll
    setInterval(() => {
      if (!isGameActivelyPlaying()) {
        refreshAll(state.viewingEventId).catch(() => {});
      }
    }, 15000);
  }

  // ============================================================
  // Utilities
  // ============================================================
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, '&#39;');
  }

  function formatNum(n) {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1);
  }

  // ============================================================
  // Wire UI Events & Boot
  // ============================================================
  function openKeyConfigOverlay() {
    if (window.Slop && typeof window.Slop.openKeyConfig === 'function') {
      window.Slop.openKeyConfig();
    }
  }

  function bindUI() {
    document.getElementById('btn-start-tournament').addEventListener('click', openTournamentModal);
    document.getElementById('btn-events').addEventListener('click', openEventsModal);
    document.getElementById('btn-add-player').addEventListener('click', () => openPlayerModal(false));
    document.getElementById('btn-finish-event').addEventListener('click', openVictoryScreen);
    document.getElementById('btn-key-config').addEventListener('click', openKeyConfigOverlay);

    // Tournament Banner & Modal
    document.getElementById('btn-tb-play').addEventListener('click', launchNextTournamentMatch);
    document.getElementById('btn-tb-skip').addEventListener('click', skipTournamentMatch);
    document.getElementById('btn-tb-stop').addEventListener('click', stopTournament);
    document.getElementById('btn-tourney-shuffle').addEventListener('click', () => {
      state.tourneyShuffle = !state.tourneyShuffle;
      if (state.eventPayload?.event) renderTournamentPreview(state.eventPayload.event);
    });
    document.getElementById('btn-tourney-go').addEventListener('click', confirmStartTournament);

    // Admin Edit/Delete Game
    document.getElementById('btn-launch-edit').addEventListener('click', openEditGameModal);
    document.getElementById('btn-launch-delete').addEventListener('click', handleDeleteSelectedGame);
    document.querySelectorAll('[data-edit-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        state.editMode = b.getAttribute('data-edit-mode');
        syncEditModeButtons();
      });
    });
    document.getElementById('btn-edit-game-save').addEventListener('click', saveEditGame);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', handleBack);
    });

    // Add Player Modal
    document.getElementById('btn-randomize-avatar').addEventListener('click', randomizeAvatar);
    document.getElementById('btn-save-player').addEventListener('click', submitNewPlayer);

    // Launch Modal
    document.getElementById('btn-launch-practice').addEventListener('click', () => startGameRun('practice'));
    document.getElementById('btn-launch-official').addEventListener('click', () => startGameRun('official'));
    document.getElementById('btn-launch-add-player').addEventListener('click', () => openPlayerModal(true));
    document.getElementById('btn-count-1p').addEventListener('click', () => {
      state.officialPlayerCount = 1;
      renderLaunchModal();
      ensureFocus(document.getElementById('btn-count-1p'));
    });
    document.getElementById('btn-count-2p').addEventListener('click', () => {
      state.officialPlayerCount = 2;
      renderLaunchModal();
      ensureFocus(document.getElementById('btn-count-2p'));
    });

    // Events Modal
    document.getElementById('btn-create-event').addEventListener('click', createEventFromModal);
    document.getElementById('input-power-slider').addEventListener('input', syncPowerSliderUI);
    document.querySelectorAll('#power-ticks .power-tick').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('input-power-slider').value = btn.getAttribute('data-tier');
        syncPowerSliderUI();
      });
    });

    // Game Runner Overlays
    document.getElementById('btn-resume-game').addEventListener('click', resumeGame);
    document.getElementById('btn-abort-keys').addEventListener('click', openKeyConfigOverlay);
    document.getElementById('btn-abort-override').addEventListener('click', openOverrideOverlay);
    document.getElementById('btn-abort-exit').addEventListener('click', exitGameRunner);

    document.getElementById('btn-result-next').addEventListener('click', () => {
      const ev = state.eventPayload?.event;
      if (ev?.tournament?.status === 'finished') {
        exitGameRunner();
        openVictoryScreen();
      } else {
        launchNextTournamentMatch();
      }
    });
    document.getElementById('btn-result-again').addEventListener('click', loadGameIntoIframe);
    document.getElementById('btn-result-override').addEventListener('click', openOverrideOverlay);
    document.getElementById('btn-result-done').addEventListener('click', exitGameRunner);

    document.getElementById('btn-override-save').addEventListener('click', saveJudgeOverride);
    document.getElementById('btn-override-cancel').addEventListener('click', closeOverrideOverlay);

    // Victory Podium
    document.getElementById('btn-replay-fanfare').addEventListener('click', () => {
      sfx.fanfare();
      burstConfetti();
    });
    document.getElementById('btn-victory-archive').addEventListener('click', async () => {
      if (!state.viewingEventId) return;
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'archived' }),
      });
      showToast('Event marked as Archived!');
      document.getElementById('btn-victory-archive').classList.add('hidden');
      await refreshAll(state.viewingEventId);
    });
    document.getElementById('btn-victory-close').addEventListener('click', closeVictoryScreen);
  }

  buildAvatarPickers();
  bindUI();
  refreshAll().then(() => {
    connectSSE();
    pollGamepads();
  });
})();
