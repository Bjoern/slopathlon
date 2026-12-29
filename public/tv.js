// VIBEATHLON — TV Launcher, Olympics Guided Stage, Controller Nav, Game Runner & Victory Podium
(function () {
  'use strict';

  const STANDALONE = window.__VIBE_STANDALONE__ || window.__SLOP_STANDALONE__ || null;

  const AVATAR_CATEGORIES = [
    {
      id: 'all',
      label: '✨ All',
      emojis: [],
    },
    {
      id: 'animals',
      label: '🐾 Animals',
      emojis: ['🦝', '🦖', '🦊', '🐙', '🦄', '🐸', '🦉', '🐉', '🦈', '🐧', '🐝', '🦁', '🐼', '🐺', '🐱', '🐶'],
    },
    {
      id: 'heroes',
      label: '🦸 Heroes',
      emojis: ['👾', '🧙', '🤖', '👻', '👽', '🤠', '🥷', '🧑‍🚀', '🧛', '🧟', '🧜', '🦸', '🦹', '🧚', '👑', '🎭'],
    },
    {
      id: 'arcade',
      label: '🎮 Arcade',
      emojis: ['🎮', '🕹️', '🏆', '🥇', '⚽', '🏀', '🏒', '⛷️', '🛷', '⛸️', '🎯', '🎳', '🥊', '🏎️'],
    },
    {
      id: 'festive',
      label: '🎄 Festive',
      emojis: ['🎅', '🤶', '⛄', '🎄', '🦌', '❄️', '🎁', '⭐', '🕯️', '🧣', '🔔', '🎉'],
    },
    {
      id: 'food',
      label: '🍕 Food',
      emojis: ['🍕', '🌮', '🍔', '🍩', '🍪', '🧁', '🍉', '🥑', '🌶️', '🥨', '🍿', '🍦', '🍄', '☕'],
    },
    {
      id: 'vibes',
      label: '⚡ Vibes',
      emojis: ['⚡', '🔥', '💥', '🌈', '💎', '🚀', '🛸', '🎸', '🪩', '🧲', '💣', '🏴‍☠️'],
    },
  ];

  const ALL_AVATAR_EMOJIS = AVATAR_CATEGORIES
    .filter((c) => c.id !== 'all')
    .flatMap((c) => c.emojis);
  AVATAR_CATEGORIES[0].emojis = ALL_AVATAR_EMOJIS;

  const RING_COLORS = [
    '#00f5d4', '#ff4d6d', '#ffd60a', '#9b5de5', '#00bbf9', '#ff9f1c',
    '#2ec4b6', '#f15bb5', '#8ac926', '#ff595e', '#38bdf8', '#fb7185',
  ];

  // ============================================================
  // State
  // ============================================================
  const state = {
    info: null,
    events: [],
    activeEventId: null,
    viewingEventId: null,
    eventPayload: null,

    // Add / Edit Player picker
    pickedEmoji: ALL_AVATAR_EMOJIS[0],
    pickedColor: RING_COLORS[0],
    avatarCategory: 'all',
    editingPlayer: null,
    deleteArmedPlayerId: null,
    returnToLaunchAfterPlayer: false,
    returnToManageAfterPlayer: false,

    // Launch Modal
    selectedGame: null,
    officialPlayerCount: 1,
    pickedPlayers: [],
    deleteArmedGameId: null,

    // Admin Edit Game Modal
    editingGame: null,
    editMinP: 1,
    editMaxP: 2,

    // Events Create / Edit Form
    editingEventId: null,

    // Guided Tournament Setup Modal
    tourneyShuffle: false,
    tourneyGameIds: new Set(),
    tourneyPlayerIds: new Set(),

    // Selective Export Modal
    exportEvent: null,
    exportGameIds: new Set(),
    exportPlayerIds: new Set(),
    exportIncludeScores: true,

    // Fullscreen Guided Tournament Stage
    olympics: {
      active: false,
      matchId: null,
      playerCount: 1,
      ready: [false],
      launching: false,
      launchTimer: null,
      prevPadA: [],
      prevPadB: [],
    },

    // Host Meta Menu
    hostMenuOrigin: null, // 'ready' | 'result' | 'abort' | 'banner'
    hostCancelArmed: false,

    // Result auto-advance timer (Olympics mode)
    resultAutoTimer: null,
    resultAutoRemainingMs: 0,
    resultAutoTotalMs: 6000,

    // Active Game Runner
    running: null, // { game, eventId, mode, players, lastRunId, lastResult, tournamentMatchId }
    hudTimer: null,

    // Post-Match 1-5 Star Voting
    vote: {
      active: false,
      skipped: false,
      gameId: null,
      eventId: null,
      players: [], // [{ id, name, emoji, color, stars, locked, hadPrev, saving }]
      prevPadLeft: [],
      prevPadRight: [],
      prevPadA: [],
      prevPadB: [],
      prevPadX: [],
      nextRepeatAt: [],
    },

    // Victory confetti animation & two-part podium state
    confettiRaf: null,
    victoryTimers: [],
    victoryTab: 'players',
    victoryGamesRevealed: false,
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
    readyP1: () => {
      playTone(440, 0.07, 'square', 0.07, 0);
      playTone(659.25, 0.11, 'square', 0.07, 0.06);
    },
    readyP2: () => {
      playTone(523.25, 0.07, 'square', 0.07, 0);
      playTone(783.99, 0.11, 'square', 0.07, 0.06);
    },
    starTick: (stars) => {
      const notes = [329.63, 392.0, 493.88, 587.33, 739.99];
      const f = notes[Math.max(0, Math.min(4, (Number(stars) || 3) - 1))];
      playTone(f, 0.06, 'triangle', 0.07);
    },
    voteLock: () => {
      playTone(587.33, 0.06, 'square', 0.07, 0);
      playTone(880.0, 0.12, 'square', 0.08, 0.06);
    },
    launchGo: () => {
      playTone(523.25, 0.08, 'square', 0.08, 0);
      playTone(659.25, 0.08, 'square', 0.08, 0.09);
      playTone(1046.5, 0.22, 'square', 0.09, 0.18);
    },
    fanfare: () => {
      const lead = [
        [523.25, 0.12, 0.00],
        [659.25, 0.12, 0.13],
        [783.99, 0.12, 0.26],
        [1046.5, 0.28, 0.39],
        [783.99, 0.12, 0.70],
        [1046.5, 0.55, 0.84],
      ];
      const bass = [
        [130.81, 0.36, 0.00],
        [196.00, 0.30, 0.39],
        [196.00, 0.12, 0.70],
        [261.63, 0.55, 0.84],
      ];
      const harmony = [
        [329.63, 0.28, 0.39],
        [659.25, 0.55, 0.84],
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
      'modal-host-menu',
      'modal-export',
      'overlay-override',
      'overlay-result',
      'overlay-abort',
      'victory-screen',
      'olympics-stage',
      'modal-edit-game',
      'modal-tournament',
      'modal-player',
      'modal-manage-players',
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
    const blockers = ['overlay-abort', 'overlay-result', 'overlay-override', 'modal-host-menu'];
    return blockers.every((id) =>
      document.getElementById(id).classList.contains('hidden')
    );
  }

  function isOlympicsReadyActive() {
    const stage = document.getElementById('olympics-stage');
    if (!stage || stage.classList.contains('hidden')) return false;
    const blockers = ['game-runner', 'modal-host-menu', 'victory-screen'];
    return blockers.every((id) => document.getElementById(id).classList.contains('hidden'));
  }

  function isResultVotingActive() {
    const resEl = document.getElementById('overlay-result');
    if (!resEl || resEl.classList.contains('hidden')) return false;
    const blockers = ['modal-host-menu', 'overlay-override'];
    if (!blockers.every((id) => document.getElementById(id).classList.contains('hidden'))) {
      return false;
    }
    return (
      state.vote.active &&
      !state.vote.skipped &&
      state.vote.players.some((p) => !p.locked)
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
    if (container && container.id === 'olympics-stage') {
      currentFocus = null;
      return;
    }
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
    if (container && container.id === 'olympics-stage') return;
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

      const score = primary + secondary * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best) setFocus(best);
  }

  function activateFocus() {
    const container = getActiveContainer();
    if (container && container.id === 'olympics-stage') return;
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

  function handleBack(fromEscapeKey = false) {
    sfx.back();
    if (!document.getElementById('modal-host-menu').classList.contains('hidden')) {
      closeHostMenu();
      return;
    }
    if (!document.getElementById('modal-export').classList.contains('hidden')) {
      closeExportModal();
      return;
    }
    if (!document.getElementById('overlay-override').classList.contains('hidden')) {
      closeOverrideOverlay();
      return;
    }
    if (!document.getElementById('overlay-result').classList.contains('hidden')) {
      if (state.running && state.running.tournamentMatchId) {
        if (fromEscapeKey) {
          openHostMenu('result');
        }
        return;
      }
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
    if (isOlympicsReadyActive()) {
      if (fromEscapeKey) {
        openHostMenu('ready');
      }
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
    if (!document.getElementById('modal-manage-players').classList.contains('hidden')) {
      closeManagePlayersModal();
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
    if (document.getElementById('vibe-keyconfig-overlay') || document.getElementById('slop-keyconfig-overlay')) return;
    if (isGameActivelyPlaying()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        openAbortOverlay();
      }
      return;
    }

    // Dedicated keyboard handling for the Fullscreen Olympics Ready Check
    if (isOlympicsReadyActive()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        openHostMenu('ready');
        return;
      }
      if (state.olympics.launching) return;
      const kb = window.Vibe && window.Vibe.getKeyBindings ? window.Vibe.getKeyBindings() : null;
      const p1A = kb?.p1?.a || 'Space';
      const p2A = kb?.p2?.a || 'Enter';

      if (e.code === 'Space' || e.code === p1A) {
        e.preventDefault();
        if (!state.olympics.ready[0]) {
          setOlympicsReady(0, true);
        } else {
          const nextIdx = state.olympics.ready.findIndex((r, i) => i < state.olympics.playerCount && !r);
          if (nextIdx >= 0) setOlympicsReady(nextIdx, true);
        }
        return;
      }
      if (e.code === 'Enter' || e.code === p2A) {
        e.preventDefault();
        if (state.olympics.playerCount === 1) {
          setOlympicsReady(0, true);
        } else if (!state.olympics.ready[1]) {
          setOlympicsReady(1, true);
        } else {
          const nextIdx = state.olympics.ready.findIndex((r, i) => i < state.olympics.playerCount && !r);
          if (nextIdx >= 0) setOlympicsReady(nextIdx, true);
        }
        return;
      }
      if (e.code === 'KeyU' && state.olympics.playerCount >= 3) {
        e.preventDefault();
        setOlympicsReady(2, true);
        return;
      }
      if (e.code === 'Numpad0' && state.olympics.playerCount >= 4) {
        e.preventDefault();
        setOlympicsReady(3, true);
        return;
      }
      if (e.code === 'Backspace') {
        e.preventDefault();
        for (let i = state.olympics.playerCount - 1; i >= 0; i--) {
          if (state.olympics.ready[i]) {
            setOlympicsReady(i, false);
            break;
          }
        }
        return;
      }
      return;
    }

    // Dedicated keyboard handling for Post-Match 1-5 Star Voting
    if (isResultVotingActive()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        handleBack(true);
        return;
      }
      const unlockedIndices = [];
      state.vote.players.forEach((p, idx) => {
        if (!p.locked) unlockedIndices.push(idx);
      });
      if (unlockedIndices.length === 0) return;

      const firstUnlocked = unlockedIndices[0];
      const kb = window.Vibe && window.Vibe.getKeyBindings ? window.Vibe.getKeyBindings() : null;
      const p1A = kb?.p1?.a || 'Space';
      const p2A = kb?.p2?.a || 'Enter';

      if (e.code === 'KeyS' || e.code === 'Tab') {
        e.preventDefault();
        skipResultVoting();
        return;
      }

      const digitMatch = e.code.match(/^(?:Digit|Numpad)([1-5])$/);
      if (digitMatch) {
        e.preventDefault();
        setPlayerVoteStars(firstUnlocked, Number(digitMatch[1]), false);
        return;
      }

      if (e.code === 'Backspace') {
        e.preventDefault();
        for (let i = state.vote.players.length - 1; i >= 0; i--) {
          if (state.vote.players[i].locked) {
            togglePlayerVoteLock(i, false);
            break;
          }
        }
        return;
      }

      const multiUnlocked = state.vote.players.length >= 2 && !state.vote.players[0].locked && !state.vote.players[1].locked;

      // P1 Left / Right / Lock (A / D / Space)
      if (e.code === 'KeyA') {
        e.preventDefault();
        const idx = !state.vote.players[0].locked ? 0 : firstUnlocked;
        adjustPlayerVoteStars(idx, -1);
        return;
      }
      if (e.code === 'KeyD') {
        e.preventDefault();
        const idx = !state.vote.players[0].locked ? 0 : firstUnlocked;
        adjustPlayerVoteStars(idx, 1);
        return;
      }
      if (e.code === 'Space' || e.code === p1A) {
        e.preventDefault();
        const idx = !state.vote.players[0].locked ? 0 : firstUnlocked;
        togglePlayerVoteLock(idx, true);
        return;
      }

      // P2 (or active unlocked player) Left / Right / Lock (Arrows / Enter)
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        const idx = multiUnlocked ? 1 : firstUnlocked;
        adjustPlayerVoteStars(idx, -1);
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        const idx = multiUnlocked ? 1 : firstUnlocked;
        adjustPlayerVoteStars(idx, 1);
        return;
      }
      if (e.code === 'Enter' || e.code === p2A) {
        e.preventDefault();
        const idx = multiUnlocked ? 1 : firstUnlocked;
        togglePlayerVoteLock(idx, true);
        return;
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
      handleBack(true);
      return;
    }

    if (isSelect) return;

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
        const labels = connected.slice(0, 8).map((_, idx) => `P${idx + 1}`).join(' + ');
        statusEl.textContent = `🎮 ${labels} Controller Ready`;
        statusEl.classList.add('connected');
      } else {
        statusEl.textContent = '🎮 No Controller (Keyboard Ready)';
        statusEl.classList.remove('connected');
      }

      // Check Select+Start combo (in-game, on Olympics Ready screen, or on Olympics Results)
      const combo = connected.some((p) => btnDown(p, 8) && btnDown(p, 9));
      const inOlympicsResult =
        !document.getElementById('overlay-result').classList.contains('hidden') &&
        document.getElementById('modal-host-menu').classList.contains('hidden') &&
        Boolean(state.running && state.running.tournamentMatchId);

      if (isGameActivelyPlaying() || isOlympicsReadyActive() || inOlympicsResult) {
        if (combo) {
          padNav.abortHold++;
          if (padNav.abortHold >= 12 && !padNav.abortTriggered) {
            padNav.abortTriggered = true;
            if (isGameActivelyPlaying()) {
              openAbortOverlay();
            } else if (isOlympicsReadyActive()) {
              openHostMenu('ready');
            } else if (inOlympicsResult) {
              openHostMenu('result');
            }
          }
        } else {
          padNav.abortHold = 0;
          padNav.abortTriggered = false;
        }
      } else {
        padNav.abortHold = 0;
        padNav.abortTriggered = false;
      }

      if (isGameActivelyPlaying()) {
        // Forward gamepad snapshots (up to 8 controllers) to embedded games
        if (connected.length > 0) {
          const frame = document.getElementById('game-frame');
          if (frame && frame.contentWindow) {
            const snap = connected.slice(0, 8).map((p) => ({
              connected: true,
              axes: p.axes ? Array.from(p.axes).slice(0, 4) : [0, 0],
              buttons: p.buttons
                ? Array.from(p.buttons).slice(0, 16).map((b) =>
                    typeof b === 'object' ? Boolean(b.pressed || b.value > 0.5) : Boolean(b)
                  )
                : [],
            }));
            try {
              frame.contentWindow.postMessage({ type: 'VIBE_GAMEPAD_STATE', pads: snap }, '*');
            } catch {}
          }
        }
      } else if (isOlympicsReadyActive() && !document.getElementById('vibe-keyconfig-overlay') && !document.getElementById('slop-keyconfig-overlay')) {
        // Dedicated per-controller Ready Check handling (1..8 controllers)
        if (!state.olympics.launching && connected.length > 0) {
          const nextPrevA = [];
          const nextPrevB = [];
          for (let i = 0; i < connected.length && i < 8; i++) {
            const a = btnDown(connected[i], 0);
            const b = btnDown(connected[i], 1);
            nextPrevA[i] = a;
            nextPrevB[i] = b;

            if (a && !state.olympics.prevPadA[i]) {
              if (i < state.olympics.playerCount && !state.olympics.ready[i]) {
                setOlympicsReady(i, true);
              } else if (connected.length < state.olympics.playerCount) {
                const nextUnready = state.olympics.ready.findIndex(
                  (r, idx) => idx < state.olympics.playerCount && !r
                );
                if (nextUnready >= 0) setOlympicsReady(nextUnready, true);
              }
            }
            if (b && !state.olympics.prevPadB[i]) {
              if (i < state.olympics.playerCount && state.olympics.ready[i]) {
                setOlympicsReady(i, false);
              } else if (connected.length < state.olympics.playerCount) {
                for (let k = state.olympics.playerCount - 1; k >= 0; k--) {
                  if (state.olympics.ready[k]) {
                    setOlympicsReady(k, false);
                    break;
                  }
                }
              }
            }
          }
          state.olympics.prevPadA = nextPrevA;
          state.olympics.prevPadB = nextPrevB;
        } else {
          state.olympics.prevPadA = [];
          state.olympics.prevPadB = [];
        }
      } else if (isResultVotingActive() && !document.getElementById('vibe-keyconfig-overlay') && !document.getElementById('slop-keyconfig-overlay')) {
        // Simultaneous per-controller 1-5 star voting (supports 1..8 controllers, with single-controller fallback)
        if (connected.length > 0) {
          const now = performance.now();
          const voteCount = state.vote.players.length;
          const nextLeft = [];
          const nextRight = [];
          const nextA = [];
          const nextB = [];
          const nextX = [];

          for (let i = 0; i < connected.length && i < 8; i++) {
            const p = connected[i];
            const ax = p.axes[0] || 0;
            const left = btnDown(p, 14) || ax < -0.5;
            const right = btnDown(p, 15) || ax > 0.5;
            const a = btnDown(p, 0);
            const b = btnDown(p, 1);
            const x = btnDown(p, 2);

            nextLeft[i] = left;
            nextRight[i] = right;
            nextA[i] = a;
            nextB[i] = b;
            nextX[i] = x;

            // Map controller i to its player slot, or fallback to first unlocked player when fewer controllers are connected
            let targetSlot = i < voteCount ? i : -1;
            if (targetSlot < 0 || (connected.length < voteCount && state.vote.players[targetSlot]?.locked)) {
              targetSlot = state.vote.players.findIndex((vp) => !vp.locked);
            }

            if (x && !state.vote.prevPadX[i]) {
              skipResultVoting();
              break;
            }

            if (b && !state.vote.prevPadB[i]) {
              if (i < voteCount && state.vote.players[i]?.locked) {
                togglePlayerVoteLock(i, false);
              } else if (connected.length < voteCount) {
                for (let k = voteCount - 1; k >= 0; k--) {
                  if (state.vote.players[k]?.locked) {
                    togglePlayerVoteLock(k, false);
                    break;
                  }
                }
              }
            }

            if (targetSlot >= 0 && !state.vote.players[targetSlot]?.locked) {
              if (left) {
                if (!state.vote.prevPadLeft[i]) {
                  adjustPlayerVoteStars(targetSlot, -1);
                  state.vote.nextRepeatAt[i] = now + 280;
                } else if (now >= (state.vote.nextRepeatAt[i] || 0)) {
                  adjustPlayerVoteStars(targetSlot, -1);
                  state.vote.nextRepeatAt[i] = now + 140;
                }
              } else if (right) {
                if (!state.vote.prevPadRight[i]) {
                  adjustPlayerVoteStars(targetSlot, 1);
                  state.vote.nextRepeatAt[i] = now + 280;
                } else if (now >= (state.vote.nextRepeatAt[i] || 0)) {
                  adjustPlayerVoteStars(targetSlot, 1);
                  state.vote.nextRepeatAt[i] = now + 140;
                }
              }

              if (a && !state.vote.prevPadA[i]) {
                togglePlayerVoteLock(targetSlot, true);
              }
            }
          }

          state.vote.prevPadLeft = nextLeft;
          state.vote.prevPadRight = nextRight;
          state.vote.prevPadA = nextA;
          state.vote.prevPadB = nextB;
          state.vote.prevPadX = nextX;
        }
      } else if (connected.length > 0 && !document.getElementById('vibe-keyconfig-overlay') && !document.getElementById('slop-keyconfig-overlay')) {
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
        if (b && !padNav.prevB) handleBack(false);
        padNav.prevA = a;
        padNav.prevB = b;
      }
    }
    requestAnimationFrame(pollGamepads);
  }

  // ============================================================
  // API Helpers (Live Server or Standalone Offline Adapter)
  // ============================================================
  async function api(path, opts) {
    if (STANDALONE) {
      return await STANDALONE.api(path, opts);
    }
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function downloadSingleGame(game) {
    if (!game || !state.viewingEventId) return;
    if (STANDALONE) {
      const ok = STANDALONE.downloadSingleGame(game);
      if (ok) showToast(`⬇️ Downloaded standalone "${game.title}.html"!`);
      else showToast('Game source not found in bundle.');
      return;
    }
    const url = `/api/events/${encodeURIComponent(state.viewingEventId)}/games/${encodeURIComponent(game.id)}/export`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${game.id}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(`⬇️ Downloading standalone "${game.title}"...`);
  }

  async function openExportModal(eventId) {
    if (STANDALONE) {
      showToast('Already running in Standalone Offline Edition!');
      return;
    }
    let ev = null;
    if (state.eventPayload?.event?.id === eventId) {
      ev = state.eventPayload.event;
    } else {
      try {
        const res = await api(`/api/events/${encodeURIComponent(eventId)}`);
        ev = res.event;
      } catch (err) {
        showToast(`Could not load event: ${err.message}`);
        return;
      }
    }
    if (!ev) return;

    state.exportEvent = ev;
    state.exportGameIds = new Set(ev.games.map((g) => g.id));
    state.exportPlayerIds = new Set(ev.players.map((p) => p.id));
    state.exportIncludeScores = true;
    document.getElementById('export-modal-title').textContent = `📦 EXPORT: ${ev.name.toUpperCase()}`;
    renderExportModal();
    document.getElementById('modal-export').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-export-download'));
  }

  function closeExportModal() {
    document.getElementById('modal-export').classList.add('hidden');
    state.exportEvent = null;
    ensureFocus();
  }

  function renderExportModal() {
    const ev = state.exportEvent;
    if (!ev) return;

    const gPicker = document.getElementById('export-games-picker');
    gPicker.innerHTML = '';
    if (ev.games.length === 0) {
      gPicker.innerHTML = '<span style="color:var(--muted);font-size:14px;">No games in this event.</span>';
    } else {
      for (const g of ev.games) {
        const active = state.exportGameIds.has(g.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tourney-chip${active ? ' selected' : ''}`;
        btn.setAttribute('data-nav', '');
        btn.textContent = `${active ? '✓ ' : ''}${g.title} (${g.playerMode})`;
        btn.addEventListener('click', () => {
          if (state.exportGameIds.has(g.id)) state.exportGameIds.delete(g.id);
          else state.exportGameIds.add(g.id);
          renderExportModal();
        });
        gPicker.appendChild(btn);
      }
    }

    const pPicker = document.getElementById('export-players-picker');
    pPicker.innerHTML = '';
    if (ev.players.length === 0) {
      pPicker.innerHTML = '<span style="color:var(--muted);font-size:14px;">No players in this event.</span>';
    } else {
      for (const p of ev.players) {
        const active = state.exportPlayerIds.has(p.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tourney-chip${active ? ' selected' : ''}`;
        btn.setAttribute('data-nav', '');
        btn.textContent = `${active ? '✓ ' : ''}${p.emoji} ${p.name}`;
        btn.addEventListener('click', () => {
          if (state.exportPlayerIds.has(p.id)) state.exportPlayerIds.delete(p.id);
          else state.exportPlayerIds.add(p.id);
          renderExportModal();
        });
        pPicker.appendChild(btn);
      }
    }

    const scoreBtn = document.getElementById('btn-export-toggle-scores');
    scoreBtn.textContent = state.exportIncludeScores
      ? '✅ Scores: Included'
      : '⬜ Scores: Clean Start';

    const gCount = state.exportGameIds.size;
    const pCount = state.exportPlayerIds.size;
    const dlBtn = document.getElementById('btn-export-download');
    dlBtn.disabled = gCount === 0;

    document.getElementById('export-summary').textContent =
      gCount === 0
        ? 'Select at least 1 game to include in the offline HTML file.'
        : `Exporting ${gCount} of ${ev.games.length} game${ev.games.length === 1 ? '' : 's'} · ${pCount} of ${ev.players.length} player${ev.players.length === 1 ? '' : 's'} · ${state.exportIncludeScores ? 'with party scores' : 'with a clean scoreboard'}. Opens offline in any browser — no server required!`;
  }

  function triggerSelectedEventExport() {
    const ev = state.exportEvent;
    if (!ev || state.exportGameIds.size === 0) return;

    const params = new URLSearchParams();
    if (state.exportGameIds.size !== ev.games.length) {
      params.set('games', Array.from(state.exportGameIds).join(','));
    }
    if (state.exportPlayerIds.size === 0) {
      params.set('players', '__none__');
    } else if (state.exportPlayerIds.size !== ev.players.length) {
      params.set('players', Array.from(state.exportPlayerIds).join(','));
    }
    if (!state.exportIncludeScores) {
      params.set('scores', '0');
    }

    const qs = params.toString();
    const url = `/api/events/${encodeURIComponent(ev.id)}/export${qs ? `?${qs}` : ''}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ev.id}-vibeathlon.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(`📦 Downloading offline "${ev.name}" (${state.exportGameIds.size} games, ${state.exportPlayerIds.size} players)...`);
    closeExportModal();
  }

  function exportEventPage(eventId) {
    openExportModal(eventId);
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
    if (!document.getElementById('modal-manage-players').classList.contains('hidden')) {
      renderManagePlayersModal();
    }
    if (!document.getElementById('modal-host-menu').classList.contains('hidden')) {
      renderHostMenu();
    }
    if (!document.getElementById('olympics-stage').classList.contains('hidden') && !state.olympics.launching) {
      renderOlympicsStage();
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
    if (STANDALONE) {
      document.getElementById('btn-add-games').classList.add('hidden');
      const badge = document.getElementById('standalone-badge');
      badge.classList.remove('hidden');
      if (STANDALONE.exportedAt) {
        const dt = new Date(STANDALONE.exportedAt);
        const label = isNaN(dt.getTime()) ? 'Zero-server standalone archive' : `Exported ${dt.toLocaleDateString()}`;
        document.getElementById('standalone-badge-sub').textContent = label;
      }
      return;
    }
    const url = getUploadUrl();
    document.getElementById('upload-url').textContent = url;
    if (url !== lastQrUrl && window.VibeQR) {
      lastQrUrl = url;
      const canvas = document.getElementById('qr-canvas');
      try {
        window.VibeQR.renderToCanvas(canvas, url, { fg: '#080a12', bg: '#ffffff', quiet: 2 });
      } catch {
        // ignore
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
      empty.innerHTML = STANDALONE
        ? 'No games were bundled in this archive.'
        : `No games uploaded yet!<br/><br/>Visit <strong>${escapeHtml(getUploadUrl())}</strong> on a laptop to upload a game.`;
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
        const rating = gBoard?.rating;
        const leaderHtml = leader
          ? `<div class="game-leader"><span>👑 ${escapeHtml(leader.emoji)} ${escapeHtml(leader.name)}</span><span>${formatNum(leader.bestScore)}</span></div>`
          : `<div class="game-leader unplayed"><span>Unplayed</span><span>Be #1!</span></div>`;

        const ratingBadgeHtml =
          rating && rating.voteCount > 0
            ? `<span class="game-rating-badge" title="${rating.averageStars.toFixed(2)} / 5 from ${rating.voteCount} vote${rating.voteCount === 1 ? '' : 's'}">★ ${rating.averageStars.toFixed(1)}<small>(${rating.voteCount})</small></span>`
            : '';

        const range = getGamePlayerRange(game);
        const modeClass =
          range.maxPlayers > 2
            ? 'mode-multi'
            : `mode-${range.playerMode}`;

        card.innerHTML = `
          <div class="game-card-top">
            <div class="game-title"><span class="game-drag-num" title="Drag to reorder">⋮⋮ #${idx + 1}</span> ${escapeHtml(game.title)}</div>
            <div class="game-card-badges">
              ${ratingBadgeHtml}
              <span class="game-mode-badge ${modeClass}">${escapeHtml(range.playerMode)}</span>
            </div>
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
        card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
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

    // Roster (clickable pills to edit/remove players directly!)
    const rosterEl = document.getElementById('roster-grid');
    document.getElementById('players-count').textContent = `${ev.players.length} Player${ev.players.length === 1 ? '' : 's'}`;
    rosterEl.innerHTML = '';
    if (ev.players.length === 0) {
      rosterEl.innerHTML = `<div style="color:var(--muted);font-size:15px;padding:6px;">No players yet — click Add Player!</div>`;
    } else {
      for (const p of ev.players) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'roster-pill roster-pill-btn';
        pill.setAttribute('data-nav', '');
        pill.title = `Click to edit or remove ${p.name}`;
        pill.innerHTML = `
          <span class="avatar-circle" style="border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</span>
          <span>${escapeHtml(p.name)}</span>
          <span class="roster-edit-hint" aria-hidden="true">✏️</span>
        `;
        pill.addEventListener('click', () => openPlayerModal(false, p));
        rosterEl.appendChild(pill);
      }
    }

    if (!currentFocus || !document.body.contains(currentFocus)) {
      const tbPlay = document.getElementById('btn-tb-play');
      const tbVisible = !document.getElementById('tournament-banner').classList.contains('hidden');
      const firstGame = grid.querySelector('.game-card');
      ensureFocus((tbVisible && tbPlay) || firstGame || document.getElementById('btn-add-player'));
    }
  }

  // ============================================================
  // Guided Olympics Mode (Setup -> Fullscreen Ready Check -> Auto Advance -> Host Menu)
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
      startBtn.innerHTML = '<span class="btn-ico">🏁</span> Start Tournament';
      return;
    }

    banner.classList.remove('hidden');
    const playBtn = document.getElementById('btn-tb-play');
    const hostBtn = document.getElementById('btn-tb-host');

    if (t.status === 'finished') {
      startBtn.innerHTML = '<span class="btn-ico">🏆</span> Crown Winner';
      document.getElementById('tb-eyebrow').textContent = `🎉 TOURNAMENT COMPLETE · ${t.matches.length} MATCHES PLAYED`;
      document.getElementById('tb-game-title').textContent = 'Ready to Crown the Champion!';
      document.getElementById('tb-players').innerHTML = '<span style="color:var(--gold)">All scheduled matches are complete!</span>';
      document.getElementById('tb-queue').textContent = '';
      playBtn.textContent = '🏆 CROWN WINNER!';
      hostBtn.textContent = '⚙️ Host Menu';
      return;
    }

    const match = t.matches[t.currentIndex] || t.matches.find((m) => m.status === 'pending');
    if (!match) {
      banner.classList.add('hidden');
      return;
    }

    const doneCount = t.matches.filter((m) => m.status !== 'pending').length;
    const isPaused = t.status === 'paused';

    startBtn.innerHTML = isPaused
      ? '<span class="btn-ico">▶</span> Resume Tournament'
      : '<span class="btn-ico">▶</span> Enter Tournament';

    document.getElementById('tb-eyebrow').textContent = isPaused
      ? `⏸️ TOURNAMENT PAUSED (FREE PLAY) · MATCH ${doneCount + 1} OF ${t.matches.length}`
      : `🏁 TOURNAMENT IN PROGRESS · MATCH ${doneCount + 1} OF ${t.matches.length}`;
    document.getElementById('tb-game-title').textContent = match.gameTitle;
    document.getElementById('tb-players').innerHTML = formatMatchPlayersHtml(ev, match.playerIds);

    const upcoming = t.matches.slice(t.currentIndex + 1).filter((m) => m.status === 'pending');
    document.getElementById('tb-queue').textContent =
      upcoming.length > 0
        ? `On deck: ${upcoming[0].gameTitle} (${formatMatchPlayersText(ev, upcoming[0].playerIds)})${upcoming.length > 1 ? ` +${upcoming.length - 1} more` : ''}`
        : 'Final match before the Victory Podium!';

    playBtn.textContent = isPaused ? '▶ RESUME TOURNAMENT' : '▶ ENTER TOURNAMENT STAGE';
    hostBtn.textContent = '⚙️ Host Menu';
  }

  function openTournamentModal() {
    const ev = state.eventPayload?.event;
    if (!ev) return;

    if (ev.tournament && (ev.tournament.status === 'running' || ev.tournament.status === 'paused')) {
      resumeAndEnterOlympics();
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
    state.tourneyGameIds = new Set(ev.games.map((g) => g.id));
    state.tourneyPlayerIds = new Set(ev.players.map((p) => p.id));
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

    // Render game filter chips
    const gPicker = document.getElementById('tourney-games-picker');
    gPicker.innerHTML = '';
    for (const g of ev.games) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = state.tourneyGameIds.has(g.id);
      btn.className = `tourney-chip${active ? ' selected' : ''}`;
      btn.setAttribute('data-nav', '');
      btn.textContent = `${active ? '✓ ' : ''}${g.title} (${g.playerMode})`;
      btn.addEventListener('click', () => {
        if (state.tourneyGameIds.has(g.id)) state.tourneyGameIds.delete(g.id);
        else state.tourneyGameIds.add(g.id);
        renderTournamentPreview(ev);
      });
      gPicker.appendChild(btn);
    }

    // Render player filter chips
    const pPicker = document.getElementById('tourney-players-picker');
    pPicker.innerHTML = '';
    for (const p of ev.players) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = state.tourneyPlayerIds.has(p.id);
      btn.className = `tourney-chip${active ? ' selected' : ''}`;
      btn.setAttribute('data-nav', '');
      btn.textContent = `${active ? '✓ ' : ''}${p.emoji} ${p.name}`;
      btn.addEventListener('click', () => {
        if (state.tourneyPlayerIds.has(p.id)) state.tourneyPlayerIds.delete(p.id);
        else state.tourneyPlayerIds.add(p.id);
        renderTournamentPreview(ev);
      });
      pPicker.appendChild(btn);
    }

    const games = ev.games.filter((g) => state.tourneyGameIds.has(g.id));
    const players = ev.players.filter((p) => state.tourneyPlayerIds.has(p.id));
    const hostCap = Math.max(1, Math.min(8, Number(ev.settings?.maxParallelPlayers ?? 2) || 2));
    const maxDurSec = Math.max(30, Math.min(600, Number(ev.settings?.maxDurationSeconds ?? 120) || 120));
    const preview = [];
    games.forEach((g, gIdx) => {
      if (players.length === 0) return;
      const range = getGamePlayerRange(g);
      const off = gIdx % players.length;
      const rot = [...players.slice(off), ...players.slice(0, off)];
      const groupCap = Math.max(1, Math.min(range.maxPlayers, hostCap));

      if (groupCap === 1 || rot.length === 1) {
        rot.forEach((p) => preview.push({ game: g.title, players: [p] }));
        return;
      }

      const numHeats = Math.ceil(rot.length / groupCap);
      const baseSize = Math.floor(rot.length / numHeats);
      const extra = rot.length % numHeats;
      let cursor = 0;
      for (let h = 0; h < numHeats; h++) {
        const size = baseSize + (h < extra ? 1 : 0);
        const heat = rot.slice(cursor, cursor + size);
        cursor += size;
        const targetMin = Math.min(range.minPlayers, groupCap, rot.length);
        for (let k = 0; heat.length < targetMin && k < rot.length; k++) {
          if (!heat.some((x) => x.id === rot[k].id)) heat.push(rot[k]);
        }
        preview.push({ game: g.title, players: heat });
      }
    });

    const estMins = Math.max(1, Math.round((preview.length * maxDurSec) / 60));
    const goBtn = document.getElementById('btn-tourney-go');
    goBtn.disabled = preview.length === 0;

    document.getElementById('tourney-summary').textContent =
      preview.length > 0
        ? `${players.length} player${players.length === 1 ? '' : 's'} · ${games.length} game${games.length === 1 ? '' : 's'} · ${preview.length} match${preview.length === 1 ? '' : 'es'} (~${estMins} min at ${formatDurationShort(maxDurSec)}/match · up to ${hostCap}P parallel).`
        : 'Select at least 1 game and 1 player to build the tournament schedule.';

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
        body: JSON.stringify({
          shuffleGames: state.tourneyShuffle,
          gameIds: Array.from(state.tourneyGameIds),
          playerIds: Array.from(state.tourneyPlayerIds),
        }),
      });
      sfx.notify();
      closeTournamentModal();
      await refreshAll(state.viewingEventId);
      openOlympicsStage();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  async function resumeAndEnterOlympics() {
    const ev = state.eventPayload?.event;
    if (!ev || !ev.tournament) return;
    if (ev.tournament.status === 'finished') {
      openVictoryScreen();
      return;
    }
    if (ev.tournament.status === 'paused') {
      try {
        await api(`/api/events/${encodeURIComponent(ev.id)}/tournament/resume`, { method: 'POST' });
        await refreshAll(ev.id);
      } catch (err) {
        showToast(`Could not resume: ${err.message}`);
        return;
      }
    }
    openOlympicsStage();
  }

  // ---- Fullscreen Olympics Ready Check Stage ----
  function openOlympicsStage() {
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    if (!t) return;
    if (t.status === 'finished') {
      closeOlympicsStage();
      openVictoryScreen();
      return;
    }

    const match = t.matches[t.currentIndex];
    if (!match) {
      closeOlympicsStage();
      openVictoryScreen();
      return;
    }

    clearTimeout(state.olympics.launchTimer);
    const pCount = Math.max(1, Math.min(8, match.playerIds.length));
    state.olympics.active = true;
    state.olympics.matchId = match.id;
    state.olympics.playerCount = pCount;
    state.olympics.ready = Array(pCount).fill(false);
    state.olympics.launching = false;
    state.olympics.prevPadA = Array(8).fill(true); // Prevent held A from immediately confirming on open
    state.olympics.prevPadB = Array(8).fill(true);

    document.getElementById('olympics-stage').classList.remove('hidden');
    renderOlympicsStage();
    sfx.notify();
  }

  function closeOlympicsStage() {
    clearTimeout(state.olympics.launchTimer);
    state.olympics.active = false;
    state.olympics.launching = false;
    document.getElementById('olympics-stage').classList.add('hidden');
  }

  function renderOlympicsStage() {
    const payload = state.eventPayload;
    const ev = payload?.event;
    const t = ev?.tournament;
    if (!ev || !t) return;

    if (t.status === 'finished') {
      closeOlympicsStage();
      openVictoryScreen();
      return;
    }

    const match = t.matches[t.currentIndex];
    if (!match) {
      closeOlympicsStage();
      openVictoryScreen();
      return;
    }

    const game = ev.games.find((g) => g.id === match.gameId);
    const matchPlayers = match.playerIds.map((id) => getPlayerById(ev, id)).filter(Boolean);
    const pCount = Math.max(1, Math.min(8, matchPlayers.length));

    if (state.olympics.matchId !== match.id || state.olympics.ready.length !== pCount) {
      state.olympics.matchId = match.id;
      state.olympics.playerCount = pCount;
      state.olympics.ready = Array(pCount).fill(false);
      state.olympics.launching = false;
    }
    state.olympics.playerCount = pCount;

    const doneCount = t.matches.filter((m) => m.status !== 'pending').length;
    const totalMatches = t.matches.length;
    const pct = totalMatches > 0 ? Math.round((doneCount / totalMatches) * 100) : 0;

    document.getElementById('oly-eyebrow').textContent =
      `🏁 ${ev.name.toUpperCase()} TOURNAMENT · MATCH ${doneCount + 1} OF ${totalMatches}`;
    document.getElementById('oly-progress-fill').style.width = `${pct}%`;

    // Game info
    const uniqueGameIds = Array.from(new Set(t.matches.map((m) => m.gameId)));
    const gameNum = uniqueGameIds.indexOf(match.gameId) + 1;
    document.getElementById('oly-game-eyebrow').textContent =
      `EVENT ${gameNum} OF ${uniqueGameIds.length}`;
    document.getElementById('oly-game-title').textContent = game ? game.title : match.gameTitle;
    const durSec = Number(ev.settings?.maxDurationSeconds ?? 120) || 120;
    document.getElementById('oly-game-meta').textContent = game
      ? `by ${game.author} · ${matchPlayers.length}P Match · Max ${formatDurationShort(durSec)}`
      : `${matchPlayers.length}P Match`;

    const kb = window.Vibe && window.Vibe.getKeyBindings ? window.Vibe.getKeyBindings() : null;
    const p1KeyLabel = window.Vibe && window.Vibe.formatKeyCode ? window.Vibe.formatKeyCode(kb?.p1?.a || 'Space') : 'Space';
    const p2KeyLabel = window.Vibe && window.Vibe.formatKeyCode ? window.Vibe.formatKeyCode(kb?.p2?.a || 'Enter') : 'Enter';

    const namesBanner = matchPlayers
      .slice(0, 8)
      .map((p) => `<strong>${escapeHtml(p.name)}</strong>`)
      .join(matchPlayers.length === 2 ? ' &amp; ' : ', ');
    document.getElementById('oly-instruction').innerHTML =
      matchPlayers.length === 1
        ? `${namesBanner || '<strong>PLAYER 1</strong>'} — GRAB CONTROLLER 1 &amp; CONFIRM READY!`
        : `${namesBanner} — GRAB CONTROLLERS &amp; CONFIRM READY!`;

    const cardsEl = document.getElementById('oly-ready-cards');
    cardsEl.innerHTML = '';
    cardsEl.classList.toggle('multi-grid', matchPlayers.length > 2);

    matchPlayers.slice(0, 8).forEach((p, idx) => {
      if (matchPlayers.length === 2 && idx === 1) {
        const vs = document.createElement('div');
        vs.className = 'oly-vs-badge';
        vs.textContent = 'VS';
        cardsEl.appendChild(vs);
      }

      const isReady = Boolean(state.olympics.ready[idx]);
      const ctrlText =
        idx === 0
          ? `🎮 Controller 1 [A] · Key [${p1KeyLabel}]`
          : idx === 1
          ? `🎮 Controller 2 [A] · Key [${p2KeyLabel}]`
          : idx === 2
          ? `🎮 Controller 3 [A] · Key [U]`
          : idx === 3
          ? `🎮 Controller 4 [A] · Key [Num 0]`
          : `🎮 Controller ${idx + 1} [A]`;

      const slotClass = idx < 4 ? `slot-p${idx + 1}` : 'slot-pmulti';
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `oly-player-card ${slotClass}${isReady ? ' is-ready' : ''}`;
      card.innerHTML = `
        <div class="oly-slot-tag">PLAYER ${idx + 1} · CONTROLLER ${idx + 1}</div>
        <div class="avatar-circle oly-avatar" style="border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</div>
        <div class="oly-player-name">${escapeHtml(p.name)}</div>
        <div class="oly-ctrl-hint">${escapeHtml(ctrlText)}</div>
        <div class="oly-ready-pill">${isReady ? '✅ READY!' : '⏳ PRESS A OR CLICK TO CONFIRM'}</div>
      `;
      card.addEventListener('click', () => {
        if (state.olympics.launching) return;
        setOlympicsReady(idx, !state.olympics.ready[idx]);
      });
      cardsEl.appendChild(card);
    });

    document.getElementById('oly-launch-banner').classList.toggle('hidden', !state.olympics.launching);

    // Bottom bar: On deck + mini standings
    const upcoming = t.matches.slice(t.currentIndex + 1).filter((m) => m.status === 'pending');
    document.getElementById('oly-ondeck-text').textContent =
      upcoming.length > 0
        ? `${upcoming[0].gameTitle} — ${formatMatchPlayersText(ev, upcoming[0].playerIds)}`
        : '🏆 Final Match — Victory Podium follows!';

    const miniLb = document.getElementById('oly-mini-lb');
    miniLb.innerHTML = '';
    const top3 = (payload.leaderboard || []).slice(0, 3);
    top3.forEach((row) => {
      const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : '🥉';
      const pill = document.createElement('div');
      pill.className = 'oly-lb-pill';
      pill.innerHTML = `<span>${medal}</span><span>${escapeHtml(row.emoji)} ${escapeHtml(row.name)}</span><span style="color:var(--gold)">${row.totalPoints}pt</span>`;
      miniLb.appendChild(pill);
    });
  }

  function setOlympicsReady(slotIdx, value) {
    if (state.olympics.launching) return;
    if (slotIdx < 0 || slotIdx >= state.olympics.playerCount) return;
    if (state.olympics.ready[slotIdx] === value) return;

    state.olympics.ready[slotIdx] = value;
    if (value) {
      if (slotIdx % 2 === 0) sfx.readyP1();
      else sfx.readyP2();
    } else {
      sfx.back();
    }

    let allReady = true;
    for (let i = 0; i < state.olympics.playerCount; i++) {
      if (!state.olympics.ready[i]) {
        allReady = false;
        break;
      }
    }

    if (allReady) {
      state.olympics.launching = true;
      renderOlympicsStage();
      sfx.launchGo();
      clearTimeout(state.olympics.launchTimer);
      state.olympics.launchTimer = setTimeout(() => {
        state.olympics.launching = false;
        launchCurrentOlympicsMatch();
      }, 950);
    } else {
      renderOlympicsStage();
    }
  }

  function launchCurrentOlympicsMatch() {
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    if (!t) return;
    if (t.status === 'finished') {
      closeOlympicsStage();
      openVictoryScreen();
      return;
    }
    const match = t.matches[t.currentIndex];
    if (!match) {
      closeOlympicsStage();
      openVictoryScreen();
      return;
    }
    const game = ev.games.find((g) => g.id === match.gameId);
    if (!game) {
      showToast('Game was removed — skipping match.');
      skipTournamentMatch();
      return;
    }
    const matchPlayers = match.playerIds.map((id) => getPlayerById(ev, id)).filter(Boolean);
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

  // ---- Host Meta Menu (Esc / Select+Start) ----
  function openHostMenu(origin) {
    pauseResultAutoAdvance();
    state.hostMenuOrigin = origin || 'ready';
    state.hostCancelArmed = false;
    document.getElementById('btn-host-cancel').textContent = '🗑️ Reset Tournament';

    const fromResultOrAbort = origin === 'result' || origin === 'abort';
    document.getElementById('btn-host-replay').classList.toggle('hidden', !fromResultOrAbort);
    document.getElementById('btn-host-override').classList.toggle('hidden', !fromResultOrAbort);

    renderHostMenu();
    document.getElementById('modal-host-menu').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-host-resume'));
  }

  function closeHostMenu() {
    document.getElementById('modal-host-menu').classList.add('hidden');
    const origin = state.hostMenuOrigin;
    state.hostMenuOrigin = null;

    if (origin === 'result' && !document.getElementById('overlay-result').classList.contains('hidden')) {
      if (isResultVotingActive()) {
        state.vote.prevPadA = Array(8).fill(true);
        state.vote.prevPadB = Array(8).fill(true);
        state.vote.prevPadX = Array(8).fill(true);
      } else {
        resumeResultAutoAdvance();
        ensureFocus(document.getElementById('btn-result-next'));
      }
    } else if (origin === 'abort' && !document.getElementById('overlay-abort').classList.contains('hidden')) {
      ensureFocus(document.getElementById('btn-resume-game'));
    } else if (origin === 'ready' && !document.getElementById('olympics-stage').classList.contains('hidden')) {
      state.olympics.prevPadA = [true, true];
      state.olympics.prevPadB = [true, true];
    } else {
      ensureFocus();
    }
  }

  function renderHostMenu() {
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    const listEl = document.getElementById('host-queue-list');
    const countEl = document.getElementById('host-queue-count');
    listEl.innerHTML = '';

    if (!ev || !t) {
      countEl.textContent = 'No tournament';
      return;
    }

    const done = t.matches.filter((m) => m.status !== 'pending').length;
    countEl.textContent = `${done} / ${t.matches.length} done`;

    t.matches.forEach((m, idx) => {
      const isCurrent = t.status !== 'finished' && idx === t.currentIndex;
      const row = document.createElement('div');
      row.className = `host-q-row${isCurrent ? ' is-current' : ''}${m.status === 'completed' || m.status === 'skipped' ? ' is-done' : ''}`;

      const statusLabel =
        isCurrent
          ? '▶ NEXT'
          : m.status === 'completed'
          ? '✅ DONE'
          : m.status === 'skipped'
          ? '⏭ SKIPPED'
          : '⏳ QUEUED';

      const who = formatMatchPlayersText(ev, m.playerIds);
      row.innerHTML = `
        <div class="host-q-main">
          <span class="host-q-status">${statusLabel}</span>
          <span>#${idx + 1} · ${escapeHtml(m.gameTitle)}</span>
          <span style="color:var(--cyan)">${escapeHtml(who)}</span>
        </div>
        <div class="host-q-actions"></div>
      `;

      const acts = row.querySelector('.host-q-actions');

      if (!isCurrent) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'arcade-btn btn-secondary btn-xs';
        jumpBtn.setAttribute('data-nav', '');
        jumpBtn.textContent = m.status === 'pending' ? '▶ Play Next' : '🔄 Replay';
        jumpBtn.addEventListener('click', () => jumpToTournamentMatch(m.id, m.status !== 'pending'));
        acts.appendChild(jumpBtn);
      }

      if (m.status === 'pending' && idx > 0) {
        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'arcade-btn btn-ghost btn-xs';
        upBtn.setAttribute('data-nav', '');
        upBtn.textContent = '↑';
        upBtn.title = 'Move up';
        upBtn.addEventListener('click', () => moveTournamentMatch(idx, -1));
        acts.appendChild(upBtn);
      }

      if (m.status === 'pending' && idx < t.matches.length - 1) {
        const dnBtn = document.createElement('button');
        dnBtn.type = 'button';
        dnBtn.className = 'arcade-btn btn-ghost btn-xs';
        dnBtn.setAttribute('data-nav', '');
        dnBtn.textContent = '↓';
        dnBtn.title = 'Move down';
        dnBtn.addEventListener('click', () => moveTournamentMatch(idx, 1));
        acts.appendChild(dnBtn);
      }

      listEl.appendChild(row);
    });
  }

  async function pauseTournamentForFreePlay() {
    clearResultAutoAdvance();
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/pause`, {
        method: 'POST',
      });
      document.getElementById('modal-host-menu').classList.add('hidden');
      closeOlympicsStage();
      stopIframeSilently();
      await refreshAll(state.viewingEventId);
      showToast('🕹️ Tournament paused — Free Play unlocked! Resume anytime.');
      ensureFocus(document.getElementById('btn-tb-play'));
    } catch (err) {
      showToast(`Pause failed: ${err.message}`);
    }
  }

  async function skipTournamentMatch() {
    clearResultAutoAdvance();
    try {
      const res = await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/skip`, {
        method: 'POST',
      });
      document.getElementById('modal-host-menu').classList.add('hidden');
      stopIframeSilently();
      await refreshAll(state.viewingEventId);
      if (res.tournament?.status === 'finished') {
        closeOlympicsStage();
        showToast('All matches done! Ready to crown the champion!');
        openVictoryScreen();
      } else {
        showToast('Skipped to next match.');
        openOlympicsStage();
      }
    } catch (err) {
      showToast(`Skip failed: ${err.message}`);
    }
  }

  async function jumpToTournamentMatch(matchId, replay) {
    clearResultAutoAdvance();
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/jump`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ matchId, replay }),
      });
      document.getElementById('modal-host-menu').classList.add('hidden');
      stopIframeSilently();
      await refreshAll(state.viewingEventId);
      openOlympicsStage();
    } catch (err) {
      showToast(`Jump failed: ${err.message}`);
    }
  }

  async function moveTournamentMatch(idx, delta) {
    const t = state.eventPayload?.event?.tournament;
    if (!t) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= t.matches.length) return;
    const ids = t.matches.map((m) => m.id);
    const tmp = ids[idx];
    ids[idx] = ids[nextIdx];
    ids[nextIdx] = tmp;
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/reorder`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ matchIds: ids }),
      });
      await refreshAll(state.viewingEventId);
      renderHostMenu();
    } catch (err) {
      showToast(`Reorder failed: ${err.message}`);
    }
  }

  async function finishTournamentEarly() {
    clearResultAutoAdvance();
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/finish`, {
        method: 'POST',
      });
      document.getElementById('modal-host-menu').classList.add('hidden');
      closeOlympicsStage();
      stopIframeSilently();
      await refreshAll(state.viewingEventId);
      openVictoryScreen();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  async function stopTournament() {
    if (!state.hostCancelArmed) {
      state.hostCancelArmed = true;
      document.getElementById('btn-host-cancel').textContent = '⚠️ Confirm Reset';
      showToast('Press again to reset the tournament queue (scores are kept).');
      return;
    }
    clearResultAutoAdvance();
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/tournament/stop`, {
        method: 'POST',
      });
      state.hostCancelArmed = false;
      document.getElementById('modal-host-menu').classList.add('hidden');
      closeOlympicsStage();
      stopIframeSilently();
      await refreshAll(state.viewingEventId);
      showToast('Tournament queue cleared.');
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
    const range = getGamePlayerRange(game);
    state.editMinP = range.minPlayers;
    state.editMaxP = range.maxPlayers;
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
    const label = state.editMinP === state.editMaxP ? `${state.editMinP}P` : `${state.editMinP}-${state.editMaxP}P`;
    document.querySelectorAll('[data-edit-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-edit-mode') === label);
    });
    const minSel = document.getElementById('edit-game-minp');
    const maxSel = document.getElementById('edit-game-maxp');
    if (minSel) minSel.value = String(state.editMinP);
    if (maxSel) maxSel.value = String(state.editMaxP);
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

    const minP = Math.max(1, Math.min(8, state.editMinP));
    const maxP = Math.max(minP, Math.min(8, state.editMaxP));
    const playerMode = minP === maxP ? `${minP}P` : `${minP}-${maxP}P`;

    try {
      const payload = {
        title,
        author: author || 'Anonymous',
        playerMode,
        minPlayers: minP,
        maxPlayers: maxP,
      };
      if (file) {
        payload.html = await file.text();
      }
      const res = await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/games/${encodeURIComponent(game.id)}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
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
  // Manage Players Modal & Add/Edit Player Modal (84 Categorized Avatars)
  // ============================================================
  function openManagePlayersModal() {
    state.deleteArmedPlayerId = null;
    renderManagePlayersModal();
    document.getElementById('modal-manage-players').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-manage-add-player'));
  }

  function closeManagePlayersModal() {
    document.getElementById('modal-manage-players').classList.add('hidden');
    state.deleteArmedPlayerId = null;
    ensureFocus();
  }

  function renderManagePlayersModal() {
    const payload = state.eventPayload;
    const ev = payload?.event;
    const list = document.getElementById('manage-players-list');
    list.innerHTML = '';
    if (!ev || ev.players.length === 0) {
      list.innerHTML = `<div class="empty-state" style="padding:28px;font-size:18px;">No players in this event yet. Click <strong>➕ Add Player</strong> above!</div>`;
      return;
    }

    const lbById = new Map((payload.leaderboard || []).map((r) => [r.playerId, r]));

    for (const p of ev.players) {
      const stats = lbById.get(p.id);
      const metaText = stats
        ? `${stats.totalPoints} pts · ${stats.gamesPlayed} game${stats.gamesPlayed === 1 ? '' : 's'} · ${stats.totalRuns} run${stats.totalRuns === 1 ? '' : 's'}`
        : '0 pts · Ready to play';

      const row = document.createElement('div');
      row.className = 'manage-player-row';
      row.innerHTML = `
        <div class="manage-player-info">
          <span class="avatar-circle" style="width:52px;height:52px;font-size:28px;border-color:${escapeAttr(p.color)}">${escapeHtml(p.emoji)}</span>
          <div>
            <div class="manage-player-name">${escapeHtml(p.name)}</div>
            <div class="manage-player-meta">${escapeHtml(metaText)}</div>
          </div>
        </div>
        <div class="manage-player-actions"></div>
      `;

      const acts = row.querySelector('.manage-player-actions');

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'arcade-btn btn-secondary btn-sm';
      editBtn.setAttribute('data-nav', '');
      editBtn.textContent = '✏️ Edit';
      editBtn.addEventListener('click', () => {
        state.returnToManageAfterPlayer = true;
        openPlayerModal(false, p);
      });
      acts.appendChild(editBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'arcade-btn btn-danger btn-sm';
      delBtn.setAttribute('data-nav', '');
      delBtn.textContent = state.deleteArmedPlayerId === p.id ? '⚠️ Confirm Remove' : '🗑️ Remove';
      delBtn.addEventListener('click', async () => {
        if (state.deleteArmedPlayerId !== p.id) {
          state.deleteArmedPlayerId = p.id;
          renderManagePlayersModal();
          showToast(`Press Remove again to remove ${p.name}.`);
          return;
        }
        await removePlayerById(p);
      });
      acts.appendChild(delBtn);

      list.appendChild(row);
    }
  }

  async function removePlayerById(player) {
    try {
      await api(`/api/events/${encodeURIComponent(state.viewingEventId)}/players/${encodeURIComponent(player.id)}`, {
        method: 'DELETE',
      });
      state.deleteArmedPlayerId = null;
      sfx.back();
      showToast(`Removed ${player.emoji} ${player.name}.`);
      await refreshAll(state.viewingEventId);
      if (!document.getElementById('modal-player').classList.contains('hidden')) {
        closePlayerModal();
      }
    } catch (err) {
      showToast(`Remove failed: ${err.message}`);
    }
  }

  function buildAvatarPickers() {
    const catsEl = document.getElementById('emoji-cats');
    catsEl.innerHTML = '';
    for (const cat of AVATAR_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `emoji-cat-btn${cat.id === state.avatarCategory ? ' active' : ''}`;
      btn.textContent = cat.label;
      btn.setAttribute('data-cat', cat.id);
      btn.setAttribute('data-nav', '');
      btn.addEventListener('click', () => {
        state.avatarCategory = cat.id;
        renderEmojiGrid();
      });
      catsEl.appendChild(btn);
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

    renderEmojiGrid();
  }

  function renderEmojiGrid() {
    document.querySelectorAll('#emoji-cats .emoji-cat-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-cat') === state.avatarCategory);
    });

    const cat = AVATAR_CATEGORIES.find((c) => c.id === state.avatarCategory) || AVATAR_CATEGORIES[0];
    const emojiGrid = document.getElementById('emoji-grid');
    emojiGrid.innerHTML = '';
    for (const emoji of cat.emojis) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `emoji-btn${emoji === state.pickedEmoji ? ' selected' : ''}`;
      btn.textContent = emoji;
      btn.setAttribute('data-nav', '');
      btn.addEventListener('click', () => {
        state.pickedEmoji = emoji;
        document.getElementById('input-custom-emoji').value = '';
        syncAvatarPreview();
      });
      emojiGrid.appendChild(btn);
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
    state.pickedEmoji = ALL_AVATAR_EMOJIS[Math.floor(Math.random() * ALL_AVATAR_EMOJIS.length)];
    state.pickedColor = RING_COLORS[Math.floor(Math.random() * RING_COLORS.length)];
    document.getElementById('input-custom-emoji').value = '';
    syncAvatarPreview();
    sfx.select();
  }

  function openPlayerModal(fromLaunch = false, editingPlayer = null) {
    state.returnToLaunchAfterPlayer = fromLaunch;
    state.editingPlayer = editingPlayer || null;
    state.deleteArmedPlayerId = null;

    const titleEl = document.getElementById('modal-player-title');
    const saveBtn = document.getElementById('btn-save-player');
    const delBtn = document.getElementById('btn-delete-player');
    const nameInput = document.getElementById('input-player-name');
    const customEmojiInput = document.getElementById('input-custom-emoji');

    customEmojiInput.value = '';
    if (editingPlayer) {
      titleEl.textContent = `✏️ EDIT PLAYER`;
      saveBtn.textContent = '💾 Save Changes';
      delBtn.textContent = '🗑️ Remove Player';
      delBtn.classList.remove('hidden');
      nameInput.value = editingPlayer.name;
      state.pickedEmoji = editingPlayer.emoji;
      state.pickedColor = editingPlayer.color;
      syncAvatarPreview();
    } else {
      titleEl.textContent = '➕ JOIN AS PLAYER';
      saveBtn.textContent = '✅ Join Event';
      delBtn.classList.add('hidden');
      nameInput.value = '';
      randomizeAvatar();
    }

    document.getElementById('modal-player').classList.remove('hidden');
    ensureFocus(nameInput);
  }

  function closePlayerModal() {
    document.getElementById('modal-player').classList.add('hidden');
    state.editingPlayer = null;
    state.deleteArmedPlayerId = null;
    if (state.returnToLaunchAfterPlayer && state.selectedGame) {
      state.returnToLaunchAfterPlayer = false;
      renderLaunchModal();
      ensureFocus(document.getElementById('btn-launch-official'));
    } else if (state.returnToManageAfterPlayer) {
      state.returnToManageAfterPlayer = false;
      renderManagePlayersModal();
      ensureFocus();
    } else {
      ensureFocus();
    }
  }

  async function submitPlayerForm() {
    const nameInput = document.getElementById('input-player-name');
    const name = nameInput.value.trim();
    if (!name) {
      showToast('Enter a player name first!');
      ensureFocus(nameInput);
      return;
    }

    try {
      if (state.editingPlayer) {
        const res = await api(
          `/api/events/${encodeURIComponent(state.viewingEventId)}/players/${encodeURIComponent(state.editingPlayer.id)}`,
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              name,
              emoji: state.pickedEmoji,
              color: state.pickedColor,
            }),
          }
        );
        sfx.notify();
        showToast(`Updated ${res.player.emoji} ${res.player.name}!`);
      } else {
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
      }
      await refreshAll(state.viewingEventId);
      closePlayerModal();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  async function handleDeleteEditingPlayer() {
    const p = state.editingPlayer;
    if (!p) return;
    const delBtn = document.getElementById('btn-delete-player');
    if (state.deleteArmedPlayerId !== p.id) {
      state.deleteArmedPlayerId = p.id;
      delBtn.textContent = '⚠️ Confirm Remove';
      showToast(`Press Remove again to delete ${p.name}.`);
      return;
    }
    await removePlayerById(p);
  }

  // ============================================================
  // Game Launch Modal (Practice vs Official, 1..8P Dynamic Slots)
  // ============================================================
  function openLaunchModal(game) {
    state.selectedGame = game;
    state.deleteArmedGameId = null;
    document.getElementById('btn-launch-delete').textContent = '🗑️ Delete';
    const players = state.eventPayload?.event?.players || [];
    const range = getGamePlayerRange(game);
    state.officialPlayerCount = range.minPlayers;
    state.pickedPlayers = players.slice(0, range.maxPlayers).map((p) => p.id);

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

    const range = getGamePlayerRange(game);
    document.getElementById('launch-title').textContent = game.title;
    document.getElementById('launch-meta').textContent = `BY ${game.author.toUpperCase()} · ${range.playerMode}`;

    const isArchived = ev.status === 'archived';
    document.getElementById('official-archived-note').classList.toggle('hidden', !isArchived);
    document.getElementById('official-controls').classList.toggle('hidden', isArchived);

    if (state.officialPlayerCount < range.minPlayers) state.officialPlayerCount = range.minPlayers;
    if (state.officialPlayerCount > range.maxPlayers) state.officialPlayerCount = range.maxPlayers;

    const toggleEl = document.getElementById('player-count-toggle');
    toggleEl.innerHTML = '';
    if (range.minPlayers < range.maxPlayers) {
      toggleEl.classList.remove('hidden');
      for (let cnt = range.minPlayers; cnt <= range.maxPlayers; cnt++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `arcade-btn btn-sm btn-secondary${state.officialPlayerCount === cnt ? ' active' : ''}`;
        btn.setAttribute('data-nav', '');
        btn.textContent = `${cnt} Player${cnt === 1 ? '' : 's'}`;
        btn.addEventListener('click', () => {
          state.officialPlayerCount = cnt;
          renderLaunchModal();
        });
        toggleEl.appendChild(btn);
      }
    } else {
      toggleEl.classList.add('hidden');
      state.officialPlayerCount = range.minPlayers;
    }

    const players = ev.players || [];
    // Ensure valid distinct selections for every active slot
    const nextPicked = [];
    for (let i = 0; i < state.officialPlayerCount; i++) {
      const cur = state.pickedPlayers[i];
      if (cur && players.some((p) => p.id === cur) && !nextPicked.includes(cur)) {
        nextPicked.push(cur);
      } else {
        const fallback = players.find((p) => !nextPicked.includes(p.id));
        nextPicked.push(fallback ? fallback.id : null);
      }
    }
    state.pickedPlayers = nextPicked;

    const slotsEl = document.getElementById('official-player-slots');
    slotsEl.innerHTML = '';
    const slotHints = [
      'Gamepad 1 / WASD',
      'Gamepad 2 / Arrows',
      'Gamepad 3 / IJKL',
      'Gamepad 4 / Numpad',
    ];
    for (let i = 0; i < state.officialPlayerCount; i++) {
      const slot = document.createElement('div');
      slot.className = 'picker-slot';
      const hint = slotHints[i] || `Gamepad ${i + 1}`;
      slot.innerHTML = `<label>PLAYER ${i + 1} (${hint})</label><div class="player-chips"></div>`;
      const chipsWrap = slot.querySelector('.player-chips');
      renderPlayerChipsEl(chipsWrap, players, state.pickedPlayers[i], (id) => {
        const prevSlot = state.pickedPlayers.indexOf(id);
        const oldVal = state.pickedPlayers[i];
        state.pickedPlayers[i] = id;
        if (prevSlot >= 0 && prevSlot !== i) {
          state.pickedPlayers[prevSlot] = oldVal;
        }
        renderLaunchModal();
      });
      slotsEl.appendChild(slot);
    }

    const launchBtn = document.getElementById('btn-launch-official');
    const uniqueCount = new Set(state.pickedPlayers.filter(Boolean)).size;
    const enoughPlayers = uniqueCount === state.officialPlayerCount && state.officialPlayerCount >= 1;
    launchBtn.disabled = isArchived || !enoughPlayers;

    // Game Community Star Rating
    const ratingEl = document.getElementById('launch-game-rating');
    const gRating = state.eventPayload?.perGame?.[game.id]?.rating;
    if (ratingEl) {
      if (gRating && gRating.voteCount > 0) {
        const votersHtml = (gRating.votes || [])
          .map((v) => `<span class="launch-voter-pill" title="${escapeAttr(v.name)}: ${v.stars}/5">${escapeHtml(v.emoji)} ${v.stars}★</span>`)
          .join('');
        ratingEl.innerHTML = `
          <div class="launch-rating-top">
            <span class="launch-rating-stars">${renderStarsText(gRating.averageStars)}</span>
            <span class="launch-rating-avg">${gRating.averageStars.toFixed(1)} / 5</span>
            <span class="launch-rating-cnt">(${gRating.voteCount} vote${gRating.voteCount === 1 ? '' : 's'})</span>
          </div>
          <div class="launch-rating-voters">${votersHtml}</div>
        `;
        ratingEl.classList.remove('hidden');
      } else {
        ratingEl.classList.add('hidden');
        ratingEl.innerHTML = '';
      }
    }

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

  function renderPlayerChipsEl(el, players, selectedId, onPick) {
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
  // Game Runner, VIBE_RESULT & Judge's Override
  // ============================================================
  function startGameRun(mode) {
    const game = state.selectedGame;
    const ev = state.eventPayload?.event;
    if (!game || !ev) return;

    const selectedPlayers = [];
    if (mode === 'official') {
      for (let i = 0; i < state.officialPlayerCount; i++) {
        const pid = state.pickedPlayers[i];
        const pl = ev.players.find((p) => p.id === pid);
        if (!pl || selectedPlayers.some((x) => x.id === pl.id)) {
          showToast(`Pick ${state.officialPlayerCount} distinct players for this Official Run!`);
          return;
        }
        selectedPlayers.push(pl);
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

    clearResultAutoAdvance();
    run.lastRunId = null;
    run.lastResult = null;

    const runner = document.getElementById('game-runner');
    const frame = document.getElementById('game-frame');
    const hud = document.getElementById('runner-hud');
    const hudLabel = document.getElementById('runner-hud-label');

    document.getElementById('overlay-abort').classList.add('hidden');
    document.getElementById('overlay-result').classList.add('hidden');
    document.getElementById('overlay-override').classList.add('hidden');

    if (run.mode === 'official') {
      const names = run.players.map((p) => `${p.emoji} ${p.name}`).join(' vs ');
      hudLabel.textContent = run.tournamentMatchId
        ? `🏁 TOURNAMENT: ${names}`
        : `🏆 OFFICIAL: ${names}`;
    } else {
      hudLabel.textContent = `🕹️ PRACTICE: ${run.game.title}`;
    }

    hud.classList.remove('dim');
    clearTimeout(state.hudTimer);
    state.hudTimer = setTimeout(() => hud.classList.add('dim'), 4000);

    runner.classList.remove('hidden');

    const ev = state.eventPayload?.event;
    const maxDuration = Math.max(30, Math.min(600, Number(ev?.settings?.maxDurationSeconds ?? 120) || 120));
    const playerList = run.players.map((p) => ({ name: p.name, color: p.color, emoji: p.emoji }));

    if (STANDALONE) {
      const cfg = {
        mode: run.mode,
        players: run.mode === 'official' ? run.players.length : null,
        maxDuration,
        p1Name: run.players[0]?.name || 'P1',
        p2Name: run.players[1]?.name || 'P2',
        p1Color: run.players[0]?.color || '#00f5d4',
        p2Color: run.players[1]?.color || '#ff4d6d',
        playerList,
      };
      frame.removeAttribute('src');
      frame.srcdoc = STANDALONE.buildGameSrcdoc(run.game, cfg);
    } else {
      const params = new URLSearchParams();
      params.set('mode', run.mode);
      params.set('maxDuration', String(maxDuration));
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
        params.set('playerList', JSON.stringify(playerList));
      }
      params.set('_t', String(Date.now()));
      frame.removeAttribute('srcdoc');
      frame.src = `/events/${encodeURIComponent(run.eventId)}/games/${encodeURIComponent(run.game.file)}?${params.toString()}`;
    }

    const focusFrame = () => {
      try {
        frame.focus();
        if (frame.contentWindow) frame.contentWindow.focus();
      } catch {}
    };
    frame.onload = () => {
      focusFrame();
    };
    setTimeout(focusFrame, 120);
  }

  function stopIframeSilently() {
    clearResultAutoAdvance();
    resetResultVoting();
    const frame = document.getElementById('game-frame');
    frame.removeAttribute('srcdoc');
    frame.src = 'about:blank';
    document.getElementById('game-runner').classList.add('hidden');
    document.getElementById('overlay-abort').classList.add('hidden');
    document.getElementById('overlay-result').classList.add('hidden');
    document.getElementById('overlay-override').classList.add('hidden');
    state.running = null;
  }

  function openAbortOverlay() {
    const run = state.running;
    if (!run) return;
    document.getElementById('abort-game-title').textContent = run.game.title;
    const isOfficial = run.mode === 'official';
    const isOlympics = Boolean(run.tournamentMatchId);

    document.getElementById('btn-abort-override').classList.toggle('hidden', !isOfficial);
    document.getElementById('btn-abort-host').classList.toggle('hidden', !isOlympics);
    document.getElementById('btn-abort-exit').classList.toggle('hidden', isOlympics);

    document.getElementById('abort-subtitle').textContent = isOlympics
      ? "Tournament match paused — resume playing, enter scores via Judge's Override, or open the Host Menu."
      : isOfficial
      ? "Game crashed or didn't report a score? Use Judge's Override to record scores manually."
      : 'Practice run paused — resume or head back to the arcade.';

    document.getElementById('overlay-abort').classList.remove('hidden');
    ensureFocus(document.getElementById('btn-resume-game'));
  }

  function resumeGame() {
    document.getElementById('overlay-abort').classList.add('hidden');
    const frame = document.getElementById('game-frame');
    try {
      if (frame && frame.contentWindow && window.Vibe && window.Vibe.getKeyBindings) {
        frame.contentWindow.postMessage(
          { type: 'VIBE_KEYBINDS_UPDATED', bindings: window.Vibe.getKeyBindings() },
          '*'
        );
      }
      frame.focus();
    } catch {}
  }

  function exitGameRunner() {
    stopIframeSilently();
    refreshAll(state.viewingEventId).then(() => ensureFocus());
  }

  async function handleVibeResult(msg) {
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

  function clearResultAutoAdvance() {
    clearInterval(state.resultAutoTimer);
    state.resultAutoTimer = null;
    state.resultAutoRemainingMs = 0;
  }

  function pauseResultAutoAdvance() {
    clearInterval(state.resultAutoTimer);
    state.resultAutoTimer = null;
  }

  function startResultAutoAdvance(durationMs) {
    clearResultAutoAdvance();
    state.resultAutoTotalMs = durationMs;
    state.resultAutoRemainingMs = durationMs;
    updateResultAutoUI();
    resumeResultAutoAdvance();
  }

  function resumeResultAutoAdvance() {
    if (state.resultAutoRemainingMs <= 0) return;
    clearInterval(state.resultAutoTimer);
    state.resultAutoTimer = setInterval(() => {
      state.resultAutoRemainingMs = Math.max(0, state.resultAutoRemainingMs - 100);
      updateResultAutoUI();
      if (state.resultAutoRemainingMs <= 0) {
        clearResultAutoAdvance();
        proceedAfterOlympicsResult();
      }
    }, 100);
  }

  function updateResultAutoUI() {
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    const secs = Math.ceil(state.resultAutoRemainingMs / 1000);
    const pct = state.resultAutoTotalMs > 0
      ? Math.max(0, Math.min(100, (state.resultAutoRemainingMs / state.resultAutoTotalMs) * 100))
      : 0;

    const labelEl = document.getElementById('result-auto-label');
    const fillEl = document.getElementById('result-auto-fill');
    if (fillEl) fillEl.style.width = `${pct}%`;

    if (labelEl) {
      if (t && t.status === 'finished') {
        labelEl.textContent = `🏆 Victory Podium starting in ${secs}s...`;
      } else if (t) {
        const nextM = t.matches[t.currentIndex];
        const who = nextM ? formatMatchPlayersText(ev, nextM.playerIds) : '';
        labelEl.textContent = nextM
          ? `⏭ Next up: ${nextM.gameTitle} (${who}) in ${secs}s...`
          : `🏆 Victory Podium in ${secs}s...`;
      }
    }
  }

  function proceedAfterOlympicsResult() {
    clearResultAutoAdvance();
    const ev = state.eventPayload?.event;
    const t = ev?.tournament;
    stopIframeSilently();
    if (!t || t.status === 'finished') {
      closeOlympicsStage();
      openVictoryScreen();
    } else {
      openOlympicsStage();
    }
  }

  // ============================================================
  // Post-Match 1-5 Star Voting Engine
  // ============================================================
  const STAR_LABELS = ['', 'Meh', 'Okay', 'Fun!', 'Awesome!', 'Banger!'];

  function renderStarsText(avg) {
    const rounded = Math.round(Number(avg) || 0);
    let out = '';
    for (let i = 1; i <= 5; i++) {
      out += i <= rounded ? '★' : '☆';
    }
    return out;
  }

  function resetResultVoting() {
    state.vote.active = false;
    state.vote.skipped = false;
    state.vote.gameId = null;
    state.vote.eventId = null;
    state.vote.players = [];
    const sec = document.getElementById('result-vote-section');
    if (sec) sec.classList.add('hidden');
  }

  function initResultVoting(run, preserveExisting) {
    const sec = document.getElementById('result-vote-section');
    if (!sec) return;
    if (!run || run.mode !== 'official' || !run.players || run.players.length === 0) {
      resetResultVoting();
      return;
    }

    const canPreserve =
      preserveExisting &&
      state.vote.active &&
      state.vote.gameId === run.game.id &&
      state.vote.eventId === run.eventId &&
      state.vote.players.length === run.players.length;

    if (!canPreserve) {
      const existingVotes = state.eventPayload?.perGame?.[run.game.id]?.rating?.votes || [];
      const prevByPlayer = new Map(existingVotes.map((v) => [v.playerId, v.stars]));

      state.vote.active = true;
      state.vote.skipped = false;
      state.vote.gameId = run.game.id;
      state.vote.eventId = run.eventId;
      state.vote.players = run.players.map((p) => {
        const prev = prevByPlayer.get(p.id);
        return {
          id: p.id,
          name: p.name,
          emoji: p.emoji,
          color: p.color,
          stars: prev ? Math.max(1, Math.min(5, Math.round(prev))) : 3,
          locked: false,
          hadPrev: Boolean(prev),
          saving: false,
        };
      });
    }

    // Prevent held buttons from the ending game from immediately locking a vote
    state.vote.prevPadLeft = Array(8).fill(true);
    state.vote.prevPadRight = Array(8).fill(true);
    state.vote.prevPadA = Array(8).fill(true);
    state.vote.prevPadB = Array(8).fill(true);
    state.vote.prevPadX = Array(8).fill(true);
    state.vote.nextRepeatAt = Array(8).fill(0);

    sec.classList.remove('hidden');
    renderResultVoting();
  }

  function renderResultVoting() {
    const sec = document.getElementById('result-vote-section');
    const cardsEl = document.getElementById('result-vote-cards');
    const hintEl = document.getElementById('result-vote-hint');
    const skipBtn = document.getElementById('btn-vote-skip');
    if (!sec || !cardsEl) return;

    const allLocked = state.vote.players.length > 0 && state.vote.players.every((p) => p.locked);
    const doneVoting = allLocked || state.vote.skipped;

    if (allLocked) {
      hintEl.textContent = '✅ All votes locked in! (Click any star to tweak)';
    } else if (state.vote.skipped) {
      hintEl.textContent = 'Voting skipped (Click any star to still cast a vote)';
    } else if (state.vote.players.length > 1) {
      hintEl.textContent = '◀ ▶ Pick Stars · A / Space / Enter to Lock In · X / S to Skip';
    } else {
      hintEl.textContent = '◀ ▶ or 1-5 Pick Stars · Press A / Space to Lock In · X / S to Skip';
    }

    if (skipBtn) {
      skipBtn.classList.toggle('hidden', doneVoting);
    }

    cardsEl.innerHTML = '';
    const firstUnlockedIdx = state.vote.players.findIndex((p) => !p.locked);

    state.vote.players.forEach((vp, idx) => {
      const card = document.createElement('div');
      card.className = `vote-player-card${vp.locked ? ' is-locked' : ''}${!doneVoting && idx === firstUnlockedIdx ? ' is-active-turn' : ''}`;

      const slotHint =
        state.vote.players.length > 1
          ? idx === 0
            ? 'P1 · A/D + Space'
            : idx === 1
            ? 'P2 · ◀/▶ + Enter'
            : `P${idx + 1} · Pad ${idx + 1}`
          : '◀ / ▶ + A';

      const starsHtml = [1, 2, 3, 4, 5]
        .map((n) => {
          const filled = n <= vp.stars;
          return `<button type="button" class="vote-star-btn${filled ? ' filled' : ''}${n === vp.stars ? ' current' : ''}" data-star="${n}" title="Rate ${n} star${n === 1 ? '' : 's'} (${STAR_LABELS[n]})">★</button>`;
        })
        .join('');

      const statusText = vp.locked
        ? `✅ VOTED ${vp.stars}/5 · ${STAR_LABELS[vp.stars]}`
        : `${vp.stars}/5 · ${STAR_LABELS[vp.stars]}${vp.hadPrev ? ' (Prev)' : ''}`;

      card.innerHTML = `
        <div class="vote-player-top">
          <span class="avatar-circle vote-avatar" style="border-color:${escapeAttr(vp.color)}">${escapeHtml(vp.emoji)}</span>
          <div class="vote-player-meta">
            <div class="vote-player-name">${escapeHtml(vp.name)}</div>
            <div class="vote-player-ctrl">${escapeHtml(slotHint)}</div>
          </div>
          <button type="button" class="arcade-btn btn-xs ${vp.locked ? 'btn-secondary' : 'btn-gold'} vote-lock-btn">
            ${vp.locked ? '✏️ Edit' : '✓ Lock'}
          </button>
        </div>
        <div class="vote-stars-row">${starsHtml}</div>
        <div class="vote-status-line">${escapeHtml(statusText)}</div>
      `;

      card.querySelectorAll('.vote-star-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const n = Number(btn.getAttribute('data-star'));
          setPlayerVoteStars(idx, n, true);
        });
      });

      card.querySelector('.vote-lock-btn').addEventListener('click', () => {
        togglePlayerVoteLock(idx, !vp.locked);
      });

      cardsEl.appendChild(card);
    });
  }

  function adjustPlayerVoteStars(slotIdx, delta) {
    const vp = state.vote.players[slotIdx];
    if (!vp) return;
    const next = Math.max(1, Math.min(5, vp.stars + delta));
    if (next === vp.stars) {
      sfx.starTick(next);
      return;
    }
    vp.stars = next;
    sfx.starTick(next);
    renderResultVoting();
  }

  function setPlayerVoteStars(slotIdx, stars, lockImmediately) {
    const vp = state.vote.players[slotIdx];
    if (!vp) return;
    const clamped = Math.max(1, Math.min(5, Math.round(Number(stars) || 3)));
    vp.stars = clamped;
    if (lockImmediately) {
      vp.locked = true;
      sfx.voteLock();
      renderResultVoting();
      savePlayerVote(slotIdx);
      checkAllVotesFinished();
    } else {
      sfx.starTick(clamped);
      renderResultVoting();
    }
  }

  function togglePlayerVoteLock(slotIdx, lock) {
    const vp = state.vote.players[slotIdx];
    if (!vp) return;
    vp.locked = Boolean(lock);
    if (vp.locked) {
      sfx.voteLock();
      renderResultVoting();
      savePlayerVote(slotIdx);
      checkAllVotesFinished();
    } else {
      sfx.back();
      pauseResultAutoAdvance();
      updateResultAutoLabelForVoting();
      renderResultVoting();
    }
  }

  async function savePlayerVote(slotIdx) {
    const vp = state.vote.players[slotIdx];
    if (!vp || !state.vote.eventId || !state.vote.gameId) return;
    vp.saving = true;
    try {
      const res = await api(`/api/events/${encodeURIComponent(state.vote.eventId)}/ratings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          gameId: state.vote.gameId,
          ratings: [{ playerId: vp.id, stars: vp.stars }],
        }),
      });
      if (state.eventPayload && state.eventPayload.event?.id === state.vote.eventId) {
        state.eventPayload.perGame = res.perGame;
        state.eventPayload.gameRankings = res.gameRankings;
        state.eventPayload.bonusAwards = res.bonusAwards;
        state.eventPayload.totalVotes = res.totalVotes;
        renderDashboard();
      }
    } catch (err) {
      showToast(`Could not save rating: ${err.message}`);
    } finally {
      vp.saving = false;
    }
  }

  function updateResultAutoLabelForVoting() {
    const isOlympics = Boolean(state.running?.tournamentMatchId && state.eventPayload?.event?.tournament);
    if (!isOlympics) return;
    const labelEl = document.getElementById('result-auto-label');
    const fillEl = document.getElementById('result-auto-fill');
    if (labelEl) {
      labelEl.textContent = '⭐ Cast your star votes above to advance (or press Skip / Continue)';
    }
    if (fillEl) {
      fillEl.style.width = '100%';
    }
  }

  function finishVotingPhase(autoMs) {
    padNav.prevA = true; // Prevent the vote-lock A press from double-activating a button on the same frame
    padNav.prevB = true;
    const isOlympics = Boolean(state.running?.tournamentMatchId && state.eventPayload?.event?.tournament);
    if (isOlympics) {
      startResultAutoAdvance(autoMs);
      ensureFocus(document.getElementById('btn-result-next'));
    } else {
      ensureFocus(document.getElementById('btn-result-done'));
    }
  }

  function checkAllVotesFinished() {
    if (!state.vote.active) return;
    const allLocked = state.vote.players.length > 0 && state.vote.players.every((p) => p.locked);
    if (allLocked) {
      sfx.notify();
      renderResultVoting();
      finishVotingPhase(3000);
    }
  }

  function skipResultVoting() {
    if (!state.vote.active || state.vote.skipped) return;
    state.vote.skipped = true;
    sfx.back();
    renderResultVoting();
    finishVotingPhase(3500);
  }

  function showResultOverlay(run, rawScores, winnerIndex, summary, wasOverride) {
    sfx.notify();
    clearResultAutoAdvance();

    const badge = document.getElementById('result-badge');
    if (run.mode === 'official') {
      badge.textContent = wasOverride
        ? "⚖️ JUDGE'S OVERRIDE SAVED"
        : run.tournamentMatchId
        ? '🏁 TOURNAMENT SCORE RECORDED'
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

    // Initialize 1-5 star voting for official runs (Tournament & standalone Official)
    initResultVoting(run, Boolean(wasOverride));
    const votingPending =
      state.vote.active &&
      !state.vote.skipped &&
      state.vote.players.some((p) => !p.locked);

    const isOlympics = Boolean(run.tournamentMatchId && state.eventPayload?.event?.tournament);
    const nextBtn = document.getElementById('btn-result-next');
    const againBtn = document.getElementById('btn-result-again');
    const overrideBtn = document.getElementById('btn-result-override');
    const doneBtn = document.getElementById('btn-result-done');
    const autoWrap = document.getElementById('result-auto-wrap');

    if (isOlympics) {
      // Guided Olympics mode: wait for star votes before auto-advancing
      const t = state.eventPayload.event.tournament;
      againBtn.classList.add('hidden');
      overrideBtn.classList.add('hidden');
      doneBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      autoWrap.classList.remove('hidden');
      nextBtn.textContent = t.status === 'finished' ? '🏆 Go to Victory Podium' : '▶ Next Players Now';
      if (votingPending) {
        updateResultAutoLabelForVoting();
      } else {
        startResultAutoAdvance(3500);
      }
    } else {
      againBtn.classList.remove('hidden');
      overrideBtn.classList.toggle('hidden', run.mode !== 'official');
      doneBtn.classList.remove('hidden');
      nextBtn.classList.add('hidden');
      autoWrap.classList.add('hidden');
    }

    document.getElementById('overlay-abort').classList.add('hidden');
    document.getElementById('overlay-override').classList.add('hidden');
    document.getElementById('overlay-result').classList.remove('hidden');
    if (votingPending) {
      if (currentFocus) {
        currentFocus.classList.remove('tv-focused');
        currentFocus = null;
      }
    } else {
      ensureFocus(isOlympics ? nextBtn : doneBtn);
    }
  }

  function openOverrideOverlay() {
    const run = state.running;
    if (!run || run.mode !== 'official') return;

    pauseResultAutoAdvance();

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
    if (
      !document.getElementById('overlay-result').classList.contains('hidden') &&
      state.running?.tournamentMatchId &&
      !isResultVotingActive()
    ) {
      resumeResultAutoAdvance();
    }
    if (!isResultVotingActive()) {
      ensureFocus();
    }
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
      const sorted = [...entries].sort((a, b) => b.score - a.score);
      if (sorted[0].score > sorted[1].score) {
        winnerIdx = sorted[0].playerIndex;
      }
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
    if (e.data.type === 'VIBE_RESULT' || e.data.type === 'SLOP_RESULT') {
      handleVibeResult(e.data);
    } else if (e.data.type === 'VIBE_ABORT' || e.data.type === 'SLOP_ABORT') {
      if (isGameActivelyPlaying()) {
        openAbortOverlay();
      }
    } else if (e.data.type === 'VIBE_KEYBINDS_UPDATED' || e.data.type === 'SLOP_KEYBINDS_UPDATED') {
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

  function resetEventForm() {
    state.editingEventId = null;
    const card = document.getElementById('new-event-card');
    card.classList.remove('editing-event');
    card.classList.toggle('hidden', Boolean(STANDALONE));
    document.getElementById('event-form-banner').classList.add('hidden');
    document.getElementById('input-new-event').value = '';
    document.getElementById('input-power-slider').value = '2';
    document.getElementById('input-machine-note').value = '';
    document.getElementById('input-max-duration').value = '120';
    document.getElementById('input-max-parallel').value = '2';
    document.getElementById('input-event-style').value = 'freeform';
    document.getElementById('input-event-theme').value = '';
    document.getElementById('btn-create-event').textContent = '➕ Create Event';
    document.getElementById('btn-create-event').classList.remove('btn-gold');
    document.getElementById('btn-create-event').classList.add('btn-cyan');
    syncPowerSliderUI();
  }

  function enterEditEventMode(ev) {
    state.editingEventId = ev.id;
    const card = document.getElementById('new-event-card');
    card.classList.remove('hidden');
    card.classList.add('editing-event');
    document.getElementById('event-form-banner').classList.remove('hidden');
    document.getElementById('event-form-banner-text').textContent = `✏️ EDITING EVENT: ${ev.name.toUpperCase()}`;

    const s = ev.settings || {};
    document.getElementById('input-new-event').value = ev.name || '';
    document.getElementById('input-power-slider').value = String(Math.max(0, Math.min(5, Number(s.powerTier ?? 2))));
    document.getElementById('input-machine-note').value = s.machineNote || '';
    const durSel = document.getElementById('input-max-duration');
    const durVal = String(Number(s.maxDurationSeconds ?? 120) || 120);
    if (!Array.from(durSel.options).some((o) => o.value === durVal)) {
      const opt = document.createElement('option');
      opt.value = durVal;
      opt.textContent = `⏱️ ${durVal} sec`;
      durSel.appendChild(opt);
    }
    durSel.value = durVal;

    const parSel = document.getElementById('input-max-parallel');
    const parVal = String(Math.max(1, Math.min(8, Number(s.maxParallelPlayers ?? 2) || 2)));
    if (!Array.from(parSel.options).some((o) => o.value === parVal)) {
      const opt = document.createElement('option');
      opt.value = parVal;
      opt.textContent = `${parVal} Players`;
      parSel.appendChild(opt);
    }
    parSel.value = parVal;

    document.getElementById('input-event-style').value = s.stylePreset || 'freeform';
    document.getElementById('input-event-theme').value = s.themeNote || '';
    document.getElementById('btn-create-event').textContent = '💾 Save Event';
    document.getElementById('btn-create-event').classList.remove('btn-cyan');
    document.getElementById('btn-create-event').classList.add('btn-gold');
    syncPowerSliderUI();
    ensureFocus(document.getElementById('input-new-event'));
  }

  function openEventsModal() {
    document.getElementById('standalone-events-box').classList.toggle('hidden', !STANDALONE);
    resetEventForm();
    document.getElementById('modal-events').classList.remove('hidden');
    renderEventsModal();
    ensureFocus(
      STANDALONE
        ? document.getElementById('btn-standalone-clear-scores')
        : document.getElementById('input-new-event')
    );
  }

  function closeEventsModal() {
    state.editingEventId = null;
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
      const durSec = Number(ev.settings?.maxDurationSeconds ?? 120) || 120;
      const maxPar = Number(ev.settings?.maxParallelPlayers ?? 2) || 2;
      const specParts = [
        `${tierInfo.icon} ${tierInfo.label}`,
        `⏱️ ${formatDurationShort(durSec)}`,
        `🎮 up to ${maxPar}P`,
      ];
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

      const btnEdit = document.createElement('button');
      btnEdit.className = 'arcade-btn btn-sm btn-secondary';
      btnEdit.setAttribute('data-nav', '');
      btnEdit.textContent = '✏️ Edit';
      btnEdit.title = 'Edit event name, hardware tier, max match length, and player capacity';
      btnEdit.addEventListener('click', () => enterEditEventMode(ev));
      actions.appendChild(btnEdit);

      if (!STANDALONE) {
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

        const btnExport = document.createElement('button');
        btnExport.className = 'arcade-btn btn-sm btn-magenta';
        btnExport.setAttribute('data-nav', '');
        btnExport.textContent = '📦 Export HTML';
        btnExport.title = 'Download a standalone single-file offline web page of this entire event';
        btnExport.addEventListener('click', () => exportEventPage(ev.id, ev.name));
        actions.appendChild(btnExport);
      }

      const btnStatus = document.createElement('button');
      btnStatus.className = 'arcade-btn btn-sm btn-secondary';
      btnStatus.setAttribute('data-nav', '');
      btnStatus.textContent = ev.status === 'archived' ? '🔓 Reopen' : '📥 Archive';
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

  async function saveEventFromModal() {
    const input = document.getElementById('input-new-event');
    const name = input.value.trim();
    if (!name) {
      showToast('Enter an event name (e.g. Christmas 2026)');
      ensureFocus(input);
      return;
    }
    const powerTier = Number(document.getElementById('input-power-slider').value);
    const machineNote = document.getElementById('input-machine-note').value.trim();
    const maxDurationSeconds = Number(document.getElementById('input-max-duration').value) || 120;
    const maxParallelPlayers = Number(document.getElementById('input-max-parallel').value) || 2;
    const stylePreset = document.getElementById('input-event-style').value;
    const themeNote = document.getElementById('input-event-theme').value.trim();

    try {
      if (state.editingEventId) {
        const targetId = state.editingEventId;
        const res = await api(`/api/events/${encodeURIComponent(targetId)}/settings`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name,
            powerTier,
            machineNote,
            maxDurationSeconds,
            maxParallelPlayers,
            stylePreset,
            themeNote,
          }),
        });
        sfx.notify();
        showToast(`Saved "${res.event.name}"!`);
        resetEventForm();
        await refreshAll(state.viewingEventId);
        renderEventsModal();
      } else {
        const res = await api('/api/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name,
            activate: true,
            powerTier,
            machineNote,
            maxDurationSeconds,
            maxParallelPlayers,
            stylePreset,
            themeNote,
          }),
        });
        sfx.notify();
        showToast(`Created "${res.event.name}"!`);
        await refreshAll(res.event.id);
        closeEventsModal();
      }
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  // ============================================================
  // Animated Two-Part Victory Podium (Players + Game of the Night)
  // ============================================================
  function buildGameVictoryView(payload) {
    const gameRankings = payload.gameRankings || [];
    const rated = gameRankings.filter((g) => g.voteCount > 0);
    const stage = document.getElementById('game-podium-stage');
    const listEl = document.getElementById('game-ranking-list');
    stage.innerHTML = '';
    listEl.innerHTML = '';

    const colByPlace = {};
    if (rated.length === 0) {
      stage.innerHTML = `<div class="empty-state" style="max-width:640px">No games have been rated yet!<br/><span style="font-size:16px;color:var(--muted)">Play Official matches and cast 1–5 star votes to crown the Game of the Night.</span></div>`;
    } else {
      const top3 = [
        { place: 2, entry: rated[1] || null },
        { place: 1, entry: rated[0] || null },
        { place: 3, entry: rated[2] || null },
      ];
      for (const slot of top3) {
        if (!slot.entry) continue;
        const g = slot.entry;
        const col = document.createElement('div');
        col.className = `podium-col game-podium-col place-${slot.place}`;
        col.innerHTML = `
          <div class="podium-player">
            ${slot.place === 1 ? '<div class="podium-crown">👑</div>' : ''}
            <div class="game-podium-badge">
              <span class="game-podium-avg" data-target-stars="${(g.averageStars || 0).toFixed(2)}">0.0 ★</span>
              <span class="game-podium-stars">${renderStarsText(g.averageStars)}</span>
            </div>
            <div class="podium-name game-podium-title">${escapeHtml(g.gameTitle)}</div>
            <div class="game-podium-author">by ${escapeHtml(g.author)} · ${g.voteCount} vote${g.voteCount === 1 ? '' : 's'}</div>
          </div>
          <div class="podium-pillar">#${slot.place}</div>
        `;
        stage.appendChild(col);
        colByPlace[slot.place] = col;
      }
    }

    // Full Game Ranking List (all games: rated first, then unrated)
    if (gameRankings.length > 0) {
      gameRankings.forEach((g) => {
        const row = document.createElement('div');
        row.className = `game-rank-row${g.rank === 1 ? ' rank-1' : g.rank === 2 ? ' rank-2' : g.rank === 3 ? ' rank-3' : ''}${g.voteCount === 0 ? ' unrated' : ''}`;
        const medal =
          g.rank === 1
            ? '🥇'
            : g.rank === 2
            ? '🥈'
            : g.rank === 3
            ? '🥉'
            : g.rank
            ? `#${g.rank}`
            : '—';
        const voterPills = (g.votes || [])
          .map((v) => `<span class="gr-voter" title="${escapeAttr(v.name)}: ${v.stars}/5">${escapeHtml(v.emoji)}${v.stars}★</span>`)
          .join('');
        const ratingCol =
          g.voteCount > 0
            ? `<div class="gr-rating"><span class="gr-stars">${renderStarsText(g.averageStars)}</span><span class="gr-avg">${(g.averageStars || 0).toFixed(1)}</span><span class="gr-votes">(${g.voteCount})</span></div>`
            : `<div class="gr-rating unrated">Unrated</div>`;

        row.innerHTML = `
          <div class="gr-rank">${medal}</div>
          <div class="gr-info">
            <div class="gr-title">${escapeHtml(g.gameTitle)} <span class="gr-author">by ${escapeHtml(g.author)}</span></div>
            ${voterPills ? `<div class="gr-voters">${voterPills}</div>` : ''}
          </div>
          ${ratingCol}
        `;
        listEl.appendChild(row);
      });
    }

    return { colByPlace, ratedCount: rated.length };
  }

  function revealGamePodium(colByPlace, ratedCount) {
    clearVictoryTimers();
    if (ratedCount === 0) return;

    const revealOrder = [
      { place: 3, delay: 200 },
      { place: 2, delay: 650 },
      { place: 1, delay: 1150 },
    ];
    if (ratedCount === 1 && colByPlace[1]) {
      state.victoryTimers.push(
        setTimeout(() => {
          colByPlace[1].classList.add('revealed');
          animateStars(colByPlace[1].querySelector('.game-podium-avg'));
          sfx.fanfare();
          burstConfetti();
        }, 200)
      );
      return;
    }

    for (const step of revealOrder) {
      const col = colByPlace[step.place];
      if (!col) continue;
      const t = setTimeout(() => {
        col.classList.add('revealed');
        animateStars(col.querySelector('.game-podium-avg'));
        if (step.place === 1) {
          sfx.fanfare();
          burstConfetti();
        } else {
          playTone(step.place === 3 ? 392 : 494, 0.14, 'square', 0.08);
        }
      }, step.delay);
      state.victoryTimers.push(t);
    }
  }

  function setVictoryTab(tab) {
    const payload = state.eventPayload;
    if (!payload) return;
    state.victoryTab = tab === 'games' ? 'games' : 'players';

    const isGames = state.victoryTab === 'games';
    document.getElementById('victory-players-view').classList.toggle('hidden', isGames);
    document.getElementById('victory-games-view').classList.toggle('hidden', !isGames);

    const tabP = document.getElementById('btn-victory-tab-players');
    const tabG = document.getElementById('btn-victory-tab-games');
    tabP.classList.toggle('active', !isGames);
    tabP.classList.toggle('btn-gold', !isGames);
    tabP.classList.toggle('btn-secondary', isGames);
    tabG.classList.toggle('active', isGames);
    tabG.classList.toggle('btn-gold', isGames);
    tabG.classList.toggle('btn-secondary', !isGames);

    const eyebrow = document.getElementById('victory-eyebrow');
    if (eyebrow) {
      eyebrow.textContent = isGames
        ? '⭐ VIBEATHLON GAME OF THE NIGHT AWARDS ⭐'
        : '🏆 VIBEATHLON CHAMPIONSHIP RESULTS 🏆';
    }

    const switchBtn = document.getElementById('btn-victory-switch');
    if (switchBtn) {
      switchBtn.textContent = isGames ? '← 🏆 Player Champions' : '⭐ Reveal Best Games →';
    }

    if (isGames) {
      const { colByPlace, ratedCount } = buildGameVictoryView(payload);
      if (!state.victoryGamesRevealed) {
        state.victoryGamesRevealed = true;
        revealGamePodium(colByPlace, ratedCount);
      } else {
        Object.values(colByPlace).forEach((col) => {
          col.classList.add('revealed');
          const el = col.querySelector('.game-podium-avg');
          if (el) {
            const target = Number(el.getAttribute('data-target-stars')) || 0;
            el.textContent = `${target.toFixed(1)} ★`;
          }
        });
      }
    }
  }

  function openVictoryScreen() {
    const payload = state.eventPayload;
    if (!payload || !payload.event) return;

    const ev = payload.event;
    const lb = payload.leaderboard || [];
    const ratedGames = (payload.gameRankings || []).filter((g) => g.voteCount > 0);
    document.getElementById('victory-event-title').textContent = ev.name.toUpperCase();

    const tabG = document.getElementById('btn-victory-tab-games');
    if (tabG) {
      tabG.textContent =
        ratedGames.length > 0
          ? `⭐ Game of the Night (${ratedGames.length})`
          : '⭐ Game of the Night';
    }

    const archiveBtn = document.getElementById('btn-victory-archive');
    archiveBtn.classList.toggle('hidden', ev.status === 'archived');
    document.getElementById('btn-victory-export').classList.toggle('hidden', Boolean(STANDALONE));

    state.victoryTab = 'players';
    state.victoryGamesRevealed = false;
    document.getElementById('victory-players-view').classList.remove('hidden');
    document.getElementById('victory-games-view').classList.add('hidden');
    const eyebrow = document.getElementById('victory-eyebrow');
    if (eyebrow) eyebrow.textContent = '🏆 VIBEATHLON CHAMPIONSHIP RESULTS 🏆';
    const tabP = document.getElementById('btn-victory-tab-players');
    if (tabP && tabG) {
      tabP.classList.add('active', 'btn-gold');
      tabP.classList.remove('btn-secondary');
      tabG.classList.remove('active', 'btn-gold');
      tabG.classList.add('btn-secondary');
    }
    const switchBtn = document.getElementById('btn-victory-switch');
    if (switchBtn) {
      switchBtn.textContent = '⭐ Reveal Best Games →';
      switchBtn.classList.toggle('hidden', ev.games.length === 0);
    }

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

    const bonusEl = document.getElementById('bonus-callouts');
    bonusEl.innerHTML = '';
    const bonuses = payload.bonusAwards || [];
    for (const b of bonuses.slice(0, 5)) {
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
    ensureFocus(
      ratedGames.length > 0
        ? document.getElementById('btn-victory-switch')
        : document.getElementById('btn-victory-close')
    );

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

  function animateStars(el) {
    if (!el) return;
    const target = Number(el.getAttribute('data-target-stars')) || 0;
    const start = performance.now();
    const dur = 700;
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const val = target * (1 - Math.pow(1 - p, 3));
      el.textContent = `${val.toFixed(1)} ★`;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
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
      if (frame % 180 === 0 && confettiPieces.length < 240) burstConfetti();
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
    if (STANDALONE) {
      ssePill.textContent = '📦 OFFLINE STANDALONE';
      ssePill.classList.add('live');
      return;
    }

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
      const closeEs = () => {
        try { es.close(); } catch {}
      };
      window.addEventListener('beforeunload', closeEs);
      window.addEventListener('pagehide', closeEs);
    } catch {
      ssePill.textContent = '● POLLING';
    }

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

  function formatDurationShort(secs) {
    const s = Math.max(1, Math.round(Number(secs) || 120));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m === 0) return `${r}s`;
    return r === 0 ? `${m}m` : `${m}:${String(r).padStart(2, '0')}`;
  }

  function getGamePlayerRange(game) {
    let minP = Number(game?.minPlayers);
    let maxP = Number(game?.maxPlayers);
    if (!Number.isFinite(minP) || !Number.isFinite(maxP)) {
      const raw = String(game?.playerMode || '1-2P').trim().toUpperCase().replace(/[–—]/g, '-');
      const r = raw.match(/(\d+)\s*-\s*(\d+)/);
      const s = raw.match(/(\d+)/);
      if (r) { minP = Number(r[1]); maxP = Number(r[2]); }
      else if (s) { minP = Number(s[1]); maxP = Number(s[1]); }
      else { minP = 1; maxP = 2; }
    }
    minP = Math.max(1, Math.min(8, Math.round(minP)));
    maxP = Math.max(minP, Math.min(8, Math.round(maxP)));
    return { minPlayers: minP, maxPlayers: maxP, playerMode: minP === maxP ? `${minP}P` : `${minP}-${maxP}P` };
  }

  // ============================================================
  // Wire UI Events & Boot
  // ============================================================
  function openKeyConfigOverlay() {
    if (window.Vibe && typeof window.Vibe.openKeyConfig === 'function') {
      window.Vibe.openKeyConfig();
    }
  }

  function bindUI() {
    document.getElementById('btn-start-tournament').addEventListener('click', openTournamentModal);
    document.getElementById('btn-events').addEventListener('click', openEventsModal);
    document.getElementById('btn-add-player').addEventListener('click', () => openPlayerModal(false, null));
    document.getElementById('btn-manage-players').addEventListener('click', openManagePlayersModal);
    document.getElementById('btn-manage-add-player').addEventListener('click', () => {
      state.returnToManageAfterPlayer = true;
      openPlayerModal(false, null);
    });
    document.getElementById('btn-finish-event').addEventListener('click', openVictoryScreen);
    document.getElementById('btn-key-config').addEventListener('click', openKeyConfigOverlay);

    // Copy Upload URL button + easy click-to-select on URL text
    const copyUrlBtn = document.getElementById('btn-copy-upload-url');
    if (copyUrlBtn) {
      let copyResetTimer = null;
      copyUrlBtn.addEventListener('click', async () => {
        const url = getUploadUrl();
        let copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            copied = true;
          }
        } catch {}
        if (!copied) {
          try {
            const ta = document.createElement('textarea');
            ta.value = url;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            copied = document.execCommand('copy');
            document.body.removeChild(ta);
          } catch {}
        }
        if (copied) {
          sfx.select();
          copyUrlBtn.textContent = '✅ Copied!';
          clearTimeout(copyResetTimer);
          copyResetTimer = setTimeout(() => {
            copyUrlBtn.textContent = '📋 Copy URL';
          }, 2000);
          showToast(`📋 Copied ${url}`);
        } else {
          showToast('Select the URL text to copy it.');
        }
      });
    }

    const uploadUrlEl = document.getElementById('upload-url');
    if (uploadUrlEl) {
      uploadUrlEl.addEventListener('dblclick', () => {
        try {
          const range = document.createRange();
          range.selectNodeContents(uploadUrlEl);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        } catch {}
      });
    }

    // Tournament Banner & Setup Modal
    document.getElementById('btn-tb-play').addEventListener('click', resumeAndEnterOlympics);
    document.getElementById('btn-tb-host').addEventListener('click', () => openHostMenu('banner'));

    document.getElementById('btn-tourney-shuffle').addEventListener('click', () => {
      state.tourneyShuffle = !state.tourneyShuffle;
      if (state.eventPayload?.event) renderTournamentPreview(state.eventPayload.event);
    });
    document.getElementById('btn-tourney-games-all').addEventListener('click', () => {
      const ev = state.eventPayload?.event;
      if (!ev) return;
      state.tourneyGameIds = new Set(ev.games.map((g) => g.id));
      renderTournamentPreview(ev);
    });
    document.getElementById('btn-tourney-games-none').addEventListener('click', () => {
      const ev = state.eventPayload?.event;
      if (!ev) return;
      state.tourneyGameIds = new Set();
      renderTournamentPreview(ev);
    });
    document.getElementById('btn-tourney-players-all').addEventListener('click', () => {
      const ev = state.eventPayload?.event;
      if (!ev) return;
      state.tourneyPlayerIds = new Set(ev.players.map((p) => p.id));
      renderTournamentPreview(ev);
    });
    document.getElementById('btn-tourney-players-none').addEventListener('click', () => {
      const ev = state.eventPayload?.event;
      if (!ev) return;
      state.tourneyPlayerIds = new Set();
      renderTournamentPreview(ev);
    });
    document.getElementById('btn-tourney-go').addEventListener('click', confirmStartTournament);

    // Selective Export Modal
    document.getElementById('btn-export-games-all').addEventListener('click', () => {
      if (!state.exportEvent) return;
      state.exportGameIds = new Set(state.exportEvent.games.map((g) => g.id));
      renderExportModal();
    });
    document.getElementById('btn-export-games-none').addEventListener('click', () => {
      if (!state.exportEvent) return;
      state.exportGameIds = new Set();
      renderExportModal();
    });
    document.getElementById('btn-export-players-all').addEventListener('click', () => {
      if (!state.exportEvent) return;
      state.exportPlayerIds = new Set(state.exportEvent.players.map((p) => p.id));
      renderExportModal();
    });
    document.getElementById('btn-export-players-none').addEventListener('click', () => {
      if (!state.exportEvent) return;
      state.exportPlayerIds = new Set();
      renderExportModal();
    });
    document.getElementById('btn-export-toggle-scores').addEventListener('click', () => {
      state.exportIncludeScores = !state.exportIncludeScores;
      renderExportModal();
    });
    document.getElementById('btn-export-download').addEventListener('click', triggerSelectedEventExport);

    // Host Meta Menu
    document.getElementById('btn-host-resume').addEventListener('click', closeHostMenu);
    document.getElementById('btn-host-pause').addEventListener('click', pauseTournamentForFreePlay);
    document.getElementById('btn-host-skip').addEventListener('click', skipTournamentMatch);
    document.getElementById('btn-host-replay').addEventListener('click', () => {
      const run = state.running;
      document.getElementById('modal-host-menu').classList.add('hidden');
      if (run) {
        loadGameIntoIframe();
      } else {
        openOlympicsStage();
      }
    });
    document.getElementById('btn-host-override').addEventListener('click', () => {
      document.getElementById('modal-host-menu').classList.add('hidden');
      openOverrideOverlay();
    });
    document.getElementById('btn-host-finish').addEventListener('click', finishTournamentEarly);
    document.getElementById('btn-host-cancel').addEventListener('click', stopTournament);

    // Admin Edit/Delete/Download Game
    document.getElementById('btn-launch-download').addEventListener('click', () => {
      if (state.selectedGame) downloadSingleGame(state.selectedGame);
    });
    document.getElementById('btn-launch-edit').addEventListener('click', openEditGameModal);
    document.getElementById('btn-launch-delete').addEventListener('click', handleDeleteSelectedGame);
    document.querySelectorAll('[data-edit-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        const range = getGamePlayerRange({ playerMode: b.getAttribute('data-edit-mode') });
        state.editMinP = range.minPlayers;
        state.editMaxP = range.maxPlayers;
        syncEditModeButtons();
      });
    });
    document.getElementById('edit-game-minp').addEventListener('change', (e) => {
      state.editMinP = Number(e.target.value) || 1;
      if (state.editMaxP < state.editMinP) state.editMaxP = state.editMinP;
      syncEditModeButtons();
    });
    document.getElementById('edit-game-maxp').addEventListener('change', (e) => {
      state.editMaxP = Number(e.target.value) || 1;
      if (state.editMinP > state.editMaxP) state.editMinP = state.editMaxP;
      syncEditModeButtons();
    });
    document.getElementById('btn-edit-game-save').addEventListener('click', saveEditGame);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => handleBack(false));
    });

    // Add / Edit Player Modal
    document.getElementById('btn-randomize-avatar').addEventListener('click', randomizeAvatar);
    document.getElementById('btn-save-player').addEventListener('click', submitPlayerForm);
    document.getElementById('btn-delete-player').addEventListener('click', handleDeleteEditingPlayer);
    document.getElementById('input-custom-emoji').addEventListener('input', (e) => {
      const val = e.target.value.trim();
      if (val) {
        state.pickedEmoji = val.slice(0, 8);
        syncAvatarPreview();
      }
    });

    // Launch Modal
    document.getElementById('btn-launch-practice').addEventListener('click', () => startGameRun('practice'));
    document.getElementById('btn-launch-official').addEventListener('click', () => startGameRun('official'));
    document.getElementById('btn-launch-add-player').addEventListener('click', () => openPlayerModal(true, null));

    // Events Modal + Standalone Offline Reset Controls
    document.getElementById('btn-create-event').addEventListener('click', saveEventFromModal);
    document.getElementById('btn-cancel-event-edit').addEventListener('click', resetEventForm);
    document.getElementById('input-power-slider').addEventListener('input', syncPowerSliderUI);
    document.querySelectorAll('#power-ticks .power-tick').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('input-power-slider').value = btn.getAttribute('data-tier');
        syncPowerSliderUI();
      });
    });

    document.getElementById('btn-standalone-clear-scores').addEventListener('click', async () => {
      if (!STANDALONE) return;
      STANDALONE.clearScoresForFreshPlay();
      sfx.notify();
      showToast('🔄 Scores cleared — ready for a fresh tournament at home!');
      await refreshAll(state.viewingEventId);
      closeEventsModal();
    });
    document.getElementById('btn-standalone-restore').addEventListener('click', async () => {
      if (!STANDALONE) return;
      STANDALONE.resetToOriginalSnapshot();
      sfx.notify();
      showToast('↺ Restored original party snapshot!');
      await refreshAll(state.viewingEventId);
      closeEventsModal();
    });

    // Game Runner Overlays
    document.getElementById('btn-resume-game').addEventListener('click', resumeGame);
    document.getElementById('btn-abort-keys').addEventListener('click', openKeyConfigOverlay);
    document.getElementById('btn-abort-override').addEventListener('click', openOverrideOverlay);
    document.getElementById('btn-abort-host').addEventListener('click', () => openHostMenu('abort'));
    document.getElementById('btn-abort-exit').addEventListener('click', exitGameRunner);

    document.getElementById('btn-result-next').addEventListener('click', proceedAfterOlympicsResult);
    document.getElementById('btn-result-again').addEventListener('click', loadGameIntoIframe);
    document.getElementById('btn-result-override').addEventListener('click', openOverrideOverlay);
    document.getElementById('btn-result-done').addEventListener('click', exitGameRunner);
    document.getElementById('btn-vote-skip').addEventListener('click', skipResultVoting);

    document.getElementById('btn-override-save').addEventListener('click', saveJudgeOverride);
    document.getElementById('btn-override-cancel').addEventListener('click', closeOverrideOverlay);

    // Victory Podium (Two-Part: Players + Game of the Night)
    document.getElementById('btn-victory-tab-players').addEventListener('click', () => setVictoryTab('players'));
    document.getElementById('btn-victory-tab-games').addEventListener('click', () => setVictoryTab('games'));
    document.getElementById('btn-victory-switch').addEventListener('click', () => {
      setVictoryTab(state.victoryTab === 'games' ? 'players' : 'games');
      ensureFocus(document.getElementById('btn-victory-switch'));
    });
    document.getElementById('btn-replay-fanfare').addEventListener('click', () => {
      sfx.fanfare();
      burstConfetti();
    });
    document.getElementById('btn-victory-export').addEventListener('click', () => {
      const ev = state.eventPayload?.event;
      if (ev) exportEventPage(ev.id, ev.name);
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
