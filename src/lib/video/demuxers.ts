// Pure-JS, zero-dependency, lazy-slicing demuxers for ISO-BMFF (MP4/MOV/M4V/fMP4)
// and Matroska/WebM (WebM/MKV). Designed for files up to 4GB without loading the
// entire file into RAM.

import type { VideoRotation } from "@/types";

export interface DemuxedSample {
  offset: number;
  size: number;
  ptsUs: number;
  dtsUs: number;
  durUs: number;
  key: boolean;
}

export interface DemuxedVideoTrack {
  trackId: number;
  codec: string;
  codecLabel: string;
  width: number;
  height: number;
  rotation: VideoRotation;
  description?: Uint8Array<ArrayBuffer>;
  timescale: number;
  fps: number;
  isVfr: boolean;
  durationSec: number;
  frameCount: number;
  samples: DemuxedSample[];
}

export interface DemuxedAudioTrack {
  trackId: number;
  codec: string;
  codecLabel: string;
  sampleRate: number;
  numberOfChannels: number;
  description?: Uint8Array<ArrayBuffer>;
  codecDelayNs: number;
  samples: DemuxedSample[];
}

export interface DemuxedMedia {
  container: "mp4" | "webm";
  durationSec: number;
  video: DemuxedVideoTrack | null;
  audio: DemuxedAudioTrack | null;
}

export interface ProbedContainerInfo {
  container: "mp4" | "webm";
  durationSec: number;
  width: number;
  height: number;
  rotation: VideoRotation;
  fps: number;
  isVfr: boolean;
  frameCount: number;
  videoCodec: string;
  videoCodecLabel: string;
  hasAudio: boolean;
  audioCodec?: string;
  audioCodecLabel?: string;
  audioSampleRate?: number;
  audioChannels?: number;
}

/**
 * Buffered sliding-window reader over a File/Blob so reading thousands of tiny
 * samples hits Blob.slice() only once per few megabytes instead of per packet.
 */
export class BlobRangeReader {
  private readonly blob: Blob;
  private readonly chunkSize: number;
  private bufStart = 0;
  private bufEnd = 0;
  private buf: Uint8Array<ArrayBuffer> | null = null;

  constructor(blob: Blob, chunkSize = 4 * 1024 * 1024) {
    this.blob = blob;
    this.chunkSize = chunkSize;
  }

  get size(): number {
    return this.blob.size;
  }

  async read(offset: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
    if (length <= 0 || offset >= this.blob.size) {
      return new Uint8Array(new ArrayBuffer(0));
    }
    const end = Math.min(this.blob.size, offset + length);
    const actualLen = end - offset;

    if (this.buf && offset >= this.bufStart && end <= this.bufEnd) {
      const rel = offset - this.bufStart;
      return this.buf.subarray(rel, rel + actualLen);
    }

    if (actualLen >= this.chunkSize) {
      const ab = await this.blob.slice(offset, end).arrayBuffer();
      return new Uint8Array(ab);
    }

    const fetchEnd = Math.min(this.blob.size, offset + this.chunkSize);
    const ab = await this.blob.slice(offset, fetchEnd).arrayBuffer();
    this.buf = new Uint8Array(ab);
    this.bufStart = offset;
    this.bufEnd = offset + this.buf.byteLength;
    return this.buf.subarray(0, Math.min(actualLen, this.buf.byteLength));
  }

  async readCopy(offset: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
    const view = await this.read(offset, length);
    const copy = new Uint8Array(new ArrayBuffer(view.byteLength));
    copy.set(view);
    return copy;
  }

  async readSliceExact(offset: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
    if (length <= 0 || offset >= this.blob.size) {
      return new Uint8Array(new ArrayBuffer(0));
    }
    const ab = await this.blob.slice(offset, Math.min(this.blob.size, offset + length)).arrayBuffer();
    return new Uint8Array(ab);
  }
}

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let out = "";
  for (let i = 0; i < len && offset + i < bytes.byteLength; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function copyBytes(src: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(src.byteLength));
  out.set(src);
  return out;
}

function hex2(n: number): string {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
}

function dec2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

function snapFps(rawFps: number): number {
  if (!Number.isFinite(rawFps) || rawFps <= 0) return 30;
  const targets = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 72, 90, 100, 120, 144, 165, 240];
  let best = rawFps;
  let bestErr = 0.015;
  for (const t of targets) {
    const err = Math.abs(rawFps - t) / t;
    if (err < bestErr) {
      bestErr = err;
      best = t;
    }
  }
  return best === rawFps ? Number(rawFps.toFixed(3)) : best;
}

function analyzeFrameTiming(timestampsUs: number[], fallbackDurationSec: number, defaultDurUs = 0): {
  fps: number;
  isVfr: boolean;
} {
  const deltas: number[] = [];
  if (timestampsUs.length >= 2) {
    const sorted = timestampsUs.length > 1000 ? timestampsUs.slice(0, 1000).toSorted((a, b) => a - b) : timestampsUs.toSorted((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      const d = sorted[i] - sorted[i - 1];
      if (d >= 1000 && d <= 250_000) deltas.push(d);
    }
  }

  if (deltas.length >= 3) {
    deltas.sort((a, b) => a - b);
    const median = deltas[Math.floor(deltas.length / 2)];
    const p10 = deltas[Math.floor(deltas.length * 0.1)];
    const p90 = deltas[Math.floor(deltas.length * 0.9)];
    const spread = median > 0 ? (p90 - p10) / median : 0;
    const rawFps = median > 0 ? 1_000_000 / median : 30;
    return { fps: snapFps(rawFps), isVfr: spread > 0.06 };
  }

  if (defaultDurUs >= 1000 && defaultDurUs <= 250_000) {
    return { fps: snapFps(1_000_000 / defaultDurUs), isVfr: false };
  }

  if (timestampsUs.length >= 2 && fallbackDurationSec > 0) {
    return { fps: snapFps(timestampsUs.length / fallbackDurationSec), isVfr: false };
  }

  return { fps: 30, isVfr: false };
}

function parseAvcCodecString(avcC: Uint8Array): string {
  if (avcC.byteLength >= 4) {
    return `avc1.${hex2(avcC[1])}${hex2(avcC[2])}${hex2(avcC[3])}`;
  }
  return "avc1.640028";
}

function parseHevcCodecString(hvcC: Uint8Array): string {
  if (hvcC.byteLength < 13) return "hvc1.1.6.L123.B0";
  const b1 = hvcC[1];
  const profileSpace = (b1 >> 6) & 0x03;
  const tierFlag = (b1 >> 5) & 0x01;
  const profileIdc = b1 & 0x1f;
  const compatFlags =
    ((hvcC[2] << 24) | (hvcC[3] << 16) | (hvcC[4] << 8) | hvcC[5]) >>> 0;
  // Reverse bit order of profile_compatibility_flags per RFC 6381 / ISO 14496-15
  let reversed = 0;
  for (let i = 0; i < 32; i++) {
    if ((compatFlags >>> i) & 1) reversed |= 1 << (31 - i);
  }
  const compatHex = (reversed >>> 0).toString(16).toUpperCase();
  const levelIdc = hvcC[12];
  const prefix = profileSpace === 1 ? "A" : profileSpace === 2 ? "B" : profileSpace === 3 ? "C" : "";
  const tier = tierFlag ? "H" : "L";

  const constraintBytes: number[] = [];
  for (let i = 6; i < 12; i++) constraintBytes.push(hvcC[i]);
  while (constraintBytes.length > 0 && constraintBytes[constraintBytes.length - 1] === 0) {
    constraintBytes.pop();
  }
  const constraintStr = constraintBytes.map((b) => b.toString(16).toUpperCase()).join(".");
  return `hvc1.${prefix}${profileIdc}.${compatHex}.${tier}${levelIdc}${constraintStr ? `.${constraintStr}` : ""}`;
}

function parseVp9CodecStringFromVpcC(vpcC: Uint8Array): string {
  // vpcC is a FullBox payload (version 1 byte, flags 3 bytes, profile, level, bitDepth+chroma+...)
  if (vpcC.byteLength >= 7) {
    const profile = vpcC[4];
    const level = vpcC[5];
    const bitDepth = (vpcC[6] >> 4) & 0x0f;
    return `vp09.${dec2(profile)}.${dec2(level)}.${dec2(bitDepth || 8)}`;
  }
  return "vp09.00.41.08";
}

function parseVp9CodecStringFromMkv(codecPrivate?: Uint8Array): string {
  let profile = 0;
  let level = 41;
  let bitDepth = 8;
  if (codecPrivate && codecPrivate.byteLength >= 3) {
    let i = 0;
    while (i + 2 < codecPrivate.byteLength) {
      const id = codecPrivate[i];
      const len = codecPrivate[i + 1];
      if (len === 1 && i + 2 < codecPrivate.byteLength) {
        const val = codecPrivate[i + 2];
        if (id === 1) profile = val;
        else if (id === 2) level = val;
        else if (id === 3) bitDepth = val;
      }
      i += 2 + len;
    }
  }
  return `vp09.${dec2(profile)}.${dec2(level)}.${dec2(bitDepth)}`;
}

function parseAv1CodecString(av1C: Uint8Array): string {
  if (av1C.byteLength >= 4) {
    const seqProfile = (av1C[1] >> 5) & 0x07;
    const seqLevelIdx0 = av1C[1] & 0x1f;
    const seqTier0 = (av1C[2] >> 7) & 0x01;
    const highBitdepth = (av1C[2] >> 6) & 0x01;
    const twelveBit = (av1C[2] >> 5) & 0x01;
    const bitDepth = highBitdepth ? (twelveBit ? 12 : 10) : 8;
    return `av01.${seqProfile}.${dec2(seqLevelIdx0)}${seqTier0 ? "H" : "M"}.${dec2(bitDepth)}`;
  }
  return "av01.0.08M.08";
}

function buildOpusHeadFromDops(dops: Uint8Array): Uint8Array<ArrayBuffer> {
  // dOps box payload: version(1), channels(1), preSkip(2 BE), sampleRate(4 BE), outputGain(2 BE), mappingFamily(1)
  const channels = dops.byteLength >= 2 ? dops[1] : 2;
  const preSkipBE = dops.byteLength >= 4 ? ((dops[2] << 8) | dops[3]) : 312;
  const sampleRateBE =
    dops.byteLength >= 8
      ? ((dops[4] << 24) | (dops[5] << 16) | (dops[6] << 8) | dops[7]) >>> 0
      : 48000;
  const gainBE = dops.byteLength >= 10 ? ((dops[8] << 8) | dops[9]) : 0;
  const family = dops.byteLength >= 11 ? dops[10] : 0;
  const extra = dops.byteLength > 11 ? dops.subarray(11) : new Uint8Array(0);
  const head = new Uint8Array(new ArrayBuffer(19 + extra.byteLength));
  head.set([79, 112, 117, 115, 72, 101, 97, 100], 0); // "OpusHead"
  head[8] = 1; // version
  head[9] = channels;
  head[10] = preSkipBE & 0xff;
  head[11] = (preSkipBE >> 8) & 0xff;
  head[12] = sampleRateBE & 0xff;
  head[13] = (sampleRateBE >> 8) & 0xff;
  head[14] = (sampleRateBE >> 16) & 0xff;
  head[15] = (sampleRateBE >> 24) & 0xff;
  head[16] = gainBE & 0xff;
  head[17] = (gainBE >> 8) & 0xff;
  head[18] = family;
  if (extra.byteLength) head.set(extra, 19);
  return head;
}

function parseMp4Rotation(view: DataView, matrixOff: number): VideoRotation {
  if (matrixOff + 36 > view.byteLength) return 0;
  const a = view.getInt32(matrixOff, false) / 65536;
  const b = view.getInt32(matrixOff + 4, false) / 65536;
  const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  const norm = ((deg % 360) + 360) % 360;
  if (norm >= 45 && norm < 135) return 90;
  if (norm >= 135 && norm < 225) return 180;
  if (norm >= 225 && norm < 315) return 270;
  return 0;
}

interface Mp4Box {
  type: string;
  start: number;
  headerSize: number;
  size: number;
  dataStart: number;
  end: number;
}

function iterBoxes(bytes: Uint8Array, start: number, end: number): Mp4Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes: Mp4Box[] = [];
  let off = start;
  while (off + 8 <= end) {
    let size = view.getUint32(off, false);
    const type = readAscii(bytes, off + 4, 4);
    let headerSize = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      const hi = view.getUint32(off + 8, false);
      const lo = view.getUint32(off + 12, false);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < headerSize || off + size > end + 16) break;
    const boxEnd = Math.min(end, off + size);
    boxes.push({
      type,
      start: off,
      headerSize,
      size: boxEnd - off,
      dataStart: off + headerSize,
      end: boxEnd,
    });
    off = boxEnd;
  }
  return boxes;
}

