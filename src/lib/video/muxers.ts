// Pure-JS EBML WebM Duration Patcher, FastStart ISO-BMFF MP4 Muxer, and WebM Muxer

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

export function encodeEbmlVint(value: number, fixedWidth = 0): Uint8Array {
  let width = fixedWidth;
  if (!width) {
    width = 1;
    while (width < 8 && value >= Math.pow(2, 7 * width) - 1) width++;
  }
  const out = new Uint8Array(width);
  let v = BigInt(value);
  for (let i = width - 1; i >= 0; i--) {
    out[i] = Number(v & BigInt(0xff));
    v >>= BigInt(8);
  }
  out[0] |= 1 << (8 - width);
  return out;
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

    const durationTag = new Uint8Array(11);
    durationTag[0] = 0x44;
    durationTag[1] = 0x89;
    durationTag[2] = 0x88;
    new DataView(durationTag.buffer).setFloat64(3, scaledDuration, false);

    const outView = new Uint8Array(buffer).slice();
    let newInfoVintBytes: Uint8Array | null = null;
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
        [
          copyToBlobPart(outView.subarray(0, infoPayloadStart)),
          copyToBlobPart(durationTag),
          copyToBlobPart(outView.subarray(infoPayloadStart)),
        ],
        { type: blob.type || "video/webm" }
      );
    }
    if (newInfoVintBytes) {
      return new Blob(
        [
          copyToBlobPart(outView.subarray(0, infoOffset + 4)),
          copyToBlobPart(newInfoVintBytes),
          copyToBlobPart(durationTag),
          copyToBlobPart(outView.subarray(infoPayloadStart)),
        ],
        { type: blob.type || "video/webm" }
      );
    }
    return new Blob(
      [
        copyToBlobPart(outView.subarray(0, infoPayloadStart)),
        copyToBlobPart(durationTag),
        copyToBlobPart(outView.subarray(infoPayloadStart)),
      ],
      { type: blob.type || "video/webm" }
    );
  } catch {
    return blob;
  }
}

