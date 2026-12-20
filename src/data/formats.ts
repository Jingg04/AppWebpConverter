import type { FormatCatalogEntry, FormatCategory, OutputFormat } from "@/types";

export const FORMAT_CATALOG: FormatCatalogEntry[] = [
  // Camera RAW (15)
  {
    ext: "ARW",
    name: "Sony Alpha RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Camera ISP Extractor",
    description: "Extracts full-resolution embedded ISP preview frames and EXIF metadata directly from Sony Alpha sensor containers.",
  },
  {
    ext: "CR2",
    name: "Canon RAW 2",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Camera ISP Extractor",
    description: "TIFF/IFD header scanner decodes high-detail Canon DSLR previews with authentic color calibration intact.",
  },
  {
    ext: "CR3",
    name: "Canon RAW 3",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "ISOBMFF & ISP Engine",
    description: "Scans ISO Base Media boxes in modern Canon EOS R files to extract crisp preview streams locally.",
  },
  {
    ext: "NEF",
    name: "Nikon Electronic Format",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Camera ISP Extractor",
    description: "Parses Nikon SubIFD structures to recover maximum-resolution previews from Z and D series bodies.",
  },
  {
    ext: "DNG",
    name: "Adobe Digital Negative",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Universal RAW Parser",
    description: "Supports universal DNG containers from Leica, DJI, Apple ProRAW, and Adobe Lightroom workflows.",
  },
  {
    ext: "RAF",
    name: "Fujifilm Camera RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "RAF Header Scanner",
    description: "Reads Fujifilm fixed-offset header pointers for instant Film Simulation preview extraction.",
  },
  {
    ext: "ORF",
    name: "Olympus Camera RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "TIFF-ISP Stream",
    description: "Extracts OM System / Olympus Micro Four Thirds ISP frames with zero server uploads.",
  },
  {
    ext: "RW2",
    name: "Panasonic Lumix RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Lumix ISP Stream",
    description: "Parses Panasonic RW2 preview offsets for Lumix S and G series stills locally in memory.",
  },
  {
    ext: "PEF",
    name: "Pentax Electronic File",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Pentax RAW Parser",
    description: "Decodes Pentax K-series TIFF-structured RAW containers with rapid local ISP extraction.",
  },
  {
    ext: "3FR",
    name: "Hasselblad 3F RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Medium Format ISP",
    description: "Handles large medium-format Hasselblad 3FR files locally with instant object URL cleanup.",
  },
  {
    ext: "FFF",
    name: "Hasselblad RAW Imacon",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Medium Format ISP",
    description: "Extracts calibrated composite previews from Hasselblad / Imacon archive RAW containers.",
  },
  {
    ext: "SRF",
    name: "Sony RAW File Legacy",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Sony Legacy ISP",
    description: "Legacy Cyber-shot and early Alpha RAW support via strict TIFF marker verification.",
  },
  {
    ext: "SR2",
    name: "Sony RAW 2",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Sony Legacy ISP",
    description: "Extracts embedded full-size previews from second-generation Sony SR2 camera captures.",
  },
  {
    ext: "NRW",
    name: "Nikon Coolpix RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Nikon Compact ISP",
    description: "Lightweight Nikon compact RAW decoding without cloud dependencies or external tools.",
  },
  {
    ext: "SRW",
    name: "Samsung Camera RAW",
    category: "raw",
    categoryLabel: "Camera RAW",
    engine: "Samsung NX Parser",
    description: "Scans Samsung NX RAW streams to output clean, web-ready WebP, PNG, JPEG, or AVIF assets.",
  },

  // Design & Pro (6)
  {
    ext: "PSD",
    name: "Adobe Photoshop Document",
    category: "design",
    categoryLabel: "Design & Pro",
    engine: "ag-psd WebAssembly",
    description: "Renders merged Photoshop composite layers directly inside browser memory with alpha support.",
  },
  {
    ext: "PSB",
    name: "Photoshop Large Document",
    category: "design",
    categoryLabel: "Design & Pro",
    engine: "ag-psd WebAssembly",
    description: "Opens oversized PSB design canvases locally and exports web-optimized derivatives.",
  },
  {
    ext: "TIFF",
    name: "Tagged Image File",
    category: "design",
    categoryLabel: "Design & Pro",
    engine: "UTIF.js Engine",
    description: "Decodes multi-channel print and archival TIFF images (LZW/Deflate) into crisp sRGB canvases.",
  },
  {
    ext: "TGA",
    name: "Truevision TARGA",
    category: "design",
    categoryLabel: "Design & Pro",
    engine: "Binary RLE Stream",
    description: "Decodes uncompressed and RLE-compressed 24/32-bit game textures with bottom-up orientation fix.",
  },
  {
    ext: "PPM",
    name: "Portable Pixmap",
    category: "design",
    categoryLabel: "Design & Pro",
    engine: "Binary NetPBM Parser",
    description: "Parses ASCII (P3) and binary (P6) RGB NetPBM streams with automatic dynamic-range scaling.",
  },
  {
    ext: "PGM",
    name: "Portable Graymap",
    category: "design",
    categoryLabel: "Design & Pro",
    engine: "Binary NetPBM Parser",
    description: "Converts grayscale ASCII (P2) and binary (P5) scientific images into compact web formats.",
  },

  // Modern & Vector (5)
  {
    ext: "SVG",
    name: "Scalable Vector Graphics",
    category: "modern",
    categoryLabel: "Modern & Vector",
    engine: "Dynamic Vector Scaler up to 2400px",
    description: "Sanitizes scripts/events then supersamples vector artwork up to 2400px before raster encoding.",
  },
  {
    ext: "SVGZ",
    name: "Compressed SVG",
    category: "modern",
    categoryLabel: "Modern & Vector",
    engine: "Vector Scaler",
    description: "Decompresses gzip-wrapped SVGZ streams via DecompressionStream before safe vector rasterization.",
  },
  {
    ext: "HEIC",
    name: "Apple High Efficiency",
    category: "modern",
    categoryLabel: "Modern & Vector",
    engine: "heic2any Codec",
    description: "Unwraps iPhone/iPad HEVC photo containers locally into lossless PNG intermediates for encoding.",
  },
  {
    ext: "HEIF",
    name: "High Efficiency Image Format",
    category: "modern",
    categoryLabel: "Modern & Vector",
    engine: "heic2any Codec",
    description: "Client-side ISO-HEIF container decoder with automatic browser-native decode fallback.",
  },
  {
    ext: "HIF",
    name: "10-bit HDR Image File",
    category: "modern",
    categoryLabel: "Modern & Vector",
    engine: "heic2any Codec",
    description: "Handles modern Canon/Sony 10-bit HIF stills entirely inside the browser sandbox.",
  },

  // Standard Web (6)
  {
    ext: "WEBP",
    name: "Google WebP",
    category: "standard",
    categoryLabel: "Standard Web",
    engine: "Native Canvas Codec",
    description: "Hardware-accelerated decoding and lossy/lossless encoding with full alpha transparency and EXIF.",
  },
  {
    ext: "PNG",
    name: "Portable Network Graphics",
    category: "standard",
    categoryLabel: "Standard Web",
    engine: "Native Canvas Codec",
    description: "Bit-exact lossless raster format preserving crisp typography, UI icons, and 8-bit alpha channels.",
  },
  {
    ext: "JPEG",
    name: "Joint Photographic Experts",
    category: "standard",
    categoryLabel: "Standard Web",
    engine: "Native Canvas Codec",
    description: "Universal photographic codec with fast progressive decoding and optional EXIF retention.",
  },
  {
    ext: "AVIF",
    name: "AV1 Image File Format",
    category: "standard",
    categoryLabel: "Standard Web",
    engine: "Native / Fallback Codec",
    description: "Next-generation AV1 compression with automatic WebP fallback on browsers without AVIF encode.",
  },
  {
    ext: "GIF",
    name: "Graphics Interchange",
    category: "standard",
    categoryLabel: "Standard Web",
    engine: "Browser Native",
    description: "Decodes indexed palette graphics and raster frames cleanly into modern low-footprint outputs.",
  },
  {
    ext: "BMP",
    name: "Windows Bitmap",
    category: "standard",
    categoryLabel: "Standard Web",
    engine: "Browser Native",
    description: "Dramatically compresses uncompressed bitmap captures by 85–95% into WebP, AVIF, or JPEG.",
  },
];