function findBox(bytes: Uint8Array, start: number, end: number, type: string): Mp4Box | null {
  for (const b of iterBoxes(bytes, start, end)) {
    if (b.type === type) return b;
  }
  return null;
}

function parseDescriptorLength(bytes: Uint8Array, offset: number, end: number): { len: number; next: number } {
  let len = 0;
  let pos = offset;
  for (let i = 0; i < 4 && pos < end; i++) {
    const b = bytes[pos++];
    len = (len << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { len, next: pos };
}

function parseEsds(bytes: Uint8Array, start: number, end: number): {
  objectTypeIndication: number;
  asc: Uint8Array<ArrayBuffer> | null;
  sampleRate?: number;
  channels?: number;
} {
  let pos = start + 4; // skip FullBox version/flags
  let oti = 0x40;
  let asc: Uint8Array<ArrayBuffer> | null = null;

  const walk = (from: number, to: number) => {
    let p = from;
    while (p + 2 <= to) {
      const tag = bytes[p++];
      const { len, next } = parseDescriptorLength(bytes, p, to);
      p = next;
      const dEnd = Math.min(to, p + len);
      if (tag === 0x03) {
        // ES_Descriptor: ES_ID(2), flags(1)
        if (p + 3 <= dEnd) {
          const flags = bytes[p + 2];
          let sub = p + 3;
          if (flags & 0x80) sub += 2;
          if (flags & 0x40 && sub < dEnd) sub += 1 + bytes[sub];
          if (flags & 0x20) sub += 2;
          walk(sub, dEnd);
        }
      } else if (tag === 0x04) {
        // DecoderConfigDescriptor: objectTypeIndication(1), streamType(1), bufferSize(3), maxBitrate(4), avgBitrate(4)
        if (p + 13 <= dEnd) {
          oti = bytes[p];
          walk(p + 13, dEnd);
        }
      } else if (tag === 0x05) {
        if (dEnd > p) asc = copyBytes(bytes.subarray(p, dEnd));
      }
      p = dEnd;
    }
  };
  walk(pos, end);

  let sampleRate: number | undefined;
  let channels: number | undefined;
  const parsedAsc = asc as Uint8Array<ArrayBuffer> | null;
  if (parsedAsc && parsedAsc.byteLength >= 2) {
    const srIdx = ((parsedAsc[0] & 0x07) << 1) | ((parsedAsc[1] >> 7) & 0x01);
    const srTable = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    if (srIdx < srTable.length) sampleRate = srTable[srIdx];
    const chCfg = (parsedAsc[1] >> 3) & 0x0f;
    if (chCfg >= 1 && chCfg <= 6) channels = chCfg;
    else if (chCfg === 7) channels = 8;
  }

  return { objectTypeIndication: oti, asc, sampleRate, channels };
}

interface ParsedMp4Track {
  trackId: number;
  handler: string;
  width: number;
  height: number;
  rotation: VideoRotation;
  timescale: number;
  durationTicks: number;
  mediaOffsetTicks: number; // from elst
  codec: string;
  codecLabel: string;
  description?: Uint8Array<ArrayBuffer>;
  sampleRate: number;
  channels: number;
  samples: DemuxedSample[];
  defaultSampleDuration: number;
  defaultSampleSize: number;
  defaultSampleFlags: number;
}

function parseMp4Moov(moovBytes: Uint8Array): {
  movieTimescale: number;
  movieDurationSec: number;
  tracks: ParsedMp4Track[];
  isFragmented: boolean;
} {
  const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);
  const topBoxes = iterBoxes(moovBytes, 8, moovBytes.byteLength);
  let movieTimescale = 1000;
  let movieDurationTicks = 0;
  let isFragmented = false;
  const trexDefaults = new Map<number, { dur: number; size: number; flags: number }>();

  for (const b of topBoxes) {
    if (b.type === "mvhd") {
      const ver = moovBytes[b.dataStart];
      if (ver === 1 && b.dataStart + 32 <= b.end) {
        movieTimescale = view.getUint32(b.dataStart + 20, false) || 1000;
        movieDurationTicks =
          view.getUint32(b.dataStart + 24, false) * 0x100000000 + view.getUint32(b.dataStart + 28, false);
      } else if (b.dataStart + 20 <= b.end) {
        movieTimescale = view.getUint32(b.dataStart + 12, false) || 1000;
        movieDurationTicks = view.getUint32(b.dataStart + 16, false);
      }
    } else if (b.type === "mvex") {
      isFragmented = true;
      for (const mb of iterBoxes(moovBytes, b.dataStart, b.end)) {
        if (mb.type === "trex" && mb.dataStart + 24 <= mb.end) {
          const tid = view.getUint32(mb.dataStart + 4, false);
          trexDefaults.set(tid, {
            dur: view.getUint32(mb.dataStart + 12, false),
            size: view.getUint32(mb.dataStart + 16, false),
            flags: view.getUint32(mb.dataStart + 20, false),
          });
        }
      }
    }
  }

  const tracks: ParsedMp4Track[] = [];

  for (const trak of topBoxes) {
    if (trak.type !== "trak") continue;
    const tkhd = findBox(moovBytes, trak.dataStart, trak.end, "tkhd");
    const mdia = findBox(moovBytes, trak.dataStart, trak.end, "mdia");
    if (!tkhd || !mdia) continue;

    const tkhdVer = moovBytes[tkhd.dataStart];
    const trackId = view.getUint32(tkhd.dataStart + (tkhdVer === 1 ? 20 : 12), false);
    const matrixOff = tkhd.dataStart + (tkhdVer === 1 ? 52 : 40);
    const widthOff = tkhd.dataStart + (tkhdVer === 1 ? 88 : 76);
    const heightOff = tkhd.dataStart + (tkhdVer === 1 ? 92 : 80);
    const rotation = parseMp4Rotation(view, matrixOff);
    let width = widthOff + 4 <= tkhd.end ? Math.round(view.getUint32(widthOff, false) / 65536) : 0;
    let height = heightOff + 4 <= tkhd.end ? Math.round(view.getUint32(heightOff, false) / 65536) : 0;

    // Optional edit list (elst) for leading media_time shift
    let editMediaTimeSec = 0;
    const edts = findBox(moovBytes, trak.dataStart, trak.end, "edts");
    if (edts) {
      const elst = findBox(moovBytes, edts.dataStart, edts.end, "elst");
      if (elst && elst.dataStart + 8 <= elst.end) {
        const elstVer = moovBytes[elst.dataStart];
        const entryCount = view.getUint32(elst.dataStart + 4, false);
        let ep = elst.dataStart + 8;
        for (let i = 0; i < entryCount; i++) {
          if (elstVer === 1 && ep + 20 <= elst.end) {
            const mediaTimeHi = view.getInt32(ep + 8, false);
            const mediaTimeLo = view.getUint32(ep + 12, false);
            const mt = mediaTimeHi * 0x100000000 + mediaTimeLo;
            if (mt >= 0) {
              editMediaTimeSec = mt; // converted using track timescale below
              break;
            }
            ep += 20;
          } else if (elstVer === 0 && ep + 12 <= elst.end) {
            const mt = view.getInt32(ep + 4, false);
            if (mt >= 0) {
              editMediaTimeSec = mt;
              break;
            }
            ep += 12;
          }
        }
      }
    }

    const mdhd = findBox(moovBytes, mdia.dataStart, mdia.end, "mdhd");
    const hdlr = findBox(moovBytes, mdia.dataStart, mdia.end, "hdlr");
    const minf = findBox(moovBytes, mdia.dataStart, mdia.end, "minf");
    if (!mdhd || !hdlr || !minf) continue;

    const mdhdVer = moovBytes[mdhd.dataStart];
    const timescale = view.getUint32(mdhd.dataStart + (mdhdVer === 1 ? 20 : 12), false) || 1000;
    const durationTicks =
      mdhdVer === 1 && mdhd.dataStart + 32 <= mdhd.end
        ? view.getUint32(mdhd.dataStart + 24, false) * 0x100000000 + view.getUint32(mdhd.dataStart + 28, false)
        : mdhd.dataStart + 20 <= mdhd.end
        ? view.getUint32(mdhd.dataStart + 16, false)
        : 0;
    const handler = readAscii(moovBytes, hdlr.dataStart + 8, 4);
    if (handler !== "vide" && handler !== "soun") continue;

    const stbl = findBox(moovBytes, minf.dataStart, minf.end, "stbl");
    if (!stbl) continue;

    const stsd = findBox(moovBytes, stbl.dataStart, stbl.end, "stsd");
    if (!stsd || stsd.dataStart + 8 > stsd.end) continue;

    const sampleEntries = iterBoxes(moovBytes, stsd.dataStart + 8, stsd.end);
    if (!sampleEntries.length) continue;
    const se = sampleEntries[0];

    let codec = "";
    let codecLabel = se.type.toUpperCase();
    let description: Uint8Array<ArrayBuffer> | undefined;
    let sampleRate = 48000;
    let channels = 2;

    if (handler === "vide") {
      if (se.dataStart + 78 <= se.end) {
        const entryW = view.getUint16(se.dataStart + 24, false);
        const entryH = view.getUint16(se.dataStart + 26, false);
        if (entryW > 0 && entryH > 0) {
          width = entryW;
          height = entryH;
        }
      }
      const subBoxes = iterBoxes(moovBytes, se.dataStart + 78, se.end);
      if (se.type === "avc1" || se.type === "avc3") {
        const avcC = subBoxes.find((x) => x.type === "avcC");
        if (avcC) {
          description = copyBytes(moovBytes.subarray(avcC.dataStart, avcC.end));
          codec = parseAvcCodecString(description);
        } else {
          codec = "avc1.640028";
        }
        codecLabel = "H.264";
      } else if (se.type === "hvc1" || se.type === "hev1") {
        const hvcC = subBoxes.find((x) => x.type === "hvcC");
        if (hvcC) {
          description = copyBytes(moovBytes.subarray(hvcC.dataStart, hvcC.end));
          codec = parseHevcCodecString(description);
        } else {
          codec = "hvc1.1.6.L123.B0";
        }
        codecLabel = "H.265 / HEVC";
      } else if (se.type === "vp09") {
        const vpcC = subBoxes.find((x) => x.type === "vpcC");
        if (vpcC) {
          description = copyBytes(moovBytes.subarray(vpcC.dataStart, vpcC.end));
          codec = parseVp9CodecStringFromVpcC(description);
        } else {
          codec = "vp09.00.41.08";
        }
        codecLabel = "VP9";
      } else if (se.type === "vp08") {
        codec = "vp8";
        codecLabel = "VP8";
      } else if (se.type === "av01") {
        const av1C = subBoxes.find((x) => x.type === "av1C");
        if (av1C) {
          description = copyBytes(moovBytes.subarray(av1C.dataStart, av1C.end));
          codec = parseAv1CodecString(description);
        } else {
          codec = "av01.0.08M.08";
        }
        codecLabel = "AV1";
      } else {
        codec = se.type;
        codecLabel = se.type.toUpperCase();
      }
    } else {
      // Audio sample entry
      if (se.dataStart + 28 <= se.end) {
        channels = view.getUint16(se.dataStart + 16, false) || 2;
        sampleRate = Math.round(view.getUint32(se.dataStart + 24, false) / 65536) || 48000;
      }
      const soundVersion = se.dataStart + 10 <= se.end ? view.getUint16(se.dataStart + 8, false) : 0;
      const subStart = se.dataStart + (soundVersion === 1 ? 44 : soundVersion === 2 ? 64 : 28);
      const subBoxes = iterBoxes(moovBytes, Math.min(se.end, subStart), se.end);
      if (se.type === "mp4a") {
        const esds = subBoxes.find((x) => x.type === "esds") ||
          iterBoxes(moovBytes, Math.min(se.end, se.dataStart + 28), se.end).find((x) => x.type === "esds");
        if (esds) {
          const info = parseEsds(moovBytes, esds.dataStart, esds.end);
          if (info.asc) description = info.asc;
          if (info.sampleRate) sampleRate = info.sampleRate;
          if (info.channels) channels = info.channels;
          if (info.objectTypeIndication === 0x6b || info.objectTypeIndication === 0x69) {
            codec = "mp3";
            codecLabel = "MP3";
          } else {
            codec = "mp4a.40.2";
            codecLabel = "AAC";
          }
        } else {
          codec = "mp4a.40.2";
          codecLabel = "AAC";
        }
      } else if (se.type === "Opus") {
        const dOps = subBoxes.find((x) => x.type === "dOps") ||
          iterBoxes(moovBytes, Math.min(se.end, se.dataStart + 28), se.end).find((x) => x.type === "dOps");
        codec = "opus";
        codecLabel = "Opus";
        sampleRate = 48000;
        description = dOps ? buildOpusHeadFromDops(moovBytes.subarray(dOps.dataStart, dOps.end)) : undefined;
      } else if (se.type === "fLaC") {
        codec = "flac";
        codecLabel = "FLAC";
      } else if (se.type === "mp3 " || se.type === ".mp3") {
        codec = "mp3";
        codecLabel = "MP3";
      } else {
        codec = se.type;
        codecLabel = se.type.toUpperCase();
      }
    }

    // Parse sample tables (may be empty for fragmented MP4)
    const sttsBox = findBox(moovBytes, stbl.dataStart, stbl.end, "stts");
    const cttsBox = findBox(moovBytes, stbl.dataStart, stbl.end, "ctts");
    const stssBox = findBox(moovBytes, stbl.dataStart, stbl.end, "stss");
    const stscBox = findBox(moovBytes, stbl.dataStart, stbl.end, "stsc");
    const stszBox = findBox(moovBytes, stbl.dataStart, stbl.end, "stsz");
    const stz2Box = findBox(moovBytes, stbl.dataStart, stbl.end, "stz2");
    const stcoBox = findBox(moovBytes, stbl.dataStart, stbl.end, "stco");
    const co64Box = findBox(moovBytes, stbl.dataStart, stbl.end, "co64");

    // Sample sizes
    const sizes: number[] = [];
    if (stszBox && stszBox.dataStart + 12 <= stszBox.end) {
      const uniform = view.getUint32(stszBox.dataStart + 4, false);
      const count = view.getUint32(stszBox.dataStart + 8, false);
      if (uniform > 0) {
        for (let i = 0; i < count; i++) sizes.push(uniform);
      } else {
        for (let i = 0; i < count && stszBox.dataStart + 12 + i * 4 + 4 <= stszBox.end; i++) {
          sizes.push(view.getUint32(stszBox.dataStart + 12 + i * 4, false));
        }
      }
    } else if (stz2Box && stz2Box.dataStart + 12 <= stz2Box.end) {
      const fieldSize = moovBytes[stz2Box.dataStart + 7];
      const count = view.getUint32(stz2Box.dataStart + 8, false);
      let p = stz2Box.dataStart + 12;
      if (fieldSize === 16) {
        for (let i = 0; i < count && p + 2 <= stz2Box.end; i++, p += 2) sizes.push(view.getUint16(p, false));
      } else if (fieldSize === 8) {
        for (let i = 0; i < count && p < stz2Box.end; i++, p++) sizes.push(moovBytes[p]);
      } else if (fieldSize === 4) {
        for (let i = 0; i < count && p < stz2Box.end; i++) {
          const b = moovBytes[p];
          sizes.push(i % 2 === 0 ? b >> 4 : b & 0x0f);
          if (i % 2 === 1) p++;
        }
      }
    }

    const sampleCount = sizes.length;
    const samples: DemuxedSample[] = [];

    if (sampleCount > 0 && stscBox && (stcoBox || co64Box)) {
      // Chunk offsets
      const chunkOffsets: number[] = [];
      if (stcoBox && stcoBox.dataStart + 8 <= stcoBox.end) {
        const cc = view.getUint32(stcoBox.dataStart + 4, false);
        for (let i = 0; i < cc && stcoBox.dataStart + 8 + i * 4 + 4 <= stcoBox.end; i++) {
          chunkOffsets.push(view.getUint32(stcoBox.dataStart + 8 + i * 4, false));
        }
      } else if (co64Box && co64Box.dataStart + 8 <= co64Box.end) {
        const cc = view.getUint32(co64Box.dataStart + 4, false);
        for (let i = 0; i < cc && co64Box.dataStart + 8 + i * 8 + 8 <= co64Box.end; i++) {
          const hi = view.getUint32(co64Box.dataStart + 8 + i * 8, false);
          const lo = view.getUint32(co64Box.dataStart + 8 + i * 8 + 4, false);
          chunkOffsets.push(hi * 0x100000000 + lo);
        }
      }

      // Sample-to-chunk runs
      const stscRuns: Array<{ firstChunk: number; samplesPerChunk: number }> = [];
      if (stscBox.dataStart + 8 <= stscBox.end) {
        const rc = view.getUint32(stscBox.dataStart + 4, false);
        for (let i = 0; i < rc && stscBox.dataStart + 8 + i * 12 + 12 <= stscBox.end; i++) {
          stscRuns.push({
            firstChunk: view.getUint32(stscBox.dataStart + 8 + i * 12, false),
            samplesPerChunk: view.getUint32(stscBox.dataStart + 8 + i * 12 + 4, false),
          });
        }
      }

      // Sync samples (1-indexed)
      const hasStss = Boolean(stssBox && stssBox.dataStart + 8 <= stssBox.end);
      const syncSet = new Set<number>();
      if (hasStss && stssBox) {
        const sc = view.getUint32(stssBox.dataStart + 4, false);
        for (let i = 0; i < sc && stssBox.dataStart + 8 + i * 4 + 4 <= stssBox.end; i++) {
          syncSet.add(view.getUint32(stssBox.dataStart + 8 + i * 4, false));
        }
      }

      // Decode durations (stts)
      const dtsTicks = new Float64Array(sampleCount);
      const durTicks = new Float64Array(sampleCount);
      if (sttsBox && sttsBox.dataStart + 8 <= sttsBox.end) {
        const rc = view.getUint32(sttsBox.dataStart + 4, false);
        let idx = 0;
        let curDts = 0;
        for (let i = 0; i < rc && sttsBox.dataStart + 8 + i * 8 + 8 <= sttsBox.end; i++) {
          const count = view.getUint32(sttsBox.dataStart + 8 + i * 8, false);
          const delta = view.getUint32(sttsBox.dataStart + 8 + i * 8 + 4, false);
          for (let j = 0; j < count && idx < sampleCount; j++, idx++) {
            dtsTicks[idx] = curDts;
            durTicks[idx] = delta;
            curDts += delta;
          }
        }
      }

      // Composition time offsets (ctts v0 unsigned or v1 signed)
      const ctoTicks = new Float64Array(sampleCount);
      if (cttsBox && cttsBox.dataStart + 8 <= cttsBox.end) {
        const ver = moovBytes[cttsBox.dataStart];
        const rc = view.getUint32(cttsBox.dataStart + 4, false);
        let idx = 0;
        for (let i = 0; i < rc && cttsBox.dataStart + 8 + i * 8 + 8 <= cttsBox.end; i++) {
          const count = view.getUint32(cttsBox.dataStart + 8 + i * 8, false);
          const offsetVal =
            ver === 1
              ? view.getInt32(cttsBox.dataStart + 8 + i * 8 + 4, false)
              : view.getUint32(cttsBox.dataStart + 8 + i * 8 + 4, false);
          for (let j = 0; j < count && idx < sampleCount; j++, idx++) {
            ctoTicks[idx] = offsetVal;
          }
        }
      }

      // Expand sample file offsets from stsc + stco/co64
      let sIdx = 0;
      let runIdx = 0;
      for (let c = 0; c < chunkOffsets.length && sIdx < sampleCount; c++) {
        const chunkNum = c + 1;
        while (runIdx + 1 < stscRuns.length && stscRuns[runIdx + 1].firstChunk <= chunkNum) {
          runIdx++;
        }
        const spc = stscRuns[runIdx]?.samplesPerChunk || 1;
        let off = chunkOffsets[c];
        for (let k = 0; k < spc && sIdx < sampleCount; k++, sIdx++) {
          const sz = sizes[sIdx];
          const dts = dtsTicks[sIdx];
          const pts = dts + ctoTicks[sIdx] - editMediaTimeSec;
          const dur = durTicks[sIdx];
          samples.push({
            offset: off,
            size: sz,
            dtsUs: Math.round((dts * 1_000_000) / timescale),
            ptsUs: Math.round((pts * 1_000_000) / timescale),
            durUs: Math.max(1, Math.round((dur * 1_000_000) / timescale)),
            key: handler === "soun" || !hasStss || syncSet.has(sIdx + 1),
          });
          off += sz;
        }
      }
    }

    const trex = trexDefaults.get(trackId);
    tracks.push({
      trackId,
      handler,
      width,
      height,
      rotation,
      timescale,
      durationTicks,
      mediaOffsetTicks: editMediaTimeSec,
      codec,
      codecLabel,
      description,
      sampleRate,
      channels,
      samples,
      defaultSampleDuration: trex?.dur || 0,
      defaultSampleSize: trex?.size || 0,
      defaultSampleFlags: trex?.flags || 0,
    });
  }

  const movieDurationSec = movieTimescale > 0 ? movieDurationTicks / movieTimescale : 0;
  return { movieTimescale, movieDurationSec, tracks, isFragmented };
}

async function parseFragmentedSamples(reader: BlobRangeReader, tracks: ParsedMp4Track[], startOffset = 0) {
  const trackById = new Map<number, ParsedMp4Track>();
  const trackBaseDts = new Map<number, number>();
  for (const t of tracks) {
    trackById.set(t.trackId, t);
    trackBaseDts.set(t.trackId, 0);
  }

  let off = startOffset;
  const total = reader.size;
  while (off + 8 <= total) {
    const hdr = await reader.read(off, 16);
    if (hdr.byteLength < 8) break;
    const hv = new DataView(hdr.buffer, hdr.byteOffset, hdr.byteLength);
    let size = hv.getUint32(0, false);
    const type = readAscii(hdr, 4, 4);
    if (size === 1) {
      if (hdr.byteLength < 16) break;
      size = hv.getUint32(8, false) * 0x100000000 + hv.getUint32(12, false);
    } else if (size === 0) {
      size = total - off;
    }
    if (size < 8 || off + size > total + 16) break;

    if (type === "moof" && size <= 32 * 1024 * 1024) {
      const moofStart = off;
      const moofBytes = await reader.readCopy(moofStart, size);
      const mv = new DataView(moofBytes.buffer, moofBytes.byteOffset, moofBytes.byteLength);
      const moofChildren = iterBoxes(moofBytes, 8, moofBytes.byteLength);
      for (const traf of moofChildren) {
        if (traf.type !== "traf") continue;
        const trafChildren = iterBoxes(moofBytes, traf.dataStart, traf.end);
        const tfhd = trafChildren.find((x) => x.type === "tfhd");
        if (!tfhd || tfhd.dataStart + 8 > tfhd.end) continue;

        const tfhdFlags =
          (moofBytes[tfhd.dataStart + 1] << 16) | (moofBytes[tfhd.dataStart + 2] << 8) | moofBytes[tfhd.dataStart + 3];
        const trackId = mv.getUint32(tfhd.dataStart + 4, false);
        const track = trackById.get(trackId);
        if (!track) continue;

        let tp = tfhd.dataStart + 8;
        let baseDataOffset = moofStart;
        if (tfhdFlags & 0x000001 && tp + 8 <= tfhd.end) {
          baseDataOffset = mv.getUint32(tp, false) * 0x100000000 + mv.getUint32(tp + 4, false);
          tp += 8;
        }
        if (tfhdFlags & 0x000002) tp += 4; // sample_description_index
        let defDur = track.defaultSampleDuration;
        let defSize = track.defaultSampleSize;
        let defFlags = track.defaultSampleFlags;
        if (tfhdFlags & 0x000008 && tp + 4 <= tfhd.end) { defDur = mv.getUint32(tp, false); tp += 4; }
        if (tfhdFlags & 0x000010 && tp + 4 <= tfhd.end) { defSize = mv.getUint32(tp, false); tp += 4; }
        if (tfhdFlags & 0x000020 && tp + 4 <= tfhd.end) { defFlags = mv.getUint32(tp, false); tp += 4; }

        const tfdt = trafChildren.find((x) => x.type === "tfdt");
        let curDts = trackBaseDts.get(trackId) || 0;
        if (tfdt && tfdt.dataStart + 8 <= tfdt.end) {
          const tfdtVer = moofBytes[tfdt.dataStart];
          if (tfdtVer === 1 && tfdt.dataStart + 12 <= tfdt.end) {
            curDts = mv.getUint32(tfdt.dataStart + 4, false) * 0x100000000 + mv.getUint32(tfdt.dataStart + 8, false);
          } else {
            curDts = mv.getUint32(tfdt.dataStart + 4, false);
          }
        }

        let runningOffset = baseDataOffset;
        for (const trun of trafChildren) {
          if (trun.type !== "trun" || trun.dataStart + 8 > trun.end) continue;
          const trunVer = moofBytes[trun.dataStart];
          const trunFlags =
            (moofBytes[trun.dataStart + 1] << 16) | (moofBytes[trun.dataStart + 2] << 8) | moofBytes[trun.dataStart + 3];
          const count = mv.getUint32(trun.dataStart + 4, false);
          let p = trun.dataStart + 8;
          let sampleDataOff = runningOffset;
          if (trunFlags & 0x000001 && p + 4 <= trun.end) {
            sampleDataOff = baseDataOffset + mv.getInt32(p, false);
            p += 4;
          }
          let firstSampleFlags = defFlags;
          const hasFirstFlags = Boolean(trunFlags & 0x000004);
          if (hasFirstFlags && p + 4 <= trun.end) {
            firstSampleFlags = mv.getUint32(p, false);
            p += 4;
          }
          for (let i = 0; i < count; i++) {
            let sDur = defDur;
            let sSize = defSize;
            let sFlags = i === 0 && hasFirstFlags ? firstSampleFlags : defFlags;
            let sCto = 0;
            if (trunFlags & 0x000100 && p + 4 <= trun.end) { sDur = mv.getUint32(p, false); p += 4; }
            if (trunFlags & 0x000200 && p + 4 <= trun.end) { sSize = mv.getUint32(p, false); p += 4; }
            if (trunFlags & 0x000400 && p + 4 <= trun.end) { sFlags = mv.getUint32(p, false); p += 4; }
            if (trunFlags & 0x000800 && p + 4 <= trun.end) {
              sCto = trunVer === 1 ? mv.getInt32(p, false) : mv.getUint32(p, false);
              p += 4;
            }
            const isNonSync = Boolean((sFlags >> 16) & 1);
            const ptsTicks = curDts + sCto - track.mediaOffsetTicks;
            track.samples.push({
              offset: sampleDataOff,
              size: sSize,
              dtsUs: Math.round((curDts * 1_000_000) / track.timescale),
              ptsUs: Math.round((ptsTicks * 1_000_000) / track.timescale),
              durUs: Math.max(1, Math.round((sDur * 1_000_000) / track.timescale)),
              key: track.handler === "soun" || !isNonSync,
            });
            sampleDataOff += sSize;
            curDts += sDur;
          }
          runningOffset = sampleDataOff;
        }
        trackBaseDts.set(trackId, curDts);
      }
    }

    off += size;
  }
}

async function readMp4TopLevel(blob: Blob): Promise<{
  moov: Uint8Array<ArrayBuffer>;
  firstMoofOffset: number;
} | null> {
  const total = blob.size;
  let off = 0;
  let moov: Uint8Array<ArrayBuffer> | null = null;
  let firstMoofOffset = -1;

  while (off + 8 <= total) {
    const hdrBuf = await blob.slice(off, Math.min(total, off + 16)).arrayBuffer();
    const hdr = new Uint8Array(hdrBuf);
    if (hdr.byteLength < 8) break;
    const hv = new DataView(hdrBuf);
    let size = hv.getUint32(0, false);
    const type = readAscii(hdr, 4, 4);
    if (size === 1) {
      if (hdr.byteLength < 16) break;
      size = hv.getUint32(8, false) * 0x100000000 + hv.getUint32(12, false);
    } else if (size === 0) {
      size = total - off;
    }
    if (size < 8 || off + size > total + 16) break;

    if (type === "moov") {
      if (size > 256 * 1024 * 1024) return null; // guard extreme corrupt box
      moov = new Uint8Array(await blob.slice(off, Math.min(total, off + size)).arrayBuffer());
      if (firstMoofOffset !== -1) break;
    } else if (type === "moof" && firstMoofOffset === -1) {
      firstMoofOffset = off;
      if (moov) break;
    }
    off += size;
  }
  return moov ? { moov, firstMoofOffset } : null;
}

function finalizeMp4Media(parsed: ReturnType<typeof parseMp4Moov>): DemuxedMedia {
  const vTrack = parsed.tracks.find((t) => t.handler === "vide") || null;
  const aTrack = parsed.tracks.find((t) => t.handler === "soun") || null;

  let video: DemuxedVideoTrack | null = null;
  if (vTrack && vTrack.samples.length > 0) {
    // Normalize PTS so track starts cleanly near 0 if edit list didn't already zero it
    const minPts = Math.min(...vTrack.samples.slice(0, Math.min(64, vTrack.samples.length)).map((s) => s.ptsUs));
    const maxPts = vTrack.samples.reduce((m, s) => Math.max(m, s.ptsUs + s.durUs), 0);
    const durFromSamples = Math.max(0, (maxPts - Math.min(0, minPts)) / 1_000_000);
    const durFromHeader = vTrack.timescale > 0 ? vTrack.durationTicks / vTrack.timescale : 0;
    const durationSec = Math.max(durFromSamples, durFromHeader, parsed.movieDurationSec, 0.1);
    const ptsList = vTrack.samples.map((s) => s.ptsUs);
    const timing = analyzeFrameTiming(ptsList, durationSec);

    video = {
      trackId: vTrack.trackId,
      codec: vTrack.codec,
      codecLabel: vTrack.codecLabel,
      width: vTrack.width,
      height: vTrack.height,
      rotation: vTrack.rotation,
      description: vTrack.description,
      timescale: vTrack.timescale,
      fps: timing.fps,
      isVfr: timing.isVfr,
      durationSec,
      frameCount: vTrack.samples.length,
      samples: vTrack.samples,
    };
  }

  let audio: DemuxedAudioTrack | null = null;
  if (aTrack && aTrack.samples.length > 0) {
    audio = {
      trackId: aTrack.trackId,
      codec: aTrack.codec,
      codecLabel: aTrack.codecLabel,
      sampleRate: aTrack.sampleRate,
      numberOfChannels: aTrack.channels,
      description: aTrack.description,
      codecDelayNs: 0,
      samples: aTrack.samples,
    };
  }

  const durationSec = Math.max(video?.durationSec || 0, parsed.movieDurationSec, 0.1);
  return { container: "mp4", durationSec, video, audio };
}

// ---------- EBML / WebM / Matroska Demuxer ----------

function readEbmlId(bytes: Uint8Array, offset: number, end: number): { id: number; width: number } | null {
  if (offset >= end) return null;
  const first = bytes[offset];
  if (first === 0) return null;
  let width = 1;
  let mask = 0x80;
  while (width <= 4 && (first & mask) === 0) {
    width++;
    mask >>= 1;
  }
  if (width > 4 || offset + width > end) return null;
  let id = 0;
  for (let i = 0; i < width; i++) id = id * 256 + bytes[offset + i];
  return { id, width };
}

function readEbmlSize(bytes: Uint8Array, offset: number, end: number): { value: number; width: number; isUnknown: boolean } | null {
  if (offset >= end) return null;
  const first = bytes[offset];
  if (first === 0) return null;
  let width = 1;
  let mask = 0x80;
  while (width <= 8 && (first & mask) === 0) {
    width++;
    mask >>= 1;
  }
  if (width > 8 || offset + width > end) return null;
  let value = first & ~mask;
  let allOnes = value === mask - 1;
  for (let i = 1; i < width; i++) {
    const b = bytes[offset + i];
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }
  return { value, width, isUnknown: allOnes };
}

function readEbmlUint(bytes: Uint8Array, offset: number, len: number): number {
  let val = 0;
  for (let i = 0; i < len && offset + i < bytes.byteLength; i++) {
    val = val * 256 + bytes[offset + i];
  }
  return val;
}

function readEbmlFloat(bytes: Uint8Array, offset: number, len: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (len === 4 && offset + 4 <= bytes.byteLength) return view.getFloat32(offset, false);
  if (len === 8 && offset + 8 <= bytes.byteLength) return view.getFloat64(offset, false);
  return 0;
}

function readBlockVint(bytes: Uint8Array, offset: number, end: number): { value: number; width: number } | null {
  return readEbmlSize(bytes, offset, end);
}

interface MkvTrackRaw {
  trackNumber: number;
  trackType: number; // 1 = video, 2 = audio
  codecId: string;
  codecPrivate?: Uint8Array<ArrayBuffer>;
  defaultDurationNs: number;
  codecDelayNs: number;
  pixelWidth: number;
  pixelHeight: number;
  samplingFrequency: number;
  channels: number;
}

function parseMkvBlockFrames(
  bytes: Uint8Array,
  blockFileOffset: number,
  blockPayloadStart: number,
  blockEnd: number
): { trackNum: number; relTime: number; flags: number; frames: Array<{ offset: number; size: number }> } | null {
  const hdrEnd = Math.min(blockEnd, bytes.byteLength);
  const trackVint = readBlockVint(bytes, blockPayloadStart, hdrEnd);
  if (!trackVint) return null;
  const headerPos = blockPayloadStart + trackVint.width;
  if (headerPos + 3 > hdrEnd) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const relTime = view.getInt16(headerPos, false);
  const flags = bytes[headerPos + 2];
  const lacing = (flags >> 1) & 0x03;
  let dataPos = headerPos + 3;

  const frames: Array<{ offset: number; size: number }> = [];
  if (lacing === 0) {
    // No lacing
    const sz = blockEnd - dataPos;
    if (sz > 0) frames.push({ offset: blockFileOffset + (dataPos - blockPayloadStart), size: sz });
  } else {
    if (dataPos >= hdrEnd) return null;
    const frameCount = bytes[dataPos++] + 1;
    const sizes: number[] = [];
    if (lacing === 1) {
      // Xiph lacing
      let sum = 0;
      for (let i = 0; i < frameCount - 1; i++) {
        let sz = 0;
        while (dataPos < hdrEnd) {
          const b = bytes[dataPos++];
          sz += b;
          if (b < 255) break;
        }
        sizes.push(sz);
        sum += sz;
      }
      sizes.push(Math.max(0, blockEnd - dataPos - sum));
    } else if (lacing === 2) {
      // Fixed-size lacing
      const totalData = blockEnd - dataPos;
      const each = Math.floor(totalData / frameCount);
      for (let i = 0; i < frameCount; i++) sizes.push(each);
    } else {
      // EBML lacing
      let sum = 0;
      const first = readEbmlSize(bytes, dataPos, hdrEnd);
      if (!first) return null;
      dataPos += first.width;
      let prev = first.value;
      sizes.push(prev);
      sum += prev;
      for (let i = 1; i < frameCount - 1; i++) {
        const deltaV = readEbmlSize(bytes, dataPos, hdrEnd);
        if (!deltaV) return null;
        dataPos += deltaV.width;
        const bias = Math.pow(2, 7 * deltaV.width - 1) - 1;
        prev = prev + (deltaV.value - bias);
        sizes.push(Math.max(0, prev));
        sum += Math.max(0, prev);
      }
      sizes.push(Math.max(0, blockEnd - dataPos - sum));
    }

    let fPos = dataPos;
    for (const sz of sizes) {
      if (sz > 0 && fPos + sz <= blockEnd) {
        frames.push({ offset: blockFileOffset + (fPos - blockPayloadStart), size: sz });
      }
      fPos += sz;
    }
  }

  return { trackNum: trackVint.value, relTime, flags, frames };
}

function mapMkvVideoCodec(track: MkvTrackRaw): { codec: string; label: string; description?: Uint8Array<ArrayBuffer> } {
  const id = track.codecId;
  if (id === "V_VP9") {
    return {
      codec: parseVp9CodecStringFromMkv(track.codecPrivate),
      label: "VP9",
      description: undefined, // WebCodecs VP9 decoder expects raw VP9 frames without Matroska feature bytes
    };
  }
  if (id === "V_VP8") return { codec: "vp8", label: "VP8" };
  if (id === "V_AV1") {
    return {
      codec: track.codecPrivate ? parseAv1CodecString(track.codecPrivate) : "av01.0.08M.08",
      label: "AV1",
      description: track.codecPrivate,
    };
  }
  if (id === "V_MPEG4/ISO/AVC") {
    return {
      codec: track.codecPrivate ? parseAvcCodecString(track.codecPrivate) : "avc1.640028",
      label: "H.264",
      description: track.codecPrivate,
    };
  }
  if (id === "V_MPEGH/ISO/HEVC") {
    return {
      codec: track.codecPrivate ? parseHevcCodecString(track.codecPrivate) : "hvc1.1.6.L123.B0",
      label: "H.265 / HEVC",
      description: track.codecPrivate,
    };
  }
  return { codec: id.toLowerCase(), label: id };
}

function mapMkvAudioCodec(track: MkvTrackRaw): { codec: string; label: string; description?: Uint8Array<ArrayBuffer> } {
  const id = track.codecId;
  if (id === "A_OPUS") {
    return { codec: "opus", label: "Opus", description: track.codecPrivate };
  }
  if (id === "A_AAC" || id.startsWith("A_AAC/")) {
    return { codec: "mp4a.40.2", label: "AAC", description: track.codecPrivate };
  }
  if (id === "A_VORBIS") {
    return { codec: "vorbis", label: "Vorbis", description: track.codecPrivate };
  }
  if (id === "A_FLAC") {
    return { codec: "flac", label: "FLAC", description: track.codecPrivate };
  }
  if (id === "A_MPEG/L3") {
    return { codec: "mp3", label: "MP3" };
  }
  return { codec: id.toLowerCase(), label: id };
}

async function parseMkvHeader(blob: Blob): Promise<{
  segDataStart: number;
  segEnd: number;
  timecodeScaleNs: number;
  headerDurationMs: number;
  tracks: MkvTrackRaw[];
  firstClusterOffset: number;
} | null> {
  const headLen = Math.min(blob.size, 256 * 1024);
  const head = new Uint8Array(await blob.slice(0, headLen).arrayBuffer());
  if (head.byteLength < 12) return null;

  // Verify EBML magic 1A 45 DF A3
  if (head[0] !== 0x1a || head[1] !== 0x45 || head[2] !== 0xdf || head[3] !== 0xa3) return null;

  const ebmlSz = readEbmlSize(head, 4, head.byteLength);
  if (!ebmlSz) return null;
  let pos = 4 + ebmlSz.width + ebmlSz.value;

  const segId = readEbmlId(head, pos, head.byteLength);
  if (!segId || segId.id !== 0x18538067) return null;
  pos += segId.width;
  const segSz = readEbmlSize(head, pos, head.byteLength);
  if (!segSz) return null;
  pos += segSz.width;
  const segDataStart = pos;
  const segEnd = segSz.isUnknown ? blob.size : Math.min(blob.size, segDataStart + segSz.value);

  let timecodeScaleNs = 1_000_000;
  let headerDurationRaw = 0;
  const tracks: MkvTrackRaw[] = [];
  let firstClusterOffset = -1;

  // Walk Segment children until first Cluster
  while (pos < segEnd) {
    let buf: Uint8Array;
    let relPos: number;
    if (pos + 16 <= head.byteLength) {
      buf = head;
      relPos = pos;
    } else {
      const slice = new Uint8Array(await blob.slice(pos, Math.min(segEnd, pos + 16)).arrayBuffer());
      buf = slice;
      relPos = 0;
    }
    const elId = readEbmlId(buf, relPos, buf.byteLength);
    if (!elId) break;
    const elSz = readEbmlSize(buf, relPos + elId.width, buf.byteLength);
    if (!elSz) break;
    const hdrW = elId.width + elSz.width;
    const payloadStart = pos + hdrW;

    if (elId.id === 0x1f43b675) {
      firstClusterOffset = pos;
      break;
    }

    const payloadLen = elSz.isUnknown ? segEnd - payloadStart : Math.min(elSz.value, segEnd - payloadStart);

    if (elId.id === 0x1549a966 || elId.id === 0x1654ae6b) {
      const payload =
        payloadStart + payloadLen <= head.byteLength
          ? head.subarray(payloadStart, payloadStart + payloadLen)
          : new Uint8Array(await blob.slice(payloadStart, payloadStart + payloadLen).arrayBuffer());

      if (elId.id === 0x1549a966) {
        // Info
        let p = 0;
        while (p < payload.byteLength) {
          const cid = readEbmlId(payload, p, payload.byteLength);
          if (!cid) break;
          const csz = readEbmlSize(payload, p + cid.width, payload.byteLength);
          if (!csz) break;
          const vp = p + cid.width + csz.width;
          const ve = Math.min(payload.byteLength, vp + csz.value);
          if (cid.id === 0x2ad7b1) timecodeScaleNs = readEbmlUint(payload, vp, ve - vp) || 1_000_000;
          else if (cid.id === 0x4489) headerDurationRaw = readEbmlFloat(payload, vp, ve - vp);
          p = ve;
        }
      } else {
        // Tracks
        let p = 0;
        while (p < payload.byteLength) {
          const cid = readEbmlId(payload, p, payload.byteLength);
          if (!cid) break;
          const csz = readEbmlSize(payload, p + cid.width, payload.byteLength);
          if (!csz) break;
          const vp = p + cid.width + csz.width;
          const ve = Math.min(payload.byteLength, vp + csz.value);
          if (cid.id === 0xae) {
            const raw: MkvTrackRaw = {
              trackNumber: 0,
              trackType: 0,
              codecId: "",
              defaultDurationNs: 0,
              codecDelayNs: 0,
              pixelWidth: 0,
              pixelHeight: 0,
              samplingFrequency: 48000,
              channels: 2,
            };
            let tp = vp;
            while (tp < ve) {
              const tid = readEbmlId(payload, tp, ve);
              if (!tid) break;
              const tsz = readEbmlSize(payload, tp + tid.width, ve);
              if (!tsz) break;
              const tvp = tp + tid.width + tsz.width;
              const tve = Math.min(ve, tvp + tsz.value);
              switch (tid.id) {
                case 0xd7: raw.trackNumber = readEbmlUint(payload, tvp, tve - tvp); break;
                case 0x83: raw.trackType = readEbmlUint(payload, tvp, tve - tvp); break;
                case 0x86: raw.codecId = readAscii(payload, tvp, tve - tvp); break;
                case 0x63a2: raw.codecPrivate = copyBytes(payload.subarray(tvp, tve)); break;
                case 0x23e383: raw.defaultDurationNs = readEbmlUint(payload, tvp, tve - tvp); break;
                case 0x56aa: raw.codecDelayNs = readEbmlUint(payload, tvp, tve - tvp); break;
                case 0xe0: {
                  let sp = tvp;
                  while (sp < tve) {
                    const sid = readEbmlId(payload, sp, tve);
                    if (!sid) break;
                    const ssz = readEbmlSize(payload, sp + sid.width, tve);
                    if (!ssz) break;
                    const svp = sp + sid.width + ssz.width;
                    const sve = Math.min(tve, svp + ssz.value);
                    if (sid.id === 0xb0) raw.pixelWidth = readEbmlUint(payload, svp, sve - svp);
                    else if (sid.id === 0xba) raw.pixelHeight = readEbmlUint(payload, svp, sve - svp);
                    sp = sve;
                  }
                  break;
                }
                case 0xe1: {
                  let sp = tvp;
                  while (sp < tve) {
                    const sid = readEbmlId(payload, sp, tve);
                    if (!sid) break;
                    const ssz = readEbmlSize(payload, sp + sid.width, tve);
                    if (!ssz) break;
                    const svp = sp + sid.width + ssz.width;
                    const sve = Math.min(tve, svp + ssz.value);
                    if (sid.id === 0xb5) raw.samplingFrequency = readEbmlFloat(payload, svp, sve - svp) || 48000;
                    else if (sid.id === 0x9f) raw.channels = readEbmlUint(payload, svp, sve - svp) || 2;
                    sp = sve;
                  }
                  break;
                }
              }
              tp = tve;
            }
            if (raw.trackNumber > 0) tracks.push(raw);
          }
          p = ve;
        }
      }
    }

    if (elSz.isUnknown) break;
    pos = payloadStart + payloadLen;
  }

  const headerDurationMs = (headerDurationRaw * timecodeScaleNs) / 1_000_000;
  return { segDataStart, segEnd, timecodeScaleNs, headerDurationMs, tracks, firstClusterOffset };
}

async function scanMkvClusters(
  blob: Blob,
  hdr: NonNullable<Awaited<ReturnType<typeof parseMkvHeader>>>,
  videoTrackNum: number,
  audioTrackNum: number,
  maxBytesToScan = Number.POSITIVE_INFINITY
): Promise<{ videoSamples: DemuxedSample[]; audioSamples: DemuxedSample[]; maxTsUs: number }> {
  const reader = new BlobRangeReader(blob, 8 * 1024 * 1024);
  const videoSamples: DemuxedSample[] = [];
  const audioSamples: DemuxedSample[] = [];
  let maxTsUs = 0;

  if (hdr.firstClusterOffset < 0) return { videoSamples, audioSamples, maxTsUs };

  const scaleToUs = hdr.timecodeScaleNs / 1000;
  let pos = hdr.firstClusterOffset;
  const scanLimit = Math.min(hdr.segEnd, hdr.firstClusterOffset + maxBytesToScan);

  while (pos + 4 < scanLimit) {
    const peek = await reader.read(pos, 16);
    const elId = readEbmlId(peek, 0, peek.byteLength);
    if (!elId) break;
    const elSz = readEbmlSize(peek, elId.width, peek.byteLength);
    if (!elSz) break;
    const payloadStart = pos + elId.width + elSz.width;

    if (elId.id !== 0x1f43b675) {
      if (elSz.isUnknown) break;
      pos = payloadStart + elSz.value;
      continue;
    }

    // Parse cluster children
    const clusterEnd = elSz.isUnknown ? hdr.segEnd : Math.min(hdr.segEnd, payloadStart + elSz.value);
    let clusterTime = 0;
    let cPos = payloadStart;

    while (cPos + 3 < clusterEnd && cPos < scanLimit) {
      const ch = await reader.read(cPos, 16);
      const cid = readEbmlId(ch, 0, ch.byteLength);
      if (!cid) break;
      // Stop if we hit the next Cluster inside an unknown-size Cluster
      if (cid.id === 0x1f43b675 || cid.id === 0x1c53bb6b || cid.id === 0x1254c367) {
        break;
      }
      const csz = readEbmlSize(ch, cid.width, ch.byteLength);
      if (!csz) break;
      const cvp = cPos + cid.width + csz.width;
      const cLen = csz.isUnknown ? clusterEnd - cvp : Math.min(csz.value, clusterEnd - cvp);

      if (cid.id === 0xe7) {
        const tsBytes = await reader.read(cvp, cLen);
        clusterTime = readEbmlUint(tsBytes, 0, cLen);
      } else if (cid.id === 0xa3) {
        // SimpleBlock
        const blkHdrLen = Math.min(cLen, 256);
        const blkBytes = await reader.read(cvp, blkHdrLen);
        const parsed = parseMkvBlockFrames(blkBytes, cvp, 0, cLen);
        if (parsed && (parsed.trackNum === videoTrackNum || parsed.trackNum === audioTrackNum)) {
          const isVideo = parsed.trackNum === videoTrackNum;
          const isKey = !isVideo || Boolean(parsed.flags & 0x80);
          const baseTsUs = Math.max(0, Math.round((clusterTime + parsed.relTime) * scaleToUs));
          if (baseTsUs > maxTsUs) maxTsUs = baseTsUs;
          for (const fr of parsed.frames) {
            const sample: DemuxedSample = {
              offset: fr.offset,
              size: fr.size,
              ptsUs: baseTsUs,
              dtsUs: baseTsUs,
              durUs: 0,
              key: isKey,
            };
            if (isVideo) videoSamples.push(sample);
            else audioSamples.push(sample);
          }
        }
      } else if (cid.id === 0xa0) {
        // BlockGroup (contains Block + optional BlockDuration + optional ReferenceBlock)
        const bgEnd = cvp + cLen;
        let bgPos = cvp;
        let hasRef = false;
        let blockDurTicks = 0;
        let blockInfo: { offset: number; length: number } | null = null;
        while (bgPos + 2 < bgEnd) {
          const bh = await reader.read(bgPos, 16);
          const bid = readEbmlId(bh, 0, bh.byteLength);
          if (!bid) break;
          const bsz = readEbmlSize(bh, bid.width, bh.byteLength);
          if (!bsz) break;
          const bvp = bgPos + bid.width + bsz.width;
          const bLen = Math.min(bsz.value, bgEnd - bvp);
          if (bid.id === 0xa1) blockInfo = { offset: bvp, length: bLen };
          else if (bid.id === 0xfb) hasRef = true;
          else if (bid.id === 0x9b) {
            const db = await reader.read(bvp, bLen);
            blockDurTicks = readEbmlUint(db, 0, bLen);
          }
          bgPos = bvp + bLen;
        }
        if (blockInfo) {
          const blkBytes = await reader.read(blockInfo.offset, Math.min(blockInfo.length, 256));
          const parsed = parseMkvBlockFrames(blkBytes, blockInfo.offset, 0, blockInfo.length);
          if (parsed && (parsed.trackNum === videoTrackNum || parsed.trackNum === audioTrackNum)) {
            const isVideo = parsed.trackNum === videoTrackNum;
            const baseTsUs = Math.max(0, Math.round((clusterTime + parsed.relTime) * scaleToUs));
            const durUs = blockDurTicks > 0 ? Math.round(blockDurTicks * scaleToUs) : 0;
            if (baseTsUs + durUs > maxTsUs) maxTsUs = baseTsUs + durUs;
            for (const fr of parsed.frames) {
              const sample: DemuxedSample = {
                offset: fr.offset,
                size: fr.size,
                ptsUs: baseTsUs,
                dtsUs: baseTsUs,
                durUs,
                key: !isVideo || !hasRef,
              };
              if (isVideo) videoSamples.push(sample);
              else audioSamples.push(sample);
            }
          }
        }
      }

      cPos = cvp + cLen;
    }

    if (elSz.isUnknown) {
      pos = cPos;
    } else {
      pos = clusterEnd;
    }
  }

  return { videoSamples, audioSamples, maxTsUs };
}

function finalizeSampleDurations(samples: DemuxedSample[], defaultDurUs: number) {
  if (!samples.length) return;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].durUs <= 0) {
      if (i + 1 < samples.length) {
        const d = samples[i + 1].ptsUs - samples[i].ptsUs;
        samples[i].durUs = d > 0 ? d : defaultDurUs || 16667;
      } else {
        samples[i].durUs = defaultDurUs || (i > 0 ? samples[i - 1].durUs : 16667);
      }
    }
  }
}

