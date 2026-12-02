import { safeJsonParse } from "./coerce.js";
import {
  normalizeActivityPayload,
  walkForActivities,
  type NormalizedActivityStub,
} from "./normalize.js";

export const REACT_CLASSES_PRIORITY = [
  "MediaThumbnailList",
  "AthleteProfileHeaderMediaGrid",
  "Microfrontend",
] as const;

export interface ReactMount {
  reactClass: string;
  props: Record<string, unknown>;
}

export function collectReactMountsFromHtml(html: string): ReactMount[] {
  const mounts: ReactMount[] = [];
  if (!html) return mounts;
  const text = String(html);
  // data-react-class="Foo" data-react-props="{...}"  (order may swap)
  const re =
    /data-react-class=(["'])([^"']+)\1[^>]*?data-react-props=(["'])([\s\S]*?)\3|data-react-props=(["'])([\s\S]*?)\5[^>]*?data-react-class=(["'])([^"']+)\7/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const reactClass = match[2] || match[8] || "";
    const raw = match[4] || match[6] || "";
    const props = safeJsonParse(raw);
    if (props && typeof props === "object") {
      mounts.push({ reactClass, props: props as Record<string, unknown> });
    }
  }
  return mounts;
}

export function activitiesFromReactMounts(
  mounts: ReactMount[],
  sourceTag?: string,
): NormalizedActivityStub[] {
  const raw: unknown[] = [];
  for (const { reactClass, props } of mounts) {
    const tag = sourceTag || reactClass || "react-props";

    // Feed Microfrontend: preFetchedEntries[].activity
    if (Array.isArray(props.preFetchedEntries)) {
      for (const entry of props.preFetchedEntries) {
        const e = entry as Record<string, unknown> | null;
        const act = e?.activity ?? entry;
        if (act && typeof act === "object") {
          raw.push({ ...(act as object), _sourceHint: `${tag}:preFetchedEntries` });
        }
      }
    }

    // MediaThumbnailList / header grid: media[] / activities[] / recentActivities[]
    for (const key of ["media", "activities", "recentActivities", "items", "entries", "photos"]) {
      const list = props[key];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const it = item as Record<string, unknown> | null;
        const act = it?.activity ?? item;
        if (act && typeof act === "object") {
          raw.push({ ...(act as object), _sourceHint: `${tag}:${key}` });
        }
      }
    }

    // Nested feed bootstrap under Microfrontend (strava_feed / ./App)
    if (
      props.path === "./App" ||
      /feed/i.test(String(props.name || props.path || reactClass))
    ) {
      walkForActivities(props, raw);
    } else if (REACT_CLASSES_PRIORITY.some((c) => reactClass.includes(c))) {
      walkForActivities(props, raw);
    } else {
      walkForActivities(props, raw);
    }
  }

  const rows: NormalizedActivityStub[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const normalized = normalizeActivityPayload(item);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    rows.push(normalized);
  }
  return rows;
}

export function athleteFromReactMounts(mounts: ReactMount[]): Record<string, unknown> | null {
  for (const { props } of mounts) {
    const profile = props.profile as Record<string, unknown> | undefined;
    const data = props.data as Record<string, unknown> | undefined;
    const athlete =
      (props.athlete as Record<string, unknown> | undefined) ||
      (props.athleteProfile as Record<string, unknown> | undefined) ||
      (profile?.athlete as Record<string, unknown> | undefined) ||
      (data?.athlete as Record<string, unknown> | undefined);
    if (athlete && (athlete.id != null || athlete.name || athlete.firstName)) {
      return athlete;
    }
  }
  return null;
}

/**
 * Browser-side helper string: collect [data-react-class] mounts from the live DOM.
 * Evaluated via page.evaluate — keep self-contained (no imports).
 */
export function collectReactMountsFromDocumentScript(): string {
  return `(() => {
    const mounts = [];
    const nodes = document.querySelectorAll("[data-react-class][data-react-props], [data-react-class]");
    for (const el of nodes) {
      const reactClass = el.getAttribute("data-react-class") || "";
      const raw = el.getAttribute("data-react-props");
      if (!raw) continue;
      try {
        mounts.push({ reactClass, props: JSON.parse(raw) });
      } catch {
        try {
          const decoded = raw
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">");
          mounts.push({ reactClass, props: JSON.parse(decoded) });
        } catch { /* ignore */ }
      }
    }
    return mounts;
  })()`;
}

export function readPageMetaScript(): string {
  return `(() => {
    const csrf =
      document.querySelector('meta[name="csrf-token"]')?.getAttribute("content")?.trim() ||
      document.querySelector('meta[name="csrf_token"]')?.getAttribute("content")?.trim() ||
      null;
    const canon =
      document.querySelector('link[rel="canonical"]')?.getAttribute("href") ||
      document.querySelector('meta[property="og:url"]')?.getAttribute("content") ||
      null;
    let nextData = null;
    const el = document.getElementById("__NEXT_DATA__");
    if (el?.textContent) {
      try { nextData = JSON.parse(el.textContent); } catch { /* ignore */ }
    }
    return { csrf, canon, nextData, href: location.href, pathname: location.pathname };
  })()`;
}
