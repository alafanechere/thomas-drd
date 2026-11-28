import { z } from "zod";

/**
 * `athletes/<id>/identity.json` — Athlete Identity (user-authored, not scraped).
 * Minimal fields for Coach context; Viewer may extend.
 */
export const AthleteIdentitySchema = z
  .object({
    name: z.string().min(1),
    bio: z.string().optional(),
    photo: z.string().optional(),
    locale: z.enum(["fr", "en"]).optional(),
  })
  .passthrough();

export type AthleteIdentity = z.infer<typeof AthleteIdentitySchema>;
