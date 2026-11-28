import { z } from "zod";

/** MVP sports per spec §13 / glossary. */
export const MvpSportSchema = z.enum(["trail", "running", "hiking", "cycling"]);
export type MvpSport = z.infer<typeof MvpSportSchema>;

export const MVP_SPORTS: readonly MvpSport[] = [
  "trail",
  "running",
  "hiking",
  "cycling",
] as const;
