import type { MvpSport } from "./types.js";

export interface SportProfile {
  fitSport: string;
  fitSubSport: string;
  /** Default distance (m) when synthesizing. */
  defaultDistanceM: number;
  /** Default duration (s) when synthesizing. */
  defaultDurationSec: number;
  /** Typical pace m/s for synth speed. */
  typicalSpeedMps: number;
  /** Default climb (m). */
  defaultElevationGainM: number;
  includeCadence: boolean;
  includePower: boolean;
  /** Base HR for synth sine wave. */
  hrBase: number;
  hrAmplitude: number;
  cadenceBase: number;
  cadenceAmplitude: number;
  powerBase: number;
  powerAmplitude: number;
}

export const SPORT_PROFILES: Record<MvpSport, SportProfile> = {
  running: {
    fitSport: "running",
    fitSubSport: "generic",
    defaultDistanceM: 10_000,
    defaultDurationSec: 50 * 60,
    typicalSpeedMps: 10_000 / (50 * 60),
    defaultElevationGainM: 80,
    includeCadence: true,
    includePower: false,
    hrBase: 145,
    hrAmplitude: 20,
    cadenceBase: 170,
    cadenceAmplitude: 8,
    powerBase: 0,
    powerAmplitude: 0,
  },
  trail: {
    fitSport: "running",
    fitSubSport: "trail",
    defaultDistanceM: 15_000,
    defaultDurationSec: 90 * 60,
    typicalSpeedMps: 15_000 / (90 * 60),
    defaultElevationGainM: 600,
    includeCadence: true,
    includePower: false,
    hrBase: 150,
    hrAmplitude: 25,
    cadenceBase: 160,
    cadenceAmplitude: 12,
    powerBase: 0,
    powerAmplitude: 0,
  },
  hiking: {
    fitSport: "hiking",
    fitSubSport: "generic",
    defaultDistanceM: 12_000,
    defaultDurationSec: 3 * 60 * 60,
    typicalSpeedMps: 12_000 / (3 * 60 * 60),
    defaultElevationGainM: 700,
    includeCadence: false,
    includePower: false,
    hrBase: 115,
    hrAmplitude: 18,
    cadenceBase: 0,
    cadenceAmplitude: 0,
    powerBase: 0,
    powerAmplitude: 0,
  },
  cycling: {
    fitSport: "cycling",
    fitSubSport: "road",
    defaultDistanceM: 40_000,
    defaultDurationSec: 90 * 60,
    typicalSpeedMps: 40_000 / (90 * 60),
    defaultElevationGainM: 450,
    includeCadence: true,
    includePower: true,
    hrBase: 140,
    hrAmplitude: 22,
    cadenceBase: 85,
    cadenceAmplitude: 10,
    powerBase: 180,
    powerAmplitude: 40,
  },
};

export function isMvpSport(value: string): value is MvpSport {
  return value === "trail" || value === "running" || value === "hiking" || value === "cycling";
}
