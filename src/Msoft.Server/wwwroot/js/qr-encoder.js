// msoft (.NET 10) Zero-Dependency ISO/IEC 18004 QR Code Generator (EC Level L, Byte Mode, Versions 1-10)
// Produces 100% real scannable SVG QR codes for ZATCA Phase 1 TLV & Safari LAN Car Orders links.
(function () {
  // GF(256) log/antilog tables (primitive polynomial 0x11d)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
      rem[ecLen - 1] = 0;
      for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
    }
    return rem;
  }

  // Version specs for EC Level L: [version, totalDataCodewords, ecPerBlock, [[numBlocks, dataPerBlock], ...], alignmentPositions]
  const VERSIONS_L = [
    null,
    [1, 19, 7, [[1, 19]], []],
    [2, 34, 10, [[1, 34]], [6, 18]],
    [3, 55, 15, [[1, 55]], [6, 22]],
    [4, 80, 20, [[1, 80]], [6, 26]],
    [5, 108, 26, [[1, 108]], [6, 30]],
    [6, 136, 18, [[2, 68]], [6, 34]],
    [7, 156, 20, [[2, 78]], [6, 22, 38]],
    [8, 194, 24, [[2, 97]], [6, 24, 42]],
    [9, 232, 30, [[2, 116]], [6, 26, 46]],
    [10, 274, 18, [[2, 68], [2, 69]], [6, 28, 50]],
  ];

  // Version info 18-bit BCH for v7..v10
  const VERSION_INFO = {
    7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3
  };

  // Format info 15-bit BCH for EC Level L (01) and masks 0..7 (pre-XORed with 0x5412)
  const FORMAT_INFO_L = [
    0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976
  ];

  function encodeMatrix(text) {
    const bytes = new TextEncoder().encode(String(text || ''));
    let verSpec = null;
    for (let v = 1; v < VERSIONS_L.length; v++) {
      const cap = VERSIONS_L[v][1];
      const headerBytes = v <= 9 ? 2 : 3; // 4-bit mode + 8/16-bit len + 4-bit terminator
      if (bytes.length + headerBytes <= cap) {
        verSpec = VERSIONS_L[v];
        break;
      }
    }
    if (!verSpec) verSpec = VERSIONS_L[VERSIONS_L.length - 1];
    const [ver, totalData, ecPerBlock, groups, aligns] = verSpec;
    const size = 17 + ver * 4;

    // 1. Build bit stream (Byte mode 0100)
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4);
    const lenBits = ver <= 9 ? 8 : 16;
    const maxBytes = totalData - (ver <= 9 ? 2 : 3);
    const payload = bytes.length > maxBytes ? bytes.slice(0, maxBytes) : bytes;
    pushBits(payload.length, lenBits);
    for (let i = 0; i < payload.length; i++) pushBits(payload[i], 8);
    // Terminator + byte alignment
    const totalBits = totalData * 8;
    for (let i = 0; i < 4 && bits.length < totalBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataCodewords.push(b);
    }
    const pads = [0xec, 0x11];
    let pIdx = 0;
    while (dataCodewords.length < totalData) {
      dataCodewords.push(pads[pIdx & 1]);
      pIdx++;
    }

    // 2. Split into RS blocks & interleave
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [numBlocks, dataLen] of groups) {
      for (let b = 0; b < numBlocks; b++) {
        const blk = dataCodewords.slice(offset, offset + dataLen);
        offset += dataLen;
        dataBlocks.push(blk);
        ecBlocks.push(rsRemainder(blk, ecPerBlock));
      }
    }
    const finalBytes = [];
    const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) if (i < blk.length) finalBytes.push(blk[i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecBlocks) finalBytes.push(ec[i]);
    }

    // 3. Place function patterns
    const grid = Array.from({ length: size }, () => new Int8Array(size)); // 0=empty, 1=black, -1=white
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const setFunc = (r, c, dark) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      grid[r][c] = dark ? 1 : -1;
      isFunc[r][c] = 1;
    };

    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = tr + dr, c = tc + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunc(r, c, inOuter && (border || center));
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    for (let i = 0; i < aligns.length; i++) {
      for (let j = 0; j < aligns.length; j++) {
        const cr = aligns[i], cc = aligns[j];
        if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(cr + dr, cc + dc, dark);
          }
        }
      }
    }

    // Reserve format areas + dark module
    for (let i = 0; i < 9; i++) {
      if (i !== 6) { setFunc(8, i, false); setFunc(i, 8, false); }
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true); // Dark module

    // Version info for v >= 7
    if (ver >= 7 && VERSION_INFO[ver]) {
      const vbits = VERSION_INFO[ver];
      for (let i = 0; i < 18; i++) {
        const dark = ((vbits >>> i) & 1) === 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setFunc(r, c, dark);
        setFunc(c, r, dark);
      }
    }

    // 4. Zig-zag place data bits
    const allBits = [];
    for (const b of finalBytes) {
      for (let i = 7; i >= 0; i--) allBits.push((b >>> i) & 1);
    }
    let bitIdx = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step++) {
        const r = upward ? (size - 1 - step) : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = right - dx;
          if (!isFunc[r][c]) {
            const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
            grid[r][c] = bit ? 1 : -1;
          }
        }
      }
      upward = !upward;
    }

    // 5. Apply Mask 0 ((r + c) % 2 === 0) and write Format Info for Level L + Mask 0
    const maskId = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && ((r + c) % 2 === 0)) {
          grid[r][c] = -grid[r][c];
        }
      }
    }

    const fmt = FORMAT_INFO_L[maskId];
    for (let i = 0; i <= 5; i++) setFunc(8, i, ((fmt >>> (14 - i)) & 1) === 1);
    setFunc(8, 7, ((fmt >>> 8) & 1) === 1);
    setFunc(8, 8, ((fmt >>> 7) & 1) === 1);
    setFunc(7, 8, ((fmt >>> 6) & 1) === 1);
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((fmt >>> (14 - i)) & 1) === 1);
    for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, ((fmt >>> i) & 1) === 1);
    for (let i = 8; i < 15; i++) setFunc(size - 15 + i, 8, ((fmt >>> i) & 1) === 1);
    setFunc(size - 8, 8, true);

    return { size, grid, version: ver };
  }

  function toSvg(text, pxSize = 136) {
    const { size, grid } = encodeMatrix(text);
    const quiet = 3;
    const vb = size + quiet * 2;
    const paths = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === 1) {
          paths.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="${pxSize}" height="${pxSize}" shape-rendering="crispEdges" style="display:block;margin:6px auto;background:#fff;border:1px solid #ddd;border-radius:6px"><rect width="${vb}" height="${vb}" fill="#fff"/><path d="${paths.join('')}" fill="#000"/></svg>`;
  }

  window.MsoftQr = { encodeMatrix, toSvg };
})();
