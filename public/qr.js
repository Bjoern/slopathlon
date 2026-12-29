/**
 * Tiny Zero-Dependency QR Code Generator (Byte Mode, ECC Level L, Versions 1-8)
 * Renders crisp scannable QR codes onto an HTML5 Canvas completely offline.
 */
(function (global) {
  'use strict';

  // Version specs for ECC Level L: [totalCodewords, ecCodewordsPerBlock, numBlocks, alignCenters]
  const VERSIONS = {
    1: { total: 26, ec: 7, blocks: 1, align: [] },
    2: { total: 44, ec: 10, blocks: 1, align: [6, 18] },
    3: { total: 70, ec: 15, blocks: 1, align: [6, 22] },
    4: { total: 100, ec: 20, blocks: 1, align: [6, 26] },
    5: { total: 134, ec: 26, blocks: 1, align: [6, 30] },
    6: { total: 172, ec: 18, blocks: 2, align: [6, 34] },
    7: { total: 196, ec: 20, blocks: 2, align: [6, 22, 38] },
    8: { total: 242, ec: 24, blocks: 2, align: [6, 24, 42] },
  };

  // GF(256) exp/log tables with primitive polynomial 0x11d
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsCompute(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
      rem[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  function encodeData(text) {
    const bytes = new TextEncoder().encode(text);
    let version = 0;
    for (let v = 1; v <= 8; v++) {
      const spec = VERSIONS[v];
      const dataCap = spec.total - spec.ec * spec.blocks;
      // 4 bits mode + 8 bits length + bytes*8 + 4 bits terminator
      const neededBytes = Math.ceil((4 + 8 + bytes.length * 8) / 8);
      if (neededBytes <= dataCap) {
        version = v;
        break;
      }
    }
    if (!version) throw new Error('Text too long for QR');

    const spec = VERSIONS[version];
    const dataCap = spec.total - spec.ec * spec.blocks;

    // Bit buffer
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    // Terminator (up to 4 zero bits)
    const maxBits = dataCap * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataBytes.push(b);
    }

    const PAD = [0xec, 0x11];
    let p = 0;
    while (dataBytes.length < dataCap) {
      dataBytes.push(PAD[p++ % 2]);
    }

    // Split into blocks & compute Reed-Solomon EC
    const blocks = [];
    const ecBlocks = [];
    const baseLen = Math.floor(dataCap / spec.blocks);
    const extra = dataCap % spec.blocks;
    let offset = 0;
    for (let b = 0; b < spec.blocks; b++) {
      const len = baseLen + (b >= spec.blocks - extra ? 1 : 0);
      const slice = dataBytes.slice(offset, offset + len);
      offset += len;
      blocks.push(slice);
      ecBlocks.push(rsCompute(slice, spec.ec));
    }

    // Interleave data codewords, then EC codewords
    const codewords = [];
    const maxBlockLen = baseLen + (extra > 0 ? 1 : 0);
    for (let i = 0; i < maxBlockLen; i++) {
      for (let b = 0; b < blocks.length; b++) {
        if (i < blocks[b].length) codewords.push(blocks[b][i]);
      }
    }
    for (let i = 0; i < spec.ec; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        codewords.push(ecBlocks[b][i]);
      }
    }

    return { version, codewords };
  }

  function formatBits(mask) {
    // ECC Level L = 01 (2 bits), mask = 3 bits
    const data = (0b01 << 3) | mask;
    let rem = data << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(version) {
    let rem = version << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (version << 12) | rem;
  }

  function createMatrix(text) {
    const { version, codewords } = encodeData(text);
    const size = version * 4 + 17;
    const spec = VERSIONS[version];

    // 0 = empty, 1 = dark, -1 = light; isFunc marks function modules
    const mat = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, dark) => {
      mat[r][c] = dark ? 1 : -1;
      isFunc[r][c] = 1;
    };

    // Finder patterns + separators
    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = tr + dr;
          const c = tc + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setMod(r, c, inOuter && (onBorder || inCenter));
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0);
      setMod(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const centers = spec.align;
    for (let i = 0; i < centers.length; i++) {
      for (let j = 0; j < centers.length; j++) {
        const cr = centers[i];
        const cc = centers[j];
        if (isFunc[cr][cc]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(cr + dr, cc + dc, dark);
          }
        }
      }
    }

    // Dark module + reserve format info areas
    setMod(size - 8, 8, true);
    for (let i = 0; i <= 8; i++) {
      if (!isFunc[8][i]) setMod(8, i, false);
      if (!isFunc[i][8]) setMod(i, 8, false);
    }
    for (let i = 0; i < 8; i++) {
      setMod(8, size - 1 - i, false);
      if (i < 7) setMod(size - 1 - i, 8, false);
    }

    // Version info for v >= 7
    if (version >= 7) {
      const vb = versionBits(version);
      for (let i = 0; i < 18; i++) {
        const dark = ((vb >>> i) & 1) === 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setMod(r, c, dark);
        setMod(c, r, dark);
      }
    }

    // Place data bits in upward/downward zigzag
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (let step = 0; step < size; step++) {
        const row = upward ? size - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (isFunc[row][c]) continue;
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          mat[row][c] = dark ? 1 : -1;
        }
      }
      upward = !upward;
    }

    // Apply Mask 0 ((r + c) % 2 === 0) — choose best of 8 masks by simple balance/run penalty
    const maskFn = [
      (r, c) => (r + c) % 2 === 0,
      (r) => r % 2 === 0,
      (_, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
    ];

    let bestMask = 0;
    let bestScore = Infinity;
    let bestGrid = null;

    for (let m = 0; m < 8; m++) {
      const grid = mat.map((row) => new Int8Array(row));
      const fn = maskFn[m];
      let darkCount = 0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && fn(r, c)) {
            grid[r][c] = -grid[r][c];
          }
          if (grid[r][c] === 1) darkCount++;
        }
      }

      // Write format info for this mask
      const fb = formatBits(m);
      for (let i = 0; i <= 5; i++) grid[8][i] = ((fb >>> (14 - i)) & 1) ? 1 : -1;
      grid[8][7] = ((fb >>> 8) & 1) ? 1 : -1;
      grid[8][8] = ((fb >>> 7) & 1) ? 1 : -1;
      grid[7][8] = ((fb >>> 6) & 1) ? 1 : -1;
      for (let i = 9; i < 15; i++) grid[14 - i][8] = ((fb >>> (14 - i)) & 1) ? 1 : -1;

      for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = ((fb >>> i) & 1) ? 1 : -1;
      for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = ((fb >>> (14 - i)) & 1) ? 1 : -1;

      // Penalty: adjacent runs + 2x2 blocks + balance
      let penalty = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (grid[r][c] === grid[r][c - 1]) {
            run++;
            if (run === 5) penalty += 3;
            else if (run > 5) penalty += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (grid[r][c] === grid[r - 1][c]) {
            run++;
            if (run === 5) penalty += 3;
            else if (run > 5) penalty += 1;
          } else run = 1;
        }
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = grid[r][c];
          if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
            penalty += 3;
          }
        }
      }
      const ratio = Math.abs((darkCount * 100) / (size * size) - 50);
      penalty += Math.floor(ratio / 5) * 10;

      if (penalty < bestScore) {
        bestScore = penalty;
        bestMask = m;
        bestGrid = grid;
      }
    }

    return { size, grid: bestGrid, mask: bestMask };
  }

  function renderToCanvas(canvas, text, opts) {
    const options = opts || {};
    const fg = options.fg || '#0b0d17';
    const bg = options.bg || '#ffffff';
    const quiet = options.quiet != null ? options.quiet : 2;
    const { size, grid } = createMatrix(text);
    const total = size + quiet * 2;
    const pixelSize = canvas.width || 160;
    const cell = pixelSize / total;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, pixelSize, pixelSize);
    ctx.fillStyle = fg;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === 1) {
          ctx.fillRect(
            Math.floor((c + quiet) * cell),
            Math.floor((r + quiet) * cell),
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
  }

  global.VibeQR = { createMatrix, renderToCanvas };
})(window);
