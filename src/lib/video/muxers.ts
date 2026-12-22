// Pure-JS EBML WebM Duration Patcher, FastStart ISO-BMFF MP4 Muxer, and WebM Muxer
// Hardened for zero-copy chunk storage, exact CFR/VFR timescales (23.976–120fps),
// B-frame ctts v0 + elst edit lists, SeekHead, DefaultDuration, and Annex-B/ADTS fallbacks.

function readEbmlVint(view: DataView, offset: number, maxBytes: number) {
  if (offset >= maxBytes) return null;
  const first = view.getUint8(offset);
  if (first === 0) return null;
  let width = 1;
  let mask = 0x80;
  while (width <= 8 && (first & mask) === 0) {
    width++;
    mask >>= 1;
  }
  if (width > 8 || offset + width > maxBytes) return null;
  let value = first & ~mask;
  let allOnes = value === mask - 1;
  for (let i = 1; i < width; i++) {
    const b = view.getUint8(offset + i);
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }
  return { value, width, isUnknown: allOnes };
}

export function encodeEbmlVint(value: number, fixedWidth = 0): Uint8Array<ArrayBuffer> {
  let width = fixedWidth;
  if (!width) {
    width = 1;
    while (width < 8 && value >= Math.pow(2, 7 * width) - 1) width++;
  }
  const out = new Uint8Array(new ArrayBuffer(width));
  let v = BigInt(Math.max(0, Math.floor(value)));
  for (let i = width - 1; i >= 0; i--) {
    out[i] = Number(v & BigInt(0xff));
    v >>= BigInt(8);
  }
  out[0] |= 1 << (8 - width);
  return out;
}

function normalizeBufferSource(src: AllowSharedBufferSource): Uint8Array<ArrayBuffer> {
  if (ArrayBuffer.isView(src)) {
    const out = new Uint8Array(new ArrayBuffer(src.byteLength));
    out.set(new Uint8Array(src.buffer, src.byteOffset, src.byteLength));
    return out;
  }
  const out = new Uint8Array(new ArrayBuffer(src.byteLength));
  out.set(new Uint8Array(src));
  return out;
}

function copyToBlobPart(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let len = 0;
  for (const a of arrays) len += a.byteLength;
  const out = new Uint8Array(new ArrayBuffer(len));
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.byteLength;
  }
  return out;
}

// ---------- Annex-B NAL parser & AVCC/HVCC fallback ----------

function splitAnnexBNalus(data: Uint8Array): Uint8Array[] {
  const nalus: Uint8Array[] = [];
  const len = data.byteLength;
  let i = 0;
  let start = -1;

  while (i + 3 <= len) {
    let scLen = 0;
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1) {
      scLen = 3;
    } else if (i + 4 <= len && data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 1) {
      scLen = 4;
    }
    if (scLen > 0) {
      if (start >= 0 && i > start) {
        nalus.push(data.subarray(start, i));
      }
      start = i + scLen;
      i = start;
      continue;
    }
    i++;
  }
  if (start >= 0 && start < len) {
    nalus.push(data.subarray(start, len));
  }
  return nalus;
}

function looksLikeAnnexB(data: Uint8Array): boolean {
  if (data.byteLength < 4) return false;
  return (
    (data[0] === 0 && data[1] === 0 && data[2] === 1) ||
    (data[0] === 0 && data[1] === 0 && data[2] === 0 && data[3] === 1)
  );
}

function convertAnnexBToLengthPrefixed(
  data: Uint8Array,
  codec: "h264" | "h265"
): { payload: Uint8Array<ArrayBuffer>; config: Uint8Array<ArrayBuffer> | null } {
  const nalus = splitAnnexBNalus(data);
  if (!nalus.length) return { payload: copyToBlobPart(data), config: null };

  const sps: Uint8Array[] = [];
  const pps: Uint8Array[] = [];
  const vps: Uint8Array[] = [];
  const kept: Uint8Array[] = [];

  for (const n of nalus) {
    if (!n.byteLength) continue;
    if (codec === "h264") {
      const nt = n[0] & 0x1f;
      if (nt === 7) sps.push(n);
      else if (nt === 8) pps.push(n);
      else if (nt !== 9) kept.push(n);
    } else {
      const nt = (n[0] >> 1) & 0x3f;
      if (nt === 32) vps.push(n);
      else if (nt === 33) sps.push(n);
      else if (nt === 34) pps.push(n);
      else if (nt !== 35) kept.push(n);
    }
  }

  let config: Uint8Array<ArrayBuffer> | null = null;
  if (codec === "h264" && sps.length && pps.length) {
    const s0 = sps[0];
    const parts: Uint8Array[] = [
      new Uint8Array([1, s0[1] ?? 0x64, s0[2] ?? 0x00, s0[3] ?? 0x28, 0xff, 0xe0 | (sps.length & 0x1f)]),
    ];
    for (const s of sps) {
      parts.push(new Uint8Array([(s.byteLength >> 8) & 0xff, s.byteLength & 0xff]), s);
    }
    parts.push(new Uint8Array([pps.length & 0xff]));
    for (const p of pps) {
      parts.push(new Uint8Array([(p.byteLength >> 8) & 0xff, p.byteLength & 0xff]), p);
    }
    config = concatBytes(...parts);
  } else if (codec === "h265" && vps.length && sps.length && pps.length) {
    const arrs: Array<{ type: number; list: Uint8Array[] }> = [
      { type: 32, list: vps },
      { type: 33, list: sps },
      { type: 34, list: pps },
    ];
    const hdr = new Uint8Array(23);
    hdr[0] = 1; // configurationVersion
    hdr[1] = 1; // general_profile_idc = Main
    hdr[2] = 0x60; // compatibility flags
    hdr[12] = 180; // safe level fallback
    hdr[13] = 0xf0;
    hdr[14] = 0x00;
    hdr[15] = 0xfc;
    hdr[16] = 0xfd; // chroma 4:2:0
    hdr[17] = 0xf8; // 8-bit luma
    hdr[18] = 0xf8; // 8-bit chroma
    hdr[21] = 0x0f; // lengthSizeMinusOne = 3 (4 bytes)
    hdr[22] = arrs.length;
    const parts: Uint8Array[] = [hdr];
    for (const a of arrs) {
      parts.push(new Uint8Array([0x80 | a.type, 0, a.list.length]));
      for (const n of a.list) {
        parts.push(new Uint8Array([(n.byteLength >> 8) & 0xff, n.byteLength & 0xff]), n);
      }
    }
    config = concatBytes(...parts);
  }

  const outLen = kept.reduce((s, n) => s + 4 + n.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(outLen));
  const dv = new DataView(out.buffer);
  let off = 0;
  for (const n of kept) {
    dv.setUint32(off, n.byteLength, false);
    out.set(n, off + 4);
    off += 4 + n.byteLength;
  }
  return { payload: out, config };
}

