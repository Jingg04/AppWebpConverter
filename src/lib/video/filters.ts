// Fast frame transform, blend interpolation, deinterlace (yadif/bwdif), and denoise (hqdn3d)
// processor supporting both OffscreenCanvas (inside Web Workers) and HTMLCanvasElement.
// Automatically prefers zero-copy VideoFrame pass-through when no transform or filter is needed.

import type { VideoDeinterlace, VideoDenoise, VideoFitMode, VideoRotation } from "@/types";

export interface FrameTransformOptions {
  rotation: VideoRotation; // combined (sourceRotation + userRotation) % 360
  flipH: boolean;
  flipV: boolean;
  fit: VideoFitMode;
  deinterlace: VideoDeinterlace;
  denoise: VideoDenoise;
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Any2DContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function createCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height);
  }
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

export function canZeroCopyPassThrough(
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  opts: FrameTransformOptions
): boolean {
  return (
    srcW === outW &&
    srcH === outH &&
    opts.rotation === 0 &&
    !opts.flipH &&
    !opts.flipV &&
    opts.deinterlace === "off" &&
    opts.denoise === "off"
  );
}

export function drawSourceTransformed(
  ctx: Any2DContext,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  opts: Pick<FrameTransformOptions, "rotation" | "flipH" | "flipV" | "fit">,
  alpha = 1,
  clearBg = true
) {
  ctx.save();
  if (clearBg) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  const rot = opts.rotation || 0;
  const isQuarter = rot === 90 || rot === 270;
  const effW = isQuarter ? srcH : srcW;
  const effH = isQuarter ? srcW : srcH;
  const srcAspect = effW / Math.max(1, effH);
  const dstAspect = outW / Math.max(1, outH);

  let drawW = outW;
  let drawH = outH;
  if (opts.fit === "cover") {
    if (srcAspect > dstAspect) {
      drawH = outH;
      drawW = outH * srcAspect;
    } else {
      drawW = outW;
      drawH = outW / srcAspect;
    }
  } else if (Math.abs(srcAspect - dstAspect) > 0.01) {
    if (srcAspect > dstAspect) {
      drawW = outW;
      drawH = outW / srcAspect;
    } else {
      drawH = outH;
      drawW = outH * srcAspect;
    }
  }

  const unrotW = isQuarter ? drawH : drawW;
  const unrotH = isQuarter ? drawW : drawH;

  ctx.translate(outW / 2, outH / 2);
  if (rot !== 0) ctx.rotate((rot * Math.PI) / 180);
  if (opts.flipH || opts.flipV) {
    ctx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
  }
  ctx.drawImage(source, -unrotW / 2, -unrotH / 2, unrotW, unrotH);
  ctx.restore();
}

// Fast WebGL2 shader for deinterlace (yadif/bwdif edge-adaptive comb filter) & denoise (edge-preserving 3x3 bilateral)
class WebGLFilterPass {
  private gl: WebGL2RenderingContext;
  private canvas: AnyCanvas;
  private program: WebGLProgram;
  private tex: WebGLTexture;
  private vao: WebGLVertexArrayObject;
  private uTexSize: WebGLUniformLocation | null;
  private uDeint: WebGLUniformLocation | null;
  private uDenoise: WebGLUniformLocation | null;

