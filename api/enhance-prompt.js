/**
 * FluxWebP Pro — AI Prompt Enhancement, Copywriting & Poster Blueprint Engine
 * Route: /api/enhance-prompt
 *
 * Uses live LLM APIs (Google Gemini, OpenAI, Pollinations) when configured via
 * server environment variables or client BYOK headers, and gracefully falls back
 * to a comprehensive 18-category commercial art-direction synthesizer.
 */

const CATEGORY_VOCABULARY = {
  'product-advertising': {
    compositions: ['heroic center placement on a textured stone pedestal', 'floating dynamic 3D angle with subtle soft drop shadow', 'isometric studio showcase with pristine negative space for typography'],
    lightings: ['dual studio softbox setup with subtle rim backlight', 'dramatic high-contrast edge lighting', 'warm morning daylight through frosted architectural window'],
    materials: ['matte satin finish, ultra-fine microscopic surface textures', 'glossy specular reflections, pristine unblemished product details'],
    headlines: ['ENGINEERED FOR PERFECTION', 'UNCOMPROMISING PRECISION', 'THE NEXT STANDARD', 'CRAFTED TO EXCEL'],
    badge: 'NEW RELEASE',
    cta: 'SHOP THE COLLECTION',
    palette: { bgStart: '#0F172A', bgEnd: '#1E293B', accent: '#2563EB', badgeBg: '#FACC15', badgeText: '#0F172A', text: '#FFFFFF' },
    font: 'Montserrat'
  },
  'machinery-industrial': {
    compositions: ['monumental low-angle perspective, imposing scale', 'precision exploded component framing with technical schematics aesthetic', 'clean modern factory showroom floor with epoxy floor reflections'],
    lightings: ['dramatic cool industrial spotlights, high dynamic range metallic highlights', 'clean overhead LED linear lighting with deep directional shadows'],
    materials: ['heavy machined billet steel, brushed titanium components, carbon fiber weaves, laser-etched serials'],
    headlines: ['INDUSTRIAL POWER REDEFINED', 'UNRIVALED MECHANICAL MIGHT', 'PRECISION IN MOTION', 'BUILT FOR THE EXTREME'],
    badge: 'ISO 9001 CERTIFIED',
    cta: 'REQUEST TECHNICAL SPEC',
    palette: { bgStart: '#0B0F19', bgEnd: '#172033', accent: '#F97316', badgeBg: '#F97316', badgeText: '#FFFFFF', text: '#F8FAFC' },
    font: 'Space Grotesk'
  },
  'luxury-branding': {
    compositions: ['minimalist high-fashion editorial layout, ample serene breathing room', 'draped silk and Nero Marquina marble architectural podium', 'shallow depth of field with creamy bokeh and golden ratio placement'],
    lightings: ['soft wrap-around beauty dish lighting with gentle warm bounce', 'moody chiaroscuro illumination with gleaming 24k gold leaf highlights'],
    materials: ['polished obsidian, champagne gold hardware, hand-stitched fine leather, crystalline facets'],
    headlines: ['TIMELESS REFINEMENT', 'THE EPITOME OF ELEGANCE', 'BEYOND LUXURY', 'DEFINING EXCLUSIVITY'],
    badge: 'MAISON EDITION',
    cta: 'DISCOVER THE ATELIER',
    palette: { bgStart: '#09090B', bgEnd: '#1C1917', accent: '#D4AF37', badgeBg: '#D4AF37', badgeText: '#09090B', text: '#FAF5EE' },
    font: 'Cinzel'
  },
  'business-promotion': {
    compositions: ['clean executive grid composition with confident open top space', 'modern glass architectural backdrop with crisp geometric depth', 'balanced asymmetric corporate layout with subtle depth blur'],
    lightings: ['crisp natural daylight balanced with soft studio fill', 'clean modern architectural ambient illumination'],
    materials: ['frosted glass, brushed aluminum, matte architectural concrete, deep navy fabrics'],
    headlines: ['ACCELERATE YOUR GROWTH', 'STRATEGIC EXCELLENCE', 'SCALE WITHOUT LIMITS', 'BUILT FOR LEADERS'],
    badge: 'EXECUTIVE BRIEFING',
    cta: 'RESERVE YOUR SEAT',
    palette: { bgStart: '#0F172A', bgEnd: '#1E3A8A', accent: '#38BDF8', badgeBg: '#38BDF8', badgeText: '#0F172A', text: '#FFFFFF' },
    font: 'Inter'
  },
  'technology-saas': {
    compositions: ['futuristic holographic interface backdrop, sleek dark glass pedestal', 'abstract glowing fiber optic data streams flanking the central hero', 'clean floating perspective with subtle isometric grid alignment'],
    lightings: ['bi-color cyan and deep violet volumetric laser accents', 'subtle ambient neon glows illuminating metallic edges against deep space slate'],
    materials: ['matte dark polycarbonate, micro-grooved silicon textures, translucent optical glass'],
    headlines: ['POWERING THE FUTURE', 'SEAMLESS INTELLIGENCE', 'INTELLIGENT WORKFLOWS', 'NEXT-GEN ARCHITECTURE'],
    badge: 'AI-NATIVE PLATFORM',
    cta: 'START FREE TRIAL',
    palette: { bgStart: '#020617', bgEnd: '#1E1B4B', accent: '#38BDF8', badgeBg: '#2563EB', badgeText: '#FFFFFF', text: '#F8FAFC' },
    font: 'Space Grotesk'
  },
  'fashion-apparel': {
    compositions: ['editorial runway spotlight framing with rich architectural negative space', 'tactile linen studio backdrop with soft sculptural shadows', 'minimalist lookbook vertical framing'],
    lightings: ['warm diffused editorial window light with soft catchlights', 'crisp fashion strobe with subtle rim separation'],
    materials: ['woven cashmere, tailored wool, raw organic cotton, brushed brass hardware'],
    headlines: ['AUTUMN / WINTER CAPSULE', 'SCULPTED SILHOUETTES', 'EFFORTLESS FORM', 'THE NEW SEASON'],
    badge: 'LOOKBOOK 2026',
    cta: 'VIEW RUNWAY EDIT',
    palette: { bgStart: '#27201C', bgEnd: '#443730', accent: '#E7D8C9', badgeBg: '#E7D8C9', badgeText: '#1C1917', text: '#FAF7F5' },
    font: 'Playfair Display'
  },
  'food-restaurant': {
    compositions: ['overhead flat-lay with organic culinary ingredients', 'close-up 45-degree angle showcasing mouth-watering steam and texture', 'rustic dark wood table setting with soft linen and warm candlelight'],
    lightings: ['warm appetizing golden backlight highlighting glaze and moisture', 'diffused daylight with rich natural color vibrancy'],
    materials: ['glistening glaze, crisp artisan crust, fresh dew drops on micro-herbs, rich melting textures'],
    headlines: ['AN UNFORGETTABLE TASTE', 'ARTISAN FLAVORS', 'CRAFTED WITH PASSION', 'SAVOR THE EXTRAORDINARY'],
    badge: 'CHEF SPECIAL',
    cta: 'ORDER NOW • FREE DELIVERY',
    palette: { bgStart: '#1C110A', bgEnd: '#3F1D0B', accent: '#F59E0B', badgeBg: '#F59E0B', badgeText: '#1C110A', text: '#FFFBEB' },
    font: 'Playfair Display'
  },
  'real-estate': {
    compositions: ['twilight architectural wide-angle showcase with reflective infinity pool', 'sunlit minimalist penthouse interior with floor-to-ceiling glass', 'serene botanical courtyard framing'],
    lightings: ['golden hour warm interior glow contrasting deep twilight sky', 'natural architectural daylight'],
    materials: ['travertine limestone, warm oak timber, frameless glass, blackened bronze'],
    headlines: ['ARCHITECTURAL SANCTUARY', 'ELEVATED LIVING', 'PRIVATE RESIDENCES', 'BESPOKE MODERN ESTATES'],
    badge: 'EXCLUSIVE LISTING',
    cta: 'SCHEDULE PRIVATE TOUR',
    palette: { bgStart: '#18181B', bgEnd: '#27272A', accent: '#D4AF37', badgeBg: '#D4AF37', badgeText: '#18181B', text: '#FAFAFA' },
    font: 'Cinzel'
  },
  'automotive': {
    compositions: ['low dynamic three-quarter tracking shot in a sleek dark tunnel', 'rain-slicked asphalt reflections with aerodynamic silhouette lighting', 'minimalist concrete design studio turntable'],
    lightings: ['dramatic overhead lightblade reflections tracing body lines', 'electric cyan and amber rim light'],
    materials: ['liquid metallic paint, forged carbon fiber, anodized brake calipers, sculpted glass'],
    headlines: ['PURE ELECTRIC VELOCITY', 'SCULPTED BY AERODYNAMICS', 'ZERO COMPROMISE', 'THE FUTURE IN MOTION'],
    badge: 'FLAGSHIP EDITION',
    cta: 'BOOK TEST DRIVE',
    palette: { bgStart: '#090D16', bgEnd: '#1E293B', accent: '#EF4444', badgeBg: '#EF4444', badgeText: '#FFFFFF', text: '#FFFFFF' },
    font: 'Oswald'
  },
  'travel-tourism': {
    compositions: ['sweeping panoramic vista with misty alpine peaks and sunlit valley', 'serene turquoise coastal cove framed by limestone cliffs', 'immersive wanderlust perspective with clean sky space for headline'],
    lightings: ['golden sunrise rays piercing morning mist', 'crystal clear Mediterranean midday warmth'],
    materials: ['natural stone, sparkling turquoise water, warm cedar wood, crisp linen'],
    headlines: ['ESCAPE THE ORDINARY', 'CURATED EXPEDITIONS', 'BEYOND THE HORIZON', 'DISCOVER PURE WONDER'],
    badge: 'SEASONAL ESCAPES',
    cta: 'EXPLORE PACKAGES',
    palette: { bgStart: '#0C4A6E', bgEnd: '#0F172A', accent: '#38BDF8', badgeBg: '#FACC15', badgeText: '#0F172A', text: '#FFFFFF' },
    font: 'Montserrat'
  },
  'events-entertainment': {
    compositions: ['atmospheric stage beams cutting through holographic haze', 'kinetic neon wave geometry with dramatic center stage space', 'bold festival visual poster composition'],
    lightings: ['vibrant magenta, cyan, and ultraviolet concert volumetric spotlights', 'strobe rim highlights with deep shadow contrast'],
    materials: ['prismatic glass, glowing laser beams, matte obsidian stage'],
    headlines: ['LIVE IN CONCERT', 'ONE UNFORGETTABLE NIGHT', 'THE MAIN STAGE AWAITS', 'EXPERIENCE THE SOUND'],
    badge: 'VIP PASSES OPEN',
    cta: 'GET TICKETS NOW',
    palette: { bgStart: '#1E1B4B', bgEnd: '#4C1D95', accent: '#EC4899', badgeBg: '#FACC15', badgeText: '#0F172A', text: '#FFFFFF' },
    font: 'Bebas Neue'
  },
  'education': {
    compositions: ['clean modern studio workspace with subtle warm geometric shapes', 'inspiring academic composition with crisp open negative space', 'editorial knowledge aesthetic'],
    lightings: ['bright inviting daylight studio lighting', 'soft balanced softbox illumination'],
    materials: ['matte textured paper, warm oak desk, anodized aluminum, soft felt'],
    headlines: ['MASTER THE FUTURE', 'LEARN WITHOUT LIMITS', 'COHORT ENROLLMENT OPEN', 'BUILD REAL MASTERY'],
    badge: 'LIVE COHORT 2026',
    cta: 'APPLY FOR ADMISSION',
    palette: { bgStart: '#1E293B', bgEnd: '#0F172A', accent: '#2563EB', badgeBg: '#22C55E', badgeText: '#FFFFFF', text: '#FFFFFF' },
    font: 'Poppins'
  },
  'fitness-sports': {
    compositions: ['high-energy athletic studio backdrop with chalk dust and dramatic shadows', 'dynamic low-angle power composition on matte dark rubber floor', 'crisp sweat-glistening high-impact framing'],
    lightings: ['hard directional rim lighting emphasizing grit and strength', 'intense amber and slate contrast spotlights'],
    materials: ['knurled forged steel, matte carbon, textured athletic fabric, chalk mist'],
    headlines: ['BREAK EVERY BARRIER', 'UNLEASH YOUR PEAK', 'TRAIN WITH PURPOSE', 'NO EXCUSES. ONLY RESULTS.'],
    badge: 'PRO ATHLETE SERIES',
    cta: 'JOIN THE CHALLENGE',
    palette: { bgStart: '#09090B', bgEnd: '#27272A', accent: '#F97316', badgeBg: '#F97316', badgeText: '#FFFFFF', text: '#FFFFFF' },
    font: 'Bebas Neue'
  },
  'ecommerce': {
    compositions: ['clean high-converting pastel or dark studio pedestal with zero visual clutter', 'floating shadow-anchored hero showcase with crisp contrast zone', 'vibrant conversion-ready product stage'],
    lightings: ['even commercial e-commerce key light with glossy highlight sweep', 'crisp bright studio softbox lighting'],
    materials: ['smooth matte acrylic podium, frosted glass risers, clean seamless cyclorama'],
    headlines: ['LIMITED DROP LIVE', 'ELEVATE YOUR EVERYDAY', 'BESTSELLER RETURNED', 'EXCLUSIVE ONLINE OFFER'],
    badge: 'FREE SHIPPING',
    cta: 'ADD TO BAG NOW',
    palette: { bgStart: '#1E293B', bgEnd: '#334155', accent: '#2563EB', badgeBg: '#EF4444', badgeText: '#FFFFFF', text: '#FFFFFF' },
    font: 'Montserrat'
  },
  'seasonal-campaigns': {
    compositions: ['festive atmospheric studio backdrop with warm bokeh particles', 'sleek dark velvet and metallic ribbon campaign stage', 'bold seasonal retail centerpiece'],
    lightings: ['warm shimmering golden rim lighting with rich atmospheric depth', 'dramatic high-contrast sale spotlight'],
    materials: ['brushed gold foil, matte velvet, crystalline reflections, warm bokeh'],
    headlines: ['THE SEASONAL EVENT', 'UP TO 50% OFF', 'LIMITED TIME ONLY', 'CELEBRATE IN STYLE'],
    badge: 'FLASH EVENT',
    cta: 'UNLOCK OFFER NOW',
    palette: { bgStart: '#18181B', bgEnd: '#3F0E1D', accent: '#FACC15', badgeBg: '#EF4444', badgeText: '#FFFFFF', text: '#FFFFFF' },
    font: 'Bebas Neue'
  },
  'social-media': {
    compositions: ['high-contrast attention-grabbing thumbnail composition with bold color split', 'clean modern creator studio backdrop with depth separation', 'punchy viral framing'],
    lightings: ['split cyan and fiery orange rim lights for instant scroll-stop contrast', 'bright studio key light'],
    materials: ['sleek matte surfaces, vibrant neon edge glow, clean gradient backdrop'],
    headlines: ['THE BIG REVEAL', 'MUST WATCH NOW', 'NEW DROP ALERT', 'GAME CHANGER'],
    badge: 'NEW VIDEO',
    cta: 'WATCH FULL BREAKDOWN',
    palette: { bgStart: '#0F172A', bgEnd: '#1E1B4B', accent: '#F97316', badgeBg: '#F97316', badgeText: '#FFFFFF', text: '#FFFFFF' },
    font: 'Poppins'
  },
  'corporate-announcements': {
    compositions: ['minimalist modern architectural atrium with refined geometric depth', 'clean executive slate canvas with subtle light gradient', 'authoritative editorial portrait or brand showcase backdrop'],
    lightings: ['refined cool-warm architectural daylight', 'soft studio key light'],
    materials: ['brushed steel, smoked glass, fine matte paper texture'],
    headlines: ['CHARTING THE NEXT ERA', 'MILESTONE ANNOUNCEMENT', 'OFFICIAL PRESS RELEASE', 'BUILDING TOMORROW'],
    badge: 'OFFICIAL UPDATE',
    cta: 'READ FULL ANNOUNCEMENT',
    palette: { bgStart: '#0F172A', bgEnd: '#1E3A8A', accent: '#38BDF8', badgeBg: '#2563EB', badgeText: '#FFFFFF', text: '#F8FAFC' },
    font: 'Inter'
  },
  'minimalist-design': {
    compositions: ['Scandinavian Bauhaus composition with generous serene negative space', 'organic plaster arch and travertine plinth with soft morning shadow', 'ultra-clean monochrome balance'],
    lightings: ['soft diffused northern window light casting delicate organic shadows', 'calm warm ambient daylight'],
    materials: ['raw lime plaster, warm travertine stone, natural bleached oak, matte ceramic'],
    headlines: ['PURE ESSENTIAL FORM', 'QUIET LUXURY', 'LESS BUT BETTER', 'DESIGNED TO ENDURE'],
    badge: 'MINIMAL COLLECTION',
    cta: 'EXPLORE STUDIO',
    palette: { bgStart: '#F5F2EB', bgEnd: '#E7E0D3', accent: '#1C1917', badgeBg: '#1C1917', badgeText: '#FAF7F2', text: '#1C1917' },
    font: 'Playfair Display'
  }
};