function synthesizeAacAsc(sampleRate: number, channels: number): Uint8Array<ArrayBuffer> {
  const srTable = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  let srIdx = srTable.indexOf(sampleRate);
  if (srIdx < 0) srIdx = 3; // 48000 Hz
  const chCfg = Math.max(1, Math.min(7, channels));
  // AudioObjectType = 2 (AAC-LC): 00010 | srIdx(4) | chCfg(4) | 000
  const b0 = (2 << 3) | ((srIdx >> 1) & 0x07);
  const b1 = ((srIdx & 0x01) << 7) | ((chCfg & 0x0f) << 3);
  return new Uint8Array(new ArrayBuffer(2)).map((_, i) => (i === 0 ? b0 : b1)) as Uint8Array<ArrayBuffer>;
}

function stripAdtsHeader(data: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (data.byteLength > 7 && data[0] === 0xff && (data[1] & 0xf0) === 0xf0) {
    const protectionAbsent = data[1] & 0x01;
    const hdrLen = protectionAbsent ? 7 : 9;
    if (data.byteLength > hdrLen) {
      return copyToBlobPart(data.subarray(hdrLen));
    }
  }
  return data;
}

export async function fixWebmDuration(blob: Blob, durationSeconds: number): Promise<Blob> {
  if (!blob || !durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return blob;
  }
  try {
    const buffer = await blob.arrayBuffer();
    const view = new DataView(buffer);

    let segmentOffset = -1;
    let infoOffset = -1;
    const maxScan = Math.min(buffer.byteLength - 16, 16384);
    for (let i = 0; i < maxScan; i++) {
      if (
        segmentOffset === -1 &&
        view.getUint8(i) === 0x18 &&
        view.getUint8(i + 1) === 0x53 &&
        view.getUint8(i + 2) === 0x80 &&
        view.getUint8(i + 3) === 0x67
      ) {
        segmentOffset = i;
      }
      if (
        view.getUint8(i) === 0x15 &&
        view.getUint8(i + 1) === 0x49 &&
        view.getUint8(i + 2) === 0xa9 &&
        view.getUint8(i + 3) === 0x66
      ) {
        infoOffset = i;
        break;
      }
    }

    if (infoOffset === -1) return blob;
    const infoVint = readEbmlVint(view, infoOffset + 4, buffer.byteLength);
    if (!infoVint) return blob;

    const infoPayloadStart = infoOffset + 4 + infoVint.width;
    const infoEnd = infoVint.isUnknown
      ? Math.min(infoPayloadStart + 512, buffer.byteLength)
      : Math.min(infoPayloadStart + infoVint.value, buffer.byteLength);

    let timecodeScale = 1000000;
    let durationOffset = -1;
    let durationLength = 0;

    for (let j = infoPayloadStart; j + 3 <= infoEnd; j++) {
      if (
        j + 4 < infoEnd &&
        view.getUint8(j) === 0x2a &&
        view.getUint8(j + 1) === 0xd7 &&
        view.getUint8(j + 2) === 0xb1
      ) {
        const vint = readEbmlVint(view, j + 3, infoEnd);
        if (vint && !vint.isUnknown && j + 3 + vint.width + vint.value <= infoEnd) {
          let scale = 0;
          for (let k = 0; k < vint.value; k++) scale = scale * 256 + view.getUint8(j + 3 + vint.width + k);
          if (scale > 0) timecodeScale = scale;
        }
      }
      if (view.getUint8(j) === 0x44 && view.getUint8(j + 1) === 0x89) {
        const vint = readEbmlVint(view, j + 2, infoEnd);
        if (vint && (vint.value === 4 || vint.value === 8)) {
          durationOffset = j + 2 + vint.width;
          durationLength = vint.value;
          break;
        }
      }
    }

    const scaledDuration = (durationSeconds * 1_000_000_000) / timecodeScale;
    if (durationOffset !== -1 && durationOffset + durationLength <= buffer.byteLength) {
      if (durationLength === 8) view.setFloat64(durationOffset, scaledDuration, false);
      else view.setFloat32(durationOffset, scaledDuration, false);
      return new Blob([buffer], { type: blob.type || "video/webm" });
    }

    const durationTag = new Uint8Array(new ArrayBuffer(11));
    durationTag[0] = 0x44;
    durationTag[1] = 0x89;
    durationTag[2] = 0x88;
    new DataView(durationTag.buffer).setFloat64(3, scaledDuration, false);

    const outView = new Uint8Array(buffer).slice();
    let newInfoVintBytes: Uint8Array<ArrayBuffer> | null = null;
    let extraInfoBytes = 0;

    if (!infoVint.isUnknown) {
      const newInfoSize = infoVint.value + durationTag.byteLength;
      const maxForWidth = Math.pow(2, 7 * infoVint.width) - 2;
      if (newInfoSize <= maxForWidth) {
        newInfoVintBytes = encodeEbmlVint(newInfoSize, infoVint.width);
      } else {
        newInfoVintBytes = encodeEbmlVint(newInfoSize);
        extraInfoBytes = newInfoVintBytes.byteLength - infoVint.width;
      }
    }

    if (segmentOffset !== -1 && segmentOffset < infoOffset) {
      const segVint = readEbmlVint(view, segmentOffset + 4, infoOffset);
      if (segVint && !segVint.isUnknown) {
        const newSegSize = segVint.value + durationTag.byteLength + extraInfoBytes;
        if (newSegSize <= Math.pow(2, 7 * segVint.width) - 2) {
          outView.set(encodeEbmlVint(newSegSize, segVint.width), segmentOffset + 4);
        }
      }
    }

    if (newInfoVintBytes && extraInfoBytes === 0) {
      outView.set(newInfoVintBytes, infoOffset + 4);
      return new Blob(
        [copyToBlobPart(outView.subarray(0, infoPayloadStart)), durationTag, copyToBlobPart(outView.subarray(infoPayloadStart))],
        { type: blob.type || "video/webm" }
      );
    }
    if (newInfoVintBytes) {
      return new Blob(
        [
          copyToBlobPart(outView.subarray(0, infoOffset + 4)),
          newInfoVintBytes,
          durationTag,
          copyToBlobPart(outView.subarray(infoPayloadStart)),
        ],
        { type: blob.type || "video/webm" }
      );
    }
    return new Blob(
      [copyToBlobPart(outView.subarray(0, infoPayloadStart)), durationTag, copyToBlobPart(outView.subarray(infoPayloadStart))],
      { type: blob.type || "video/webm" }
    );
  } catch {
    return blob;
  }
}

