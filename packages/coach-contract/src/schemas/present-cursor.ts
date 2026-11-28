import { z } from "zod";

/** YYYY-MM-DD calendar date (Present Cursor / Life Event spans). */
export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }, "Invalid calendar date");

export type IsoDate = z.infer<typeof IsoDateSchema>;

/**
 * `athletes/<id>/present-cursor.json`
 * Editable “today” for the Fake Athlete (glossary: Present Cursor).
 */
export const PresentCursorSchema = z
  .object({
    date: IsoDateSchema,
  })
  .strict();

export type PresentCursor = z.infer<typeof PresentCursorSchema>;
