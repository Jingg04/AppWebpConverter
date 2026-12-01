/**
 * FluxWebP Pro — Provider-Independent AI Image Generation Serverless Adapter
 * Route: /api/generate-poster
 *
 * Supports:
 * - Google Gemini Image Generation (gemini-2.5-flash-image / gemini-3.1-flash-image-preview)
 * - OpenAI Image Generation (gpt-image-1 with dall-e-3 fallback)
 * - Pollinations Unified API (gen.pollinations.ai)
 * - Hugging Face Inference Router (router.huggingface.co FLUX.1-schnell)
 * - Stability AI Core (v2beta multipart/form-data)
 * - Auto-routing across server-configured keys or clean client fallback signal
 */

const https = require('https');
const http = require('http');

const STYLE_KEYWORDS = {
  'commercial-advertising': 'masterpiece commercial advertising photography, professional studio lighting, 8k resolution, razor sharp focus, high-end production quality, clean composition, no text or watermarks',
  'luxury-branding': 'luxury brand campaign, high fashion editorial, dramatic softbox lighting, elegant gold and marble accents, minimalist luxury aesthetic, Hasselblad medium format shot, no text',
  'industrial-machinery': 'industrial engineering photography, clean workshop backdrop, dramatic metallic highlights, precision manufacturing, sharp architectural lighting, highly detailed, no text',
  'cyber-tech': 'futuristic tech advertisement, sleek glowing accents, volumetric lighting, dark clean studio environment, premium product showcase, octane render 8k, no text',
  'minimalist-scandinavian': 'minimalist Scandinavian product visual, soft diffused natural light, warm beige tones, clean negative space, premium organic aesthetic, no text',
  'neon-bold': 'vibrant bold commercial, high contrast pop colors, electric rim lighting, dynamic advertising poster composition, punchy modern look, no text'
};

function requestBuffer(url, options = {}, body = null, maxRedirects = 3) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === 'https:' ? https : http;
    const reqOptions = {
      method: options.method || 'GET',
      headers: options.headers || {}
    };

    const req = client.request(parsedUrl, reqOptions, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
        let redirectUrl = res.headers.location;
        if (!redirectUrl.startsWith('http')) {
          redirectUrl = `${parsedUrl.protocol}//${parsedUrl.host}${redirectUrl}`;
        }
        return resolve(requestBuffer(redirectUrl, options, body, maxRedirects - 1));
      }

      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            buffer
          });
        } else {
          const text = buffer.toString('utf8');
          let message = `Provider returned status ${res.statusCode}`;
          try {
            const parsed = JSON.parse(text);
            message = parsed.error?.message || parsed.message || parsed.error || message;
          } catch (_) {
            if (text) message = `${message}: ${text.slice(0, 200)}`;
          }
          const err = new Error(message);
          err.statusCode = res.statusCode;
          reject(err);
        }
      });
    });

    req.on('error', reject);
    req.setTimeout(options.timeoutMs || 45000, () => {
      req.destroy();
      reject(new Error('Provider request timed out'));
    });

    if (body) req.write(body);
    req.end();
  });
}

async function postJson(url, payload, headers = {}) {
  const bodyStr = JSON.stringify(payload);
  const res = await requestBuffer(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
        ...headers
      }
    },
    bodyStr
  );
  const raw = res.buffer.toString('utf8');
  return { status: res.status, data: JSON.parse(raw) };
}

