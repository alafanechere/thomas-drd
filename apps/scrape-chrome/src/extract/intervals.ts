import {
  activitiesFromReactMounts,
  collectReactMountsFromHtml,
} from "./react-props.js";
import { normalizeActivityPayload, walkForActivities, type NormalizedActivityStub } from "./normalize.js";

/**
 * Pull activity ids (and optional stubs) out of an /interval XHR body.
 * Prefer embedded data-react-props / feed entries; fall back to JSON models
 * and finally href regex.
 */
export function parseActivitiesFromIntervalBody(
  body: string | unknown,
  intervalLabel: string,
): NormalizedActivityStub[] {
  if (!body) return [];
  const rows: NormalizedActivityStub[] = [];
  const seen = new Set<string>();

  const pushNormalized = (normalized: NormalizedActivityStub | null, extra: Record<string, unknown> = {}) => {
    if (!normalized?.id || seen.has(normalized.id)) return;
    seen.add(normalized.id);
    rows.push({
      ...normalized,
      sourceUrl: `https://www.strava.com/activities/${normalized.id}`,
      interval: intervalLabel,
      ...extra,
    });
  };

  // 1) data-react-props mounts inside HTML/JS snippets
  if (typeof body === "string" && /data-react-props/i.test(body)) {
    const mounts = collectReactMountsFromHtml(body);
    for (const n of activitiesFromReactMounts(mounts, "interval-react")) {
      pushNormalized(n, { _sourceHint: n._sourceHint || "interval-react-props" });
    }
    if (rows.length) return rows;
  }

  // 2) JSON shapes: { models: [...] } or bare array / nested activities / feed entries
  try {
    const data = typeof body === "string" ? JSON.parse(body) : body;
    if (data && typeof data === "object") {
      const fromFeed: NormalizedActivityStub[] = [];
      const rec = data as Record<string, unknown>;
      if (Array.isArray(rec.preFetchedEntries)) {
        for (const entry of rec.preFetchedEntries) {
          const e = entry as Record<string, unknown>;
          const n = normalizeActivityPayload(e?.activity ?? entry);
          if (n) fromFeed.push(n);
        }
      }
      const models = Array.isArray(data)
        ? data
        : Array.isArray(rec.models)
          ? rec.models
          : Array.isArray(rec.activities)
            ? rec.activities
            : null;
      if (models) {
        for (const m of models) {
          const n = normalizeActivityPayload(m);
          if (n) fromFeed.push(n);
        }
      }
      if (!fromFeed.length) {
        const walked: unknown[] = [];
        walkForActivities(data, walked);
        for (const m of walked) {
          const n = normalizeActivityPayload(m);
          if (n) fromFeed.push(n);
        }
      }
      for (const n of fromFeed) {
        pushNormalized(n, { _sourceHint: "interval-json" });
      }
      if (rows.length) return rows;
    }
  } catch {
    // not JSON — fall through to regex / HTML
  }

  // 3) href regex fallback (ids only — enrich may fill later)
  const text = String(body);
  const idRe = /\/activities\/(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = idRe.exec(text)) !== null) {
    if (!match[1]) continue;
    pushNormalized(
      { id: match[1] },
      { _sourceHint: "interval-href", _needsEnrich: true },
    );
  }
  return rows;
}

export function athleteIntervalUrl(athleteId: string, intervalLabel: string): string {
  return (
    `https://www.strava.com/athletes/${athleteId}/interval` +
    `?interval=${encodeURIComponent(intervalLabel)}` +
    `&interval_type=week&chart_type=miles&year_offset=0`
  );
}
