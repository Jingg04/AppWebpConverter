export interface GuideArticle {
  id: string;
  eyebrow: string;
  title: string;
  readTime: string;
  summary: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }>;
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export const LEARNING_GUIDES: GuideArticle[] = [
  {
    id: "webp-vs-png-vs-jpg",
    eyebrow: "FORMAT COMPARISON",
    title: "WebP vs PNG vs JPG: Which Image Format Is Best?",
    readTime: "4 min read",
    summary:
      "Understand exact compression ratios, transparency trade-offs, and browser codec behavior to pick the optimal target format every time.",
    sections: [
      {
        heading: "When WebP Wins (Default Choice)",
        paragraphs: [
          "WebP combines predictive intra-frame coding derived from VP8 with entropy-optimized lossless modes. On photographs, lossy WebP at 80–85% quality routinely achieves 25–34% smaller payloads than JPEG at identical SSIM perceptual similarity.",
          "Unlike JPEG, WebP also supports an 8-bit alpha channel in both lossy and lossless modes — letting you replace multi-megabyte transparent PNG hero illustrations with dramatically lighter files.",
        ],
        bullets: [
          "Lossy WebP (82%): Best general default for hero banners, product cards, and editorial photos.",
          "Lossless WebP: ~26% smaller than PNG while remaining bit-for-bit identical.",
          "Universal support: Supported across Chrome, Edge, Safari, Firefox, iOS, and Android.",
        ],
      },
      {
        heading: "When to Choose PNG, JPEG, or AVIF",
        paragraphs: [
          "Choose PNG when strict pixel accuracy matters for archival masters, thin vector-style diagrams, or pipelines that specifically require PNG input.",
          "Choose JPEG for legacy email clients, print portals, or CMS plugins that reject newer MIME types. Choose AVIF when targeting maximum savings on modern browsers — Lucky Convertor automatically falls back to WebP if your browser lacks AVIF encoding.",
        ],
      },
    ],
  },
  {
    id: "convert-camera-raw-in-browser",
    eyebrow: "RAW WORKFLOW",
    title: "How to Convert Camera RAW (ARW, CR2, NEF, DNG) in Browser",
    readTime: "5 min read",
    summary:
      "Learn how Lucky Convertor extracts camera-calibrated full-resolution ISP previews locally in milliseconds without uploading multi-gigabyte shoots.",
    sections: [
      {
        heading: "Why Local RAW Extraction Is Instant",
        paragraphs: [
          "Every modern Camera RAW container (Sony ARW, Canon CR2/CR3, Nikon NEF, Adobe DNG, Fujifilm RAF, Olympus ORF, Panasonic RW2, and Pentax PEF) embeds a camera-calibrated JPEG preview rendered by the body's internal image signal processor (ISP).",
          "Instead of waiting minutes to upload a 40 MB RAW file to a remote cloud server, Lucky Convertor reads TIFF/IFD tags and ISOBMFF boxes directly in an ArrayBuffer, selects the largest verified JPEG preview, preserves optional exposure EXIF, and encodes straight to WebP, PNG, JPEG, or AVIF.",
        ],
      },
      {
        heading: "Privacy & GPS Metadata Hygiene",
        paragraphs: [
          "Field photographers frequently shoot with embedded geolocation tags. In Advanced Settings, enable Preserve EXIF alongside Strip GPS Coordinates to keep camera model, lens, ISO, and shutter metadata intact while scrubbing exact coordinates before publishing.",
        ],
        bullets: [
          "Zero uploads: Raw files stay strictly inside local browser memory.",
          "Instant cleanup: Temporary ArrayBuffers and Object URLs are revoked immediately after removal.",
          "Batch ready: Drop entire camera card folders with Upload Folder and export a single ZIP archive.",
        ],
      },
    ],
  },
  {
    id: "core-web-vitals-lcp-cls",
    eyebrow: "WEB PERFORMANCE",
    title: "Optimizing Images for Core Web Vitals (LCP & CLS)",
    readTime: "6 min read",
    summary:
      "Practical steps to shave seconds off Largest Contentful Paint and eliminate Cumulative Layout Shift using right-sized WebP/AVIF assets.",
    sections: [
      {
        heading: "Shrinking Your LCP Element",
        paragraphs: [
          "On most content and e-commerce sites, the Largest Contentful Paint (LCP) element is the above-the-fold hero photograph. Shipping a 4.8 MB raw PNG or uncompressed DSLR JPEG forces mobile visitors to wait seconds before painting finishes.",
          "Converting hero assets to 82% WebP and setting a max-width constraint (for example 1920px or 1600px in Advanced Settings) typically drops transfer size by 75–90% with no visible loss on Retina screens.",
        ],
      },
      {
        heading: "Preventing Cumulative Layout Shift (CLS)",
        paragraphs: [
          "Always pair your converted files with explicit width and height attributes — or CSS aspect-ratio — matching the pixel dimensions displayed in Lucky Convertor's Compare Metrics Bar so the browser reserves exact layout space before decoding finishes.",
        ],
        bullets: [
          "Export exact intrinsic dimensions from the Compare Metrics Bar.",
          "Keep Auto Optimize enabled to avoid inflating already-tiny images.",
          "Use Keep original if larger so re-encoding never regresses byte size.",
        ],
      },
    ],
  },
];

export const FAQ_ITEMS: FaqEntry[] = [
  {
    question: "Is this image converter completely free and private?",
    answer:
      "Yes. Lucky Convertor runs 100% client-side using Web Workers, HTML5 Canvas/OffscreenCanvas, and WebAssembly. Your images and videos never leave your device, there are no server uploads, no cloud queues, and no daily quotas.",
  },
  {
    question: "How does converting JPG to WebP improve website speed?",
    answer:
      "Lossy WebP delivers roughly 25–34% smaller files than equivalent-quality JPEG images while keeping sharp detail. Smaller hero images reduce transfer bytes, improve Largest Contentful Paint (LCP), lower mobile bandwidth usage, and boost user retention.",
  },
  {
    question: "Can I convert Camera RAW files like Sony ARW, Canon CR2, or Nikon NEF?",
    answer:
      "Yes. Lucky Convertor includes a local binary TIFF/IFD, RAF, and ISOBMFF parser covering 15 Camera RAW formats including ARW, CR2, CR3, NEF, DNG, RAF, ORF, RW2, PEF, 3FR, FFF, SRF, SR2, NRW, and SRW. Full-resolution ISP previews are extracted in milliseconds right inside your browser.",
  },
  {
    question: "Will converting PNG to WebP preserve transparency?",
    answer:
      "Yes. WebP natively supports an 8-bit alpha channel in both lossy and lossless modes, so transparent logos, cutouts, and UI icons stay crisp with clean edges. Toggle the Transparency button in the Compare Inspector to verify alpha channels over a checkerboard.",
  },
  {
    question: "What is the recommended compression quality setting for WebP?",
    answer:
      "82% is the balanced sweet spot for most photographs, editorial imagery, and product cards — visually indistinguishable from the original at a fraction of the byte weight. Use 92% or Lossless for sharp screenshots, typography, and archival masters, or 60% for aggressive thumbnail savings.",
  },
  {
    question: "Are all modern web browsers compatible with WebP?",
    answer:
      "Yes. WebP is supported natively across Chrome, Edge, Firefox, Safari (macOS & iOS), Opera, Brave, and Arc, covering over 97% of global web traffic. Lucky Convertor also supports PNG, JPEG, and AVIF (with automatic WebP fallback where AVIF encoding isn't available).",
  },
];