export const RAW_EXTENSIONS = new Set([
  "arw", "cr2", "cr3", "nef", "dng", "raf", "orf", "rw2",
  "pef", "3fr", "fff", "srf", "sr2", "nrw", "srw", "raw",
]);

export const DESIGN_EXTENSIONS = new Set([
  "psd", "psb", "tif", "tiff", "tga", "targa", "ppm", "pgm", "pbm", "pnm",
]);

export const MODERN_EXTENSIONS = new Set([
  "svg", "svgz", "heic", "heif", "hif",
]);

export const STANDARD_EXTENSIONS = new Set([
  "webp", "png", "jpg", "jpeg", "jfif", "avif", "gif", "bmp", "ico",
]);

export const ACCEPTED_EXTENSIONS = new Set([
  ...RAW_EXTENSIONS,
  ...DESIGN_EXTENSIONS,
  ...MODERN_EXTENSIONS,
  ...STANDARD_EXTENSIONS,
]);

export const VIDEO_EXTENSIONS = new Set([
  "mp4", "m4v", "webm", "mov", "mkv", "avi", "flv", "wmv", "ts", "3gp", "ogv",
]);

export const CATEGORY_COUNTS: Record<"all" | FormatCategory, number> = {
  all: FORMAT_CATALOG.length, // 32
  raw: FORMAT_CATALOG.filter((f) => f.category === "raw").length, // 15
  design: FORMAT_CATALOG.filter((f) => f.category === "design").length, // 6
  modern: FORMAT_CATALOG.filter((f) => f.category === "modern").length, // 5
  standard: FORMAT_CATALOG.filter((f) => f.category === "standard").length, // 6
};

export const FORMAT_HELPERS: Record<OutputFormat, string> = {
  webp: "WebP: Recommended modern format delivering ~35% smaller files than JPEG with alpha transparency.",
  png: "PNG: Lossless pixel-exact output ideal for UI screenshots, logos, sharp text, and transparent overlays.",
  jpeg: "JPEG: Universal photographic compatibility with tunable quality; strips transparency onto a solid canvas.",
  avif: "AVIF: Next-gen AV1 encoding for maximum compression ratios (falls back to WebP if unsupported).",
};

export const UPLOAD_FORMAT_TAGS = [
  "Sony ARW",
  "Canon CR2/CR3",
  "Nikon NEF",
  "Adobe DNG",
  "PSD",
  "HEIC",
  "SVG",
  "TIFF",
];
