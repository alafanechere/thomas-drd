/**
 * Readable stderr progress lines for live CDP scrapes.
 * Keep messages short — never dump HTML / large JSON.
 */

export type ProgressStep =
  | "cdp"
  | "session"
  | "feed"
  | "activity"
  | "route"
  | "write"
  | "done"
  | "warn"
  | "error";

export interface ProgressLogger {
  (step: ProgressStep, message: string): void;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Local wall-clock HH:MM:SS for live operator following. */
export function formatProgressTime(date: Date = new Date()): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function formatProgressLine(
  step: ProgressStep,
  message: string,
  date: Date = new Date(),
): string {
  return `${formatProgressTime(date)} [${step}] ${message}`;
}

/**
 * Write one progress line to stderr (and optional sink).
 * Default sink is console.error — pass a custom `write` in tests.
 */
export function createProgressLogger(options?: {
  write?: (line: string) => void;
  onProgress?: (line: string) => void;
  now?: () => Date;
}): ProgressLogger {
  const write = options?.write ?? ((line: string) => console.error(line));
  const onProgress = options?.onProgress;
  const now = options?.now ?? (() => new Date());

  return (step, message) => {
    const line = formatProgressLine(step, message, now());
    write(line);
    onProgress?.(line);
  };
}
