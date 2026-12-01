/**
 * Extract Strava athlete meta + activities from the logged-in page.
 *
 * Efficiency path (Augustin HTML dump hooks, 2026-12-01):
 *   1. Parse data-react-props JSON on the open athlete tab
 *      (MediaThumbnailList, AthleteProfileHeaderMediaGrid, Microfrontend feed
 *      preFetchedEntries) — already carry id / type / distance / times / elev /
 *      start_date.
 *   2. Walk week intervals via same-origin XHR
 *      /athletes/<id>/interval?interval=YYYYWW&interval_type=week&…
 *      Prefer react-props / feed entries inside the response over DOM-only scrape.
 *   3. Use meta[name=csrf-token] on authenticated same-origin fetches when present.
 *   4. Enrich via activity-page HTML only when a row still lacks sport/date/stats.
 *
 * Output maps into Shared State reference/ activity-archive schema.
 */
(function (global) {
  const SCRAPER_VERSION = "0.4.1-extension";

  /** Default / hard caps — keep MVP scrapes bounded. */
  const MAX_ACTIVITIES = 80;
  const HARD_MAX_ACTIVITIES = 2000;
  /** Walk at most this many weeks back (~1 year). */
  const MAX_WEEK_INTERVALS = 52;
  /** Stop after this many consecutive empty weeks. */
  const MAX_EMPTY_WEEKS = 4;
  /** Light DOM scroll only as a last-resort supplement. */
  const MAX_SCROLL_ROUNDS = 8;
  const SCROLL_SETTLE_MS = 450;

  const REACT_CLASSES_PRIORITY = [
    "MediaThumbnailList",
    "AthleteProfileHeaderMediaGrid",
    "Microfrontend",
  ];

  function parseAthleteIdFromUrl(url) {
    try {
      const u = new URL(url, location.href);
      if (!/(^|\.)strava\.com$/i.test(u.hostname)) return null;
      const m = u.pathname.match(/\/athletes\/(\d+)/i);
      return m?.[1] ?? null;
    } catch {
      return null;
    }
  }

  function parseActivityIdFromUrl(url) {
    try {
      const u = new URL(url, location.href);
      if (!/(^|\.)strava\.com$/i.test(u.hostname)) return null;
      const m = u.pathname.match(/\/activities\/(\d+)/i);
      return m?.[1] ?? null;
    } catch {
      return null;
    }
  }

  function readCsrfToken(doc = document) {
    try {
      const el =
        doc.querySelector?.('meta[name="csrf-token"]') ||
        doc.querySelector?.('meta[name="csrf_token"]');
      const token = el?.getAttribute?.("content")?.trim();
      return token || null;
    } catch {
      return null;
    }
  }

  function readAthleteIdFromCanonical(doc = document) {
    try {
      const canon =
        doc.querySelector?.('link[rel="canonical"]')?.getAttribute?.("href") ||
        doc.querySelector?.('meta[property="og:url"]')?.getAttribute?.("content");
      return canon ? parseAthleteIdFromUrl(canon) : null;
    } catch {
      return null;
    }
  }

  function readNextDataFromDocument(doc = document) {
    const el = doc.getElementById?.("__NEXT_DATA__");
    if (!el?.textContent) return null;
    try {
      return JSON.parse(el.textContent);
    } catch {
      return null;
    }
  }

  function pagePropsFromNextData(nextData) {
    return nextData?.props?.pageProps ?? null;
  }

  function zonesFromAthlete(athlete) {
    const loc = athlete?.location;
    if (!loc) return [];
    if (typeof loc === "string") return [loc.trim()].filter(Boolean);
    return [...new Set([loc.city, loc.state, loc.country].filter((p) => p && String(p).trim()))];
  }

  function displayName(athlete) {
    if (!athlete) return undefined;
    if (typeof athlete.name === "string" && athlete.name.trim()) return athlete.name.trim();
    const name = [athlete.firstName ?? athlete.firstname, athlete.lastName ?? athlete.lastname]
      .filter(Boolean)
      .join(" ")
      .trim();
    return name || undefined;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  /** ISO week number 1–53 for a Date (UTC-ish local calendar date). */
  function isoWeekParts(date = new Date()) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    // Thursday in current week decides the year.
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
    return { year: d.getUTCFullYear(), week };
  }

  function formatWeekInterval(year, week) {
    return `${year}${String(week).padStart(2, "0")}`;
  }

  function parseWeekInterval(interval) {
    const m = String(interval).match(/^(\d{4})(\d{2})$/);
    if (!m) return null;
    return { year: Number(m[1]), week: Number(m[2]) };
  }

  /** Previous ISO-ish week label (treat max week as 53 so we never skip late Dec). */
  function prevWeekInterval(year, week) {
    if (week > 1) return { year, week: week - 1 };
    return { year: year - 1, week: 53 };
  }

  function nextWeekInterval(year, week) {
    if (week < 53) return { year, week: week + 1 };
    return { year: year + 1, week: 1 };
  }

  function authHeaders(csrfToken, accept) {
    const headers = {
      Accept:
        accept ||
        "text/javascript, application/javascript, application/ecmascript, application/x-ecmascript, application/json, text/html, */*",
      "X-Requested-With": "XMLHttpRequest",
    };
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
    return headers;
  }

  function decodeHtmlEntities(str) {
    return String(str)
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  function safeJsonParse(raw) {
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      try {
        return JSON.parse(decodeHtmlEntities(String(raw)));
      } catch {
        return null;
      }
    }
  }

  /**
   * Collect [data-react-class] / data-react-props mounts from a live document
   * or from raw HTML (interval XHR bodies often embed the same mounts).
   */
  function collectReactMountsFromDocument(doc = document) {
    const mounts = [];
    try {
      const nodes = doc.querySelectorAll?.("[data-react-class][data-react-props], [data-react-class]") || [];
      for (const el of nodes) {
        const reactClass = el.getAttribute?.("data-react-class") || "";
        const raw = el.getAttribute?.("data-react-props");
        if (!raw) continue;
        const props = safeJsonParse(raw);
        if (props) mounts.push({ reactClass, props });
      }
    } catch {
      // ignore
    }
    return mounts;
  }

  function collectReactMountsFromHtml(html) {
    const mounts = [];
    if (!html) return mounts;
    const text = String(html);
    // data-react-class="Foo" data-react-props="{...}"  (order may swap)
    const re =
      /data-react-class=(["'])([^"']+)\1[^>]*?data-react-props=(["'])([\s\S]*?)\3|data-react-props=(["'])([\s\S]*?)\5[^>]*?data-react-class=(["'])([^"']+)\7/gi;
    let match;
    while ((match = re.exec(text)) !== null) {
      const reactClass = match[2] || match[8] || "";
      const raw = match[4] || match[6] || "";
      const props = safeJsonParse(raw);
      if (props) mounts.push({ reactClass, props });
    }
    return mounts;
  }

  function coerceDistanceM(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      // Heuristic: values under 200 with no unit often already meters from API;
      // display strings are handled below. Treat bare numbers as meters.
      return value;
    }
    if (value == null) return undefined;
    const s = String(value).trim();
    if (!s) return undefined;
    const mi = s.match(/([\d,.]+)\s*mi\b/i);
    if (mi) return Number(mi[1].replace(/,/g, "")) * 1609.34;
    const km = s.match(/([\d,.]+)\s*km\b/i);
    if (km) return Number(km[1].replace(/,/g, "")) * 1000;
    const m = s.match(/([\d,.]+)\s*m\b/i);
    if (m) return Number(m[1].replace(/,/g, ""));
    const n = Number(s.replace(/,/g, ""));
    return Number.isFinite(n) ? n : undefined;
  }

  function coerceDurationS(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (value == null) return undefined;
    const cleaned = String(value).replace(/,/g, "").trim();
    if (!cleaned) return undefined;
    const hm = cleaned.match(/^(\d+)\s*h\s*(\d+)\s*m(?:\s*(\d+)\s*s)?/i);
    if (hm) {
      return (
        Number(hm[1]) * 3600 +
        Number(hm[2]) * 60 +
        (hm[3] != null ? Number(hm[3]) : 0)
      );
    }
    const ms = cleaned.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
    if (ms) {
      if (ms[3] != null) {
        return Number(ms[1]) * 3600 + Number(ms[2]) * 60 + Number(ms[3]);
      }
      return Number(ms[1]) * 60 + Number(ms[2]);
    }
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  }

  function coerceElevationM(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (value == null) return undefined;
    const s = String(value).trim();
    if (!s) return undefined;
    const ft = s.match(/([\d,.]+)\s*ft\b/i);
    if (ft) return Number(ft[1].replace(/,/g, "")) * 0.3048;
    const m = s.match(/([\d,.]+)\s*m\b/i);
    if (m) return Number(m[1].replace(/,/g, ""));
    const n = Number(s.replace(/,/g, ""));
    return Number.isFinite(n) ? n : undefined;
  }

  function normalizeActivityPayload(raw) {
    if (!raw || typeof raw !== "object") return null;
    // Feed entries wrap the activity: { activity: {...}, ... }
    const payload = raw.activity && typeof raw.activity === "object" ? { ...raw, ...raw.activity } : raw;
    const id =
      payload.id != null
        ? String(payload.id)
        : payload.activityId != null
          ? String(payload.activityId)
          : payload.activity_id != null
            ? String(payload.activity_id)
            : null;
    if (!id || !/^\d+$/.test(id)) return null;

    const start =
      payload.start_date_local ??
      payload.startDateLocal ??
      payload.startLocal ??
      payload.start_date ??
      payload.startDate ??
      payload.start_time ??
      payload.date ??
      "";

    const stats = payload.stats && typeof payload.stats === "object" ? payload.stats : null;

    return {
      id,
      name: payload.name ?? payload.title,
      type:
        payload.activityKind?.sportType ??
        payload.sport_type ??
        payload.sportType ??
        payload.detailedType ??
        payload.type ??
        payload.activity_type_display_name ??
        payload.activityType,
      start_date_local: typeof start === "string" ? start : undefined,
      start_date_local_raw:
        typeof payload.start_date_local_raw === "number"
          ? payload.start_date_local_raw
          : undefined,
      distance:
        coerceDistanceM(payload.distance) ??
        coerceDistanceM(payload.distanceMeters) ??
        coerceDistanceM(payload.distance_raw) ??
        coerceDistanceM(stats?.distance),
      moving_time:
        coerceDurationS(payload.movingTime) ??
        coerceDurationS(payload.moving_time) ??
        coerceDurationS(payload.moving_time_raw) ??
        coerceDurationS(payload.elapsedTime) ??
        coerceDurationS(payload.elapsed_time) ??
        coerceDurationS(payload.time) ??
        coerceDurationS(stats?.movingTime) ??
        coerceDurationS(stats?.time),
      elevGain:
        coerceElevationM(payload.elevGain) ??
        coerceElevationM(payload.elevationGain) ??
        coerceElevationM(payload.total_elevation_gain) ??
        coerceElevationM(payload.elevation) ??
        coerceElevationM(payload.elevation_gain_raw) ??
        coerceElevationM(stats?.elevation) ??
        coerceElevationM(stats?.elevGain),
      location_city:
        payload.locationCity ??
        payload.location_city ??
        payload.city ??
        (typeof payload.location === "string" ? payload.location : undefined),
      map: payload.map,
      deviceName: payload.deviceName ?? payload.device_name,
      _sourceHint: payload._sourceHint,
    };
  }

  function looksLikeActivityNode(node) {
    if (!node || typeof node !== "object") return false;
    const id = node.id ?? node.activityId ?? node.activity_id;
    if (id == null || !/^\d+$/.test(String(id))) return false;
    return Boolean(
      node.name ||
        node.title ||
        node.activityKind ||
        node.sport_type ||
        node.sportType ||
        node.type ||
        node.detailedType ||
        node.distance != null ||
        node.start_date ||
        node.startDate ||
        node.start_date_local ||
        node.startDateLocal,
    );
  }

  /** Depth-limited walk for nested activity-like objects (Next props / react props). */
  function walkForActivities(node, out, depth = 0) {
    if (!node || depth > 12) return;
    if (Array.isArray(node)) {
      for (const item of node) walkForActivities(item, out, depth + 1);
      return;
    }
    if (typeof node !== "object") return;

    if (looksLikeActivityNode(node)) {
      out.push(node);
    }

    for (const key of Object.keys(node)) {
      if (key === "athlete" || key === "currentAthlete" || key === "viewer") continue;
      walkForActivities(node[key], out, depth + 1);
    }
  }

  function activitiesFromReactMounts(mounts, sourceTag) {
    const raw = [];
    for (const { reactClass, props } of mounts) {
      const tag = sourceTag || reactClass || "react-props";

      // Feed Microfrontend: preFetchedEntries[].activity
      if (Array.isArray(props?.preFetchedEntries)) {
        for (const entry of props.preFetchedEntries) {
          const act = entry?.activity ?? entry;
          if (act) raw.push({ ...act, _sourceHint: `${tag}:preFetchedEntries` });
        }
      }

      // MediaThumbnailList / header grid: media[] / activities[] / recentActivities[]
      for (const key of ["media", "activities", "recentActivities", "items", "entries", "photos"]) {
        const list = props?.[key];
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const act = item?.activity ?? item;
          if (act) raw.push({ ...act, _sourceHint: `${tag}:${key}` });
        }
      }

      // Nested feed bootstrap under Microfrontend (strava_feed / ./App)
      if (props?.path === "./App" || /feed/i.test(String(props?.name || props?.path || reactClass))) {
        walkForActivities(props, raw);
      } else if (REACT_CLASSES_PRIORITY.some((c) => reactClass.includes(c))) {
        walkForActivities(props, raw);
      } else {
        // Still walk other mounts lightly — cheap and catches renamed components.
        walkForActivities(props, raw);
      }
    }

    const rows = [];
    const seen = new Set();
    for (const item of raw) {
      const normalized = normalizeActivityPayload(item);
      if (!normalized || seen.has(normalized.id)) continue;
      seen.add(normalized.id);
      rows.push(normalized);
    }
    return rows;
  }

  function athleteFromReactMounts(mounts) {
    for (const { props } of mounts) {
      const athlete =
        props?.athlete ||
        props?.athleteProfile ||
        props?.profile?.athlete ||
        props?.data?.athlete;
      if (athlete && (athlete.id != null || athlete.name || athlete.firstName)) {
        return athlete;
      }
    }
    return null;
  }

  function extractFromPageHooks(doc = document) {
    const mounts = collectReactMountsFromDocument(doc);
    const activities = activitiesFromReactMounts(mounts, "page");
    const athlete = athleteFromReactMounts(mounts);
    const sources = [...new Set(mounts.map((m) => m.reactClass).filter(Boolean))];
    return { mounts, activities, athlete, sources };
  }

  /**
   * Pull activity ids (and optional stubs) out of an /interval XHR body.
   * Prefer embedded data-react-props / feed entries; fall back to JSON models
   * and finally href regex.
   */
  function parseActivitiesFromIntervalBody(body, intervalLabel) {
    if (!body) return [];
    const rows = [];
    const seen = new Set();

    const pushNormalized = (normalized, extra = {}) => {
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
        const fromFeed = [];
        if (Array.isArray(data.preFetchedEntries)) {
          for (const entry of data.preFetchedEntries) {
            const n = normalizeActivityPayload(entry?.activity ?? entry);
            if (n) fromFeed.push(n);
          }
        }
        const models = Array.isArray(data)
          ? data
          : Array.isArray(data?.models)
            ? data.models
            : Array.isArray(data?.activities)
              ? data.activities
              : null;
        if (models) {
          for (const m of models) {
            const n = normalizeActivityPayload(m);
            if (n) fromFeed.push(n);
          }
        }
        // Nested walk as last JSON attempt
        if (!fromFeed.length) {
          const walked = [];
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
    let match;
    while ((match = idRe.exec(text)) !== null) {
      pushNormalized(
        { id: match[1] },
        { _sourceHint: "interval-href", _needsEnrich: true },
      );
    }
    return rows;
  }

  async function fetchAthleteWeekInterval(athleteId, intervalLabel, csrfToken) {
    const url =
      `https://www.strava.com/athletes/${athleteId}/interval` +
      `?interval=${encodeURIComponent(intervalLabel)}` +
      `&interval_type=week&chart_type=miles&year_offset=0`;
    const res = await fetch(url, {
      credentials: "include",
      headers: authHeaders(csrfToken),
    });
    if (res.status === 401 || res.status === 403) {
      const err = new Error(
        `Strava week interval fetch returned ${res.status} (not logged in or session expired). Log into Strava in this Chrome profile, reload the athlete page, and scrape again.`,
      );
      err.code = "AUTH";
      throw err;
    }
    if (!res.ok) {
      return { ok: false, status: res.status, rows: [] };
    }
    const text = await res.text();
    return {
      ok: true,
      status: res.status,
      rows: parseActivitiesFromIntervalBody(text, intervalLabel),
      rawLength: text.length,
    };
  }

  /**
   * Page-to-page: walk week intervals backward from the current week.
   * Matches the athlete UI hash: #interval?interval=YYYYWW&interval_type=week&…
   */
  async function walkWeekIntervals(athleteId, maxActivities, csrfToken) {
    const byId = new Map();
    let { year, week } = isoWeekParts(new Date());
    let emptyStreak = 0;
    let authError = null;
    const visited = [];

    for (let i = 0; i < MAX_WEEK_INTERVALS && byId.size < maxActivities; i++) {
      const label = formatWeekInterval(year, week);
      visited.push(label);
      try {
        const page = await fetchAthleteWeekInterval(athleteId, label, csrfToken);
        if (!page.rows.length) {
          emptyStreak += 1;
          if (emptyStreak >= MAX_EMPTY_WEEKS) break;
        } else {
          emptyStreak = 0;
          for (const row of page.rows) {
            if (byId.size >= maxActivities) break;
            if (!byId.has(row.id)) byId.set(row.id, row);
          }
        }
      } catch (err) {
        if (err && err.code === "AUTH") {
          authError = err;
          break;
        }
        emptyStreak += 1;
        if (emptyStreak >= MAX_EMPTY_WEEKS) break;
      }
      await sleep(120);
      ({ year, week } = prevWeekInterval(year, week));
    }

    return {
      stubs: [...byId.values()],
      weeksVisited: visited,
      authError,
    };
  }

  /** Optional: also poke the hash so the visible feed matches the walk. */
  async function syncHashToWeek(intervalLabel) {
    try {
      const hash =
        `#interval?interval=${intervalLabel}&interval_type=week&chart_type=miles&year_offset=0`;
      if (location.hash !== hash) {
        location.hash = hash;
        await sleep(350);
      }
    } catch {
      // ignore — XHR walk is authoritative
    }
  }

  async function scrollFeed() {
    let lastCount = collectActivityHrefs().length;
    let stableRounds = 0;
    for (let i = 0; i < MAX_SCROLL_ROUNDS; i++) {
      const loadMore = document.querySelector(
        'button[class*="load"], button[class*="Load"], a[class*="load-more"], button[data-testid*="load"]',
      );
      if (loadMore && !loadMore.disabled) {
        try {
          loadMore.click();
        } catch {
          // ignore
        }
      }
      window.scrollBy(0, Math.max(1400, window.innerHeight * 1.6));
      await sleep(SCROLL_SETTLE_MS);
      const count = collectActivityHrefs().length;
      if (count <= lastCount) {
        stableRounds += 1;
        if (stableRounds >= 3) break;
      } else {
        stableRounds = 0;
        lastCount = count;
      }
    }
    window.scrollTo(0, 0);
  }

  function activityFromPayload(payload, sourceUrl) {
    const { normalizeSport } = global.ThomasScrapeSports;
    const normalized = normalizeActivityPayload(payload) || payload;
    const id =
      normalized?.id != null
        ? String(normalized.id)
        : payload?.id != null
          ? String(payload.id)
          : parseActivityIdFromUrl(sourceUrl);
    if (!id) return null;

    const start =
      normalized.start_date_local ??
      payload.startLocal ??
      payload.start_date_local ??
      payload.startDateLocal ??
      payload.start_time ??
      payload.startDate ??
      payload.start_date ??
      "";
    let date = String(start).slice(0, 10);
    // Unix seconds / millis from training / interval JSON
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof payload.start_date_local_raw === "number") {
      date = new Date(payload.start_date_local_raw * 1000).toISOString().slice(0, 10);
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) &&
      typeof normalized.start_date_local_raw === "number"
    ) {
      date = new Date(normalized.start_date_local_raw * 1000).toISOString().slice(0, 10);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

    const sportRaw =
      normalized.type ??
      payload.activityKind?.sportType ??
      payload.sport_type ??
      payload.sportType ??
      payload.type ??
      payload.activity_type_display_name ??
      payload.activityType;
    const sport = normalizeSport(sportRaw);

    const durationS =
      typeof normalized.moving_time === "number"
        ? normalized.moving_time
        : typeof payload.movingTime === "number"
          ? payload.movingTime
          : typeof payload.moving_time === "number"
            ? payload.moving_time
            : typeof payload.elapsedTime === "number"
              ? payload.elapsedTime
              : typeof payload.elapsed_time === "number"
                ? payload.elapsed_time
                : undefined;

    const distanceM =
      typeof normalized.distance === "number"
        ? normalized.distance
        : typeof payload.distance === "number"
          ? payload.distance
          : typeof payload.distanceMeters === "number"
            ? payload.distanceMeters
            : undefined;

    const elevationGainM =
      typeof normalized.elevGain === "number"
        ? normalized.elevGain
        : typeof payload.elevGain === "number"
          ? payload.elevGain
          : typeof payload.total_elevation_gain === "number"
            ? payload.total_elevation_gain
            : typeof payload.elevationGain === "number"
              ? payload.elevationGain
              : undefined;

    const paceSecPerKm =
      distanceM && durationS && distanceM > 0
        ? Math.round(durationS / (distanceM / 1000))
        : undefined;

    const speedMps =
      sport === "cycling" && distanceM && durationS && durationS > 0
        ? Math.round((distanceM / durationS) * 100) / 100
        : undefined;

    const geoZone =
      normalized.location_city ??
      payload.locationCity ??
      payload.location_city ??
      payload.city ??
      (payload.location && typeof payload.location === "string" ? payload.location : undefined);

    const activity = {
      id: `strava-${id}`,
      sport,
      date,
      title: normalized.name ?? payload.name ?? payload.title,
      sourceUrl,
    };
    if (distanceM !== undefined) activity.distanceM = distanceM;
    if (durationS !== undefined) activity.durationS = durationS;
    if (elevationGainM !== undefined) activity.elevationGainM = elevationGainM;
    if (paceSecPerKm !== undefined) activity.paceSecPerKm = paceSecPerKm;
    if (speedMps !== undefined) activity.speedMps = speedMps;
    if (geoZone) activity.geoZone = geoZone;

    const routeHints = [];
    if (payload.map?.summary_polyline || payload.map?.summaryPolyline || normalized.map?.summary_polyline) {
      routeHints.push("has-map-polyline");
    }
    if (Array.isArray(payload.segmentEfforts) && payload.segmentEfforts[0]?.name) {
      routeHints.push(String(payload.segmentEfforts[0].name));
    }
    if (normalized.deviceName) routeHints.push(`device:${normalized.deviceName}`);
    if (routeHints.length) activity.routeHints = routeHints;

    return activity;
  }

  function collectActivityHrefs(doc = document) {
    const hrefs = [...doc.querySelectorAll('a[href*="/activities/"]')]
      .map((a) => a.href)
      .filter((h) => parseActivityIdFromUrl(h));
    return [...new Set(hrefs)];
  }

  function activitiesFromPageProps(pageProps, baseUrl) {
    const raw = [];
    walkForActivities(pageProps, raw);
    const rows = [];
    const seen = new Set();
    for (const payload of raw) {
      const id = payload.id != null ? String(payload.id) : String(payload.activityId ?? "");
      const sourceUrl = id ? `https://www.strava.com/activities/${id}` : baseUrl;
      const row = activityFromPayload(
        { ...payload, id: payload.id ?? payload.activityId },
        sourceUrl,
      );
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
    }
    return rows;
  }

  function parseMetricNumber(text) {
    if (!text) return undefined;
    const cleaned = String(text).replace(/,/g, "").trim();
    const hm = cleaned.match(/^(\d+)\s*h\s*(\d+)\s*m/i);
    if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
    const ms = cleaned.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
    if (ms) {
      if (ms[3] != null) {
        return Number(ms[1]) * 3600 + Number(ms[2]) * 60 + Number(ms[3]);
      }
      return Number(ms[1]) * 60 + Number(ms[2]);
    }
    const num = cleaned.match(/([\d.]+)\s*(km|m|mi)?/i);
    if (!num) return undefined;
    const value = Number(num[1]);
    if (!Number.isFinite(value)) return undefined;
    const unit = (num[2] || "").toLowerCase();
    if (unit === "km") return value * 1000;
    if (unit === "mi") return value * 1609.34;
    return value;
  }

  function approximateDateFromInterval(intervalLabel) {
    const parts = parseWeekInterval(intervalLabel);
    if (!parts) return undefined;
    // Monday of ISO week (good enough when activity page enrich fails).
    const simple = new Date(Date.UTC(parts.year, 0, 1 + (parts.week - 1) * 7));
    return simple.toISOString().slice(0, 10);
  }

  function activitiesFromDomFeed() {
    const { normalizeSport } = global.ThomasScrapeSports;
    const rows = [];
    const seen = new Set();

    const anchors = [...document.querySelectorAll('a[href*="/activities/"]')];
    for (const a of anchors) {
      const id = parseActivityIdFromUrl(a.href);
      if (!id) continue;
      const key = `strava-${id}`;
      if (seen.has(key)) continue;

      const card =
        a.closest("div[data-testid], article, li, .activity, .Feed--entry, .react-feed-entry") ||
        a.parentElement?.parentElement;
      const title =
        a.textContent?.trim() ||
        card?.querySelector("a[href*='/activities/']")?.textContent?.trim() ||
        undefined;

      let sport;
      const sportEl = card?.querySelector(
        "[data-testid*='sport'], .sport-type, .icon-sport, [class*='sport']",
      );
      const sportHint =
        sportEl?.getAttribute("title") ||
        sportEl?.getAttribute("aria-label") ||
        sportEl?.textContent ||
        card?.getAttribute("data-sport");
      if (sportHint) sport = normalizeSport(sportHint);

      const timeEl = card?.querySelector("time[datetime]");
      let date = timeEl?.getAttribute("datetime")?.slice(0, 10);
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        date = undefined;
      }

      const activity = {
        id: key,
        sport: sport || "unknown",
        date: date || "1970-01-01",
        title: title || undefined,
        sourceUrl: `https://www.strava.com/activities/${id}`,
        _needsEnrich: !date,
        _source: "dom-feed",
      };

      const text = card?.textContent || "";
      const distMatch = text.match(/([\d,.]+)\s*km\b/i);
      if (distMatch) activity.distanceM = parseMetricNumber(`${distMatch[1]} km`);
      const elevLabeled = text.match(/([\d,.]+)\s*m\s*(elev|gain|D\+|ascension)/i);
      if (elevLabeled) activity.elevationGainM = parseMetricNumber(`${elevLabeled[1]} m`);

      seen.add(key);
      rows.push(activity);
    }
    return rows;
  }

  function activityIsComplete(row) {
    if (!row) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.date === "1970-01-01") return false;
    if (!row.sport || row.sport === "unknown") return false;
    // Stats optional but prefer skipping enrich when distance or duration present.
    return row.distanceM != null || row.durationS != null || row.title != null;
  }

  async function enrichFromActivityPage(url, csrfToken) {
    try {
      const res = await fetch(url, {
        credentials: "include",
        headers: authHeaders(csrfToken, "text/html"),
      });
      if (!res.ok) return null;
      const html = await res.text();

      // Prefer react-props on the activity page when present.
      const mounts = collectReactMountsFromHtml(html);
      if (mounts.length) {
        const fromReact = activitiesFromReactMounts(mounts, "activity-page");
        if (fromReact[0]) {
          const row = activityFromPayload(fromReact[0], url);
          if (row) return row;
        }
      }

      const match = html.match(
        /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
      );
      if (!match?.[1]) return null;
      const nextData = JSON.parse(match[1]);
      const pageProps = pagePropsFromNextData(nextData);
      const activity = pageProps?.activity;
      if (!activity) {
        const found = [];
        walkForActivities(pageProps, found);
        if (!found.length) return null;
        return activityFromPayload(found[0], url);
      }
      return activityFromPayload(activity, url);
    } catch {
      return null;
    }
  }

  function stubToActivity(stub) {
    if (!stub?.id) return null;
    const payload = {
      id: stub.id,
      name: stub.name,
      type: stub.type ?? stub.sport_type,
      sport_type: stub.sport_type ?? stub.type,
      start_date_local: stub.start_date_local,
      start_date_local_raw: stub.start_date_local_raw,
      distance: typeof stub.distance === "number" ? stub.distance : undefined,
      moving_time: typeof stub.moving_time === "number" ? stub.moving_time : undefined,
      elevGain: typeof stub.elevGain === "number" ? stub.elevGain : undefined,
      location_city: stub.location_city,
      map: stub.map,
      deviceName: stub.deviceName,
    };
    let row = activityFromPayload(payload, stub.sourceUrl);
    if (!row && stub.interval) {
      const approx = approximateDateFromInterval(stub.interval);
      if (approx) {
        row = activityFromPayload(
          { ...payload, start_date_local: `${approx}T12:00:00` },
          stub.sourceUrl,
        );
      }
    }
    if (row && stub._sourceHint) row._source = stub._sourceHint;
    return row;
  }

  function mergeActivity(prev, next) {
    if (!prev) return next;
    if (!next) return prev;
    const merged = { ...prev, ...next };
    // Prefer richer fields from either side.
    for (const key of ["distanceM", "durationS", "elevationGainM", "paceSecPerKm", "speedMps", "geoZone", "title"]) {
      if (merged[key] == null && prev[key] != null) merged[key] = prev[key];
    }
    if ((!merged.sport || merged.sport === "unknown") && prev.sport && prev.sport !== "unknown") {
      merged.sport = prev.sport;
    }
    if (merged.date === "1970-01-01" && prev.date && prev.date !== "1970-01-01") {
      merged.date = prev.date;
    }
    const hints = [...new Set([...(prev.routeHints || []), ...(next.routeHints || [])])];
    if (hints.length) merged.routeHints = hints;
    return merged;
  }

  /**
   * Main scrape of the current athlete tab.
   * @param {{ maxActivities?: number }} [options]
   */
  async function scrapeCurrentAthletePage(options = {}) {
    const { buildSummary } = global.ThomasScrapeSummary;
    const { mvpSportsIn } = global.ThomasScrapeSports;
    const maxActivities = Math.min(
      HARD_MAX_ACTIVITIES,
      Math.max(1, options.maxActivities ?? MAX_ACTIVITIES),
    );

    const profileUrl = location.href.split("#")[0].split("?")[0];
    if (!/\/athletes\/\d+/i.test(location.pathname)) {
      throw new Error(
        "Open a Strava athlete profile URL (https://www.strava.com/athletes/<id>) in this tab, then scrape again.",
      );
    }

    const csrfToken = readCsrfToken(document);
    const pageHooks = extractFromPageHooks(document);
    const nextData = readNextDataFromDocument();
    const pageProps = pagePropsFromNextData(nextData) ?? {};
    const athlete =
      pageHooks.athlete ||
      pageProps.athlete ||
      null;
    const athleteId =
      (athlete?.id != null ? String(athlete.id) : null) ||
      parseAthleteIdFromUrl(location.href) ||
      readAthleteIdFromCanonical(document);
    const isLoggedIn =
      pageProps.isLoggedIn === true ||
      Boolean(pageProps.currentAthlete) ||
      Boolean(csrfToken);

    if (!athleteId) {
      throw new Error("Could not parse Strava athlete id from this tab.");
    }

    const sourcesUsed = new Set();
    if (pageHooks.activities.length) sourcesUsed.add("page-data-react-props");
    for (const s of pageHooks.sources) {
      if (REACT_CLASSES_PRIORITY.some((c) => s.includes(c)) || /Microfrontend|feed/i.test(s)) {
        sourcesUsed.add(`react-class:${s}`);
      }
    }
    if (csrfToken) sourcesUsed.add("csrf-token-meta");

    // 1) Week-interval page walk (primary pagination) — parse react-props/JSON first.
    const weekWalk = await walkWeekIntervals(athleteId, maxActivities, csrfToken);
    if (weekWalk.stubs.length) sourcesUsed.add("athlete-week-interval");
    if (weekWalk.weeksVisited[0]) {
      await syncHashToWeek(weekWalk.weeksVisited[0]);
    }

    const byId = new Map();

    // Seed from open-page react-props (MediaThumbnailList / feed / header grid).
    for (const stub of pageHooks.activities) {
      const row = stubToActivity({
        ...stub,
        sourceUrl: `https://www.strava.com/activities/${stub.id}`,
      });
      if (row) {
        byId.set(row.id, { ...row, _source: stub._sourceHint || "page-react-props" });
      }
    }

    for (const stub of weekWalk.stubs) {
      const row = stubToActivity(stub);
      if (row) {
        byId.set(row.id, mergeActivity(byId.get(row.id), { ...row, _fromInterval: true }));
      } else {
        const key = `strava-${stub.id}`;
        byId.set(
          key,
          mergeActivity(byId.get(key), {
            id: key,
            sport: "unknown",
            date: approximateDateFromInterval(stub.interval) || "1970-01-01",
            sourceUrl: stub.sourceUrl,
            _needsEnrich: true,
            _fromInterval: true,
            _source: stub._sourceHint || "interval",
          }),
        );
      }
    }

    for (const row of activitiesFromPageProps(pageProps, profileUrl)) {
      if (row) {
        sourcesUsed.add("next-data-pageProps");
        byId.set(row.id, mergeActivity(byId.get(row.id), { ...row, _source: "next-data" }));
      }
    }

    // 2) Light DOM scroll only if we still need more rows.
    if (byId.size < Math.min(20, maxActivities)) {
      await scrollFeed();
      sourcesUsed.add("dom-feed-scroll");
      for (const row of activitiesFromDomFeed()) {
        byId.set(row.id, mergeActivity(byId.get(row.id), row));
      }
      for (const href of collectActivityHrefs()) {
        const id = parseActivityIdFromUrl(href);
        if (!id) continue;
        const key = `strava-${id}`;
        if (!byId.has(key)) {
          byId.set(key, {
            id: key,
            sport: "unknown",
            date: "1970-01-01",
            sourceUrl: `https://www.strava.com/activities/${id}`,
            _needsEnrich: true,
            _source: "dom-href",
          });
        }
      }
    }

    // 3) Enrich via same-origin activity page fetches only when incomplete.
    const stubs = [...byId.values()].slice(0, maxActivities);
    let enrichCount = 0;
    for (const stub of stubs) {
      if (activityIsComplete(stub) && !stub._needsEnrich) continue;
      const enriched = await enrichFromActivityPage(stub.sourceUrl, csrfToken);
      if (!enriched) {
        if (stub._needsEnrich && stub.date === "1970-01-01") {
          byId.delete(stub.id);
        }
        continue;
      }
      enrichCount += 1;
      sourcesUsed.add("activity-page-enrich");
      byId.set(enriched.id, {
        ...mergeActivity(stub, enriched),
        _needsEnrich: undefined,
        _fromInterval: undefined,
      });
      await sleep(80);
    }

    const activities = [...byId.values()]
      .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date !== "1970-01-01")
      .map(({ _needsEnrich, _fromInterval, _source, ...rest }) => rest)
      .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)))
      .slice(0, maxActivities);

    const zones = athlete ? zonesFromAthlete(athlete) : [];
    for (const a of activities) {
      if (a.geoZone) zones.push(a.geoZone);
    }
    const uniqueZones = [...new Set(zones)].sort();
    const sportsDetected = mvpSportsIn(activities.map((a) => a.sport));

    let notes;
    if (weekWalk.authError) {
      notes = weekWalk.authError.message;
    } else if (!isLoggedIn) {
      notes =
        "Extension scrape ran but Strava did not report logged-in. Log into Strava in this Chrome profile, reload the athlete page, and scrape again.";
    } else if (activities.length === 0) {
      notes =
        "Logged-in session detected, but no activity rows were extracted from react-props, week intervals, or the feed. Open the athlete page, confirm activities are visible, then retry.";
    } else {
      notes =
        `Chrome extension scrape via data-react-props + week intervals` +
        ` (enriched ${enrichCount}/${stubs.length} incomplete rows). ` +
        `Walked ${weekWalk.weeksVisited.length} week page(s) ` +
        `(cap ${MAX_WEEK_INTERVALS} weeks / ${maxActivities} activities). ` +
        `Sources: ${[...sourcesUsed].join(", ")}.`;
    }

    if (weekWalk.authError && activities.length === 0) {
      throw weekWalk.authError;
    }

    const profileMeta = {
      url: `https://www.strava.com/athletes/${athleteId}`,
      scrapedAt: new Date().toISOString(),
      sportsDetected,
      zones: uniqueZones,
      sourceAthleteId: athleteId,
      sourceDisplayName: athlete ? displayName(athlete) : undefined,
      scrapeMode: "extension",
      scraperVersion: SCRAPER_VERSION,
      notes,
      sessionLoggedIn: isLoggedIn,
      weekIntervalsVisited: weekWalk.weeksVisited.slice(0, 12),
      pagination: {
        strategy: "react-props+athlete-week-interval",
        intervalType: "week",
        maxWeekIntervals: MAX_WEEK_INTERVALS,
        maxActivities,
        weeksVisitedCount: weekWalk.weeksVisited.length,
        enrichFetches: enrichCount,
      },
      extractSources: [...sourcesUsed].sort(),
    };

    return {
      profileMeta,
      activities,
      summary: buildSummary(activities),
    };
  }

  global.ThomasScrapeExtract = {
    SCRAPER_VERSION,
    MAX_ACTIVITIES,
    HARD_MAX_ACTIVITIES,
    MAX_WEEK_INTERVALS,
    scrapeCurrentAthletePage,
    parseAthleteIdFromUrl,
    parseActivityIdFromUrl,
    // Exported for unit tests
    isoWeekParts,
    formatWeekInterval,
    parseWeekInterval,
    prevWeekInterval,
    nextWeekInterval,
    parseActivitiesFromIntervalBody,
    approximateDateFromInterval,
    collectReactMountsFromHtml,
    activitiesFromReactMounts,
    normalizeActivityPayload,
    coerceDistanceM,
    coerceDurationS,
    coerceElevationM,
    activityIsComplete,
    readCsrfToken,
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
