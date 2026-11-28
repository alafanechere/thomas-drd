import { z } from "zod";
import { MvpSportSchema } from "./mvp-sports.js";
import { IsoDateSchema } from "./present-cursor.js";

/**
 * Companion `timeline/activities/<activity-id>/meta.json`.
 * Index only — FIT Artifact remains source of truth (ADR 0002).
 */
export const ActivityMetaSchema = z
  .object({
    id: z.string().min(1),
    sport: MvpSportSchema,
    /** Activity start instant (ISO-8601) or date when time unknown. */
    start: z.string().min(1),
    /** Calendar date used for Present Cursor partition (derived from start). */
    date: IsoDateSchema,
    title: z.string().min(1),
    /** Optional link to an entry in `timeline/life-events.json`. */
    lifeEventId: z.string().optional(),
    photoRefs: z.array(z.string()).optional(),
    source: z.enum(["archive", "synthetic"]).optional(),
  })
  .passthrough();

export type ActivityMeta = z.infer<typeof ActivityMetaSchema>;
