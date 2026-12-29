/**
 * Vibeathlon Game SDK (vibe-sdk.js)
 * Zero-dependency input, remappable keyboard controls, audio, and tournament score reporting.
 */
(function (global) {
  'use strict';

  const DEADZONE = 0.22;
  const STORAGE_KEY = 'vibeathlon_keybinds_v1';
  const LEGACY_STORAGE_KEY = 'slopathlon_keybinds_v1';

  const DEFAULT_BINDINGS = {
    p1: {
      up: 'KeyW',
      down: 'KeyS',
      left: 'KeyA',
      right: 'KeyD',
      a: 'Space',
      b: 'ShiftLeft',
      start: 'Digit1',
    },
    p2: {
      up: 'ArrowUp',
      down: 'ArrowDown',
      left: 'ArrowLeft',
      right: 'ArrowRight',
      a: 'Enter',
      b: 'ShiftRight',
      start: 'Digit2',
    },
  };

  const ACTION_META = [
    { key: 'up', label: 'Up' },
    { key: 'down', label: 'Down' },
    { key: 'left', label: 'Left' },
    { key: 'right', label: 'Right' },
    { key: 'a', label: 'A (Primary)' },
    { key: 'b', label: 'B (Secondary)' },
    { key: 'start', label: 'Start' },
  ];

  const keys = Object.create(null);
  let bindings = loadBindings();
  let audioCtx = null;
  let finishedOnce = false;
  let abortHoldFrames = 0;
  let abortSent = false;
  let bridgedPads = [];
  let gamepadApiBlocked = false;

  // Key Config Modal state
  let configOverlay = null;
  let listeningTarget = null; // { pKey: 'p1'|'p2', action: string, btn: HTMLElement }

  function cloneBindings(src) {
    return {
      p1: Object.assign({}, DEFAULT_BINDINGS.p1, src && src.p1 ? src.p1 : {}),
      p2: Object.assign({}, DEFAULT_BINDINGS.p2, src && src.p2 ? src.p2 : {}),
    };
  }

  function loadBindings() {
    try {
      const raw =
        global.localStorage &&
        (global.localStorage.getItem(STORAGE_KEY) ||
          global.localStorage.getItem(LEGACY_STORAGE_KEY));
      if (raw) {
        return cloneBindings(JSON.parse(raw));
      }
    } catch (_err) {
      // Ignore storage errors (e.g. restricted file:// or sandboxed iframe)
    }
    return cloneBindings(DEFAULT_BINDINGS);
  }

  function saveBindings() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
      }
    } catch (_err) {
      // Ignore storage errors
    }
    // Notify parent or child frames if embedded
    try {
      if (global.parent && global.parent !== global) {
        global.parent.postMessage({ type: 'VIBE_KEYBINDS_UPDATED', bindings: cloneBindings(bindings) }, '*');
      }
    } catch (_err) {}
  }

  function formatKeyCode(code) {
    if (!code) return '---';
    if (code === 'Space') return 'Space';
    if (code === 'Enter') return 'Enter';
    if (code === 'ShiftLeft') return 'L-Shift';
    if (code === 'ShiftRight') return 'R-Shift';
    if (code === 'ControlLeft') return 'L-Ctrl';
    if (code === 'ControlRight') return 'R-Ctrl';
    if (code === 'AltLeft') return 'L-Alt';
    if (code === 'AltRight') return 'R-Alt';
    if (code === 'ArrowUp') return '↑';
    if (code === 'ArrowDown') return '↓';
    if (code === 'ArrowLeft') return '←';
    if (code === 'ArrowRight') return '→';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
    return code;
  }

  function getBoundCodesSet() {
    const s = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
    for (const pKey of ['p1', 'p2']) {
      for (const a of ACTION_META) {
        if (bindings[pKey][a.key]) s.add(bindings[pKey][a.key]);
      }
    }
    return s;
  }

  const SCROLL_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
  ]);

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(el.isContentEditable);
  }

  global.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY || e.key === LEGACY_STORAGE_KEY) {
      bindings = loadBindings();
      if (configOverlay) renderKeyConfigButtons();
    }
  });

  global.addEventListener('message', function (e) {
    if (!e.data || typeof e.data !== 'object') return;
    if (
      (e.data.type === 'VIBE_KEYBINDS_UPDATED' || e.data.type === 'SLOP_KEYBINDS_UPDATED') &&
      e.data.bindings
    ) {
      bindings = cloneBindings(e.data.bindings);
      if (configOverlay) renderKeyConfigButtons();
    } else if (
      (e.data.type === 'VIBE_GAMEPAD_STATE' || e.data.type === 'SLOP_GAMEPAD_STATE') &&
      Array.isArray(e.data.pads)
    ) {
      bridgedPads = e.data.pads;
    }
  });

  global.addEventListener(
    'keydown',
    function (e) {
      // Capturing a new key inside the Key Config overlay
      if (listeningTarget) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          listeningTarget = null;
          renderKeyConfigButtons();
          return;
        }
        bindings[listeningTarget.pKey][listeningTarget.action] = e.code;
        saveBindings();
        listeningTarget = null;
        playBeep(660, 0.06, 'triangle');
        renderKeyConfigButtons();
        return;
      }

      // Close Key Config overlay on Escape
      if (configOverlay) {
        if (e.code === 'Escape') {
          e.preventDefault();
          closeKeyConfig();
        }
        return;
      }

      // Never intercept keys while the user is typing in a form field
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) {
        return;
      }

      // F2 opens Key Configuration from inside any game
      if (e.code === 'F2') {
        e.preventDefault();
        openKeyConfig();
        return;
      }

      if (SCROLL_KEYS.has(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;

      // Forward Escape to parent launcher if embedded in an iframe
      if (e.code === 'Escape' && global.parent && global.parent !== global) {
        global.parent.postMessage({ type: 'VIBE_ABORT' }, '*');
      }
    },
    { passive: false }
  );

  global.addEventListener('keyup', function (e) {
    keys[e.code] = false;
  });

  global.addEventListener('blur', function () {
    for (const k in keys) {
      keys[k] = false;
    }
  });

  function applyDeadzone(val) {
    if (Math.abs(val) < DEADZONE) return 0;
    const sign = Math.sign(val);
    const scaled = (Math.abs(val) - DEADZONE) / (1 - DEADZONE);
    return Math.max(-1, Math.min(1, sign * scaled));
  }

  function getSafeConnectedPads() {
    if (!gamepadApiBlocked) {
      const getPads =
        navigator.getGamepads || navigator.webkitGetGamepads || null;
      if (getPads) {
        try {
          const pads = getPads.call(navigator);
          if (pads) {
            const connected = [];
            for (let i = 0; i < pads.length; i++) {
              if (pads[i] && pads[i].connected) {
                connected.push(pads[i]);
              }
            }
            if (connected.length > 0) return connected;
          }
        } catch (_err) {
          // Permissions policy blocks navigator.getGamepads() inside file:// srcdoc iframes;
          // fall back seamlessly to parent-bridged gamepad state.
          gamepadApiBlocked = true;
        }
      }
    }
    return bridgedPads;
  }

  function readGamepad(playerIndex) {
    const connected = getSafeConnectedPads();
    return connected[playerIndex] || null;
  }

  function btnPressed(pad, idx) {
    if (!pad || !pad.buttons || !pad.buttons[idx]) return false;
    const b = pad.buttons[idx];
    return typeof b === 'object' ? b.pressed || b.value > 0.5 : Boolean(b);
  }

  function checkGamepadAbort() {
    if (!global.parent || global.parent === global) return;
    const connected = getSafeConnectedPads();
    if (!connected || connected.length === 0) return;

    let comboHeld = false;
    for (let i = 0; i < connected.length; i++) {
      const p = connected[i];
      if (p && btnPressed(p, 8) && btnPressed(p, 9)) {
        comboHeld = true;
        break;
      }
    }

    if (comboHeld) {
      abortHoldFrames++;
      if (abortHoldFrames >= 12 && !abortSent) {
        abortSent = true;
        global.parent.postMessage({ type: 'VIBE_ABORT' }, '*');
      }
    } else {
      abortHoldFrames = 0;
      abortSent = false;
    }
  }

  function abortLoop() {
    checkGamepadAbort();
    if (typeof global.requestAnimationFrame === 'function') {
      global.requestAnimationFrame(abortLoop);
    }
  }
  if (typeof global.requestAnimationFrame === 'function') {
    global.requestAnimationFrame(abortLoop);
  }

  function getKeyboardInput(playerIndex) {
    // Pause keyboard input while remapping keys
    if (configOverlay) {
      return { x: 0, y: 0, a: false, b: false, start: false };
    }

    if (playerIndex === 2) {
      return {
        x: (keys.KeyL ? 1 : 0) - (keys.KeyJ ? 1 : 0),
        y: (keys.KeyK ? 1 : 0) - (keys.KeyI ? 1 : 0),
        a: Boolean(keys.KeyU),
        b: Boolean(keys.KeyO),
        start: Boolean(keys.Digit3),
      };
    }
    if (playerIndex === 3) {
      return {
        x: (keys.Numpad6 ? 1 : 0) - (keys.Numpad4 ? 1 : 0),
        y: (keys.Numpad5 ? 1 : 0) - (keys.Numpad8 ? 1 : 0),
        a: Boolean(keys.Numpad0),
        b: Boolean(keys.NumpadDecimal || keys.NumpadEnter),
        start: Boolean(keys.Digit4),
      };
    }

    const map = playerIndex === 0 ? bindings.p1 : playerIndex === 1 ? bindings.p2 : null;
    if (!map) return { x: 0, y: 0, a: false, b: false, start: false };

    let x = 0;
    let y = 0;
    if (keys[map.left]) x -= 1;
    if (keys[map.right]) x += 1;
    if (keys[map.up]) y -= 1;
    if (keys[map.down]) y += 1;

    return {
      x,
      y,
      a: Boolean(keys[map.a]),
      b: Boolean(keys[map.b]),
      start: Boolean(keys[map.start]),
    };
  }

  function getInput(playerIndex) {
    const idx = Number(playerIndex) || 0;
    const kb = getKeyboardInput(idx);
    const pad = readGamepad(idx);

    let gx = 0;
    let gy = 0;
    let ga = false;
    let gb = false;
    let gstart = false;

    if (pad && !configOverlay) {
      const ax0 = pad.axes && pad.axes.length > 0 ? applyDeadzone(pad.axes[0]) : 0;
      const ax1 = pad.axes && pad.axes.length > 1 ? applyDeadzone(pad.axes[1]) : 0;
      let dx = 0;
      let dy = 0;
      if (btnPressed(pad, 14)) dx -= 1;
      if (btnPressed(pad, 15)) dx += 1;
      if (btnPressed(pad, 12)) dy -= 1;
      if (btnPressed(pad, 13)) dy += 1;

      gx = dx !== 0 ? dx : ax0;
      gy = dy !== 0 ? dy : ax1;
      ga = btnPressed(pad, 0);
      gb = btnPressed(pad, 1);
      gstart = btnPressed(pad, 9);
    }

    const x = Math.max(-1, Math.min(1, kb.x !== 0 ? kb.x : gx));
    const y = Math.max(-1, Math.min(1, kb.y !== 0 ? kb.y : gy));

    return {
      x,
      y,
      a: kb.a || ga,
      b: kb.b || gb,
      start: kb.start || gstart,
    };
  }

  // ============================================================
  // Built-in Key Reconfiguration API & Modal UI
  // ============================================================
  function getKeyBindings() {
    return cloneBindings(bindings);
  }

  function setKeyBinding(playerIndex, action, code) {
    const pKey = Number(playerIndex) === 1 ? 'p2' : 'p1';
    if (!ACTION_META.some((a) => a.key === action)) return false;
    if (!code || typeof code !== 'string') return false;
    bindings[pKey][action] = code;
    saveBindings();
    if (configOverlay) renderKeyConfigButtons();
    return true;
  }

  function resetKeyBindings() {
    bindings = cloneBindings(DEFAULT_BINDINGS);
    saveBindings();
    playBeep(520, 0.08, 'triangle');
    if (configOverlay) renderKeyConfigButtons();
    return getKeyBindings();
  }

  function renderKeyConfigButtons() {
    if (!configOverlay) return;
    const btns = configOverlay.querySelectorAll('[data-vibe-bind]');
    btns.forEach(function (btn) {
      const pKey = btn.getAttribute('data-pkey');
      const action = btn.getAttribute('data-action');
      const isListening =
        listeningTarget &&
        listeningTarget.pKey === pKey &&
        listeningTarget.action === action;
      if (isListening) {
        btn.textContent = 'Press any key...';
        btn.style.background = '#ffd60a';
        btn.style.color = '#0b0e1c';
        btn.style.borderColor = '#ffd60a';
      } else {
        btn.textContent = formatKeyCode(bindings[pKey][action]);
        btn.style.background = '#141a34';
        btn.style.color = '#00f5d4';
        btn.style.borderColor = '#344278';
      }
    });
  }

  function openKeyConfig() {
    if (configOverlay) return;
    // Clear currently held keys
    for (const k in keys) keys[k] = false;

    const wrap = document.createElement('div');
    wrap.id = 'vibe-keyconfig-overlay';
    wrap.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483647',
      'background:rgba(5,7,15,0.88)', 'backdrop-filter:blur(6px)',
      'display:flex', 'align-items:center', 'justify-content:center',
      'padding:20px', 'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
      'color:#f4f7ff',
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'width:min(740px,94vw)', 'max-height:92vh', 'overflow-y:auto',
      'background:linear-gradient(160deg,#161c38,#0e1226)',
      'border:2.5px solid #00f5d4', 'border-radius:18px', 'padding:24px 26px',
      'box-shadow:0 24px 70px rgba(0,0,0,0.8)',
    ].join(';');

    card.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px;">' +
        '<h2 style="margin:0;font-size:24px;font-weight:900;letter-spacing:0.04em;">⌨️ CONFIGURE KEYBOARD CONTROLS</h2>' +
        '<button type="button" id="vibe-kc-close-x" style="background:rgba(255,255,255,0.08);color:#fff;border:1.5px solid rgba(255,255,255,0.2);border-radius:10px;padding:7px 14px;font-weight:800;cursor:pointer;">✕ Done</button>' +
      '</div>' +
      '<p style="margin:0 0 18px;font-size:14px;color:#98a4cc;">Click any action and press a new key. Changes apply to all Vibeathlon games automatically (press <strong>F2</strong> anytime in-game).</p>' +
      '<div id="vibe-kc-cols" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px;"></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:20px;flex-wrap:wrap;">' +
        '<button type="button" id="vibe-kc-reset" style="background:#242c52;color:#f4f7ff;border:1.5px solid #41508a;border-radius:10px;padding:10px 16px;font-weight:800;font-size:14px;cursor:pointer;">↺ Reset Defaults</button>' +
        '<button type="button" id="vibe-kc-done" style="background:linear-gradient(180deg,#ffe347,#f5b700);color:#140f00;border:none;border-radius:10px;padding:11px 22px;font-weight:900;font-size:15px;cursor:pointer;">✅ Save &amp; Close</button>' +
      '</div>';

    const cols = card.querySelector('#vibe-kc-cols');
    [
      { pKey: 'p1', title: 'PLAYER 1', accent: '#00f5d4' },
      { pKey: 'p2', title: 'PLAYER 2', accent: '#ff4d6d' },
    ].forEach(function (cfg) {
      const box = document.createElement('div');
      box.style.cssText = 'background:rgba(8,10,18,0.65);border:1.5px solid #2b3560;border-radius:14px;padding:14px;';
      const h = document.createElement('div');
      h.textContent = cfg.title;
      h.style.cssText = 'font-size:13px;font-weight:900;letter-spacing:0.12em;margin-bottom:10px;color:' + cfg.accent + ';';
      box.appendChild(h);

      ACTION_META.forEach(function (act) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);';
        const lbl = document.createElement('span');
        lbl.textContent = act.label;
        lbl.style.cssText = 'font-size:14px;font-weight:700;color:#dce4ff;';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-vibe-bind', '1');
        btn.setAttribute('data-pkey', cfg.pKey);
        btn.setAttribute('data-action', act.key);
        btn.style.cssText = 'min-width:116px;padding:7px 12px;border-radius:8px;border:1.5px solid #344278;background:#141a34;color:#00f5d4;font-family:ui-monospace,Consolas,monospace;font-size:13px;font-weight:800;cursor:pointer;';
        btn.addEventListener('click', function () {
          listeningTarget = { pKey: cfg.pKey, action: act.key, btn: btn };
          renderKeyConfigButtons();
        });

        row.appendChild(lbl);
        row.appendChild(btn);
        box.appendChild(row);
      });

      cols.appendChild(box);
    });

    wrap.appendChild(card);
    document.body.appendChild(wrap);
    configOverlay = wrap;
    listeningTarget = null;
    renderKeyConfigButtons();

    card.querySelector('#vibe-kc-close-x').addEventListener('click', closeKeyConfig);
    card.querySelector('#vibe-kc-done').addEventListener('click', closeKeyConfig);
    card.querySelector('#vibe-kc-reset').addEventListener('click', function () {
      listeningTarget = null;
      resetKeyBindings();
    });
  }

  function closeKeyConfig() {
    listeningTarget = null;
    if (configOverlay && configOverlay.parentNode) {
      configOverlay.parentNode.removeChild(configOverlay);
    }
    configOverlay = null;
  }

  // ============================================================
  // Audio & Reporting
  // ============================================================
  function ensureAudio() {
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function playBeep(freq, duration, type) {
    try {
      const ctx = ensureAudio();
      if (!ctx) return;

      const f = Number(freq) || 440;
      const d = Math.max(0.01, Number(duration) || 0.1);
      const wave = type || 'square';

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(f, ctx.currentTime);

      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + d + 0.01);
    } catch (_err) {
      // Ignore audio errors if blocked before user gesture
    }
  }

  function finish(payload) {
    if (finishedOnce) return;
    finishedOnce = true;

    const data = payload || {};
    const rawScores = Array.isArray(data.scores) ? data.scores : [];
    const scores = rawScores.map(function (entry, i) {
      return {
        playerIndex:
          typeof entry.playerIndex === 'number' ? entry.playerIndex : i,
        score: Number(entry.score) || 0,
      };
    });

    let winnerIndex =
      typeof data.winnerIndex === 'number' ? data.winnerIndex : null;
    if (winnerIndex === null && scores.length > 0) {
      let best = scores[0];
      for (let i = 1; i < scores.length; i++) {
        if (scores[i].score > best.score) best = scores[i];
      }
      winnerIndex = best.playerIndex;
    }

    const message = {
      type: 'VIBE_RESULT',
      scores: scores,
      winnerIndex: winnerIndex,
      summary: typeof data.summary === 'string' ? data.summary : '',
    };

    if (global.parent && global.parent !== global) {
      global.parent.postMessage(message, '*');
    } else {
      console.log('[Vibe SDK] Standalone VIBE_RESULT:', message);
    }
  }

  function resetFinish() {
    finishedOnce = false;
  }

  function normalizePlayerList(rawList, p1Name, p2Name, p1Color, p2Color, players) {
    if (Array.isArray(rawList) && rawList.length > 0) {
      return rawList.map(function (p, i) {
        return {
          name: (p && p.name) || 'P' + (i + 1),
          color: (p && p.color) || (i === 0 ? p1Color : i === 1 ? p2Color : '#ffd60a'),
          emoji: (p && p.emoji) || '👾',
        };
      });
    }
    const defaults = [
      { name: p1Name, color: p1Color, emoji: '👾' },
      { name: p2Name, color: p2Color, emoji: '👾' },
    ];
    if (typeof players === 'number' && players >= 1) {
      const out = [];
      for (let i = 0; i < players; i++) {
        out.push(defaults[i] || { name: 'P' + (i + 1), color: '#ffd60a', emoji: '👾' });
      }
      return out;
    }
    return defaults;
  }

  function getConfig() {
    const injectedConfig =
      (global.__VIBE_CONFIG__ && typeof global.__VIBE_CONFIG__ === 'object' && global.__VIBE_CONFIG__) ||
      (global.__SLOP_CONFIG__ && typeof global.__SLOP_CONFIG__ === 'object' && global.__SLOP_CONFIG__);
    if (injectedConfig) {
      const c = injectedConfig;
      const pCount = parseInt(String(c.players || ''), 10);
      const players = pCount >= 1 && pCount <= 8 ? pCount : null;
      const dur = parseInt(String(c.maxDuration || ''), 10);
      const maxDuration = dur >= 15 && dur <= 3600 ? dur : 120;
      const p1Name = c.p1Name || (c.playerList && c.playerList[0] && c.playerList[0].name) || 'P1';
      const p2Name = c.p2Name || (c.playerList && c.playerList[1] && c.playerList[1].name) || 'P2';
      const p1Color = c.p1Color || (c.playerList && c.playerList[0] && c.playerList[0].color) || '#00f5d4';
      const p2Color = c.p2Color || (c.playerList && c.playerList[1] && c.playerList[1].color) || '#ff4d6d';
      const playerList = normalizePlayerList(c.playerList, p1Name, p2Name, p1Color, p2Color, players);
      return {
        mode: c.mode || 'standalone',
        players: players,
        maxDuration: maxDuration,
        p1Name: p1Name,
        p2Name: p2Name,
        p1Color: p1Color,
        p2Color: p2Color,
        playerList: playerList,
      };
    }
    const params = new URLSearchParams(global.location ? global.location.search : '');
    const playersParam = parseInt(params.get('players') || '', 10);
    const players = playersParam >= 1 && playersParam <= 8 ? playersParam : null;
    const durParam = parseInt(params.get('maxDuration') || '', 10);
    const maxDuration = durParam >= 15 && durParam <= 3600 ? durParam : 120;
    let parsedList = null;
    const rawListParam = params.get('playerList');
    if (rawListParam) {
      try { parsedList = JSON.parse(rawListParam); } catch (_e) {}
    }
    const p1Name = params.get('p1') || (parsedList && parsedList[0] && parsedList[0].name) || 'P1';
    const p2Name = params.get('p2') || (parsedList && parsedList[1] && parsedList[1].name) || 'P2';
    const p1Color = params.get('p1Color') || (parsedList && parsedList[0] && parsedList[0].color) || '#00f5d4';
    const p2Color = params.get('p2Color') || (parsedList && parsedList[1] && parsedList[1].color) || '#ff4d6d';
    const playerList = normalizePlayerList(parsedList, p1Name, p2Name, p1Color, p2Color, players);
    return {
      mode: params.get('mode') || 'standalone',
      players: players,
      maxDuration: maxDuration,
      p1Name: p1Name,
      p2Name: p2Name,
      p1Color: p1Color,
      p2Color: p2Color,
      playerList: playerList,
    };
  }

  const api = {
    getInput: getInput,
    finish: finish,
    resetFinish: resetFinish,
    playBeep: playBeep,
    getConfig: getConfig,
    getKeyBindings: getKeyBindings,
    setKeyBinding: setKeyBinding,
    resetKeyBindings: resetKeyBindings,
    formatKeyCode: formatKeyCode,
    openKeyConfig: openKeyConfig,
    closeKeyConfig: closeKeyConfig,
    version: '1.2.0',
  };

  global.Vibe = api;
  // Backward-compatible alias for games built before the rename
  global.Slop = api;
})(window);