function copyToBlobPart(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

export class FastStartMp4Muxer {
  width: number;
  height: number;
  fps: number;
  videoCodec: "h264" | "h265";
  audioSampleRate: number;
  audioChannels: number;
  audioBitrate: number;
  videoDescription: Uint8Array | null = null;
  audioDescription: Uint8Array | null = null;
  videoSamples: Array<{ data: Uint8Array; tsUs: number; durUs: number; key: boolean }> = [];
  audioSamples: Array<{ data: Uint8Array; tsUs: number; durUs: number }> = [];

  constructor(opts: {
    width: number;
    height: number;
    fps: number;
    videoCodec?: "h264" | "h265";
    audioSampleRate?: number;
    audioChannels?: number;
    audioBitrate?: number;
  }) {
    this.width = opts.width;
    this.height = opts.height;
    this.fps = opts.fps || 30;
    this.videoCodec = opts.videoCodec || "h264";
    this.audioSampleRate = opts.audioSampleRate || 48000;
    this.audioChannels = opts.audioChannels || 2;
    this.audioBitrate = opts.audioBitrate || 128000;
  }

  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.videoDescription) {
      const desc = meta.decoderConfig.description;
      this.videoDescription = desc instanceof Uint8Array ? new Uint8Array(desc) : new Uint8Array(desc as ArrayBuffer);
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.videoSamples.push({
      data,
      tsUs: chunk.timestamp,
      durUs: chunk.duration || Math.round(1_000_000 / this.fps),
      key: chunk.type === "key",
    });
  }

  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.audioDescription) {
      const desc = meta.decoderConfig.description;
      this.audioDescription = desc instanceof Uint8Array ? new Uint8Array(desc) : new Uint8Array(desc as ArrayBuffer);
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.audioSamples.push({
      data,
      tsUs: chunk.timestamp,
      durUs: chunk.duration || Math.round((1024 * 1_000_000) / this.audioSampleRate),
    });
  }

  private static u32(n: number): Uint8Array {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n >>> 0);
    return b;
  }

  private static u16(n: number): Uint8Array {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, n & 0xffff);
    return b;
  }

  private static str(s: string): Uint8Array {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }

  private static concat(...arrays: Uint8Array[]): Uint8Array {
    let len = 0;
    for (const a of arrays) len += a.byteLength;
    const out = new Uint8Array(len);
    let off = 0;
    for (const a of arrays) {
      out.set(a, off);
      off += a.byteLength;
    }
    return out;
  }

  private static box(type: string, ...children: Uint8Array[]): Uint8Array {
    const body = FastStartMp4Muxer.concat(...children);
    return FastStartMp4Muxer.concat(FastStartMp4Muxer.u32(8 + body.byteLength), FastStartMp4Muxer.str(type), body);
  }

  private static fullBox(type: string, version: number, flags: number, ...children: Uint8Array[]): Uint8Array {
    const hdr = new Uint8Array([version & 0xff, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff]);
    return FastStartMp4Muxer.box(type, hdr, ...children);
  }

  finalize(): Blob {
    const { u32, u16, str, concat, box, fullBox } = FastStartMp4Muxer;
    const hasVideo = this.videoSamples.length > 0 && Boolean(this.videoDescription);
    const hasAudio = this.audioSamples.length > 0 && Boolean(this.audioDescription);

    if (!hasVideo && !hasAudio) {
      throw new Error("MP4 muxer received zero encoded video or audio samples.");
    }

    const vTimescale = 90000;
    const vDeltas: number[] = [];
    let vTotalTicks = 0;
    let cttsOffsets: number[] | null = null;

    if (hasVideo) {
      const sortedPts = this.videoSamples.map((s) => s.tsUs).sort((a, b) => a - b);
      const hasOutOfOrder = this.videoSamples.some((s, i) => s.tsUs !== sortedPts[i]);
      const dtsList = hasOutOfOrder ? sortedPts : this.videoSamples.map((s) => s.tsUs);
      for (let i = 0; i < this.videoSamples.length; i++) {
        const delta =
          i + 1 < this.videoSamples.length
            ? Math.max(1, Math.round((Math.max(1000, dtsList[i + 1] - dtsList[i]) * vTimescale) / 1_000_000))
            : Math.max(1, Math.round(((this.videoSamples[i].durUs || 1_000_000 / this.fps) * vTimescale) / 1_000_000));
        vDeltas.push(delta);
        vTotalTicks += delta;
      }
      if (hasOutOfOrder) {
        cttsOffsets = this.videoSamples.map((s, i) => Math.round(((s.tsUs - dtsList[i]) * vTimescale) / 1_000_000));
      }
    }
    const vDurMs = hasVideo ? Math.round((vTotalTicks / vTimescale) * 1000) : 0;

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
    const aDurMs = hasAudio ? Math.round((aTotalTicks / aTimescale) * 1000) : 0;
    const movieDurMs = Math.max(vDurMs, aDurMs, 1);

    const mdatItems: Array<{ track: "v" | "a"; idx: number; data: Uint8Array }> = [];
    let vi = 0;
    let ai = 0;
    while ((hasVideo && vi < this.videoSamples.length) || (hasAudio && ai < this.audioSamples.length)) {
      const takeVideo =
        hasVideo &&
        vi < this.videoSamples.length &&
        (!hasAudio || ai >= this.audioSamples.length || this.videoSamples[vi].tsUs <= this.audioSamples[ai].tsUs);
      if (takeVideo) mdatItems.push({ track: "v", idx: vi, data: this.videoSamples[vi++].data });
      else mdatItems.push({ track: "a", idx: ai, data: this.audioSamples[ai++].data });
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
      const buf = new Uint8Array(4 + runs.length * 8);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, runs.length);
      runs.forEach((r, i) => {
        dv.setUint32(4 + i * 8, r.count);
        dv.setUint32(8 + i * 8, r.delta);
      });
      return fullBox("stts", 0, 0, buf);
    };

    const buildCtts = (offsets: number[]) => {
      const runs: Array<{ count: number; off: number }> = [];
      for (const off of offsets) {
        if (runs.length && runs[runs.length - 1].off === off) runs[runs.length - 1].count++;
        else runs.push({ count: 1, off });
      }
      const buf = new Uint8Array(4 + runs.length * 8);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, runs.length);
      runs.forEach((r, i) => {
        dv.setUint32(4 + i * 8, r.count);
        dv.setInt32(8 + i * 8, r.off);
      });
      return fullBox("ctts", 1, 0, buf);
    };

    const buildStsz = (samples: Array<{ data: Uint8Array }>) => {
      const buf = new Uint8Array(8 + samples.length * 4);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, 0);
      dv.setUint32(4, samples.length);
      samples.forEach((s, i) => dv.setUint32(8 + i * 4, s.data.byteLength));
      return fullBox("stsz", 0, 0, buf);
    };

    const buildOffsets = (offsets: Float64Array, base: number, useCo64: boolean) => {
      if (!useCo64) {
        const buf = new Uint8Array(4 + offsets.length * 4);
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, offsets.length);
        for (let i = 0; i < offsets.length; i++) dv.setUint32(4 + i * 4, offsets[i] + base);
        return fullBox("stco", 0, 0, buf);
      }
      const buf = new Uint8Array(4 + offsets.length * 8);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, offsets.length);
      for (let i = 0; i < offsets.length; i++) dv.setBigUint64(4 + i * 8, BigInt(Math.round(offsets[i] + base)));
      return fullBox("co64", 0, 0, buf);
    };

    const buildStss = (samples: Array<{ key: boolean }>) => {
      const keys: number[] = [];
      samples.forEach((s, i) => {
        if (s.key) keys.push(i + 1);
      });
      if (!keys.length) keys.push(1);
      const buf = new Uint8Array(4 + keys.length * 4);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, keys.length);
      keys.forEach((k, i) => dv.setUint32(4 + i * 4, k));
      return fullBox("stss", 0, 0, buf);
    };

    const matrix = concat(u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000));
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
        const mdhd = fullBox("mdhd", 0, 0, u32(0), u32(0), u32(vTimescale), u32(vTotalTicks), u16(0x55c4), u16(0));
        const hdlr = fullBox("hdlr", 0, 0, u32(0), str("vide"), u32(0), u32(0), u32(0), str("VideoHandler\0"));
        const vmhd = fullBox("vmhd", 0, 1, u16(0), u16(0), u16(0), u16(0));
        const dinf = box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1)));
        const isHevc = this.videoCodec === "h265";
        const sampleEntryType = isHevc ? "hvc1" : "avc1";
        const configBox = box(isHevc ? "hvcC" : "avcC", this.videoDescription);
        const sampleEntry = box(
          sampleEntryType, new Uint8Array(6), u16(1), u16(0), u16(0), u32(0), u32(0), u32(0),
          u16(this.width), u16(this.height), u32(0x00480000), u32(0x00480000), u32(0), u16(1),
          new Uint8Array(32), u16(0x0018), u16(0xffff), configBox, box("pasp", u32(1), u32(1))
        );
        const stblChildren = [fullBox("stsd", 0, 0, u32(1), sampleEntry), buildStts(vDeltas)];
        if (cttsOffsets) stblChildren.push(buildCtts(cttsOffsets));
        stblChildren.push(
          buildStss(this.videoSamples),
          fullBox("stsc", 0, 0, u32(1), u32(1), u32(1), u32(1)),
          buildStsz(this.videoSamples),
          buildOffsets(vOffsets, base, useCo64)
        );
        tracks.push(box("trak", tkhd, box("mdia", mdhd, hdlr, box("minf", vmhd, dinf, box("stbl", ...stblChildren)))));
      }

      if (hasAudio && this.audioDescription) {
        const myId = tid++;
        const tkhd = fullBox(
          "tkhd", 0, 3,
          u32(0), u32(0), u32(myId), u32(0), u32(aDurMs), u32(0), u32(0),
          u16(0), u16(0), u16(0x0100), u16(0), matrix, u32(0), u32(0)
        );
        const mdhd = fullBox("mdhd", 0, 0, u32(0), u32(0), u32(aTimescale), u32(aTotalTicks), u16(0x55c4), u16(0));
        const hdlr = fullBox("hdlr", 0, 0, u32(0), str("soun"), u32(0), u32(0), u32(0), str("SoundHandler\0"));
        const smhd = fullBox("smhd", 0, 0, u16(0), u16(0));
        const dinf = box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1)));
        const asc = this.audioDescription;
        const decSpecific = concat(new Uint8Array([0x05, asc.byteLength]), asc);
        const decConfig = concat(
          new Uint8Array([0x04, 13 + decSpecific.byteLength, 0x40, 0x15, 0, 0, 0]),
          u32(this.audioBitrate),
          u32(this.audioBitrate),
          decSpecific
        );
        const slConfig = new Uint8Array([0x06, 0x01, 0x02]);
        const esDescr = concat(
          new Uint8Array([0x03, 3 + decConfig.byteLength + slConfig.byteLength, 0x00, myId & 0xff, 0x00]),
          decConfig,
          slConfig
        );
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
        tracks.push(box("trak", tkhd, box("mdia", mdhd, hdlr, box("minf", smhd, dinf, stbl))));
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

    let mdatHdr: Uint8Array;
    if (mdatHdrSize === 8) {
      mdatHdr = concat(u32(8 + relOffset), str("mdat"));
    } else {
      const b = new Uint8Array(16);
      const dv = new DataView(b.buffer);
      dv.setUint32(0, 1);
      b.set(str("mdat"), 4);
      dv.setBigUint64(8, BigInt(16 + relOffset));
      mdatHdr = b;
    }

    const parts: BlobPart[] = [copyToBlobPart(ftyp), copyToBlobPart(moov), copyToBlobPart(mdatHdr)];
    for (const item of mdatItems) parts.push(copyToBlobPart(item.data));
    return new Blob(parts, { type: hasVideo ? "video/mp4" : "audio/mp4" });
  }
}

