/** MVP sports (spec §13). */
export const MVP_SPORTS = ["trail", "running", "hiking", "cycling"] as const;
export type MvpSport = (typeof MVP_SPORTS)[number];

/** Terrain tags used to organize the local photo bank. */
export const TERRAINS = [
  "mountain",
  "forest",
  "road",
  "park",
  "coastal",
  "gravel",
  "alpine",
  "countryside",
] as const;
export type Terrain = (typeof TERRAINS)[number];

/**
 * Metadata for one bank image.
 * Placeholders are solid-color PNGs (not AI-generated); real stock may be added later under the same schema.
 */
export interface PhotoMeta {
  id: string;
  sport: MvpSport;
  terrain: Terrain;
  filename: string;
  width: number;
  height: number;
  /** Hex fill used for solid placeholders (e.g. "#3D6B4F"). */
  color: string;
  license: "CC0-1.0" | "public-domain" | "generated-placeholder";
  attribution?: string;
  /** Always a local bank asset — never AI generation in v1. */
  source: "solid-placeholder" | "stock";
  description: string;
}

export interface BankEntry extends PhotoMeta {
  /** Absolute path to the image file. */
  absolutePath: string;
  /** Path relative to the bank root (posix-style). */
  relativePath: string;
}

export interface Catalog {
  version: 1;
  generatedAt: string;
  note: string;
  photos: PhotoMeta[];
}

export type AssignMode = "copy" | "symlink";

export interface AssignOptions {
  /** Path to `timeline/activities/<activity-id>/`. */
  activityDir: string;
  sport: MvpSport;
  terrain?: Terrain;
  /** Number of photos to attach (default 1). */
  count?: number;
  /** Deterministic selection seed (activity id is a good choice). */
  seed?: string | number;
  /** Copy files (default) or symlink into `photos/`. */
  mode?: AssignMode;
  /** Override bank root (defaults to package `bank/`). */
  bankRoot?: string;
  /** If false, do not merge refs into `meta.json` (default true). */
  updateMeta?: boolean;
}

export interface AssignedPhoto {
  id: string;
  /** Path relative to the activity folder, e.g. `photos/trail-mountain-01.png`. */
  path: string;
  sport: MvpSport;
  terrain: Terrain;
  source: PhotoMeta["source"];
  license: PhotoMeta["license"];
}

export interface AssignResult {
  photos: AssignedPhoto[];
  photosDir: string;
  metaPath: string;
  metaUpdated: boolean;
}
