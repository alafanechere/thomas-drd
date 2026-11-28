import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  BankEntry,
  Catalog,
  MvpSport,
  PhotoMeta,
  Terrain,
} from "./types.js";
import { MVP_SPORTS, TERRAINS } from "./types.js";

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Default bank directory shipped with this package. */
export function defaultBankRoot(): string {
  return join(PACKAGE_ROOT, "bank");
}

export function isMvpSport(value: string): value is MvpSport {
  return (MVP_SPORTS as readonly string[]).includes(value);
}

export function isTerrain(value: string): value is Terrain {
  return (TERRAINS as readonly string[]).includes(value);
}

export function loadCatalog(bankRoot: string = defaultBankRoot()): Catalog {
  const catalogPath = join(bankRoot, "catalog.json");
  if (!existsSync(catalogPath)) {
    throw new Error(
      `Photo bank catalog not found at ${catalogPath}. Run \`npm run generate-placeholders\` in packages/photos.`,
    );
  }
  const raw = JSON.parse(readFileSync(catalogPath, "utf8")) as Catalog;
  if (raw.version !== 1 || !Array.isArray(raw.photos)) {
    throw new Error(`Invalid catalog at ${catalogPath}`);
  }
  return raw;
}

export function listBankEntries(
  bankRoot: string = defaultBankRoot(),
): BankEntry[] {
  const catalog = loadCatalog(bankRoot);
  return catalog.photos.map((photo) => toBankEntry(photo, bankRoot));
}

export function toBankEntry(photo: PhotoMeta, bankRoot: string): BankEntry {
  const relativePath = `${photo.sport}/${photo.terrain}/${photo.filename}`;
  return {
    ...photo,
    relativePath,
    absolutePath: join(bankRoot, photo.sport, photo.terrain, photo.filename),
  };
}

export interface QueryBankOptions {
  sport?: MvpSport;
  terrain?: Terrain;
  bankRoot?: string;
}

/** Filter bank entries by sport and optional terrain. */
export function queryBank(options: QueryBankOptions = {}): BankEntry[] {
  const bankRoot = options.bankRoot ?? defaultBankRoot();
  let entries = listBankEntries(bankRoot);
  if (options.sport) {
    entries = entries.filter((e) => e.sport === options.sport);
  }
  if (options.terrain) {
    entries = entries.filter((e) => e.terrain === options.terrain);
  }
  return entries;
}

/**
 * Stable hash for deterministic photo picks (same seed → same order).
 */
export function hashSeed(seed: string | number): number {
  const s = String(seed);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic shuffle (Fisher–Yates with mulberry32). */
export function seededShuffle<T>(items: T[], seed: string | number): T[] {
  const out = items.slice();
  let state = hashSeed(seed);
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const a = out[i]!;
    const b = out[j]!;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

/**
 * Pick up to `count` bank entries matching sport (and optional terrain).
 * Falls back to same sport / any terrain when the terrain slice is empty.
 */
export function selectPhotos(options: {
  sport: MvpSport;
  terrain?: Terrain;
  count?: number;
  seed?: string | number;
  bankRoot?: string;
}): BankEntry[] {
  const count = Math.max(0, options.count ?? 1);
  if (count === 0) return [];

  let pool = queryBank({
    sport: options.sport,
    terrain: options.terrain,
    bankRoot: options.bankRoot,
  });

  if (pool.length === 0 && options.terrain) {
    pool = queryBank({ sport: options.sport, bankRoot: options.bankRoot });
  }

  if (pool.length === 0) {
    throw new Error(
      `No photos in bank for sport="${options.sport}"` +
        (options.terrain ? ` terrain="${options.terrain}"` : ""),
    );
  }

  const seed = options.seed ?? `${options.sport}:${options.terrain ?? "*"}`;
  const ordered = seededShuffle(pool, seed);
  const picked: BankEntry[] = [];
  for (let i = 0; i < count; i++) {
    picked.push(ordered[i % ordered.length]!);
  }
  return picked;
}