async function detectContainer(blob: Blob): Promise<"mp4" | "webm" | "other"> {
  const head = new Uint8Array(await blob.slice(0, Math.min(blob.size, 32)).arrayBuffer());
  if (head.byteLength >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return "webm";
  }
  if (head.byteLength >= 8) {
    const tag = readAscii(head, 4, 4);
    if (tag === "ftyp" || tag === "moov" || tag === "mdat" || tag === "wide" || tag === "free") {
      return "mp4";
    }
  }
  return "other";
}

export async function probeVideoContainer(file: File): Promise<ProbedContainerInfo | null> {
  try {
    const kind = await detectContainer(file);
    if (kind === "mp4") {
      const top = await readMp4TopLevel(file);
      if (!top) return null;
      const parsed = parseMp4Moov(top.moov);
      if (parsed.isFragmented && parsed.tracks.every((t) => t.samples.length === 0) && top.firstMoofOffset >= 0) {
        // Quick scan of just first few MB for FPS/frame check on fragmented MP4
        const reader = new BlobRangeReader(file, 4 * 1024 * 1024);
        await parseFragmentedSamples(reader, parsed.tracks, top.firstMoofOffset);
      }
      const media = finalizeMp4Media(parsed);
      if (!media.video) return null;
      return {
        container: "mp4",
        durationSec: media.durationSec,
        width: media.video.width,
        height: media.video.height,
        rotation: media.video.rotation,
        fps: media.video.fps,
        isVfr: media.video.isVfr,
        frameCount: media.video.frameCount,
        videoCodec: media.video.codec,
        videoCodecLabel: media.video.codecLabel,
        hasAudio: Boolean(media.audio),
        audioCodec: media.audio?.codec,
        audioCodecLabel: media.audio?.codecLabel,
        audioSampleRate: media.audio?.sampleRate,
        audioChannels: media.audio?.numberOfChannels,
      };
    }

    if (kind === "webm") {
      const hdr = await parseMkvHeader(file);
      if (!hdr) return null;
      const vTrack = hdr.tracks.find((t) => t.trackType === 1);
      const aTrack = hdr.tracks.find((t) => t.trackType === 2);
      if (!vTrack) return null;

      const vMap = mapMkvVideoCodec(vTrack);
      const aMap = aTrack ? mapMkvAudioCodec(aTrack) : null;
      const defaultDurUs = vTrack.defaultDurationNs > 0 ? Math.round(vTrack.defaultDurationNs / 1000) : 0;

      // Scan up to 4MB (or entire file if <= 12MB) to measure true FPS & duration
      const scanCap = file.size <= 12 * 1024 * 1024 ? Number.POSITIVE_INFINITY : 4 * 1024 * 1024;
      const scanned = await scanMkvClusters(file, hdr, vTrack.trackNumber, aTrack?.trackNumber || -1, scanCap);
      const durationSec = Math.max(
        hdr.headerDurationMs / 1000,
        scanned.maxTsUs / 1_000_000,
        0.1
      );
      const timing = analyzeFrameTiming(
        scanned.videoSamples.map((s) => s.ptsUs),
        durationSec,
        defaultDurUs
      );

      return {
        container: "webm",
        durationSec,
        width: vTrack.pixelWidth,
        height: vTrack.pixelHeight,
        rotation: 0,
        fps: timing.fps,
        isVfr: timing.isVfr,
        frameCount: scanCap === Number.POSITIVE_INFINITY ? scanned.videoSamples.length : Math.round(durationSec * timing.fps),
        videoCodec: vMap.codec,
        videoCodecLabel: vMap.label,
        hasAudio: Boolean(aTrack),
        audioCodec: aMap?.codec,
        audioCodecLabel: aMap?.label,
        audioSampleRate: aTrack ? Math.round(aTrack.samplingFrequency) : undefined,
        audioChannels: aTrack?.channels,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function demuxVideoFile(file: File): Promise<DemuxedMedia | null> {
  const kind = await detectContainer(file);
  if (kind === "mp4") {
    const top = await readMp4TopLevel(file);
    if (!top) return null;
    const parsed = parseMp4Moov(top.moov);
    if (parsed.isFragmented && parsed.tracks.every((t) => t.samples.length === 0) && top.firstMoofOffset >= 0) {
      const reader = new BlobRangeReader(file, 8 * 1024 * 1024);
      await parseFragmentedSamples(reader, parsed.tracks, top.firstMoofOffset);
    }
    const media = finalizeMp4Media(parsed);
    return media.video ? media : null;
  }

  if (kind === "webm") {
    const hdr = await parseMkvHeader(file);
    if (!hdr) return null;
    const vTrack = hdr.tracks.find((t) => t.trackType === 1);
    const aTrack = hdr.tracks.find((t) => t.trackType === 2);
    if (!vTrack) return null;

    const scanned = await scanMkvClusters(file, hdr, vTrack.trackNumber, aTrack?.trackNumber || -1);
    if (scanned.videoSamples.length === 0) return null;

    const defaultDurUs = vTrack.defaultDurationNs > 0 ? Math.round(vTrack.defaultDurationNs / 1000) : 0;
    finalizeSampleDurations(scanned.videoSamples, defaultDurUs || 16667);
    finalizeSampleDurations(scanned.audioSamples, 20000);

    // Sort video samples by presentation timestamp while preserving stable order for duplicates
    const maxEndUs = scanned.videoSamples.reduce((m, s) => Math.max(m, s.ptsUs + s.durUs), 0);
    const durationSec = Math.max(hdr.headerDurationMs / 1000, maxEndUs / 1_000_000, 0.1);
    const timing = analyzeFrameTiming(
      scanned.videoSamples.map((s) => s.ptsUs),
      durationSec,
      defaultDurUs
    );
    const vMap = mapMkvVideoCodec(vTrack);
    const aMap = aTrack ? mapMkvAudioCodec(aTrack) : null;

    return {
      container: "webm",
      durationSec,
      video: {
        trackId: vTrack.trackNumber,
        codec: vMap.codec,
        codecLabel: vMap.label,
        width: vTrack.pixelWidth,
        height: vTrack.pixelHeight,
        rotation: 0,
        description: vMap.description,
        timescale: Math.round(1_000_000_000 / Math.max(1, hdr.timecodeScaleNs)),
        fps: timing.fps,
        isVfr: timing.isVfr,
        durationSec,
        frameCount: scanned.videoSamples.length,
        samples: scanned.videoSamples,
      },
      audio:
        aTrack && aMap && scanned.audioSamples.length > 0
          ? {
              trackId: aTrack.trackNumber,
              codec: aMap.codec,
              codecLabel: aMap.label,
              sampleRate: Math.round(aTrack.samplingFrequency) || 48000,
              numberOfChannels: aTrack.channels || 2,
              description: aMap.description,
              codecDelayNs: aTrack.codecDelayNs,
              samples: scanned.audioSamples,
            }
          : null,
    };
  }

  return null;
}
