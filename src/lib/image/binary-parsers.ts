export function extractRawEmbeddedJpeg(buffer: ArrayBuffer): {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
} {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const candidates: Array<{ offset: number; length: number }> = [];

  if (bytes.length >= 8) {
    const magic = view.getUint16(0);
    const isLE = magic === 0x4949;
    const isBE = magic === 0x4d4d;
    if (isLE || isBE) {
      const visited = new Set<number>();
      const scanIFD = (offset: number) => {
        if (offset <= 0 || offset + 2 > bytes.length || visited.has(offset)) return;
        visited.add(offset);
        const count = view.getUint16(offset, isLE);
        const subIFDs: number[] = [];

        for (let i = 0; i < count; i++) {
          const entry = offset + 2 + i * 12;
          if (entry + 12 > bytes.length) break;
          const tag = view.getUint16(entry, isLE);
          const cnt = view.getUint32(entry + 4, isLE);
          const val = view.getUint32(entry + 8, isLE);

          if (tag === 0x0201) {
            candidates.push({ offset: val, length: 0 });
          } else if (tag === 0x0111) {
            if (cnt === 1) {
              candidates.push({ offset: val, length: 0 });
            } else if (cnt > 1 && val + cnt * 4 <= bytes.length) {
              for (let s = 0; s < Math.min(cnt, 24); s++) {
                candidates.push({ offset: view.getUint32(val + s * 4, isLE), length: 0 });
              }
            }
          } else if (tag === 0x014a) {
            if (cnt === 1) subIFDs.push(val);
            else if (cnt > 1 && val + cnt * 4 <= bytes.length) {
              for (let s = 0; s < Math.min(cnt, 32); s++) subIFDs.push(view.getUint32(val + s * 4, isLE));
            }
          } else if (tag === 0x8769) {
            subIFDs.push(val);
          }
        }
        subIFDs.forEach(scanIFD);
        if (offset + 2 + count * 12 + 4 <= bytes.length) {
          const next = view.getUint32(offset + 2 + count * 12, isLE);
          if (next > 0 && next < bytes.length) scanIFD(next);
        }
      };

      const first = view.getUint32(4, isLE);
      scanIFD(first);
    }
  }

  if (bytes.length >= 92) {
    const headerStr = String.fromCharCode(...bytes.subarray(0, 15));
    if (headerStr.startsWith("FUJIFILM")) {
      const jpgOffset = view.getUint32(84, false);
      const jpgLen = view.getUint32(88, false);
      if (jpgOffset > 0 && jpgLen > 0 && jpgOffset + jpgLen <= bytes.length) {
        candidates.push({ offset: jpgOffset, length: jpgLen });
      }
    }
  }

  const isValidJpeg = (offset: number): boolean => {
    if (offset + 4 > bytes.length) return false;
    if (bytes[offset] !== 0xff || bytes[offset + 1] !== 0xd8) return false;

    let p = offset + 2;
    let foundSof = false;
    let foundSos = false;
    let steps = 0;

    while (p + 4 < bytes.length && steps < 60) {
      steps++;
      while (p < bytes.length && bytes[p] === 0xff) p++;
      if (p >= bytes.length) break;
      const marker = bytes[p++];
      if (marker === 0xd9) break;
      if (marker === 0xda) {
        foundSos = true;
        break;
      }
      if (p + 2 > bytes.length) break;
      const len = (bytes[p] << 8) | bytes[p + 1];
      if (len < 2 || p + len > bytes.length) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (len >= 7) {
          const h = (bytes[p + 3] << 8) | bytes[p + 4];
          const w = (bytes[p + 5] << 8) | bytes[p + 6];
          if (w >= 32 && h >= 32 && w <= 24000 && h <= 24000) foundSof = true;
        }
      }
      p += len;
    }
    return foundSof && foundSos;
  };

  const getDims = (offset: number) => {
    let p = offset + 2;
    while (p + 8 < bytes.length) {
      if (bytes[p] !== 0xff) {
        p++;
        continue;
      }
      const marker = bytes[p + 1];
      p += 2;
      if (marker === 0xd9 || marker === 0xda) break;
      if (p + 2 > bytes.length) break;
      const len = (bytes[p] << 8) | bytes[p + 1];
      if (len < 2 || p + len > bytes.length) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = (bytes[p + 3] << 8) | bytes[p + 4];
        const width = (bytes[p + 5] << 8) | bytes[p + 6];
        return { width, height };
      }
      p += len;
    }
    return { width: 0, height: 0 };
  };

  const verified: number[] = [];
  for (const c of candidates) {
    if (c.offset > 0 && c.offset < bytes.length - 128 && isValidJpeg(c.offset)) {
      verified.push(c.offset);
    }
  }

  if (!verified.length) {
    for (let i = 0; i < bytes.length - 256; i++) {
      if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff && isValidJpeg(i)) {
        verified.push(i);
        i += 1000;
      }
    }
  }

  if (!verified.length) {
    throw new Error("Could not locate an embedded ISP preview frame inside this Camera RAW file.");
  }

  let best: { offset: number; width: number; height: number } | null = null;
  let maxArea = 0;
  for (const off of verified) {
    const dims = getDims(off);
    const area = dims.width * dims.height;
    if (area > maxArea) {
      maxArea = area;
      best = { offset: off, width: dims.width, height: dims.height };
    }
  }

  if (!best) throw new Error("Failed to parse RAW preview dimensions.");

  let end = best.offset + 2;
  while (end < bytes.length - 1) {
    if (bytes[end] === 0xff && bytes[end + 1] === 0xd9) {
      end += 2;
      break;
    }
    end++;
  }
  if (end <= best.offset + 4) end = bytes.length;

  return {
    jpegBytes: bytes.slice(best.offset, end),
    width: best.width,
    height: best.height,
  };
}