export class FastStartMp4Muxer {
  width: number;
  height: number;
  fps: number;
  fpsNum: number;
  fpsDen: number;
  fpsMode: "cfr" | "vfr";
  videoCodec: "h264" | "h265";
  audioSampleRate: number;
  audioChannels: number;
  audioBitrate: number;
  videoDescription: Uint8Array<ArrayBuffer> | null = null;
  audioDescription: Uint8Array<ArrayBuffer> | null = null;
  videoSamples: Array<{ data: Uint8Array<ArrayBuffer>; tsUs: number; durUs: number; key: boolean }> = [];
  audioSamples: Array<{ data: Uint8Array<ArrayBuffer>; tsUs: number; durUs: number }> = [];

  constructor(opts: {
    width: number;
    height: number;
    fps: number;
    fpsNum?: number;
    fpsDen?: number;
    fpsMode?: "cfr" | "vfr";
    videoCodec?: "h264" | "h265";
    audioSampleRate?: number;
    audioChannels?: number;
    audioBitrate?: number;
  }) {
    this.width = opts.width;
    this.height = opts.height;
    this.fps = opts.fps || 30;
    this.fpsNum = opts.fpsNum || Math.max(1, Math.round(this.fps * 1000));
    this.fpsDen = opts.fpsDen || (opts.fpsNum ? 1 : 1000);
    this.fpsMode = opts.fpsMode || "cfr";
    this.videoCodec = opts.videoCodec || "h264";
    this.audioSampleRate = opts.audioSampleRate || 48000;
    this.audioChannels = opts.audioChannels || 2;
    this.audioBitrate = opts.audioBitrate || 128000;
  }

  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.videoDescription) {
      this.videoDescription = normalizeBufferSource(meta.decoderConfig.description);
    }
    const raw = new Uint8Array(new ArrayBuffer(chunk.byteLength));
    chunk.copyTo(raw);
    let data: Uint8Array<ArrayBuffer> = raw;
    if (!this.videoDescription && looksLikeAnnexB(raw)) {
      const converted = convertAnnexBToLengthPrefixed(raw, this.videoCodec);
      data = converted.payload;
      if (converted.config) this.videoDescription = converted.config;
    } else if (this.videoDescription && looksLikeAnnexB(raw)) {
      data = convertAnnexBToLengthPrefixed(raw, this.videoCodec).payload;
    }
    this.videoSamples.push({
      data,
      tsUs: chunk.timestamp,
      durUs: chunk.duration && chunk.duration > 0 ? chunk.duration : Math.round((this.fpsDen * 1_000_000) / this.fpsNum),
      key: chunk.type === "key",
    });
  }

  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.audioDescription) {
      this.audioDescription = normalizeBufferSource(meta.decoderConfig.description);
    }
    const raw = new Uint8Array(new ArrayBuffer(chunk.byteLength));
    chunk.copyTo(raw);
    const data = stripAdtsHeader(raw);
    this.audioSamples.push({
      data,
      tsUs: chunk.timestamp,
      durUs: chunk.duration && chunk.duration > 0 ? chunk.duration : Math.round((1024 * 1_000_000) / this.audioSampleRate),
    });
  }

  private static u32(n: number): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(new ArrayBuffer(4));
    new DataView(b.buffer).setUint32(0, n >>> 0, false);
    return b;
  }

  private static u64(n: number): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(new ArrayBuffer(8));
    new DataView(b.buffer).setBigUint64(0, BigInt(Math.max(0, Math.round(n))), false);
    return b;
  }

  private static u16(n: number): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(new ArrayBuffer(2));
    new DataView(b.buffer).setUint16(0, n & 0xffff, false);
    return b;
  }

  private static str(s: string): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(new ArrayBuffer(s.length));
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }

  private static box(type: string, ...children: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const body = concatBytes(...children);
    return concatBytes(FastStartMp4Muxer.u32(8 + body.byteLength), FastStartMp4Muxer.str(type), body);
  }

  private static fullBox(type: string, version: number, flags: number, ...children: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const hdr = new Uint8Array([version & 0xff, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff]);
    return FastStartMp4Muxer.box(type, hdr, ...children);
  }

  private static encodeDescrLength(len: number): Uint8Array<ArrayBuffer> {
    if (len < 0x80) return new Uint8Array(new ArrayBuffer(1)).fill(len);
    const out = new Uint8Array(new ArrayBuffer(4));
    out[0] = 0x80 | ((len >> 21) & 0x7f);
    out[1] = 0x80 | ((len >> 14) & 0x7f);
    out[2] = 0x80 | ((len >> 7) & 0x7f);
    out[3] = len & 0x7f;
    return out;
  }

  finalize(): Blob {
    const { u32, u64, u16, str, box, fullBox, encodeDescrLength } = FastStartMp4Muxer;

    if (this.videoSamples.length > 0 && !this.videoDescription) {
      throw new Error(
        `MP4 muxer received ${this.videoSamples.length} ${this.videoCodec.toUpperCase()} frames without codec configuration (${
          this.videoCodec === "h265" ? "hvcC" : "avcC"
        }).`
      );
    }

    // Synthesize AudioSpecificConfig if encoder omitted decoderConfig.description
    if (this.audioSamples.length > 0 && !this.audioDescription) {
      this.audioDescription = synthesizeAacAsc(this.audioSampleRate, this.audioChannels);
    }

    const hasVideo = this.videoSamples.length > 0 && Boolean(this.videoDescription);
    const hasAudio = this.audioSamples.length > 0 && Boolean(this.audioDescription);

    if (!hasVideo && !hasAudio) {
      throw new Error("MP4 muxer received zero encoded video or audio samples.");
    }

    // Choose exact video timescale: 120000 divides 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, and 120 EXACTLY!
    const exact120k = (120000 * this.fpsDen) % this.fpsNum === 0;
    const vTimescale = this.fpsMode === "cfr" && exact120k ? 120000 : 1_000_000;
    const exactCfrDeltaTicks =
      this.fpsMode === "cfr" && exact120k ? (120000 * this.fpsDen) / this.fpsNum : 0;

    const vDeltas: number[] = [];
    let vTotalTicks = 0;
    let cttsOffsets: number[] | null = null;
    let vEditMediaTimeTicks = 0;

    if (hasVideo) {
      // Normalize minimum presentation timestamp to 0
      const minPts = this.videoSamples.reduce((m, s) => Math.min(m, s.tsUs), this.videoSamples[0].tsUs);
      const normPts = this.videoSamples.map((s) => Math.max(0, s.tsUs - minPts));
      const sortedPts = normPts.toSorted((a, b) => a - b);
      const hasOutOfOrder = normPts.some((p, i) => p !== sortedPts[i]);

      if (this.fpsMode === "cfr" && exactCfrDeltaTicks > 0 && !hasOutOfOrder) {
        // Mathematically exact single-run CFR stts — zero jitter, zero drift!
        for (let i = 0; i < this.videoSamples.length; i++) {
          vDeltas.push(exactCfrDeltaTicks);
        }
        vTotalTicks = exactCfrDeltaTicks * this.videoSamples.length;
      } else {
        const dtsListUs = hasOutOfOrder ? sortedPts : normPts;
        let lastCumTicks = 0;
        for (let i = 0; i < this.videoSamples.length; i++) {
          let nextCumTicks: number;
          if (i + 1 < this.videoSamples.length) {
            nextCumTicks = Math.round((dtsListUs[i + 1] * vTimescale) / 1_000_000);
          } else {
            const lastDur = this.videoSamples[i].durUs || Math.round((this.fpsDen * 1_000_000) / this.fpsNum);
            nextCumTicks = Math.round(((dtsListUs[i] + lastDur) * vTimescale) / 1_000_000);
          }
          const delta = Math.max(1, nextCumTicks - lastCumTicks);
          vDeltas.push(delta);
          lastCumTicks += delta;
        }
        vTotalTicks = lastCumTicks;

        if (hasOutOfOrder) {
          // Compute raw PTS - DTS in ticks, then shift non-negative for universal ctts v0 + elst compatibility!
          const dtsCumTicks: number[] = [];
          let acc = 0;
          for (const d of vDeltas) {
            dtsCumTicks.push(acc);
            acc += d;
          }
          const rawCto = normPts.map((p, i) => Math.round((p * vTimescale) / 1_000_000) - dtsCumTicks[i]);
          const minCto = rawCto.reduce((m, c) => Math.min(m, c), 0);
          const shift = minCto < 0 ? -minCto : 0;
          cttsOffsets = rawCto.map((c) => c + shift);
          vEditMediaTimeTicks = shift;
        }
      }
    }
    const vDurMs = hasVideo ? Math.max(1, Math.round((vTotalTicks / vTimescale) * 1000)) : 0;

    const aTimescale = this.audioSampleRate;
    const aDeltas: number[] = [];
    let aTotalTicks = 0;
    if (hasAudio) {
      for (let i = 0; i < this.audioSamples.length; i++) {
        const durUs = this.audioSamples[i].durUs || (1024 * 1_000_000) / aTimescale;
        const delta = Math.max(1, Math.round((durUs * aTimescale) / 1_000_000));
        aDeltas.push(delta);
        aTotalTicks += delta;
      }
    }
    const aDurMs = hasAudio ? Math.max(1, Math.round((aTotalTicks / aTimescale) * 1000)) : 0;
    const movieDurMs = Math.max(vDurMs, aDurMs, 1);

    // Interleave video & audio chunks chronologically in mdat for smooth streaming & low buffer churn
    const minATs = hasAudio ? this.audioSamples.reduce((m, s) => Math.min(m, s.tsUs), this.audioSamples[0].tsUs) : 0;
    const minVTs = hasVideo ? this.videoSamples.reduce((m, s) => Math.min(m, s.tsUs), this.videoSamples[0].tsUs) : 0;
    const mdatItems: Array<{ track: "v" | "a"; idx: number; data: Uint8Array<ArrayBuffer> }> = [];
    let vi = 0;
    let ai = 0;
    while ((hasVideo && vi < this.videoSamples.length) || (hasAudio && ai < this.audioSamples.length)) {
      const vTs = hasVideo && vi < this.videoSamples.length ? this.videoSamples[vi].tsUs - minVTs : Infinity;
      const aTs = hasAudio && ai < this.audioSamples.length ? this.audioSamples[ai].tsUs - minATs : Infinity;
      if (vTs <= aTs) {
        mdatItems.push({ track: "v", idx: vi, data: this.videoSamples[vi++].data });
      } else {
        mdatItems.push({ track: "a", idx: ai, data: this.audioSamples[ai++].data });
      }
    }

    const vOffsets = new Float64Array(hasVideo ? this.videoSamples.length : 0);
    const aOffsets = new Float64Array(hasAudio ? this.audioSamples.length : 0);
    let relOffset = 0;
    for (const item of mdatItems) {
      if (item.track === "v") vOffsets[item.idx] = relOffset;
      else aOffsets[item.idx] = relOffset;
      relOffset += item.data.byteLength;
    }

    const buildStts = (deltas: number[]) => {
      const runs: Array<{ count: number; delta: number }> = [];
      for (const d of deltas) {
        if (runs.length && runs[runs.length - 1].delta === d) runs[runs.length - 1].count++;
        else runs.push({ count: 1, delta: d });
      }
      const buf = new Uint8Array(new ArrayBuffer(4 + runs.length * 8));
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, runs.length, false);
      runs.forEach((r, i) => {
        dv.setUint32(4 + i * 8, r.count, false);
        dv.setUint32(8 + i * 8, r.delta, false);
      });
      return fullBox("stts", 0, 0, buf);
    };

    const buildCttsV0 = (offsets: number[]) => {
      const runs: Array<{ count: number; off: number }> = [];
      for (const off of offsets) {
        const safe = Math.max(0, Math.round(off));
        if (runs.length && runs[runs.length - 1].off === safe) runs[runs.length - 1].count++;
        else runs.push({ count: 1, off: safe });
      }
      const buf = new Uint8Array(new ArrayBuffer(4 + runs.length * 8));
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, runs.length, false);
      runs.forEach((r, i) => {
        dv.setUint32(4 + i * 8, r.count, false);
        dv.setUint32(8 + i * 8, r.off, false);
      });
      return fullBox("ctts", 0, 0, buf);
    };

    const buildStsz = (samples: Array<{ data: Uint8Array }>) => {
      const buf = new Uint8Array(new ArrayBuffer(8 + samples.length * 4));
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, 0, false);
      dv.setUint32(4, samples.length, false);
      samples.forEach((s, i) => dv.setUint32(8 + i * 4, s.data.byteLength, false));
      return fullBox("stsz", 0, 0, buf);
    };

    const buildOffsets = (offsets: Float64Array, base: number, useCo64: boolean) => {
      if (!useCo64) {
        const buf = new Uint8Array(new ArrayBuffer(4 + offsets.length * 4));
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, offsets.length, false);
        for (let i = 0; i < offsets.length; i++) dv.setUint32(4 + i * 4, offsets[i] + base, false);
        return fullBox("stco", 0, 0, buf);
      }
      const buf = new Uint8Array(new ArrayBuffer(4 + offsets.length * 8));
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, offsets.length, false);
      for (let i = 0; i < offsets.length; i++) dv.setBigUint64(4 + i * 8, BigInt(Math.round(offsets[i] + base)), false);
      return fullBox("co64", 0, 0, buf);
    };

    const buildStss = (samples: Array<{ key: boolean }>) => {
      const keys: number[] = [];
      samples.forEach((s, i) => {
        if (s.key) keys.push(i + 1);
      });
      if (!keys.length) keys.push(1);
      const buf = new Uint8Array(new ArrayBuffer(4 + keys.length * 4));
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, keys.length, false);
      keys.forEach((k, i) => dv.setUint32(4 + i * 4, k, false));
      return fullBox("stss", 0, 0, buf);
    };

    const matrix = concatBytes(
      u32(0x00010000), u32(0), u32(0),
      u32(0), u32(0x00010000), u32(0),
      u32(0), u32(0), u32(0x40000000)
    );
    const useCo64 = relOffset > 0xf0000000;
    const nextTrackId = (hasVideo ? 1 : 0) + (hasAudio ? 1 : 0) + 1;

    const buildMoov = (base: number) => {
      const mvhd = fullBox(
        "mvhd",
        0,
        0,
        u32(0), u32(0), u32(1000), u32(movieDurMs),
        u32(0x00010000), u16(0x0100), u16(0), u32(0), u32(0),
        matrix, new Uint8Array(24), u32(nextTrackId)
      );
      const tracks: Uint8Array[] = [];
      let tid = 1;

      if (hasVideo && this.videoDescription) {
        const myId = tid++;
        const tkhd = fullBox(
          "tkhd", 0, 3,
          u32(0), u32(0), u32(myId), u32(0), u32(vDurMs), u32(0), u32(0),
          u16(0), u16(0), u16(0), u16(0), matrix, u32(this.width << 16), u32(this.height << 16)
        );
        const trakChildren: Uint8Array[] = [tkhd];
        if (vEditMediaTimeTicks > 0) {
          const elst = fullBox("elst", 0, 0, u32(1), u32(vDurMs), u32(vEditMediaTimeTicks), u32(0x00010000));
          trakChildren.push(box("edts", elst));
        }

        const vMdhd =
          vTotalTicks > 0xffffffff
            ? fullBox("mdhd", 1, 0, u64(0), u64(0), u32(vTimescale), u64(vTotalTicks), u16(0x55c4), u16(0))
            : fullBox("mdhd", 0, 0, u32(0), u32(0), u32(vTimescale), u32(vTotalTicks), u16(0x55c4), u16(0));
        const hdlr = fullBox("hdlr", 0, 0, u32(0), str("vide"), u32(0), u32(0), u32(0), str("VideoHandler\0"));
        const vmhd = fullBox("vmhd", 0, 1, u16(0), u16(0), u16(0), u16(0));
        const dinf = box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1)));
        const isHevc = this.videoCodec === "h265";
        const sampleEntryType = isHevc ? "hvc1" : "avc1";
        const configBox = box(isHevc ? "hvcC" : "avcC", this.videoDescription);
        const colrBox = box("colr", str("nclx"), u16(1), u16(1), u16(1), new Uint8Array([0x00])); // BT.709 limited range
        const sampleEntry = box(
          sampleEntryType, new Uint8Array(6), u16(1), u16(0), u16(0), u32(0), u32(0), u32(0),
          u16(this.width), u16(this.height), u32(0x00480000), u32(0x00480000), u32(0), u16(1),
          new Uint8Array(32), u16(0x0018), u16(0xffff), configBox, colrBox, box("pasp", u32(1), u32(1))
        );
        const stblChildren: Uint8Array[] = [fullBox("stsd", 0, 0, u32(1), sampleEntry), buildStts(vDeltas)];
        if (cttsOffsets) stblChildren.push(buildCttsV0(cttsOffsets));
        stblChildren.push(
          buildStss(this.videoSamples),
          fullBox("stsc", 0, 0, u32(1), u32(1), u32(1), u32(1)),
          buildStsz(this.videoSamples),
          buildOffsets(vOffsets, base, useCo64)
        );
        trakChildren.push(box("mdia", vMdhd, hdlr, box("minf", vmhd, dinf, box("stbl", ...stblChildren))));
        tracks.push(box("trak", ...trakChildren));
      }

      if (hasAudio && this.audioDescription) {
        const myId = tid++;
        const tkhd = fullBox(
          "tkhd", 0, 3,
          u32(0), u32(0), u32(myId), u32(0), u32(aDurMs), u32(0), u32(0),
          u16(0), u16(0), u16(0x0100), u16(0), matrix, u32(0), u32(0)
        );
        const aMdhd =
          aTotalTicks > 0xffffffff
            ? fullBox("mdhd", 1, 0, u64(0), u64(0), u32(aTimescale), u64(aTotalTicks), u16(0x55c4), u16(0))
            : fullBox("mdhd", 0, 0, u32(0), u32(0), u32(aTimescale), u32(aTotalTicks), u16(0x55c4), u16(0));
        const hdlr = fullBox("hdlr", 0, 0, u32(0), str("soun"), u32(0), u32(0), u32(0), str("SoundHandler\0"));
        const smhd = fullBox("smhd", 0, 0, u16(0), u16(0));
        const dinf = box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1)));
        const asc = this.audioDescription;
        const decSpecific = concatBytes(new Uint8Array([0x05]), encodeDescrLength(asc.byteLength), asc);
        const decConfigBody = concatBytes(
          new Uint8Array([0x40, 0x15, 0, 0, 0]),
          u32(this.audioBitrate),
          u32(this.audioBitrate),
          decSpecific
        );
        const decConfig = concatBytes(new Uint8Array([0x04]), encodeDescrLength(decConfigBody.byteLength), decConfigBody);
        const slConfig = new Uint8Array([0x06, 0x01, 0x02]);
        const esBody = concatBytes(new Uint8Array([0x00, myId & 0xff, 0x00]), decConfig, slConfig);
        const esDescr = concatBytes(new Uint8Array([0x03]), encodeDescrLength(esBody.byteLength), esBody);
        const mp4a = box(
          "mp4a", new Uint8Array(6), u16(1), u32(0), u32(0), u16(this.audioChannels), u16(16), u16(0), u16(0),
          u32(this.audioSampleRate << 16), fullBox("esds", 0, 0, esDescr)
        );
        const stbl = box(
          "stbl",
          fullBox("stsd", 0, 0, u32(1), mp4a),
          buildStts(aDeltas),
          fullBox("stsc", 0, 0, u32(1), u32(1), u32(1), u32(1)),
          buildStsz(this.audioSamples),
          buildOffsets(aOffsets, base, useCo64)
        );
        tracks.push(box("trak", tkhd, box("mdia", aMdhd, hdlr, box("minf", smhd, dinf, stbl))));
      }

      return box("moov", mvhd, ...tracks);
    };

    const ftyp =
      this.videoCodec === "h265"
        ? box("ftyp", str("isom"), u32(512), str("isom"), str("iso2"), str("hvc1"), str("mp41"))
        : box("ftyp", str("isom"), u32(512), str("isom"), str("iso2"), str("avc1"), str("mp41"));
    const dummyMoov = buildMoov(0);
    const mdatHdrSize = relOffset + 8 > 0xffffffff ? 16 : 8;
    const moov = buildMoov(ftyp.byteLength + dummyMoov.byteLength + mdatHdrSize);

    let mdatHdr: Uint8Array<ArrayBuffer>;
    if (mdatHdrSize === 8) {
      mdatHdr = concatBytes(u32(8 + relOffset), str("mdat"));
    } else {
      const b = new Uint8Array(new ArrayBuffer(16));
      const dv = new DataView(b.buffer);
      dv.setUint32(0, 1, false);
      b.set(str("mdat"), 4);
      dv.setBigUint64(8, BigInt(16 + relOffset), false);
      mdatHdr = b;
    }

    // Zero-copy pass-through of pre-allocated sample ArrayBuffers into Blob!
    const parts: BlobPart[] = [ftyp, moov, mdatHdr];
    for (const item of mdatItems) parts.push(item.data);
    return new Blob(parts, { type: hasVideo ? "video/mp4" : "audio/mp4" });
  }
}