function buildMultipartForm(fields) {
  const boundary = '----FluxWebPBoundary' + Math.random().toString(36).slice(2);
  const parts = [];
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${String(value)}\r\n`,
        'utf8'
      )
    );
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts)
  };
}

function detectImageMime(buf, headerType = '') {
  if (headerType && headerType.startsWith('image/')) {
    return headerType.split(';')[0].trim();
  }
  if (buf && buf.length >= 4) {
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) return 'image/webp';
  }
  return 'image/jpeg';
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  return res.end(JSON.stringify(payload));
}

function closestAspectRatio(w, h) {
  const ratio = w / h;
  if (ratio <= 0.62) return '9:16';
  if (ratio <= 0.85) return '4:5';
  if (ratio >= 1.6) return '16:9';
  if (ratio >= 1.2) return '4:3';
  return '1:1';
}

async function generateWithGemini(apiKey, styledPrompt, safeW, safeH, seed, startTime) {
  const aspectRatio = closestAspectRatio(safeW, safeH);
  const modelsToTry = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview', 'gemini-2.0-flash-exp-image-generation'];
  let lastErr = null;

  for (const model of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const payloads = [
      {
        contents: [{ parts: [{ text: `${styledPrompt}. Target aspect ratio ${aspectRatio}.` }] }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
          imageConfig: { aspectRatio }
        }
      },
      {
        contents: [{ parts: [{ text: `${styledPrompt}. Aspect ratio ${aspectRatio}.` }] }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
      }
    ];

    for (const payload of payloads) {
      try {
        const response = await postJson(endpoint, payload, { 'x-goog-api-key': apiKey });
        const parts = response.data?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
        const inline = imgPart?.inlineData || imgPart?.inline_data;
        if (inline?.data) {
          const mime = inline.mimeType || inline.mime_type || 'image/png';
          return {
            success: true,
            imageUrl: `data:${mime};base64,${inline.data}`,
            provider: 'Google Gemini',
            model,
            prompt: styledPrompt,
            width: safeW,
            height: safeH,
            seed,
            elapsed: ((Date.now() - startTime) / 1000).toFixed(2)
          };
        }
      } catch (err) {
        lastErr = err;
        // Stop trying payload variants if auth error
        if (err.statusCode === 401 || err.statusCode === 403) throw err;
      }
    }
  }

  throw lastErr || new Error('Gemini did not return an image. Check API key quota and model access.');
}

async function generateWithOpenAI(apiKey, styledPrompt, safeW, safeH, startTime) {
  let gptSize = '1024x1024';
  if (safeH > safeW * 1.15) gptSize = '1024x1536';
  else if (safeW > safeH * 1.15) gptSize = '1536x1024';

  try {
    const response = await postJson(
      'https://api.openai.com/v1/images/generations',
      {
        model: 'gpt-image-1',
        prompt: styledPrompt,
        n: 1,
        size: gptSize,
        quality: 'medium'
      },
      { Authorization: `Bearer ${apiKey}` }
    );
    const b64 = response.data?.data?.[0]?.b64_json;
    if (b64) {
      return {
        success: true,
        imageUrl: `data:image/png;base64,${b64}`,
        provider: 'OpenAI',
        model: 'gpt-image-1',
        prompt: response.data?.data?.[0]?.revised_prompt || styledPrompt,
        width: safeW,
        height: safeH,
        elapsed: ((Date.now() - startTime) / 1000).toFixed(2)
      };
    }
  } catch (err) {
    if (err.statusCode === 401) throw err;
    // Fallback to dall-e-3 if organization hasn't verified for gpt-image-1
    let dSize = '1024x1024';
    if (safeH > safeW * 1.2) dSize = '1024x1792';
    else if (safeW > safeH * 1.2) dSize = '1792x1024';

    const fb = await postJson(
      'https://api.openai.com/v1/images/generations',
      {
        model: 'dall-e-3',
        prompt: styledPrompt,
        n: 1,
        size: dSize,
        quality: 'standard',
        response_format: 'b64_json'
      },
      { Authorization: `Bearer ${apiKey}` }
    );
    const b64 = fb.data?.data?.[0]?.b64_json;
    if (!b64) throw err;
    return {
      success: true,
      imageUrl: `data:image/png;base64,${b64}`,
      provider: 'OpenAI',
      model: 'dall-e-3',
      prompt: fb.data?.data?.[0]?.revised_prompt || styledPrompt,
      width: safeW,
      height: safeH,
      elapsed: ((Date.now() - startTime) / 1000).toFixed(2)
    };
  }
  throw new Error('OpenAI returned an empty image payload.');
}

async function generateWithStability(apiKey, styledPrompt, negativePrompt, safeW, safeH, seed, startTime) {
  const ratio = safeW / safeH;
  let aspectRatio = '1:1';
  if (ratio <= 0.6) aspectRatio = '9:16';
  else if (ratio <= 0.85) aspectRatio = '4:5';
  else if (ratio >= 1.6) aspectRatio = '16:9';
  else if (ratio >= 1.2) aspectRatio = '5:4';

  const { contentType, body } = buildMultipartForm({
    prompt: styledPrompt,
    negative_prompt: negativePrompt,
    aspect_ratio: aspectRatio,
    output_format: 'png',
    seed
  });

  const res = await requestBuffer(
    'https://api.stability.ai/v2beta/stable-image/generate/core',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': contentType,
        'Content-Length': body.length
      }
    },
    body
  );

  const parsed = JSON.parse(res.buffer.toString('utf8'));
  if (!parsed.image) throw new Error('Stability AI returned no image payload');

  return {
    success: true,
    imageUrl: `data:image/png;base64,${parsed.image}`,
    provider: 'Stability AI',
    model: 'stable-image-core',
    prompt: styledPrompt,
    width: safeW,
    height: safeH,
    seed,
    elapsed: ((Date.now() - startTime) / 1000).toFixed(2)
  };
}

async function generateWithPollinations(apiKey, styledPrompt, safeW, safeH, seed, startTime) {
  const encoded = encodeURIComponent(styledPrompt);
  const url = `https://gen.pollinations.ai/image/${encoded}?width=${safeW}&height=${safeH}&seed=${seed}&nologo=true&model=flux`;
  const res = await requestBuffer(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'FluxWebP-Poster-Studio/2.5'
    }
  });
  if (!res.buffer || res.buffer.length < 512) {
    throw new Error('Pollinations returned an empty image');
  }
  const mime = detectImageMime(res.buffer, res.headers['content-type']);
  return {
    success: true,
    imageUrl: `data:${mime};base64,${res.buffer.toString('base64')}`,
    provider: 'Pollinations FLUX.1',
    model: 'flux',
    prompt: styledPrompt,
    width: safeW,
    height: safeH,
    seed,
    elapsed: ((Date.now() - startTime) / 1000).toFixed(2)
  };
}

