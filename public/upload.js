// VIBEATHLON — Guest Upload & Join Portal Logic
(function () {
  'use strict';

  const AVATAR_CATEGORIES = [
    { id: 'all', label: '✨ All', emojis: [] },
    { id: 'animals', label: '🐾 Animals', emojis: ['🦝', '🦖', '🦊', '🐙', '🦄', '🐸', '🦉', '🐉', '🦈', '🐧', '🐝', '🦁', '🐼', '🐺', '🐱', '🐶'] },
    { id: 'heroes', label: '🦸 Heroes', emojis: ['👾', '🧙', '🤖', '👻', '👽', '🤠', '🥷', '🧑‍🚀', '🧛', '🧟', '🧜', '🦸', '🦹', '🧚', '👑', '🎭'] },
    { id: 'arcade', label: '🎮 Arcade', emojis: ['🎮', '🕹️', '🏆', '🥇', '⚽', '🏀', '🏒', '⛷️', '🛷', '⛸️', '🎯', '🎳', '🥊', '🏎️'] },
    { id: 'festive', label: '🎄 Festive', emojis: ['🎅', '🤶', '⛄', '🎄', '🦌', '❄️', '🎁', '⭐', '🕯️', '🧣', '🔔', '🎉'] },
    { id: 'food', label: '🍕 Food', emojis: ['🍕', '🌮', '🍔', '🍩', '🍪', '🧁', '🍉', '🥑', '🌶️', '🥨', '🍿', '🍦', '🍄', '☕'] },
    { id: 'vibes', label: '⚡ Vibes', emojis: ['⚡', '🔥', '💥', '🌈', '💎', '🚀', '🛸', '🎸', '🪩', '🧲', '💣', '🏴‍☠️'] },
  ];
  const AVATAR_EMOJIS = AVATAR_CATEGORIES.filter((c) => c.id !== 'all').flatMap((c) => c.emojis);
  AVATAR_CATEGORIES[0].emojis = AVATAR_EMOJIS;

  const RING_COLORS = [
    '#00f5d4', '#ff4d6d', '#ffd60a', '#9b5de5', '#00bbf9', '#ff9f1c',
    '#2ec4b6', '#f15bb5', '#8ac926', '#ff595e', '#38bdf8', '#fb7185',
  ];

  const POWER_TIER_LABELS = [
    '🕹️ 8-Bit Retro Mode (NES / C64)',
    '🖥️ Classic Computer / Handheld',
    '🍓 Raspberry Pi 500 / Everyday Laptop',
    '🎮 Modern Laptop / Console',
    '⚡ Gaming Laptop / Desktop',
    '🚀 High-End Gaming Rig',
  ];

  const STYLE_LABELS = {
    freeform: '✨ Freeform Style',
    'retro-8bit': '👾 Retro 8-Bit Pixel',
    synthwave: '🌆 Synthwave / Neon Vector',
    'crt-terminal': '📺 Lo-Fi CRT / Phosphor',
    'cartoon-pop': '🎨 Cartoon / Pop Arcade',
    'dark-minimal': '🌑 Dark Minimal / Geometric',
  };

  const state = {
    events: [],
    selectedEventId: null,
    selectedEvent: null,
    playerMode: '1-2P',
    minPlayers: 1,
    maxPlayers: 2,
    selectedFile: null,
    selectedHtml: null,
    editingGameId: null,
    editingPlayerId: null,
    avatarCategory: 'all',
    pickedEmoji: AVATAR_EMOJIS[0],
    pickedColor: RING_COLORS[0],
    exportGameIds: new Set(),
    exportPlayerIds: new Set(),
    exportIncludeScores: true,
  };

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
  }

  async function api(path, opts) {
    const res = await fetch(path, opts);
    const raw = await res.text();
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      throw new Error(data.error || raw.slice(0, 140) || `HTTP ${res.status}`);
    }
    return data;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ============================================================
  // Event Selector & Overview
  // ============================================================
  async function loadEvents(keepSelection = false) {
    const data = await api('/api/events');
    state.events = data.events || [];
    const sel = document.getElementById('event-select');

    if (!keepSelection || !state.events.some((e) => e.id === state.selectedEventId)) {
      state.selectedEventId = data.activeEventId || state.events[0]?.id || null;
    }

    sel.innerHTML = '';
    for (const ev of state.events) {
      const opt = document.createElement('option');
      opt.value = ev.id;
      opt.textContent = `${ev.name}${ev.isActive ? ' ★ Active' : ''}${ev.status === 'archived' ? ' (Archived)' : ''}`;
      if (ev.id === state.selectedEventId) opt.selected = true;
      sel.appendChild(opt);
    }

    if (state.selectedEventId) {
      await loadEventDetails(state.selectedEventId);
    }
  }

  async function loadEventDetails(eventId) {
    const data = await api(`/api/events/${encodeURIComponent(eventId)}`);
    const ev = data.event;
    state.selectedEvent = ev;
    renderEventBrief(ev);
    syncKitLinks();

    const pill = document.getElementById('event-status-pill');
    if (ev.status === 'archived') {
      pill.textContent = 'ARCHIVED';
      pill.classList.add('badge-archived');
    } else {
      pill.textContent = 'LIVE';
      pill.classList.remove('badge-archived');
    }

    document.getElementById('event-counts').textContent =
      `${ev.games.length} game${ev.games.length === 1 ? '' : 's'} · ${ev.players.length} player${ev.players.length === 1 ? '' : 's'}`;

    // Sync selective export sets when switching events or refreshing
    state.exportGameIds = new Set(ev.games.map((g) => g.id));
    state.exportPlayerIds = new Set(ev.players.map((p) => p.id));
    if (!document.getElementById('export-drawer').classList.contains('hidden')) {
      renderExportDrawer();
    }

    const gamesList = document.getElementById('games-list');
    gamesList.innerHTML = '';
    if (ev.games.length === 0) {
      gamesList.innerHTML = `<div class="muted">No games uploaded yet.</div>`;
    } else {
      let draggedId = null;
      ev.games.forEach((g, idx) => {
        const row = document.createElement('div');
        row.className = 'game-row';
        row.draggable = true;
        row.setAttribute('data-game-id', g.id);
        const dlHref = `/api/events/${encodeURIComponent(eventId)}/games/${encodeURIComponent(g.id)}/export`;
        const dlFile = `${slugifyName(g.title) || g.id}.html`;
        const gRating = data.perGame?.[g.id]?.rating;
        const ratingBadge =
          gRating && gRating.voteCount > 0
            ? `<span class="badge" style="background:rgba(255,214,10,0.16);color:#ffd60a;border-color:rgba(255,214,10,0.5)" title="${gRating.averageStars.toFixed(2)} / 5 from ${gRating.voteCount} vote${gRating.voteCount === 1 ? '' : 's'}">★ ${gRating.averageStars.toFixed(1)} (${gRating.voteCount})</span>`
            : '';
        row.innerHTML = `
          <div style="display:flex;align-items:center;min-width:0">
            <span class="drag-grip" title="Drag to reorder">⋮⋮ #${idx + 1}</span>
            <div>
              <strong>${escapeHtml(g.title)}</strong>
              <div class="muted" style="font-size:12px">by ${escapeHtml(g.author)}</div>
            </div>
          </div>
          <div class="game-row-actions">
            ${ratingBadge}
            <span class="badge">${escapeHtml(g.playerMode)}</span>
            <a href="${dlHref}" download="${escapeHtml(dlFile)}" class="btn btn-cyan btn-sm" title="Download standalone .html game (works offline)">⬇️</a>
            <button type="button" class="btn btn-secondary btn-sm btn-edit-game">✏️ Edit</button>
            <button type="button" class="btn btn-sm btn-danger-sm btn-del-game" title="Remove game">🗑️</button>
          </div>
        `;
        row.querySelector('.btn-edit-game').addEventListener('click', () => enterEditGameMode(g));
        row.querySelector('.btn-del-game').addEventListener('click', () => deleteGame(g));

        row.addEventListener('dragstart', (e) => {
          draggedId = g.id;
          row.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', g.id);
          }
        });
        row.addEventListener('dragend', () => {
          draggedId = null;
          row.classList.remove('dragging');
          gamesList.querySelectorAll('.game-row.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        row.addEventListener('dragover', (e) => {
          if (!draggedId || draggedId === g.id) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          row.classList.add('drag-over');
        });
        row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
        row.addEventListener('drop', async (e) => {
          e.preventDefault();
          row.classList.remove('drag-over');
          const fromId = draggedId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
          if (!fromId || fromId === g.id) return;
          const ids = ev.games.map((x) => x.id);
          const fromIdx = ids.indexOf(fromId);
          const toIdx = ids.indexOf(g.id);
          if (fromIdx < 0 || toIdx < 0) return;
          ids.splice(fromIdx, 1);
          ids.splice(toIdx, 0, fromId);
          try {
            await api(`/api/events/${encodeURIComponent(eventId)}/games/reorder`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ gameIds: ids }),
            });
            showToast('↕️ Game order updated!');
            await loadEventDetails(eventId);
          } catch (err) {
            showToast(`Reorder failed: ${err.message}`);
          }
        });

        gamesList.appendChild(row);
      });
    }

    const playersList = document.getElementById('players-list');
    playersList.innerHTML = '';
    if (ev.players.length === 0) {
      playersList.innerHTML = `<div class="muted">No players yet — be the first!</div>`;
    } else {
      for (const p of ev.players) {
        const el = document.createElement('div');
        el.className = 'roster-pill';
        el.innerHTML = `
          <span class="mini-avatar" style="border-color:${escapeHtml(p.color)}">${escapeHtml(p.emoji)}</span>
          <span>${escapeHtml(p.name)}</span>
          <button type="button" class="pill-action-btn btn-edit-player" title="Edit ${escapeHtml(p.name)}">✏️</button>
          <button type="button" class="pill-action-btn del btn-del-player" title="Remove ${escapeHtml(p.name)}">✕</button>
        `;
        el.querySelector('.btn-edit-player').addEventListener('click', () => enterEditPlayerMode(p));
        el.querySelector('.btn-del-player').addEventListener('click', () => deletePlayer(p));
        playersList.appendChild(el);
      }
    }
  }

  // ============================================================
  // Drag & Drop Game Upload
  // ============================================================
  function initDropZone() {
    const zone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('game-file');

    // Prevent click bubbling from hidden <input> back to drop-zone (fixes Safari double-trigger)
    fileInput.addEventListener('click', (e) => e.stopPropagation());

    zone.addEventListener('click', (e) => {
      if (e.target !== fileInput) fileInput.click();
    });
    zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    // Prevent browser from navigating away if a file is dropped slightly outside the drop zone
    ['dragover', 'drop'].forEach((evt) => {
      window.addEventListener(evt, (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
        }
      });
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      zone.addEventListener(evt, (e) => {
        e.preventDefault();
        zone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach((evt) => {
      zone.addEventListener(evt, (e) => {
        e.preventDefault();
        zone.classList.remove('drag-over');
      });
    });

    zone.addEventListener('drop', (e) => {
      const f = e.dataTransfer?.files?.[0];
      if (f) handlePickedFile(f);
    });

    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (f) handlePickedFile(f);
    });
  }

  function parsePlayerRange(rawMode, minP, maxP) {
    let mn = Number(minP);
    let mx = Number(maxP);
    if (!Number.isFinite(mn) || !Number.isFinite(mx)) {
      const raw = String(rawMode || '1-2P').trim().toUpperCase().replace(/[–—]/g, '-');
      const r = raw.match(/(\d+)\s*-\s*(\d+)/);
      const s = raw.match(/(\d+)/);
      if (r) { mn = Number(r[1]); mx = Number(r[2]); }
      else if (s) { mn = Number(s[1]); mx = Number(s[1]); }
      else { mn = 1; mx = 2; }
    }
    mn = Math.max(1, Math.min(8, Math.round(mn)));
    mx = Math.max(mn, Math.min(8, Math.round(mx)));
    return { minPlayers: mn, maxPlayers: mx, playerMode: mn === mx ? `${mn}P` : `${mn}-${mx}P` };
  }

  function extractMetaTag(html, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const r1 = new RegExp(`<meta\\b[^>]*\\bname\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`, 'i');
    const m1 = html.match(r1);
    if (m1 && m1[1].trim()) return m1[1].trim();
    const r2 = new RegExp(`<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\bname\\s*=\\s*["']${escaped}["'][^>]*>`, 'i');
    const m2 = html.match(r2);
    if (m2 && m2[1].trim()) return m2[1].trim();
    return null;
  }

  function syncPlayerRangeUI() {
    const label = state.minPlayers === state.maxPlayers
      ? `${state.minPlayers}P`
      : `${state.minPlayers}-${state.maxPlayers}P`;
    state.playerMode = label;
    document.querySelectorAll('#mode-pills .mode-pill').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-mode') === label);
    });
    const minSel = document.getElementById('game-min-players');
    const maxSel = document.getElementById('game-max-players');
    if (minSel) minSel.value = String(state.minPlayers);
    if (maxSel) maxSel.value = String(state.maxPlayers);
  }

  async function handlePickedFile(file) {
    const lowerName = (file.name || '').toLowerCase();
    const isHtmlMime = (file.type || '').toLowerCase().includes('html');
    if (!lowerName.endsWith('.html') && !lowerName.endsWith('.htm') && !isHtmlMime) {
      showToast('Please select a single-file .html game.');
      return;
    }

    // Read file content into memory right away (avoids Safari multipart bugs & ERR_UPLOAD_FILE_CHANGED)
    let text = '';
    try {
      text = await file.text();
    } catch (err) {
      showToast(`Could not read file: ${err.message}`);
      return;
    }

    if (!text.trim()) {
      showToast('The selected HTML file is empty.');
      return;
    }

    state.selectedFile = file;
    state.selectedHtml = text;

    const zone = document.getElementById('drop-zone');
    zone.classList.add('has-file');
    document.getElementById('drop-title').textContent = `✅ ${file.name}`;
    document.getElementById('drop-sub').textContent = `${(file.size / 1024).toFixed(1)} KB · click or drop to replace`;

    // Auto-detect self-announced <meta name="vibe:*"> (or legacy "slop:*") tags
    const metaTitle = extractMetaTag(text, 'vibe:title') || extractMetaTag(text, 'slop:title');
    const metaAuthor = extractMetaTag(text, 'vibe:author') || extractMetaTag(text, 'slop:author');
    const metaPlayers = extractMetaTag(text, 'vibe:players') || extractMetaTag(text, 'slop:players');
    const detectedBits = [];

    const titleInput = document.getElementById('game-title');
    if (metaTitle && (!state.editingGameId || !titleInput.value.trim())) {
      titleInput.value = metaTitle.slice(0, 64);
      detectedBits.push(`"${metaTitle}"`);
    } else if (!titleInput.value.trim()) {
      const titleTag = text.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleTag && titleTag[1].trim()) {
        titleInput.value = titleTag[1].trim().replace(/\s*[—–-]\s*(?:Vibeathlon|Slopathlon).*$/i, '').trim().slice(0, 64);
      } else {
        const clean = file.name
          .replace(/\.html?$/i, '')
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        titleInput.value = clean;
      }
    }

    const authorInput = document.getElementById('game-author');
    if (metaAuthor && (!authorInput.value.trim() || !state.editingGameId)) {
      authorInput.value = metaAuthor.slice(0, 40);
      detectedBits.push(`by ${metaAuthor}`);
    }

    if (metaPlayers) {
      const range = parsePlayerRange(metaPlayers);
      state.minPlayers = range.minPlayers;
      state.maxPlayers = range.maxPlayers;
      syncPlayerRangeUI();
      detectedBits.push(range.playerMode);
    }

    // Helpful check for Vibe SDK usage & detected metadata
    const sdkEl = document.getElementById('sdk-check');
    const hasSdk =
      text.includes('vibe-sdk.js') ||
      text.includes('VIBE_RESULT') ||
      text.includes('Vibe.finish') ||
      text.includes('slop-sdk.js') ||
      text.includes('SLOP_RESULT') ||
      text.includes('Slop.finish');
    sdkEl.classList.remove('hidden', 'ok', 'warn');
    if (hasSdk) {
      sdkEl.classList.add('ok');
      sdkEl.textContent =
        detectedBits.length > 0
          ? `✓ Vibe SDK + metadata detected (${detectedBits.join(' · ')})`
          : '✓ Vibeathlon SDK detected';
    } else {
      sdkEl.classList.add('warn');
      sdkEl.textContent = "ℹ️ No vibe-sdk.js detected (still playable — use Judge's Override for scores)";
    }
  }

  function initModePills() {
    const pills = document.querySelectorAll('#mode-pills .mode-pill');
    pills.forEach((p) => {
      p.addEventListener('click', () => {
        const range = parsePlayerRange(p.getAttribute('data-mode'));
        state.minPlayers = range.minPlayers;
        state.maxPlayers = range.maxPlayers;
        syncPlayerRangeUI();
      });
    });

    const minSel = document.getElementById('game-min-players');
    const maxSel = document.getElementById('game-max-players');
    if (minSel) {
      minSel.addEventListener('change', () => {
        state.minPlayers = Number(minSel.value) || 1;
        if (state.maxPlayers < state.minPlayers) state.maxPlayers = state.minPlayers;
        syncPlayerRangeUI();
      });
    }
    if (maxSel) {
      maxSel.addEventListener('change', () => {
        state.maxPlayers = Number(maxSel.value) || 1;
        if (state.minPlayers > state.maxPlayers) state.minPlayers = state.maxPlayers;
        syncPlayerRangeUI();
      });
    }
    syncPlayerRangeUI();
  }

  function enterEditGameMode(game) {
    state.editingGameId = game.id;
    state.selectedFile = null;
    state.selectedHtml = null;
    const range = parsePlayerRange(game.playerMode, game.minPlayers, game.maxPlayers);
    state.minPlayers = range.minPlayers;
    state.maxPlayers = range.maxPlayers;
    syncPlayerRangeUI();

    document.getElementById('upload-card').classList.add('editing-mode');
    document.getElementById('upload-card-title').textContent = `✏️ Update Game: ${game.title}`;
    document.getElementById('btn-cancel-edit').classList.remove('hidden');
    document.getElementById('game-title').value = game.title;
    document.getElementById('game-author').value = game.author;
    document.getElementById('game-file').value = '';
    document.getElementById('file-field-label').textContent = 'Replace HTML File (Optional — leave empty to keep current)';
    document.getElementById('drop-zone').classList.remove('has-file');
    document.getElementById('drop-title').innerHTML = 'Drop a new <code>.html</code> file to replace the existing game';
    document.getElementById('drop-sub').textContent = 'or leave empty to update title / author / player mode only';
    document.getElementById('sdk-check').classList.add('hidden');
    document.getElementById('btn-upload').textContent = '💾 Save Game Changes';

    document.querySelectorAll('#mode-pills .mode-pill').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-mode') === state.playerMode);
    });

    document.getElementById('upload-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function resetUploadForm() {
    state.editingGameId = null;
    state.selectedFile = null;
    state.selectedHtml = null;
    document.getElementById('upload-card').classList.remove('editing-mode');
    document.getElementById('upload-card-title').textContent = '🚀 Upload Your Game';
    document.getElementById('btn-cancel-edit').classList.add('hidden');
    document.getElementById('game-title').value = '';
    document.getElementById('game-file').value = '';
    document.getElementById('file-field-label').textContent = 'Single-File HTML Game (.html) *';
    document.getElementById('drop-zone').classList.remove('has-file');
    document.getElementById('drop-title').innerHTML = 'Drag &amp; drop your <code>.html</code> file here';
    document.getElementById('drop-sub').textContent = 'or click to browse · single self-contained file · max 15 MB';
    document.getElementById('sdk-check').classList.add('hidden');
    document.getElementById('btn-upload').textContent = '⚡ Upload to TV Arcade';
  }

  async function deleteGame(game) {
    if (!state.selectedEventId) return;
    if (!confirm(`Remove "${game.title}" from this event?`)) return;
    try {
      await api(`/api/events/${encodeURIComponent(state.selectedEventId)}/games/${encodeURIComponent(game.id)}`, {
        method: 'DELETE',
      });
      if (state.editingGameId === game.id) resetUploadForm();
      showToast(`🗑️ Removed "${game.title}".`);
      await loadEventDetails(state.selectedEventId);
    } catch (err) {
      showToast(`Delete failed: ${err.message}`);
    }
  }

  async function handleUploadSubmit(e) {
    e.preventDefault();
    if (!state.selectedEventId) {
      showToast('No active event available.');
      return;
    }
    const title = document.getElementById('game-title').value.trim();
    const author = document.getElementById('game-author').value.trim();
    if (!title) { showToast('Enter a Game Title.'); return; }
    if (!author) { showToast('Enter an Author name.'); return; }
    if (!state.editingGameId && !state.selectedFile) {
      showToast('Drop or select a .html game file first.');
      return;
    }

    const btn = document.getElementById('btn-upload');
    btn.disabled = true;
    btn.textContent = state.editingGameId ? 'Saving...' : 'Uploading...';

    try {
      let htmlContent = state.selectedHtml;
      if (!htmlContent && state.selectedFile) {
        htmlContent = await state.selectedFile.text();
      }

      if (state.editingGameId) {
        const payload = {
          title,
          author,
          playerMode: state.playerMode,
          minPlayers: state.minPlayers,
          maxPlayers: state.maxPlayers,
        };
        if (htmlContent) payload.html = htmlContent;
        await api(
          `/api/events/${encodeURIComponent(state.selectedEventId)}/games/${encodeURIComponent(state.editingGameId)}`,
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
        showToast(`💾 Updated "${title}" — live on the TV!`);
      } else {
        if (!htmlContent || !htmlContent.trim()) {
          throw new Error('Could not read HTML file content. Please re-select the file.');
        }
        await api(`/api/events/${encodeURIComponent(state.selectedEventId)}/games`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            title,
            author,
            playerMode: state.playerMode,
            minPlayers: state.minPlayers,
            maxPlayers: state.maxPlayers,
            html: htmlContent,
          }),
        });
        showToast(`🎮 "${title}" uploaded — live on the TV!`);
      }

      resetUploadForm();
      await loadEventDetails(state.selectedEventId);
    } catch (err) {
      console.error('[Vibeathlon Upload Error]', err);
      showToast(`${state.editingGameId ? 'Update' : 'Upload'} failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = state.editingGameId ? '💾 Save Game Changes' : '⚡ Upload to TV Arcade';
    }
  }

  // ============================================================
  // Quick Avatar Picker & Player Registration / Editing
  // ============================================================
  function initAvatarPicker() {
    const catsEl = document.getElementById('emoji-cats');
    catsEl.innerHTML = '';
    for (const cat of AVATAR_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `emoji-cat-btn${cat.id === state.avatarCategory ? ' active' : ''}`;
      btn.textContent = cat.label;
      btn.setAttribute('data-cat', cat.id);
      btn.addEventListener('click', () => {
        state.avatarCategory = cat.id;
        renderEmojiGrid();
      });
      catsEl.appendChild(btn);
    }

    const colorGrid = document.getElementById('color-grid');
    colorGrid.innerHTML = '';
    for (const c of RING_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.style.background = c;
      btn.setAttribute('aria-label', c);
      btn.addEventListener('click', () => {
        state.pickedColor = c;
        syncAvatarUI();
      });
      colorGrid.appendChild(btn);
    }

    renderEmojiGrid();
    randomizeAvatar();
  }

  function renderEmojiGrid() {
    document.querySelectorAll('#emoji-cats .emoji-cat-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-cat') === state.avatarCategory);
    });
    const cat = AVATAR_CATEGORIES.find((c) => c.id === state.avatarCategory) || AVATAR_CATEGORIES[0];
    const emojiGrid = document.getElementById('emoji-grid');
    emojiGrid.innerHTML = '';
    for (const em of cat.emojis) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `emoji-btn${em === state.pickedEmoji ? ' selected' : ''}`;
      btn.textContent = em;
      btn.addEventListener('click', () => {
        state.pickedEmoji = em;
        const custom = document.getElementById('player-custom-emoji');
        if (custom) custom.value = '';
        syncAvatarUI();
      });
      emojiGrid.appendChild(btn);
    }
  }

  function syncAvatarUI() {
    const prev = document.getElementById('avatar-preview');
    prev.textContent = state.pickedEmoji;
    prev.style.borderColor = state.pickedColor;

    document.querySelectorAll('#emoji-grid .emoji-btn').forEach((b) => {
      b.classList.toggle('selected', b.textContent === state.pickedEmoji);
    });
    document.querySelectorAll('#color-grid .color-swatch').forEach((b, i) => {
      b.classList.toggle('selected', RING_COLORS[i] === state.pickedColor);
    });
  }

  function randomizeAvatar() {
    state.pickedEmoji = AVATAR_EMOJIS[Math.floor(Math.random() * AVATAR_EMOJIS.length)];
    state.pickedColor = RING_COLORS[Math.floor(Math.random() * RING_COLORS.length)];
    const custom = document.getElementById('player-custom-emoji');
    if (custom) custom.value = '';
    syncAvatarUI();
  }

  function enterEditPlayerMode(player) {
    state.editingPlayerId = player.id;
    state.pickedEmoji = player.emoji;
    state.pickedColor = player.color;
    document.getElementById('player-card').classList.add('editing-mode');
    document.getElementById('player-card-title').textContent = `✏️ Edit Player`;
    document.getElementById('player-card-sub').textContent = `Updating ${player.name}'s name, avatar, or ring color.`;
    document.getElementById('btn-cancel-player-edit').classList.remove('hidden');
    document.getElementById('player-name').value = player.name;
    document.getElementById('player-custom-emoji').value = '';
    document.getElementById('btn-player-submit').textContent = '💾 Save Player Changes';
    syncAvatarUI();
    document.getElementById('player-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function resetPlayerForm() {
    state.editingPlayerId = null;
    document.getElementById('player-card').classList.remove('editing-mode');
    document.getElementById('player-card-title').textContent = '🎭 Join as a Player';
    document.getElementById('player-card-sub').textContent =
      "Join the couch tournament even if you aren't uploading a game!";
    document.getElementById('btn-cancel-player-edit').classList.add('hidden');
    document.getElementById('player-name').value = '';
    document.getElementById('player-custom-emoji').value = '';
    document.getElementById('btn-player-submit').textContent = '✅ Join Event Roster';
    randomizeAvatar();
  }

  async function deletePlayer(player) {
    if (!state.selectedEventId) return;
    if (!confirm(`Remove "${player.name}" from this event?`)) return;
    try {
      await api(
        `/api/events/${encodeURIComponent(state.selectedEventId)}/players/${encodeURIComponent(player.id)}`,
        { method: 'DELETE' }
      );
      if (state.editingPlayerId === player.id) resetPlayerForm();
      showToast(`🗑️ Removed ${player.emoji} ${player.name}.`);
      await loadEventDetails(state.selectedEventId);
    } catch (err) {
      showToast(`Remove failed: ${err.message}`);
    }
  }

  async function handlePlayerSubmit(e) {
    e.preventDefault();
    if (!state.selectedEventId) return;
    const nameInput = document.getElementById('player-name');
    const name = nameInput.value.trim();
    if (!name) {
      showToast('Enter your player name!');
      return;
    }
    try {
      if (state.editingPlayerId) {
        const res = await api(
          `/api/events/${encodeURIComponent(state.selectedEventId)}/players/${encodeURIComponent(state.editingPlayerId)}`,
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
        showToast(`💾 Updated ${res.player.emoji} ${res.player.name}!`);
        resetPlayerForm();
      } else {
        const res = await api(`/api/events/${encodeURIComponent(state.selectedEventId)}/players`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name,
            emoji: state.pickedEmoji,
            color: state.pickedColor,
          }),
        });
        showToast(`${res.player.emoji} ${res.player.name} joined the event!`);
        nameInput.value = '';
        randomizeAvatar();
      }
      await loadEventDetails(state.selectedEventId);
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  }

  const EXAMPLE_PROMPTS = [
    'Read AGENTS.md and build a chaotic 1-2 player neon tank battle game with bouncing lasers, power-ups, and a 2-minute timer in a single index.html file.',
    'Read AGENTS.md and create a 1-2 player retro pseudo-3D canyon speed racer with boost pads, rival drones, and a 2-minute score attack.',
    'Read AGENTS.md and make a 2-player sumo bumper-bot arena where knocking rivals off a shrinking platform scores points over a 2-minute match.',
    'Read AGENTS.md and build a fast 1-player synthwave asteroid miner where you grapple golden crystals before the 2-minute clock runs out.',
  ];
  let promptIdx = 0;

  function slugifyName(s) {
    return String(s || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
  }

  function renderEventBrief(ev) {
    const pillsEl = document.getElementById('event-brief-pills');
    const notesEl = document.getElementById('event-brief-notes');
    if (!pillsEl || !notesEl) return;

    const s = ev?.settings || { powerTier: 2, stylePreset: 'freeform', maxDurationSeconds: 120, maxParallelPlayers: 2 };
    const tierIdx = Math.max(0, Math.min(5, Number(s.powerTier ?? 2)));
    const tierLabel = POWER_TIER_LABELS[tierIdx] || POWER_TIER_LABELS[2];
    const styleLabel = STYLE_LABELS[s.stylePreset || 'freeform'] || STYLE_LABELS.freeform;
    const maxDur = Number(s.maxDurationSeconds ?? 120) || 120;
    const maxPar = Number(s.maxParallelPlayers ?? 2) || 2;
    const durStr = maxDur % 60 === 0 ? `${maxDur / 60} min` : `${maxDur}s`;

    const pills = [
      `<span class="brief-pill">${escapeHtml(tierLabel)}</span>`,
      `<span class="brief-pill" style="background:rgba(139,92,246,0.16);border-color:rgba(139,92,246,0.5);color:#c4b5fd">⏱️ Max ${escapeHtml(durStr)} · 🎮 Up to ${maxPar}P</span>`,
      `<span class="brief-pill" style="background:rgba(0,245,212,0.12);border-color:rgba(0,245,212,0.4);color:var(--cyan)">${escapeHtml(styleLabel)}</span>`,
    ];
    if (s.themeNote) {
      pills.push(`<span class="brief-pill" style="background:rgba(255,46,147,0.14);border-color:rgba(255,46,147,0.45);color:#ff8cc6">🎯 Theme: ${escapeHtml(s.themeNote)}</span>`);
    }
    pillsEl.innerHTML = pills.join('');

    notesEl.textContent = s.machineNote
      ? `Host machine: ${s.machineNote}`
      : 'These event settings are automatically included in AGENTS.md & CLAUDE.md when you download the kit.';
  }

  function syncKitLinks() {
    const nameInput = document.getElementById('kit-game-name');
    const zipBtn = document.getElementById('btn-download-kit');
    const zipLabel = document.getElementById('kit-zip-label');
    const agentsLink = document.getElementById('link-agents-md');
    const claudeLink = document.getElementById('link-claude-md');
    if (!nameInput || !zipBtn) return;

    const rawName = nameInput.value.trim();
    const slug = slugifyName(rawName) || 'vibeathlon-starter-kit';
    const zipName = `${slug}.zip`;

    const params = new URLSearchParams();
    if (state.selectedEventId) params.set('eventId', state.selectedEventId);
    if (rawName) params.set('name', rawName);
    const qs = params.toString();

    zipBtn.href = `/api/starter-kit.zip${qs ? `?${qs}` : ''}`;
    zipBtn.setAttribute('download', zipName);
    zipBtn.textContent = `⬇️ Download ${zipName}`;
    if (zipLabel) zipLabel.textContent = zipName;

    const mdQs = `download=1${qs ? `&${qs}` : ''}`;
    if (agentsLink) agentsLink.href = `/starter-kit/AGENTS.md?${mdQs}`;
    if (claudeLink) claudeLink.href = `/starter-kit/CLAUDE.md?${mdQs}`;

    const promptEl = document.getElementById('example-prompt');
    if (promptEl) {
      const maxDur = Number(state.selectedEvent?.settings?.maxDurationSeconds ?? 120) || 120;
      const maxPar = Number(state.selectedEvent?.settings?.maxParallelPlayers ?? 2) || 2;
      const durTxt = maxDur % 60 === 0 ? `${maxDur / 60}-minute` : `${maxDur}-second`;
      const pTxt = maxPar === 1 ? '1-player' : `1-${maxPar} player`;
      if (rawName) {
        promptEl.textContent = `Read AGENTS.md and build "${rawName}" as a fun ${pTxt} couch arcade game in a single ${slug}.html file with a ${durTxt} max timer (via Vibe.getConfig().maxDuration) and a Pause/Help menu.`;
      } else {
        promptEl.textContent = EXAMPLE_PROMPTS[promptIdx];
      }
    }
  }

  function initKitCustomizer() {
    const nameInput = document.getElementById('kit-game-name');
    if (!nameInput) return;
    nameInput.addEventListener('input', syncKitLinks);
    syncKitLinks();
  }

  function initPromptHelper() {
    const textEl = document.getElementById('example-prompt');
    const copyBtn = document.getElementById('btn-copy-prompt');
    const nextBtn = document.getElementById('btn-next-prompt');
    if (!textEl || !copyBtn || !nextBtn) return;

    nextBtn.addEventListener('click', () => {
      promptIdx = (promptIdx + 1) % EXAMPLE_PROMPTS.length;
      textEl.textContent = EXAMPLE_PROMPTS[promptIdx];
    });

    copyBtn.addEventListener('click', async () => {
      const prompt = textEl.textContent || EXAMPLE_PROMPTS[promptIdx];
      try {
        await navigator.clipboard.writeText(prompt);
        showToast('📋 Prompt copied! Paste it into your AI coding agent.');
      } catch {
        // Fallback for non-HTTPS LAN origins where clipboard API may be restricted
        const ta = document.createElement('textarea');
        ta.value = prompt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast('📋 Prompt copied! Paste it into your AI coding agent.');
      }
    });
  }

  // ============================================================
  // Selective Offline Tournament Export Drawer
  // ============================================================
  function renderExportDrawer() {
    const ev = state.selectedEvent;
    if (!ev) return;

    const gWrap = document.getElementById('exp-games-chips');
    gWrap.innerHTML = '';
    if (ev.games.length === 0) {
      gWrap.innerHTML = '<span class="muted" style="font-size:12px">No games uploaded yet.</span>';
    } else {
      for (const g of ev.games) {
        const active = state.exportGameIds.has(g.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `export-chip${active ? ' selected' : ''}`;
        btn.textContent = `${active ? '✓ ' : ''}${g.title}`;
        btn.addEventListener('click', () => {
          if (state.exportGameIds.has(g.id)) state.exportGameIds.delete(g.id);
          else state.exportGameIds.add(g.id);
          renderExportDrawer();
        });
        gWrap.appendChild(btn);
      }
    }

    const pWrap = document.getElementById('exp-players-chips');
    pWrap.innerHTML = '';
    if (ev.players.length === 0) {
      pWrap.innerHTML = '<span class="muted" style="font-size:12px">No players registered.</span>';
    } else {
      for (const p of ev.players) {
        const active = state.exportPlayerIds.has(p.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `export-chip${active ? ' selected' : ''}`;
        btn.textContent = `${active ? '✓ ' : ''}${p.emoji} ${p.name}`;
        btn.addEventListener('click', () => {
          if (state.exportPlayerIds.has(p.id)) state.exportPlayerIds.delete(p.id);
          else state.exportPlayerIds.add(p.id);
          renderExportDrawer();
        });
        pWrap.appendChild(btn);
      }
    }

    const gCount = state.exportGameIds.size;
    const pCount = state.exportPlayerIds.size;
    const dl = document.getElementById('btn-exp-download');
    const summary = document.getElementById('export-drawer-summary');

    if (gCount === 0) {
      summary.textContent = 'Select at least 1 game to export.';
      dl.setAttribute('aria-disabled', 'true');
      dl.style.pointerEvents = 'none';
      dl.style.opacity = '0.45';
      dl.href = '#';
    } else {
      summary.textContent = `Bundling ${gCount}/${ev.games.length} games · ${pCount}/${ev.players.length} players · ${state.exportIncludeScores ? 'with scores' : 'clean scoreboard'}.`;
      dl.removeAttribute('aria-disabled');
      dl.style.pointerEvents = '';
      dl.style.opacity = '';

      const params = new URLSearchParams();
      if (gCount !== ev.games.length) {
        params.set('games', Array.from(state.exportGameIds).join(','));
      }
      if (pCount === 0) {
        params.set('players', '__none__');
      } else if (pCount !== ev.players.length) {
        params.set('players', Array.from(state.exportPlayerIds).join(','));
      }
      if (!state.exportIncludeScores) {
        params.set('scores', '0');
      }
      const qs = params.toString();
      dl.href = `/api/events/${encodeURIComponent(ev.id)}/export${qs ? `?${qs}` : ''}`;
      dl.setAttribute('download', `${slugifyName(ev.name) || ev.id}-vibeathlon.html`);
    }
  }

  function initExportDrawer() {
    const drawer = document.getElementById('export-drawer');
    document.getElementById('btn-export-event').addEventListener('click', () => {
      const opening = drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden');
      if (opening && state.selectedEvent) {
        state.exportGameIds = new Set(state.selectedEvent.games.map((g) => g.id));
        state.exportPlayerIds = new Set(state.selectedEvent.players.map((p) => p.id));
        state.exportIncludeScores = true;
        document.getElementById('exp-include-scores').checked = true;
        renderExportDrawer();
      }
    });
    document.getElementById('btn-export-close').addEventListener('click', () => {
      drawer.classList.add('hidden');
    });
    document.getElementById('btn-exp-games-all').addEventListener('click', () => {
      if (!state.selectedEvent) return;
      state.exportGameIds = new Set(state.selectedEvent.games.map((g) => g.id));
      renderExportDrawer();
    });
    document.getElementById('btn-exp-games-none').addEventListener('click', () => {
      state.exportGameIds = new Set();
      renderExportDrawer();
    });
    document.getElementById('btn-exp-players-all').addEventListener('click', () => {
      if (!state.selectedEvent) return;
      state.exportPlayerIds = new Set(state.selectedEvent.players.map((p) => p.id));
      renderExportDrawer();
    });
    document.getElementById('btn-exp-players-none').addEventListener('click', () => {
      state.exportPlayerIds = new Set();
      renderExportDrawer();
    });
    document.getElementById('exp-include-scores').addEventListener('change', (e) => {
      state.exportIncludeScores = Boolean(e.target.checked);
      renderExportDrawer();
    });
  }

  // ============================================================
  // Boot & Live Updates
  // ============================================================
  document.getElementById('event-select').addEventListener('change', (e) => {
    state.selectedEventId = e.target.value;
    loadEventDetails(state.selectedEventId);
  });
  document.getElementById('upload-form').addEventListener('submit', handleUploadSubmit);
  document.getElementById('btn-cancel-edit').addEventListener('click', resetUploadForm);
  document.getElementById('player-form').addEventListener('submit', handlePlayerSubmit);
  document.getElementById('btn-cancel-player-edit').addEventListener('click', resetPlayerForm);
  document.getElementById('btn-randomize').addEventListener('click', randomizeAvatar);
  document.getElementById('player-custom-emoji').addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (val) {
      state.pickedEmoji = val.slice(0, 8);
      syncAvatarUI();
    }
  });

  initExportDrawer();
  initKitCustomizer();
  initPromptHelper();
  initDropZone();
  initModePills();
  initAvatarPicker();
  loadEvents(false);
})();