  constructor(canvas: AnyCanvas, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;

    const vsSrc = `#version 300 es
      in vec2 aPos;
      out vec2 vUv;
      void main() {
        vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
        gl_Position = vec4(aPos, 0.0, 1.0);
      }`;

    const fsSrc = `#version 300 es
      precision highp float;
      uniform sampler2D uTex;
      uniform vec2 uTexSize;
      uniform int uDeint;   // 0=off, 1=yadif, 2=bwdif
      uniform int uDenoise; // 0=off, 1=light, 2=medium
      in vec2 vUv;
      out vec4 outColor;

      float luma(vec3 c) {
        return dot(c, vec3(0.2126, 0.7152, 0.0722));
      }

      void main() {
        vec2 px = 1.0 / max(uTexSize, vec2(1.0));
        vec3 c = texture(uTex, vUv).rgb;

        if (uDeint > 0) {
          vec3 up = texture(uTex, vUv - vec2(0.0, px.y)).rgb;
          vec3 dn = texture(uTex, vUv + vec2(0.0, px.y)).rgb;
          vec3 avgV = 0.5 * (up + dn);
          float comb = abs(luma(c) - luma(avgV));
          if (uDeint == 1) {
            // yadif-style vertical comb suppression
            float w = smoothstep(0.02, 0.14, comb);
            c = mix(c, avgV, w);
          } else {
            // bwdif-style edge-directed interpolation (checks diagonal gradients)
            vec3 ul = texture(uTex, vUv + vec2(-px.x, -px.y)).rgb;
            vec3 dr = texture(uTex, vUv + vec2( px.x,  px.y)).rgb;
            vec3 ur = texture(uTex, vUv + vec2( px.x, -px.y)).rgb;
            vec3 dl = texture(uTex, vUv + vec2(-px.x,  px.y)).rgb;
            float gV = abs(luma(up) - luma(dn));
            float gD1 = abs(luma(ul) - luma(dr));
            float gD2 = abs(luma(ur) - luma(dl));
            vec3 best = gV <= gD1 && gV <= gD2 ? avgV : (gD1 < gD2 ? 0.5 * (ul + dr) : 0.5 * (ur + dl));
            float w = smoothstep(0.015, 0.11, comb);
            c = mix(c, mix(best, 0.25 * (up + dn + 2.0 * best), 0.35), w);
          }
        }

        if (uDenoise > 0) {
          float sigma = uDenoise == 1 ? 0.065 : 0.13;
          float inv2s = 1.0 / (2.0 * sigma * sigma);
          vec3 sum = c * 1.5;
          float wSum = 1.5;
          float lc = luma(c);
          for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
              if (dx == 0 && dy == 0) continue;
              vec3 s = texture(uTex, vUv + vec2(float(dx), float(dy)) * px).rgb;
              float dl = luma(s) - lc;
              float w = exp(-(dl * dl) * inv2s);
              sum += s * w;
              wSum += w;
            }
          }
          c = sum / max(wSum, 0.0001);
        }

        outColor = vec4(c, 1.0);
      }`;

    const vs = this.compile(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compile(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!prog) throw new Error("Failed to create WebGL filter program.");
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || "WebGL program link failed.");
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;

    const vao = gl.createVertexArray();
    if (!vao) throw new Error("WebGL VAO unavailable.");
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;

    const tex = gl.createTexture();
    if (!tex) throw new Error("WebGL texture unavailable.");
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.tex = tex;

    this.uTexSize = gl.getUniformLocation(prog, "uTexSize");
    this.uDeint = gl.getUniformLocation(prog, "uDeint");
    this.uDenoise = gl.getUniformLocation(prog, "uDenoise");
  }