async function generateWithHuggingFace(apiKey, styledPrompt, safeW, safeH, seed, startTime) {
  // Align dimensions to multiples of 16 within 512..1024 for FLUX router speed
  const clampDim = (n) => Math.max(512, Math.min(1024, Math.round(n / 16) * 16));
  const payload = {
    inputs: styledPrompt,
    parameters: {
      width: clampDim(safeW),
      height: clampDim(safeH),
      num_inference_steps: 4,
      seed
    }
  };
  const bodyStr = JSON.stringify(payload);
  const res = await requestBuffer(
    'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr)
      }
    },
    bodyStr
  );
  if (!res.buffer || res.buffer.length < 512) {
    throw new Error('Hugging Face returned an empty image');
  }
  const mime = detectImageMime(res.buffer, res.headers['content-type']);
  return {
    success: true,
    imageUrl: `data:${mime};base64,${res.buffer.toString('base64')}`,
    provider: 'Hugging Face FLUX.1',
    model: 'black-forest-labs/FLUX.1-schnell',
    prompt: styledPrompt,
    width: safeW,
    height: safeH,
    seed,
    elapsed: ((Date.now() - startTime) / 1000).toFixed(2)
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-custom-api-key, x-provider');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  let body = req.body;
  if (!body) {
    try {
      const raw = await new Promise((resolve) => {
        let d = '';
        req.on('data', (c) => (d += c));
        req.on('end', () => resolve(d));
      });
      body = raw ? JSON.parse(raw) : {};
    } catch (_) {
      body = {};
    }
  }

  const {
    prompt,
    negativePrompt = '',
    width = 1080,
    height = 1080,
    style = 'commercial-advertising',
    provider = 'auto',
    seed = Math.floor(Math.random() * 1000000)
  } = body;

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return sendJson(res, 400, { error: 'Missing required parameter: prompt' });
  }

  const startTime = Date.now();
  const customKey = (req.headers['x-custom-api-key'] || body.customApiKey || '').trim();
  let targetProvider = (req.headers['x-provider'] || provider || 'auto').toLowerCase();

  const safeW = Math.max(512, Math.min(1920, Math.round(Number(width) || 1080)));
  const safeH = Math.max(512, Math.min(1920, Math.round(Number(height) || 1080)));

  let styledPrompt = prompt.trim();
  if (STYLE_KEYWORDS[style] && !styledPrompt.toLowerCase().includes('lighting') && !styledPrompt.toLowerCase().includes('photography')) {
    styledPrompt = `${styledPrompt}, ${STYLE_KEYWORDS[style]}`;
  }

  // Resolve auto routing to any configured server key
  if (targetProvider === 'auto' || targetProvider === 'flux-community') {
    if (process.env.GEMINI_API_KEY) targetProvider = 'gemini';
    else if (process.env.POLLINATIONS_API_KEY) targetProvider = 'pollinations';
    else if (process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY) targetProvider = 'huggingface';
    else if (process.env.OPENAI_API_KEY) targetProvider = 'openai';
    else if (process.env.STABILITY_API_KEY) targetProvider = 'stability';
    else {
      return sendJson(res, 200, {
        success: false,
        needsClientProvider: true,
        recommendedClientProvider: 'puter',
        error: 'No server-side AI API key configured. Client-side AI (Puter Free AI, AI Horde, or Studio Synthesizer) will run directly.'
      });
    }
  }

  try {
    if (targetProvider === 'gemini') {
      const apiKey = customKey || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return sendJson(res, 400, {
          success: false,
          error: 'Google Gemini API key not configured. Add a free key in AI Engine & API Settings or set GEMINI_API_KEY on Vercel.',
          provider: 'Google Gemini',
          needsCredentials: true
        });
      }
      const data = await generateWithGemini(apiKey, styledPrompt, safeW, safeH, seed, startTime);
      return sendJson(res, 200, data);
    }

    if (targetProvider === 'openai') {
      const apiKey = customKey || process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return sendJson(res, 400, {
          success: false,
          error: 'OpenAI API key not configured. Add your key in AI Engine & API Settings or set OPENAI_API_KEY on Vercel.',
          provider: 'OpenAI',
          needsCredentials: true
        });
      }
      const data = await generateWithOpenAI(apiKey, styledPrompt, safeW, safeH, startTime);
      return sendJson(res, 200, data);
    }

    if (targetProvider === 'stability') {
      const apiKey = customKey || process.env.STABILITY_API_KEY;
      if (!apiKey) {
        return sendJson(res, 400, {
          success: false,
          error: 'Stability AI API key not configured. Add your key in AI Engine & API Settings or set STABILITY_API_KEY on Vercel.',
          provider: 'Stability AI',
          needsCredentials: true
        });
      }
      const data = await generateWithStability(apiKey, styledPrompt, negativePrompt, safeW, safeH, seed, startTime);
      return sendJson(res, 200, data);
    }

    if (targetProvider === 'pollinations') {
      const apiKey = customKey || process.env.POLLINATIONS_API_KEY;
      if (!apiKey) {
        return sendJson(res, 400, {
          success: false,
          error: 'Pollinations API key not configured. Get a free key at enter.pollinations.ai and add it in AI Engine & API Settings.',
          provider: 'Pollinations FLUX.1',
          needsCredentials: true
        });
      }
      const data = await generateWithPollinations(apiKey, styledPrompt, safeW, safeH, seed, startTime);
      return sendJson(res, 200, data);
    }

    if (targetProvider === 'huggingface') {
      const apiKey = customKey || process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY;
      if (!apiKey) {
        return sendJson(res, 400, {
          success: false,
          error: 'Hugging Face token not configured. Add an Inference Providers token in AI Engine & API Settings.',
          provider: 'Hugging Face FLUX.1',
          needsCredentials: true
        });
      }
      const data = await generateWithHuggingFace(apiKey, styledPrompt, safeW, safeH, seed, startTime);
      return sendJson(res, 200, data);
    }

    return sendJson(res, 400, {
      success: false,
      needsClientProvider: true,
      error: `Provider "${targetProvider}" should execute in the browser.`
    });
  } catch (err) {
    console.error('AI Poster Generation Error:', err);
    return sendJson(res, err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502, {
      success: false,
      error: err.message || 'Generation failed',
      provider: targetProvider
    });
  }
};
