#!/usr/bin/env node
/**
 * Generates solid-color PNG placeholders + catalog.json for the local photo bank.
 * No AI image generation — deterministic programmatic PNGs only (license-safe).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BANK = join(ROOT, "bank");

/** @type {Array<{ id: string; sport: string; terrain: string; color: string; description: string; width?: number; height?: number }>} */
const PLACEHOLDERS = [
  {
    id: "trail-mountain-01",
    sport: "trail",
    terrain: "mountain",
    color: "#4A6741",
    description: "Solid placeholder — trail / mountain ridge tones",
  },
  {
    id: "trail-forest-01",
    sport: "trail",
    terrain: "forest",
    color: "#2F4F3A",
    description: "Solid placeholder — trail / forest canopy tones",
  },
  {
    id: "trail-alpine-01",
    sport: "trail",
    terrain: "alpine",
    color: "#6B7C8A",
    description: "Solid placeholder — trail / alpine rock tones",
  },
  {
    id: "running-road-01",
    sport: "running",
    terrain: "road",
    color: "#5C5C5C",
    description: "Solid placeholder — running / asphalt tones",
  },
  {
    id: "running-park-01",
    sport: "running",
    terrain: "park",
    color: "#5A7D4E",
    description: "Solid placeholder — running / park green tones",
  },
  {
    id: "hiking-mountain-01",
    sport: "hiking",
    terrain: "mountain",
    color: "#7A6A4F",
    description: "Solid placeholder — hiking / mountain earth tones",
  },
  {
    id: "hiking-coastal-01",
    sport: "hiking",
    terrain: "coastal",
    color: "#3E6B7A",
    description: "Solid placeholder — hiking / coastal blue-gray tones",
  },
  {
    id: "hiking-forest-01",
    sport: "hiking",
    terrain: "forest",
    color: "#355E3B",
    description: "Solid placeholder — hiking / forest tones",
  },
  {
    id: "cycling-road-01",
    sport: "cycling",
    terrain: "road",
    color: "#4A4A4A",
    description: "Solid placeholder — cycling / road surface tones",
  },
  {
    id: "cycling-gravel-01",
    sport: "cycling",
    terrain: "gravel",
    color: "#8A7B6A",
    description: "Solid placeholder — cycling / gravel tones",
  },
  {
    id: "cycling-countryside-01",
    sport: "cycling",
    terrain: "countryside",
    color: "#6B8F5E",
    description: "Solid placeholder — cycling / countryside tones",
  },
];

const WIDTH = 1280;
const HEIGHT = 720;

function parseHex(hex) {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
    }
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Minimal RGB PNG (no deps). */
function encodePng(width, height, rgb) {
  const [r, g, b] = rgb;
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const photos = [];

for (const p of PLACEHOLDERS) {
  const width = p.width ?? WIDTH;
  const height = p.height ?? HEIGHT;
  const filename = `${p.id}.png`;
  const dir = join(BANK, p.sport, p.terrain);
  mkdirSync(dir, { recursive: true });

  const pngPath = join(dir, filename);
  const png = encodePng(width, height, parseHex(p.color));
  writeFileSync(pngPath, png);

  const meta = {
    id: p.id,
    sport: p.sport,
    terrain: p.terrain,
    filename,
    width,
    height,
    color: p.color,
    license: "generated-placeholder",
    attribution: "Programmatic solid-color placeholder — Fake Athlete photo bank",
    source: "solid-placeholder",
    description: p.description,
  };

  writeFileSync(
    join(dir, `${p.id}.json`),
    `${JSON.stringify(meta, null, 2)}\n`,
  );
  photos.push(meta);
  console.log(`wrote ${p.sport}/${p.terrain}/${filename} (${png.length} bytes)`);
}

const catalog = {
  version: 1,
  generatedAt: new Date().toISOString(),
  note: "Local Activity Photo bank. Solid-color placeholders only in v1 — no AI generation. Replace or extend with license-safe stock under the same schema.",
  photos,
};

writeFileSync(join(BANK, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
writeFileSync(
  join(BANK, "README.md"),
  `# Photo bank

Local stock/placeholder images keyed by **sport** × **terrain**.

- MVP sports: \`trail\`, \`running\`, \`hiking\`, \`cycling\`
- Current assets: solid-color PNGs (\`source: solid-placeholder\`) — license-safe, not AI-generated
- Index: [\`catalog.json\`](./catalog.json)
- Sidecar metadata: \`<id>.json\` next to each PNG

See the package [README](../README.md) for assignment into Shared State activity folders.
`,
);

console.log(`catalog: ${photos.length} photos → bank/catalog.json`);
