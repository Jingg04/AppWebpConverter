function textFromBytes(bytes: Uint8Array, start: number, len: number): string {
  let out = "";
  for (let i = 0; i < len; i++) out += String.fromCharCode(bytes[start + i]);
  return out;
}

function bytesFromText(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i);
  return out;
}

function readUInt32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]) |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function writeUInt32LE(bytes: Uint8Array, offset: number, val: number): void {
  bytes[offset] = val & 0xff;
  bytes[offset + 1] = (val >> 8) & 0xff;
  bytes[offset + 2] = (val >> 16) & 0xff;
  bytes[offset + 3] = (val >> 24) & 0xff;
}

function write24(bytes: Uint8Array, offset: number, val: number): void {
  bytes[offset] = val & 0xff;
  bytes[offset + 1] = (val >> 8) & 0xff;
  bytes[offset + 2] = (val >> 16) & 0xff;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
}

export function extractJpegExif(bytes: Uint8Array, stripGps = true): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xe1 && size >= 8) {
      const payload = bytes.slice(offset + 4, Math.min(bytes.length, offset + 2 + size));
      if (textFromBytes(payload, 0, 6) === "Exif\0\0") {
        if (stripGps) {
          // Neutralize GPSInfoIFDPointer tag (0x8825 LE / BE)
          for (let i = 6; i < payload.length - 12; i++) {
            if (
              (payload[i] === 0x25 && payload[i + 1] === 0x88) ||
              (payload[i] === 0x88 && payload[i + 1] === 0x25)
            ) {
              payload[i] = 0;
              payload[i + 1] = 0;
            }
          }
        }
        return payload;
      }
      return null;
    }
    if (marker === 0xda || size < 2) break;
    offset += 2 + size;
  }

  return null;
}

export function extractJpegIccProfile(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const chunks: Array<{ seq: number; data: Uint8Array }> = [];
  let offset = 2;

  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xe2 && size >= 16) {
      const payload = bytes.slice(offset + 4, Math.min(bytes.length, offset + 2 + size));
      if (textFromBytes(payload, 0, 12) === "ICC_PROFILE\0") {
        const seq = payload[12];
        chunks.push({ seq, data: payload.slice(14) });
      }
    }
    if (marker === 0xda || size < 2) break;
    offset += 2 + size;
  }

  if (!chunks.length) return null;
  chunks.sort((a, b) => a.seq - b.seq);
  return concatBytes(chunks.map((c) => c.data));
}

export function injectMetadataIntoWebP(
  webpBytes: Uint8Array,
  options: {
    exifBytes: Uint8Array | null;
    iccBytes: Uint8Array | null;
    width: number;
    height: number;
  }
): Uint8Array {
  if (!options.exifBytes && !options.iccBytes) return webpBytes;
  if (webpBytes.length < 16) return webpBytes;
  if (textFromBytes(webpBytes, 0, 4) !== "RIFF" || textFromBytes(webpBytes, 8, 4) !== "WEBP") {
    return webpBytes;
  }

  const chunks: Array<{ type: string; data: Uint8Array }> = [];
  let offset = 12;

  while (offset + 8 <= webpBytes.length) {
    const type = textFromBytes(webpBytes, offset, 4);
    const size = readUInt32LE(webpBytes, offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > webpBytes.length) break;
    if (options.exifBytes && type === "EXIF") {
      offset = end + (size % 2);
      continue;
    }
    if (options.iccBytes && type === "ICCP") {
      offset = end + (size % 2);
      continue;
    }
    chunks.push({ type, data: webpBytes.slice(start, end) });
    offset = end + (size % 2);
  }

  const hasVp8x = chunks.some((c) => c.type === "VP8X");
  const hasAlpha = chunks.some((c) => c.type === "ALPH");
  const hasIcc = chunks.some((c) => c.type === "ICCP") || Boolean(options.iccBytes);
  const hasExif = chunks.some((c) => c.type === "EXIF") || Boolean(options.exifBytes);
  const hasXmp = chunks.some((c) => c.type === "XMP ");
  const hasAnim = chunks.some((c) => c.type === "ANIM" || c.type === "ANMF");

  const normalized = chunks.map((chunk) => {
    if (chunk.type !== "VP8X") return chunk;
    const data = new Uint8Array(chunk.data);
    if (hasIcc) data[0] |= 0x20;
    if (hasExif) data[0] |= 0x08;
    return { type: chunk.type, data };
  });

  if (!hasVp8x) {
    const vp8x = new Uint8Array(10);
    if (hasIcc) vp8x[0] |= 0x20;
    if (hasAlpha) vp8x[0] |= 0x10;
    if (hasExif) vp8x[0] |= 0x08;
    if (hasXmp) vp8x[0] |= 0x04;
    if (hasAnim) vp8x[0] |= 0x02;
    write24(vp8x, 4, Math.max(0, options.width - 1));
    write24(vp8x, 7, Math.max(0, options.height - 1));
    normalized.unshift({ type: "VP8X", data: vp8x });
  }

  if (options.iccBytes) {
    const vp8xIdx = normalized.findIndex((c) => c.type === "VP8X");
    normalized.splice(vp8xIdx + 1, 0, { type: "ICCP", data: options.iccBytes });
  }
  if (options.exifBytes) {
    normalized.push({ type: "EXIF", data: options.exifBytes });
  }

  const parts: Uint8Array[] = [bytesFromText("WEBP")];
  let size = 4;
  for (const chunk of normalized) {
    const header = new Uint8Array(8);
    header.set(bytesFromText(chunk.type), 0);
    writeUInt32LE(header, 4, chunk.data.length);
    parts.push(header, chunk.data);
    size += 8 + chunk.data.length;
    if (chunk.data.length % 2) {
      parts.push(new Uint8Array([0]));
      size += 1;
    }
  }
  const riff = new Uint8Array(8);
  riff.set(bytesFromText("RIFF"), 0);
  writeUInt32LE(riff, 4, size);
  return concatBytes([riff, ...parts]);
}