export class WebmMuxer {
  width: number;
  height: number;
  videoCodec: string;
  audioSampleRate: number;
  audioChannels: number;
  videoDescription: Uint8Array | null = null;
  audioDescription: Uint8Array | null = null;
  videoChunks: Array<{ track: number; data: Uint8Array; tsMs: number; durMs: number; key: boolean }> = [];
  audioChunks: Array<{ track: number; data: Uint8Array; tsMs: number; durMs: number; key: boolean }> = [];

  constructor(opts: { width: number; height: number; videoCodec: string; audioSampleRate?: number; audioChannels?: number }) {
    this.width = opts.width;
    this.height = opts.height;
    this.videoCodec = opts.videoCodec;
    this.audioSampleRate = opts.audioSampleRate || 48000;
    this.audioChannels = opts.audioChannels || 2;
  }

  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.videoDescription) {
      this.videoDescription = new Uint8Array(meta.decoderConfig.description as ArrayBuffer);
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.videoChunks.push({
      track: 1,
      data,
      tsMs: Math.max(0, Math.round(chunk.timestamp / 1000)),
      durMs: Math.max(1, Math.round((chunk.duration || 33333) / 1000)),
      key: chunk.type === "key",
    });
  }

  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) {
    if (meta?.decoderConfig?.description && !this.audioDescription) {
      this.audioDescription = new Uint8Array(meta.decoderConfig.description as ArrayBuffer);
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.audioChunks.push({
      track: 2,
      data,
      tsMs: Math.max(0, Math.round(chunk.timestamp / 1000)),
      durMs: Math.max(1, Math.round((chunk.duration || 20000) / 1000)),
      key: true,
    });
  }

  private static idBytes(id: number): Uint8Array {
    if (id <= 0xff) return new Uint8Array([id]);
    if (id <= 0xffff) return new Uint8Array([(id >> 8) & 0xff, id & 0xff]);
    if (id <= 0xffffff) return new Uint8Array([(id >> 16) & 0xff, (id >> 8) & 0xff, id & 0xff]);
    return new Uint8Array([(id >>> 24) & 0xff, (id >> 16) & 0xff, (id >> 8) & 0xff, id & 0xff]);
  }

  private static uintBytes(val: number): Uint8Array {
    let n = BigInt(Math.max(0, Math.round(val)));
    const zero = BigInt(0);
    if (n === zero) return new Uint8Array([0]);
    const bytes: number[] = [];
    while (n > zero) {
      bytes.unshift(Number(n & BigInt(0xff)));
      n >>= BigInt(8);
    }
    return new Uint8Array(bytes);
  }

  private static f64Bytes(val: number): Uint8Array {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, val, false);
    return b;
  }

  private static strBytes(s: string): Uint8Array {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }

  private static concat(...arrays: Uint8Array[]): Uint8Array {
    let len = 0;
    for (const a of arrays) len += a.byteLength;
    const out = new Uint8Array(len);
    let off = 0;
    for (const a of arrays) {
      out.set(a, off);
      off += a.byteLength;
    }
    return out;
  }

  private static el(id: number, ...parts: Uint8Array[]): Uint8Array {
    const body = parts.length === 1 ? parts[0] : WebmMuxer.concat(...parts);
    return WebmMuxer.concat(WebmMuxer.idBytes(id), encodeEbmlVint(body.byteLength), body);
  }

  finalize(): Blob {
    const { uintBytes, f64Bytes, strBytes, concat, el } = WebmMuxer;
    const hasVideo = this.videoChunks.length > 0;
    const hasAudio = this.audioChunks.length > 0;
    if (!hasVideo && !hasAudio) throw new Error("WebM muxer received zero encoded samples.");

    const lastV = hasVideo ? this.videoChunks[this.videoChunks.length - 1] : null;
    const lastA = hasAudio ? this.audioChunks[this.audioChunks.length - 1] : null;
    const totalDurMs = Math.max(lastV ? lastV.tsMs + lastV.durMs : 0, lastA ? lastA.tsMs + lastA.durMs : 0, 1);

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
      el(0x2ad7b1, uintBytes(1000000)),
      el(0x4d80, strBytes("FluxWebP")),
      el(0x5741, strBytes("FluxWebP-Pro-WebCodecs")),
      el(0x4489, f64Bytes(totalDurMs))
    );

    const trackEntries: Uint8Array[] = [];
    if (hasVideo) {
      const codecId = this.videoCodec === "vp8" ? "V_VP8" : this.videoCodec === "av1" ? "V_AV1" : "V_VP9";
      const vParts = [
        el(0xd7, uintBytes(1)),
        el(0x73c5, uintBytes(1)),
        el(0x83, uintBytes(1)),
        el(0x86, strBytes(codecId)),
        el(0xe0, el(0xb0, uintBytes(this.width)), el(0xba, uintBytes(this.height))),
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
    const allChunks: typeof this.videoChunks = [];
    let vi = 0;
    let ai = 0;
    while ((hasVideo && vi < this.videoChunks.length) || (hasAudio && ai < this.audioChunks.length)) {
      const takeVideo =
        hasVideo &&
        vi < this.videoChunks.length &&
        (!hasAudio || ai >= this.audioChunks.length || this.videoChunks[vi].tsMs <= this.audioChunks[ai].tsMs);
      allChunks.push(takeVideo ? this.videoChunks[vi++] : this.audioChunks[ai++]);
    }

    const clusterParts: Uint8Array[] = [];
    const cueEntries: Uint8Array[] = [];
    let segPayloadOffset = info.byteLength + tracks.byteLength;
    let curClusterTime = 0;
    let curClusterBlocks: Uint8Array[] = [];

    const flushCluster = () => {
      if (!curClusterBlocks.length) return;
      const clusterEl = el(0x1f43b675, el(0xe7, uintBytes(curClusterTime)), ...curClusterBlocks);
      clusterParts.push(clusterEl);
      segPayloadOffset += clusterEl.byteLength;
      curClusterBlocks = [];
    };

    for (const ch of allChunks) {
      const needNew =
        !curClusterBlocks.length ||
        (hasVideo && ch.track === 1 && ch.key && ch.tsMs - curClusterTime >= 1000) ||
        ch.tsMs - curClusterTime > 25000;
      if (needNew) {
        flushCluster();
        curClusterTime = ch.tsMs;
        if (!hasVideo || (ch.track === 1 && ch.key)) {
          cueEntries.push(
            el(0xbb, el(0xb3, uintBytes(curClusterTime)), el(0xb7, el(0xf7, uintBytes(ch.track)), el(0xf1, uintBytes(segPayloadOffset))))
          );
        }
      }
      const relTime = Math.max(-32768, Math.min(32767, ch.tsMs - curClusterTime));
      const sbHdr = new Uint8Array(4);
      sbHdr[0] = 0x80 | ch.track;
      new DataView(sbHdr.buffer).setInt16(1, relTime, false);
      sbHdr[3] = ch.key ? 0x80 : 0x00;
      const payload = concat(sbHdr, ch.data);
      curClusterBlocks.push(concat(WebmMuxer.idBytes(0xa3), encodeEbmlVint(payload.byteLength), payload));
    }
    flushCluster();

    const cues = cueEntries.length > 0 ? el(0x1c53bb6b, ...cueEntries) : new Uint8Array(0);
    const segLen = info.byteLength + tracks.byteLength + clusterParts.reduce((s, p) => s + p.byteLength, 0) + cues.byteLength;
    const segHdr = concat(WebmMuxer.idBytes(0x18538067), encodeEbmlVint(segLen, 8));

    return new Blob(
      [
        copyToBlobPart(ebmlHeader),
        copyToBlobPart(segHdr),
        copyToBlobPart(info),
        copyToBlobPart(tracks),
        ...clusterParts.map(copyToBlobPart),
        copyToBlobPart(cues),
      ],
      { type: hasVideo ? "video/webm" : "audio/webm" }
    );
  }
}