  private compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const sh = gl.createShader(type);
    if (!sh) throw new Error("WebGL shader alloc failed.");
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || "WebGL shader compile failed.");
    }
    return sh;
  }

  apply(source: AnyCanvas, width: number, height: number, deint: VideoDeinterlace, denoise: VideoDenoise): AnyCanvas {
    const gl = this.gl;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
    gl.uniform2f(this.uTexSize, width, height);
    gl.uniform1i(this.uDeint, deint === "yadif" ? 1 : deint === "bwdif" ? 2 : 0);
    gl.uniform1i(this.uDenoise, denoise === "light" ? 1 : denoise === "medium" ? 2 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  dispose() {
    try {
      this.gl.deleteTexture(this.tex);
      this.gl.deleteProgram(this.program);
      this.gl.deleteVertexArray(this.vao);
      this.canvas.width = 0;
      this.canvas.height = 0;
    } catch {
      // Ignore WebGL cleanup errors
    }
  }
}

function applyCpuFilters(ctx: Any2DContext, width: number, height: number, deint: VideoDeinterlace, denoise: VideoDenoise) {
  const img = ctx.getImageData(0, 0, width, height);
  const src = img.data;
  const out = new Uint8ClampedArray(src);
  const stride = width * 4;

  if (deint !== "off") {
    for (let y = 1; y < height - 1; y++) {
      const row = y * stride;
      for (let x = 0; x < width; x++) {
        const i = row + x * 4;
        const iu = i - stride;
        const id = i + stride;
        const rAvg = (src[iu] + src[id]) >> 1;
        const gAvg = (src[iu + 1] + src[id + 1]) >> 1;
        const bAvg = (src[iu + 2] + src[id + 2]) >> 1;
        const lCur = src[i] * 0.2126 + src[i + 1] * 0.7152 + src[i + 2] * 0.0722;
        const lAvg = rAvg * 0.2126 + gAvg * 0.7152 + bAvg * 0.0722;
        const diff = Math.abs(lCur - lAvg);
        const thresh = deint === "bwdif" ? 10 : 14;
        if (diff > thresh) {
          out[i] = rAvg;
          out[i + 1] = gAvg;
          out[i + 2] = bAvg;
        }
      }
    }
  }

  if (denoise !== "off") {
    const base = deint !== "off" ? out.slice() : src;
    const maxDiff = denoise === "light" ? 18 : 34;
    for (let y = 1; y < height - 1; y++) {
      const row = y * stride;
      for (let x = 1; x < width - 1; x++) {
        const i = row + x * 4;
        let rs = base[i] * 2;
        let gs = base[i + 1] * 2;
        let bs = base[i + 2] * 2;
        let ws = 2;
        const lc = base[i] * 0.2126 + base[i + 1] * 0.7152 + base[i + 2] * 0.0722;
        const neighbors = [i - 4, i + 4, i - stride, i + stride];
        for (const ni of neighbors) {
          const ln = base[ni] * 0.2126 + base[ni + 1] * 0.7152 + base[ni + 2] * 0.0722;
          if (Math.abs(ln - lc) <= maxDiff) {
            rs += base[ni];
            gs += base[ni + 1];
            bs += base[ni + 2];
            ws++;
          }
        }
        out[i] = Math.round(rs / ws);
        out[i + 1] = Math.round(gs / ws);
        out[i + 2] = Math.round(bs / ws);
      }
    }
  }

  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

export class VideoFrameProcessor {
  private readonly outW: number;
  private readonly outH: number;
  private readonly opts: FrameTransformOptions;
  private canvas: AnyCanvas;
  private ctx: Any2DContext;
  private glPass: WebGLFilterPass | null = null;
  private glFailed = false;

  constructor(outW: number, outH: number, opts: FrameTransformOptions) {
    this.outW = outW;
    this.outH = outH;
    this.opts = opts;
    this.canvas = createCanvas(outW, outH);
    const ctx = this.canvas.getContext("2d", { alpha: false }) as Any2DContext | null;
    if (!ctx) throw new Error("2D canvas context unavailable for video frame processing.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    this.ctx = ctx;

    if (opts.deinterlace !== "off" || opts.denoise !== "off") {
      try {
        const glCanvas = createCanvas(outW, outH);
        const gl = glCanvas.getContext("webgl2", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: true,
        }) as WebGL2RenderingContext | null;
        if (gl) {
          const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
          if (outW <= maxTex && outH <= maxTex) {
            this.glPass = new WebGLFilterPass(glCanvas, gl);
          } else {
            glCanvas.width = 0;
            glCanvas.height = 0;
          }
        }
      } catch {
        this.glFailed = true;
      }
    }
  }

  renderSingle(source: CanvasImageSource, srcW: number, srcH: number): AnyCanvas {
    drawSourceTransformed(this.ctx, source, srcW, srcH, this.outW, this.outH, this.opts, 1, true);
    return this.applyFilters();
  }

  renderBlended(
    prevSource: CanvasImageSource,
    currSource: CanvasImageSource,
    srcW: number,
    srcH: number,
    alpha: number
  ): AnyCanvas {
    drawSourceTransformed(this.ctx, prevSource, srcW, srcH, this.outW, this.outH, this.opts, 1, true);
    drawSourceTransformed(this.ctx, currSource, srcW, srcH, this.outW, this.outH, this.opts, alpha, false);
    return this.applyFilters();
  }

  private applyFilters(): AnyCanvas {
    if (this.opts.deinterlace === "off" && this.opts.denoise === "off") {
      return this.canvas;
    }
    if (this.glPass && !this.glFailed) {
      try {
        return this.glPass.apply(this.canvas, this.outW, this.outH, this.opts.deinterlace, this.opts.denoise);
      } catch {
        this.glFailed = true;
      }
    }
    // CPU fallback (only when WebGL2 is unavailable or exceeds MAX_TEXTURE_SIZE)
    applyCpuFilters(this.ctx, this.outW, this.outH, this.opts.deinterlace, this.opts.denoise);
    return this.canvas;
  }

  dispose() {
    this.glPass?.dispose();
    this.glPass = null;
    try {
      this.canvas.width = 0;
      this.canvas.height = 0;
    } catch {
      // Ignore
    }
  }
}