export function decodeTgaPixels(buffer: ArrayBuffer): {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
} {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 18) throw new Error("Invalid TGA header.");

  const idLen = bytes[0];
  const imageType = bytes[2];
  const width = bytes[12] | (bytes[13] << 8);
  const height = bytes[14] | (bytes[15] << 8);
  const bpp = bytes[16];
  const descriptor = bytes[17];

  if (width <= 0 || height <= 0) throw new Error("Invalid TGA dimensions.");
  const isRLE = imageType === 10 || imageType === 11;
  const isRGB = imageType === 2 || imageType === 10;
  const isGray = imageType === 3 || imageType === 11;
  if (!isRGB && !isGray) throw new Error("Unsupported TGA image type.");

  const totalPixels = width * height;
  const bytesPerPixel = Math.max(1, bpp >> 3);
  const raw = new Uint8ClampedArray(totalPixels * 4);
  let pos = 18 + idLen;
  let pixelIndex = 0;

  if (isRLE) {
    while (pixelIndex < totalPixels && pos < bytes.length) {
      const packet = bytes[pos++];
      const count = (packet & 0x7f) + 1;
      const isRun = (packet & 0x80) !== 0;
      if (isRun) {
        const b = bytes[pos++] ?? 0;
        const g = bytesPerPixel >= 2 ? (bytes[pos++] ?? 0) : b;
        const r = bytesPerPixel >= 3 ? (bytes[pos++] ?? 0) : b;
        const a = bytesPerPixel === 4 ? (bytes[pos++] ?? 255) : 255;
        for (let i = 0; i < count && pixelIndex < totalPixels; i++, pixelIndex++) {
          const idx = pixelIndex * 4;
          raw[idx] = r;
          raw[idx + 1] = g;
          raw[idx + 2] = b;
          raw[idx + 3] = a;
        }
      } else {
        for (let i = 0; i < count && pixelIndex < totalPixels; i++, pixelIndex++) {
          const b = bytes[pos++] ?? 0;
          const g = bytesPerPixel >= 2 ? (bytes[pos++] ?? 0) : b;
          const r = bytesPerPixel >= 3 ? (bytes[pos++] ?? 0) : b;
          const a = bytesPerPixel === 4 ? (bytes[pos++] ?? 255) : 255;
          const idx = pixelIndex * 4;
          raw[idx] = r;
          raw[idx + 1] = g;
          raw[idx + 2] = b;
          raw[idx + 3] = a;
        }
      }
    }
  } else {
    for (let i = 0; i < totalPixels && pos < bytes.length; i++) {
      const b = bytes[pos++] ?? 0;
      const g = bytesPerPixel >= 2 ? (bytes[pos++] ?? 0) : b;
      const r = bytesPerPixel >= 3 ? (bytes[pos++] ?? 0) : b;
      const a = bytesPerPixel === 4 ? (bytes[pos++] ?? 255) : 255;
      const idx = i * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const isBottomUp = (descriptor & 0x20) === 0;
  if (!isBottomUp) return { width, height, rgba: raw };

  const flipped = new Uint8ClampedArray(totalPixels * 4);
  const rowBytes = width * 4;
  for (let y = 0; y < height; y++) {
    flipped.set(raw.subarray(y * rowBytes, (y + 1) * rowBytes), (height - 1 - y) * rowBytes);
  }
  return { width, height, rgba: flipped };
}

export function decodeNetPbmPixels(buffer: ArrayBuffer): {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
} {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x50) throw new Error("Invalid NetPBM magic header.");
  const type = String.fromCharCode(bytes[1]);

  let pos = 2;
  const nextToken = (): string | null => {
    while (pos < bytes.length) {
      if (bytes[pos] <= 32) {
        pos++;
        continue;
      }
      if (bytes[pos] === 35) {
        while (pos < bytes.length && bytes[pos] !== 10 && bytes[pos] !== 13) pos++;
        continue;
      }
      break;
    }
    if (pos >= bytes.length) return null;
    const start = pos;
    while (pos < bytes.length && bytes[pos] > 32 && bytes[pos] !== 35) pos++;
    let tok = "";
    for (let i = start; i < pos; i++) tok += String.fromCharCode(bytes[i]);
    return tok;
  };

  const width = parseInt(nextToken() || "0", 10);
  const height = parseInt(nextToken() || "0", 10);
  if (width <= 0 || height <= 0) throw new Error("Invalid NetPBM dimensions.");
  const maxVal = type === "1" || type === "4" ? 1 : parseInt(nextToken() || "255", 10);
  if (pos < bytes.length && bytes[pos] <= 32) pos++;

  const rgba = new Uint8ClampedArray(width * height * 4);
  const scale = 255 / Math.max(1, maxVal);

  if (type === "6") {
    let src = pos;
    for (let i = 0; i < width * height; i++) {
      const d = i * 4;
      rgba[d] = Math.round((bytes[src++] ?? 0) * scale);
      rgba[d + 1] = Math.round((bytes[src++] ?? 0) * scale);
      rgba[d + 2] = Math.round((bytes[src++] ?? 0) * scale);
      rgba[d + 3] = 255;
    }
  } else if (type === "5") {
    let src = pos;
    for (let i = 0; i < width * height; i++) {
      const d = i * 4;
      const v = Math.round((bytes[src++] ?? 0) * scale);
      rgba[d] = v;
      rgba[d + 1] = v;
      rgba[d + 2] = v;
      rgba[d + 3] = 255;
    }
  } else {
    for (let i = 0; i < width * height; i++) {
      const d = i * 4;
      if (type === "3") {
        rgba[d] = Math.round(parseInt(nextToken() || "0", 10) * scale);
        rgba[d + 1] = Math.round(parseInt(nextToken() || "0", 10) * scale);
        rgba[d + 2] = Math.round(parseInt(nextToken() || "0", 10) * scale);
      } else {
        const v = Math.round(parseInt(nextToken() || "0", 10) * scale);
        rgba[d] = v;
        rgba[d + 1] = v;
        rgba[d + 2] = v;
      }
      rgba[d + 3] = 255;
    }
  }

  return { width, height, rgba };
}