async function callLiveLLM({ prompt, category, style, mode, width, height, customKey, provider }) {
  const target = (provider || '').toLowerCase();
  const geminiKey = target === 'gemini' ? (customKey || process.env.GEMINI_API_KEY) : (!customKey ? process.env.GEMINI_API_KEY : '');
  const openaiKey = target === 'openai' ? (customKey || process.env.OPENAI_API_KEY) : (!customKey ? process.env.OPENAI_API_KEY : '');
  const pollinationsKey = target === 'pollinations' ? (customKey || process.env.POLLINATIONS_API_KEY) : (!customKey ? process.env.POLLINATIONS_API_KEY : '');

  const sysPrompt = [
    'You are an award-winning commercial art director and graphic designer.',
    'Respond strictly with a single raw JSON object (no markdown fences) with these keys:',
    'enhancedPrompt (string: rich commercial photography/backdrop scene prompt WITHOUT embedded text/words, including lighting, materials, composition, and clean negative space for typography),',
    'negativePrompt (string),',
    'suggestedHeadline (string: 2-5 punchy uppercase words),',
    'suggestedSubtitle (string: 6-14 concise words),',
    'suggestedBadge (string: 1-3 short words),',
    'suggestedCta (string: 2-4 uppercase words),',
    'suggestedFont (one of: "Montserrat","Bebas Neue","Space Grotesk","Playfair Display","Cinzel","Oswald","Poppins","Inter"),',
    'palette (object with hex colors: bgStart, bgEnd, accent, badgeBg, badgeText, text).'
  ].join(' ');

  const userPrompt = `Concept: "${prompt || 'modern commercial product showcase'}". Category: ${category}. Visual Style: ${style}. Canvas: ${width || 1080}x${height || 1350}. Mode: ${mode || 'enhance'}.`;

  let rawText = null;
  let usedProvider = null;

  if (geminiKey) {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysPrompt }] },
          contents: [{ parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.7
          }
        })
      }
    );
    if (res.ok) {
      const data = await res.json();
      rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
      usedProvider = 'Google Gemini 2.5 Flash';
    }
  } else if (openaiKey) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        temperature: 0.7,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    if (res.ok) {
      const data = await res.json();
      rawText = data?.choices?.[0]?.message?.content || null;
      usedProvider = 'OpenAI GPT-4o mini';
    }
  } else if (pollinationsKey) {
    const res = await fetch('https://gen.pollinations.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pollinationsKey}`
      },
      body: JSON.stringify({
        model: 'openai',
        temperature: 0.7,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    if (res.ok) {
      const data = await res.json();
      rawText = data?.choices?.[0]?.message?.content || null;
      usedProvider = 'Pollinations AI Chat';
    }
  }

  if (!rawText) return null;
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  return { ...parsed, aiPowered: true, textProvider: usedProvider };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-custom-api-key, x-provider');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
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
    prompt = '',
    subject = '',
    category = 'product-advertising',
    style = 'commercial-advertising',
    mood = 'premium',
    colorPalette = '',
    mode = 'enhance',
    width = 1080,
    height = 1350,
    provider = ''
  } = body;

  const customKey = req.headers['x-custom-api-key'] || body.customApiKey || '';
  const targetProvider = req.headers['x-provider'] || provider;
  const vocab = CATEGORY_VOCABULARY[category] || CATEGORY_VOCABULARY['product-advertising'];
  const baseSubject = (subject || prompt || 'modern commercial product showcase').trim();

  // Attempt live LLM art-direction when an API key is available
  try {
    const llmResult = await callLiveLLM({
      prompt: baseSubject,
      category,
      style,
      mode,
      width,
      height,
      customKey,
      provider: targetProvider
    });

    if (llmResult && llmResult.enhancedPrompt) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          success: true,
          aiPowered: true,
          textProvider: llmResult.textProvider,
          originalPrompt: prompt,
          enhancedPrompt: llmResult.enhancedPrompt,
          negativePrompt: llmResult.negativePrompt || 'blurry, low quality, distorted text, watermark, artifacts',
          suggestedHeadline: llmResult.suggestedHeadline || vocab.headlines[0],
          suggestedSubtitle: llmResult.suggestedSubtitle || 'Engineered with precision and crafted for modern brands.',
          suggestedBadge: llmResult.suggestedBadge || vocab.badge,
          suggestedCta: llmResult.suggestedCta || vocab.cta,
          suggestedFont: llmResult.suggestedFont || vocab.font,
          palette: llmResult.palette || vocab.palette,
          category,
          style
        })
      );
    }
  } catch (err) {
    console.warn('Live LLM enhance fallback triggered:', err.message);
  }

  // Fallback: Rich 18-category commercial synthesizer
  const randComp = vocab.compositions[Math.floor(Math.random() * vocab.compositions.length)];
  const randLight = vocab.lightings[Math.floor(Math.random() * vocab.lightings.length)];
  const randMat = vocab.materials[Math.floor(Math.random() * vocab.materials.length)];
  const paletteDesc = colorPalette ? colorPalette.replace(/-/g, ' ') : `${vocab.palette.bgStart} & ${vocab.palette.accent}`;

  const enhancedPrompt = [
    `Masterpiece commercial poster visual of ${baseSubject}`,
    `Style: ${style.replace(/-/g, ' ')}, ${mood} mood`,
    `Composition: ${randComp}`,
    `Lighting: ${randLight}`,
    `Materials & Surface: ${randMat}`,
    `Color palette: ${paletteDesc}`,
    'Technical: professional commercial photography, 8k resolution, Hasselblad H6D-100c medium format, razor sharp focus, volumetric depth, pristine clean negative space designed for advertising typography, award-winning Cannes Lions visual direction'
  ].join(', ');

  const negativePrompt = 'distorted anatomy, low resolution, blurry, grainy, oversaturated, deformed edges, bad typography, embedded text, artifacts, watermark, jpeg compression, amateur, noisy, cropped';
  const suggestedHeadline = vocab.headlines[Math.floor(Math.random() * vocab.headlines.length)];

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  return res.end(
    JSON.stringify({
      success: true,
      aiPowered: false,
      textProvider: 'Commercial Art-Direction Synthesizer',
      originalPrompt: prompt,
      enhancedPrompt,
      negativePrompt,
      suggestedHeadline,
      suggestedSubtitle: 'Engineered with cutting-edge technology for discerning professionals.',
      suggestedBadge: vocab.badge,
      suggestedCta: vocab.cta,
      suggestedFont: vocab.font,
      palette: vocab.palette,
      category,
      style
    })
  );
};
