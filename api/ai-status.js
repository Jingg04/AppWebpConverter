/**
 * FluxWebP Pro — AI Provider Status & Capabilities Inspector
 * Route: /api/ai-status
 */

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-custom-api-key, x-provider');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const serverKeys = {
    gemini: !!process.env.GEMINI_API_KEY,
    pollinations: !!process.env.POLLINATIONS_API_KEY,
    huggingface: !!(process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY),
    openai: !!process.env.OPENAI_API_KEY,
    stability: !!process.env.STABILITY_API_KEY
  };

  const serverFastProviders = Object.keys(serverKeys).filter((k) => serverKeys[k]);
  const defaultProvider = serverFastProviders[0] || 'puter';

  const providers = [
    {
      id: 'puter',
      name: 'Puter Cloud AI (FLUX & GPT Image)',
      company: 'Puter Network',
      model: 'black-forest-labs/flux-schnell',
      status: 'operational',
      configured: true,
      requiresKey: false,
      clientSide: true,
      costType: 'Free Cloud Session',
      description: 'Zero-key cloud AI image & copy generation powered by your browser Puter session.'
    },
    {
      id: 'flux-community',
      name: 'AI Horde Community FLUX / SD',
      company: 'AI Horde',
      model: 'Deliberate / FLUX Community',
      status: 'operational',
      configured: true,
      requiresKey: false,
      clientSide: true,
      costType: 'Free Anonymous Queue',
      description: 'Free anonymous distributed GPU network with no sign-in or API key required.'
    },
    {
      id: 'gemini',
      name: 'Google Gemini Image (2.5 Flash)',
      company: 'Google DeepMind',
      model: 'gemini-2.5-flash-image',
      status: serverKeys.gemini ? 'operational' : 'byok_ready',
      configured: serverKeys.gemini,
      requiresKey: true,
      costType: serverKeys.gemini ? 'Server Configured' : 'BYOK / Free AI Studio Key',
      description: 'High-speed multimodal text-to-image + AI art director copy & layout generation.'
    },
    {
      id: 'pollinations',
      name: 'Pollinations FLUX.1 (gen.pollinations.ai)',
      company: 'Pollinations / Black Forest Labs',
      model: 'flux',
      status: serverKeys.pollinations ? 'operational' : 'byok_ready',
      configured: serverKeys.pollinations,
      requiresKey: true,
      costType: serverKeys.pollinations ? 'Server Configured' : 'BYOK Key (enter.pollinations.ai)',
      description: 'Fast FLUX.1 rectified flow generation via the unified gen.pollinations.ai gateway.'
    },
    {
      id: 'huggingface',
      name: 'Hugging Face FLUX.1-schnell',
      company: 'Hugging Face Router',
      model: 'black-forest-labs/FLUX.1-schnell',
      status: serverKeys.huggingface ? 'operational' : 'byok_ready',
      configured: serverKeys.huggingface,
      requiresKey: true,
      costType: serverKeys.huggingface ? 'Server Configured' : 'BYOK Token (HF Router)',
      description: '12B parameter FLUX.1-schnell via router.huggingface.co inference providers.'
    },
    {
      id: 'openai',
      name: 'OpenAI GPT Image 1',
      company: 'OpenAI',
      model: 'gpt-image-1',
      status: serverKeys.openai ? 'operational' : 'byok_ready',
      configured: serverKeys.openai,
      requiresKey: true,
      costType: serverKeys.openai ? 'Server Configured' : 'BYOK API Quota',
      description: 'Flagship commercial composition, lighting adherence, and prompt reasoning.'
    },
    {
      id: 'stability',
      name: 'Stability AI SD3 Core',
      company: 'Stability AI',
      model: 'stable-image-core',
      status: serverKeys.stability ? 'operational' : 'byok_ready',
      configured: serverKeys.stability,
      requiresKey: true,
      costType: serverKeys.stability ? 'Server Configured' : 'BYOK API Quota',
      description: 'Photorealistic commercial diffusion with aspect-ratio and negative prompt control.'
    },
    {
      id: 'local-studio',
      name: 'Studio Backdrop Synthesizer',
      company: 'On-Device Engine',
      model: 'Canvas Lighting & Atmosphere v2',
      status: 'operational',
      configured: true,
      requiresKey: false,
      clientSide: true,
      costType: 'Instant Offline',
      description: 'Instant local studio lighting, podium spotlights, and palette backdrop generator.'
    }
  ];

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  return res.end(
    JSON.stringify({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      defaultProvider,
      serverFastProviders,
      aiTextAvailable: serverKeys.gemini || serverKeys.openai || serverKeys.pollinations,
      providers,
      byokSupported: true
    })
  );
};
