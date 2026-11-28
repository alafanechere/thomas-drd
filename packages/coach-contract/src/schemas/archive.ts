import { z } from "zod";
import { MvpSportSchema } from "./mvp-sports.js";
import { IsoDateSchema } from "./present-cursor.js";

/** One row in `reference/activity-archive/activities.json` (seed for Coach). */
export const ArchiveActivitySchema = z
  .object({
    id: z.string().min(1),
    sport: z.string().min(1),
    date: IsoDateSchema,
    distanceM: z.number().nonnegative().optional(),
    durationS: z.number().nonnegative().optional(),
    elevationGainM: z.number().optional(),
    paceSecPerKm: z.number().positive().optional(),
    speedMps: z.number().positive().optional(),
    geoZone: z.string().optional(),
    routeHints: z.array(z.string()).optional(),
  })
  .passthrough();

export type ArchiveActivity = z.infer<typeof ArchiveActivitySchema>;

export const ActivityArchiveFileSchema = z
  .object({
    version: z.literal(1).default(1),
    activities: z.array(ArchiveActivitySchema),
  })
  .passthrough();

export type ActivityArchiveFile = z.infer<typeof ActivityArchiveFileSchema>;

export const ArchiveSummarySchema = z
  .object({
    version: z.literal(1).default(1),
    activityCount: z.number().int().nonnegative().optional(),
    sports: z.record(z.string(), z.number()).optional(),
    mvpSports: z.array(MvpSportSchema).optional(),
    weeklyVolumeKm: z.number().optional(),
    notes: z.string().optional(),
  })
  .passthrough();

export type ArchiveSummary = z.infer<typeof ArchiveSummarySchema>;
