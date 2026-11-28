import { z } from "zod";
import { IsoDateSchema } from "./present-cursor.js";

/** Automatic interruptions chosen by Coach / life-events rules (v1). */
export const LifeEventTypeSchema = z.enum([
  "injury",
  "vacation",
  "illness",
  "other",
]);
export type LifeEventType = z.infer<typeof LifeEventTypeSchema>;

export const LifeEventSchema = z
  .object({
    id: z.string().min(1),
    type: LifeEventTypeSchema,
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    title: z.string().min(1),
    notes: z.string().optional(),
    /** How this event was produced (always automatic in v1). */
    origin: z.literal("automatic").default("automatic"),
  })
  .strict()
  .superRefine((event, ctx) => {
    if (event.endDate < event.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "endDate must be >= startDate",
        path: ["endDate"],
      });
    }
  });

export type LifeEvent = z.infer<typeof LifeEventSchema>;

/**
 * `athletes/<id>/timeline/life-events.json`
 */
export const LifeEventsFileSchema = z
  .object({
    version: z.literal(1).default(1),
    events: z.array(LifeEventSchema),
  })
  .strict();

export type LifeEventsFile = z.infer<typeof LifeEventsFileSchema>;