export class WebmMuxer {
  width: number;
  height: number;
  fps: number;
  fpsNum: number;
  fpsDen: number;
  videoCodec: string;
  audioSampleRate: number;
  audioChannels: number;
  videoDescription: Uint8Array<ArrayBuffer> | null = null;
  audioDescription: Uint8Array<ArrayBuffer> | null = null;
  // Sub-millisecond 100µs timecode scale (10,000 ticks/sec) eliminates 60/120fps integer-ms judder!
  private readonly timecodeScaleNs = 100_000;
  videoChunks: Array<{ track: number; data: Uint8Array<ArrayBuffer>; tsUs: number; durUs: number; key: boolean }> = [];
  audioChunks: Array<{ track: number; data: Uint8Array<ArrayBuffer>; tsUs: number; durUs: number; key: boolean }> = [];

  constructor(opts: {
    width: number;
    height: number;
    fps?: number;
    fpsNum?: number;
    fpsDen?: number;
    videoCodec: string;
    audioSampleRate?: number;
    audioChannels?: number;
  }) {
    this.width = opts.width;
    this.height = opts.height;
    this.fps = opts.fps || 30;
    this.fpsNum = opts.fpsNum || Math.max(1, Math.round(this.fps * 1000));
    this.fpsDen = opts.fpsDen || (opts.fpsNum ? 1 : 1000);
    this.videoCodec = opts.videoCodec;
    this.audioSampleRate = opts.audioSampleRate || 48000;
    this.audioChannels = opts.audioChannels || 2;
  }

  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.videoDescription) {
      const desc = normalizeBufferSource(meta.decoderConfig.description);
      // Matroska/WebM uses av1C for AV1; omit MP4 vpcC box for VP9 if a browser ever attaches one
      if (this.videoCodec === "av1" || (this.videoCodec === "vp9" && desc.byteLength >= 3 && desc[0] === 0x01 && desc[1] === 0x01)) {
        this.videoDescription = desc;
      } else if (this.videoCodec === "av1" && desc.byteLength > 0) {
        this.videoDescription = desc;
      }
    }
    const data = new Uint8Array(new ArrayBuffer(chunk.byteLength));
    chunk.copyTo(data);
    this.videoChunks.push({
      track: 1,
      data,
      tsUs: chunk.timestamp,
      durUs: chunk.duration && chunk.duration > 0 ? chunk.duration : Math.round((this.fpsDen * 1_000_000) / this.fpsNum),
      key: chunk.type === "key",
    });
  }

  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.audioDescription) {
      this.audioDescription = normalizeBufferSource(meta.decoderConfig.description);
    }
    const data = new Uint8Array(new ArrayBuffer(chunk.byteLength));
    chunk.copyTo(data);
    this.audioChunks.push({
      track: 2,
      data,
      tsUs: chunk.timestamp,
      durUs: chunk.duration && chunk.duration > 0 ? chunk.duration : 20000,
      key: true,
    });
  }

  private static idBytes(id: number): Uint8Array<ArrayBuffer> {
    if (id <= 0xff) return new Uint8Array(new ArrayBuffer(1)).fill(id);
    if (id <= 0xffff) {
      const b = new Uint8Array(new ArrayBuffer(2));
      b[0] = (id >> 8) & 0xff;
      b[1] = id & 0xff;
      return b;
    }
    if (id <= 0xffffff) {
      const b = new Uint8Array(new ArrayBuffer(3));
      b[0] = (id >> 16) & 0xff;
      b[1] = (id >> 8) & 0xff;
      b[2] = id & 0xff;
      return b;
    }
    const b = new Uint8Array(new ArrayBuffer(4));
    b[0] = (id >>> 24) & 0xff;
    b[1] = (id >> 16) & 0xff;
    b[2] = (id >> 8) & 0xff;
    b[3] = id & 0xff;
    return b;
  }

  private static uintBytes(val: number): Uint8Array<ArrayBuffer> {
    let n = BigInt(Math.max(0, Math.round(val)));
    const zero = BigInt(0);
    if (n === zero) return new Uint8Array(new ArrayBuffer(1));
    const bytes: number[] = [];
    while (n > zero) {
      bytes.unshift(Number(n & BigInt(0xff)));
      n >>= BigInt(8);
    }
    const out = new Uint8Array(new ArrayBuffer(bytes.length));
    out.set(bytes);
    return out;
  }

  private static uintBytesFixed(val: number, width: number): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(new ArrayBuffer(width));
    let n = BigInt(Math.max(0, Math.round(val)));
    for (let i = width - 1; i >= 0; i--) {
      out[i] = Number(n & BigInt(0xff));
      n >>= BigInt(8);
    }
    return out;
  }

  private static f64Bytes(val: number): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(new ArrayBuffer(8));
    new DataView(b.buffer).setFloat64(0, val, false);
    return b;
  }

  private static strBytes(s: string): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(new ArrayBuffer(s.length));
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }

  private static el(id: number, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const body = parts.length === 1 ? copyToBlobPart(parts[0]) : concatBytes(...parts);
    return concatBytes(WebmMuxer.idBytes(id), encodeEbmlVint(body.byteLength), body);
  }

  finalize(): Blob {
    const { uintBytes, uintBytesFixed, f64Bytes, strBytes, el } = WebmMuxer;
    const hasVideo = this.videoChunks.length > 0;
    const hasAudio = this.audioChunks.length > 0;
    if (!hasVideo && !hasAudio) throw new Error("WebM muxer received zero encoded samples.");

    // Normalize timeline to start at 0µs and convert to 100µs EBML ticks
    const minV = hasVideo ? this.videoChunks.reduce((m, c) => Math.min(m, c.tsUs), this.videoChunks[0].tsUs) : Infinity;
    const minA = hasAudio ? this.audioChunks.reduce((m, c) => Math.min(m, c.tsUs), this.audioChunks[0].tsUs) : Infinity;
    const minTsUs = Math.min(minV, minA);
    const scaleUs = this.timecodeScaleNs / 1000; // 100 µs per tick

    const toTicks = (us: number) => Math.max(0, Math.round((us - minTsUs) / scaleUs));

    const lastV = hasVideo ? this.videoChunks[this.videoChunks.length - 1] : null;
    const lastA = hasAudio ? this.audioChunks[this.audioChunks.length - 1] : null;
    const totalDurTicks = Math.max(
      lastV ? Math.round((lastV.tsUs - minTsUs + lastV.durUs) / scaleUs) : 0,
      lastA ? Math.round((lastA.tsUs - minTsUs + lastA.durUs) / scaleUs) : 0,
      1
    );

    const ebmlHeader = el(
      0x1a45dfa3,
      el(0x4286, uintBytes(1)),
      el(0x42f7, uintBytes(1)),
      el(0x42f2, uintBytes(4)),
      el(0x42f3, uintBytes(8)),
      el(0x4282, strBytes("webm")),
      el(0x4287, uintBytes(4)),
      el(0x4285, uintBytes(2))
    );

    const info = el(
      0x1549a966,
      el(0x2ad7b1, uintBytes(this.timecodeScaleNs)),
      el(0x4d80, strBytes("LuckyConvertor")),
      el(0x5741, strBytes("Lucky-Convertor-WebCodecs")),
      el(0x4489, f64Bytes(totalDurTicks))
    );

    const trackEntries: Uint8Array[] = [];
    if (hasVideo) {
      const codecId = this.videoCodec === "vp8" ? "V_VP8" : this.videoCodec === "av1" ? "V_AV1" : "V_VP9";
      const defaultDurNs = Math.max(1000, Math.round((this.fpsDen * 1_000_000_000) / this.fpsNum));
      const colourEl = el(
        0x55b0,
        el(0x55b1, uintBytes(1)), // BT.709 matrix
        el(0x55b9, uintBytes(1)), // limited range
        el(0x55ba, uintBytes(1)), // BT.709 transfer
        el(0x55bb, uintBytes(1)) // BT.709 primaries
      );
      const vParts: Uint8Array[] = [
        el(0xd7, uintBytes(1)), // TrackNumber
        el(0x73c5, uintBytes(1)), // TrackUID
        el(0x9c, uintBytes(0)), // FlagLacing = 0
        el(0x83, uintBytes(1)), // TrackType = video
        el(0x86, strBytes(codecId)),
        el(0x23e383, uintBytes(defaultDurNs)), // Exact CFR DefaultDuration
        el(
          0xe0,
          el(0xb0, uintBytes(this.width)),
          el(0xba, uintBytes(this.height)),
          el(0x54b0, uintBytes(this.width)), // DisplayWidth
          el(0x54ba, uintBytes(this.height)), // DisplayHeight
          colourEl
        ),
      ];
      if (this.videoDescription?.byteLength) vParts.push(el(0x63a2, this.videoDescription));
      trackEntries.push(el(0xae, ...vParts));
    }

    if (hasAudio) {
      const opusHead =
        this.audioDescription && this.audioDescription.byteLength >= 19
          ? this.audioDescription
          : new Uint8Array([79, 112, 117, 115, 72, 101, 97, 100, 1, this.audioChannels, 56, 1, 128, 187, 0, 0, 0, 0, 0]);
      const audioTrackNum = hasVideo ? 2 : 1;
      this.audioChunks.forEach((c) => {
        c.track = audioTrackNum;
      });
      trackEntries.push(
        el(
          0xae,
          el(0xd7, uintBytes(audioTrackNum)),
          el(0x73c5, uintBytes(audioTrackNum)),
          el(0x9c, uintBytes(0)),
          el(0x83, uintBytes(2)),
          el(0x86, strBytes("A_OPUS")),
          el(0x63a2, opusHead),
          el(0x56aa, uintBytes(6500000)),
          el(0x56bb, uintBytes(80000000)),
          el(0xe1, el(0xb5, f64Bytes(this.audioSampleRate)), el(0x9f, uintBytes(this.audioChannels)))
        )
      );
    }

    const tracks = el(0x1654ae6b, ...trackEntries);

    // Reserve fixed-size SeekHead pointing to Info, Tracks, and Cues (updated once Cues offset is known)
    const buildSeekHead = (infoPos: number, tracksPos: number, cuesPos: number) =>
      el(
        0x114d9b74,
        el(0x4dbb, el(0x53ab, new Uint8Array([0x15, 0x49, 0xa9, 0x66])), el(0x53ac, uintBytesFixed(infoPos, 8))),
        el(0x4dbb, el(0x53ab, new Uint8Array([0x16, 0x54, 0xae, 0x6b])), el(0x53ac, uintBytesFixed(tracksPos, 8))),
        el(0x4dbb, el(0x53ab, new Uint8Array([0x1c, 0x53, 0xbb, 0x6b])), el(0x53ac, uintBytesFixed(cuesPos, 8)))
      );

    const dummySeekHead = buildSeekHead(0, 0, 0);

    // Merge & sort chronologically by tick timestamp
    const merged: Array<{ track: number; data: Uint8Array<ArrayBuffer>; tsTicks: number; key: boolean }> = [];
    for (const v of this.videoChunks) {
      merged.push({ track: 1, data: v.data, tsTicks: toTicks(v.tsUs), key: v.key });
    }
    for (const a of this.audioChunks) {
      merged.push({ track: a.track, data: a.data, tsTicks: toTicks(a.tsUs), key: true });
    }
    merged.sort((x, y) => (x.tsTicks !== y.tsTicks ? x.tsTicks - y.tsTicks : x.track - y.track));

    // With 100µs ticks, signed int16 relative time holds [-32768..32767] = up to 3.27s per Cluster.
    // Start a new cluster on keyframes every >= 1.0s or before relative time exceeds 2.8s (28000 ticks).
    const newClusterKeyInterval = 10_000; // 1.0s
    const maxClusterSpanTicks = 28_000; // 2.8s

    const clusterParts: BlobPart[] = [];
    let clusterTotalBytes = 0;
    const cueEntries: Uint8Array[] = [];
    let segPayloadOffset = dummySeekHead.byteLength + info.byteLength + tracks.byteLength;
    let curClusterTime = 0;
    let curClusterItems: Uint8Array<ArrayBuffer>[] = [];

    const flushCluster = () => {
      if (!curClusterItems.length) return;
      const tsEl = el(0xe7, uintBytes(curClusterTime));
      const bodyLen = tsEl.byteLength + curClusterItems.reduce((s, b) => s + b.byteLength, 0);
      const hdr = concatBytes(WebmMuxer.idBytes(0x1f43b675), encodeEbmlVint(bodyLen));
      clusterParts.push(hdr, tsEl);
      for (const blk of curClusterItems) clusterParts.push(blk);
      const elTotal = hdr.byteLength + bodyLen;
      clusterTotalBytes += elTotal;
      segPayloadOffset += elTotal;
      curClusterItems = [];
    };

    for (const ch of merged) {
      const needNew =
        !curClusterItems.length ||
        (hasVideo && ch.track === 1 && ch.key && ch.tsTicks - curClusterTime >= newClusterKeyInterval) ||
        ch.tsTicks - curClusterTime > maxClusterSpanTicks;
      if (needNew) {
        flushCluster();
        curClusterTime = ch.tsTicks;
        if (!hasVideo || (ch.track === 1 && ch.key)) {
          cueEntries.push(
            el(
              0xbb,
              el(0xb3, uintBytes(curClusterTime)),
              el(0xb7, el(0xf7, uintBytes(ch.track)), el(0xf1, uintBytes(segPayloadOffset)))
            )
          );
        }
      }
      const relTime = Math.max(-32768, Math.min(32767, ch.tsTicks - curClusterTime));
      const blkPayloadLen = 4 + ch.data.byteLength;
      const blkHdr = concatBytes(
        WebmMuxer.idBytes(0xa3),
        encodeEbmlVint(blkPayloadLen),
        new Uint8Array([0x80 | ch.track, (relTime >> 8) & 0xff, relTime & 0xff, ch.key ? 0x80 : 0x00])
      );
      // Zero-copy: push header + original sample buffer separately into BlobPart list!
      curClusterItems.push(blkHdr, ch.data);
    }
    flushCluster();

    const cues = cueEntries.length > 0 ? el(0x1c53bb6b, ...cueEntries) : new Uint8Array(new ArrayBuffer(0));
    const infoPos = dummySeekHead.byteLength;
    const tracksPos = infoPos + info.byteLength;
    const cuesPos = tracksPos + tracks.byteLength + clusterTotalBytes;
    const seekHead = buildSeekHead(infoPos, tracksPos, cuesPos);

    const segLen = seekHead.byteLength + info.byteLength + tracks.byteLength + clusterTotalBytes + cues.byteLength;
    const segHdr = concatBytes(WebmMuxer.idBytes(0x18538067), encodeEbmlVint(segLen, 8));

    return new Blob([ebmlHeader, segHdr, seekHead, info, tracks, ...clusterParts, cues], {
      type: hasVideo ? "video/webm" : "audio/webm",
    });
  }
}
