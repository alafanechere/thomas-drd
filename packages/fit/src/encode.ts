import { Encoder, Profile, Utils, type Mesg } from "@garmin/fitsdk";
import { SPORT_PROFILES } from "./sports.js";
import type { ResolvedTrack } from "./track.js";
import type { MvpSport } from "./types.js";

/** Degrees → FIT semicircles. */
export function degreesToSemicircles(degrees: number): number {
  return Math.round(degrees * (2 ** 31 / 180));
}

function write(encoder: Encoder, mesgNum: number, fields: Record<string, unknown>): void {
  // SDK typings expose only base Mesg fields; runtime encoder accepts profile fields.
  encoder.onMesg(mesgNum, fields as Mesg);
}

/**
 * Encode a resolved track into a valid FIT Activity file (Uint8Array).
 * Messages follow Garmin best practices: file_id, device_info, timer events,
 * records, lap, session, activity.
 */
export function encodeActivityFit(sport: MvpSport, track: ResolvedTrack): Uint8Array {
  const profile = SPORT_PROFILES[sport];
  const startTime = Utils.convertDateToDateTime(track.startTime);
  const endTime = Utils.convertDateToDateTime(track.endTime);
  const localOffsetSec = -track.startTime.getTimezoneOffset() * 60;
  const elapsed = track.durationSec;

  const encoder = new Encoder();

  write(encoder, Profile.MesgNum.FILE_ID, {
    type: "activity",
    manufacturer: "development",
    product: 1,
    timeCreated: startTime,
    serialNumber: 4_201_337,
  });

  write(encoder, Profile.MesgNum.DEVICE_INFO, {
    deviceIndex: "creator",
    manufacturer: "development",
    product: 1,
    productName: "thomas-drd/fit",
    serialNumber: 4_201_337,
    softwareVersion: 1.0,
    timestamp: startTime,
  });

  write(encoder, Profile.MesgNum.EVENT, {
    timestamp: startTime,
    event: "timer",
    eventType: "start",
  });

  let sumHr = 0;
  let sumCadence = 0;
  let sumPower = 0;
  let nHr = 0;
  let nCadence = 0;
  let nPower = 0;
  let maxSpeed = 0;
  let maxHr = 0;

  for (const p of track.points) {
    const ts = Utils.convertDateToDateTime(p.timestamp);
    const record: Record<string, unknown> = {
      timestamp: ts,
      positionLat: degreesToSemicircles(p.lat),
      positionLong: degreesToSemicircles(p.lon),
      distance: p.distanceM,
      enhancedSpeed: p.speedMps,
      enhancedAltitude: p.elevationM,
      heartRate: clampUint8(p.heartRateBpm),
    };

    if (p.cadenceRpm !== undefined) {
      record.cadence = clampUint8(p.cadenceRpm);
      sumCadence += p.cadenceRpm;
      nCadence++;
    }
    if (p.powerW !== undefined) {
      record.power = Math.max(0, Math.round(p.powerW));
      sumPower += p.powerW;
      nPower++;
    }

    sumHr += p.heartRateBpm;
    nHr++;
    maxHr = Math.max(maxHr, p.heartRateBpm);
    maxSpeed = Math.max(maxSpeed, p.speedMps);

    write(encoder, Profile.MesgNum.RECORD, record);
  }

  write(encoder, Profile.MesgNum.EVENT, {
    timestamp: endTime,
    event: "timer",
    eventType: "stopAll",
  });

  write(encoder, Profile.MesgNum.LAP, {
    messageIndex: 0,
    timestamp: endTime,
    startTime,
    totalElapsedTime: elapsed,
    totalTimerTime: elapsed,
    totalDistance: track.distanceM,
    totalAscent: track.elevationGainM,
    sport: profile.fitSport,
    subSport: profile.fitSubSport,
    avgHeartRate: nHr ? clampUint8(sumHr / nHr) : undefined,
    maxHeartRate: nHr ? clampUint8(maxHr) : undefined,
    avgCadence: nCadence ? clampUint8(sumCadence / nCadence) : undefined,
    avgPower: nPower ? Math.round(sumPower / nPower) : undefined,
    enhancedAvgSpeed: elapsed > 0 ? track.distanceM / elapsed : 0,
    enhancedMaxSpeed: maxSpeed,
    event: "lap",
    eventType: "stop",
  });

  write(encoder, Profile.MesgNum.SESSION, {
    messageIndex: 0,
    timestamp: endTime,
    startTime,
    totalElapsedTime: elapsed,
    totalTimerTime: elapsed,
    totalDistance: track.distanceM,
    totalAscent: track.elevationGainM,
    sport: profile.fitSport,
    subSport: profile.fitSubSport,
    firstLapIndex: 0,
    numLaps: 1,
    avgHeartRate: nHr ? clampUint8(sumHr / nHr) : undefined,
    maxHeartRate: nHr ? clampUint8(maxHr) : undefined,
    avgCadence: nCadence ? clampUint8(sumCadence / nCadence) : undefined,
    avgPower: nPower ? Math.round(sumPower / nPower) : undefined,
    enhancedAvgSpeed: elapsed > 0 ? track.distanceM / elapsed : 0,
    enhancedMaxSpeed: maxSpeed,
    event: "session",
    eventType: "stop",
  });

  write(encoder, Profile.MesgNum.ACTIVITY, {
    timestamp: endTime,
    numSessions: 1,
    localTimestamp: endTime + localOffsetSec,
    totalTimerTime: elapsed,
    type: "manual",
    event: "activity",
    eventType: "stop",
  });

  return encoder.close();
}

function clampUint8(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}
