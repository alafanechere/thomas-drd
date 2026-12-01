/**
 * Extract Strava athlete meta + activities from the logged-in page.
 *
 * Primary pagination (Augustin): walk athlete week intervals
 *   /athletes/<id>/interval?interval=YYYYWW&interval_type=week&chart_type=miles&year_offset=0
 *   (same params as the hash UI: #interval?interval=202601&interval_type=week&…)
 *
 * Fallbacks: infinite-scroll DOM feed, then same-origin activity HTML fetches
 * (credentials: include — uses the user's Chrome Strava session).
 */
(function (global) {
  const SCRAPER_VERSION = "0.2.0-extension";

  /** Default / hard caps — keep MVP scrapes bounded. */
  const MAX_ACTIVITIES = 80;
  const HARD_MAX_ACTIVITIES = 2000;
  /** Walk at most this many weeks back (~1 year). */
  const MAX_WEEK_INTERVALS = 52;
  /** Stop after this many consecutive empty weeks. */
  const MAX_EMPTY_WEEKS = 4;
  const MAX_SCROLL_ROUNDS = 20;
  const SCROLL_SETTLE_MS = 550;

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

  function readNextDataFromDocument(doc = document) {
    const el = doc.getElementById("__NEXT_DATA__");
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
    return [...new Set([loc.city, loc.state, loc.country].filter((p) => p && String(p).trim()))];
  }

  function displayName(athlete) {
    const name = [athlete?.firstName, athlete?.lastName].filter(Boolean).join(" ").trim();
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

  /**
   * Pull activity ids (and optional stubs) out of an /interval XHR body.
   * Strava historically returns HTML/JS snippets; sometimes JSON.
   */
  function parseActivitiesFromIntervalBody(body, intervalLabel) {
    if (!body) return [];
    const rows = [];
    const seen = new Set();

    const pushId = (id, extra = {}) => {
      const key = String(id);
      if (!/^\d+$/.test(key) || seen.has(key)) return;
      seen.add(key);
      rows.push({
        id: key,
        sourceUrl: `https://www.strava.com/activities/${key}`,
        interval: intervalLabel,
        ...extra,
      });
    };

    // JSON shapes: { models: [...] } or bare array / nested activities
    try {
      const data = typeof body === "string" ? JSON.parse(body) : body;
      const models = Array.isArray(data)
        ? data
        : Array.isArray(data?.models)
          ? data.models
          : Array.isArray(data?.activities)
            ? data.activities
            : null;
      if (models) {
        for (const m of models) {
          const id = m?.id ?? m?.activity_id ?? m?.activityId;
          if (id == null) continue;
          pushId(id, {
            name: m.name ?? m.title,
            sport_type: m.sport_type ?? m.sportType ?? m.type ?? m.activity_type_display_name,
            start_date_local: m.start_date_local ?? m.startLocal ?? m.start_time,
            distance: m.distance_raw ?? m.distance,
            moving_time: m.moving_time_raw ?? m.moving_time,
            elevGain: m.elevation_gain_raw ?? m.total_elevation_gain ?? m.elevGain,
          });
        }
        if (rows.length) return rows;
      }
    } catch {
      // not JSON — fall through to regex / HTML
    }

    const text = String(body);
    const idRe = /\/activities\/(\d+)/g;
    let match;
    while ((match = idRe.exec(text)) !== null) {
      pushId(match[1]);
    }
    return rows;
  }

  async function fetchAthleteWeekInterval(athleteId, intervalLabel) {
    const url =
      `https://www.strava.com/athletes/${athleteId}/interval` +
      `?interval=${encodeURIComponent(intervalLabel)}` +
      `&interval_type=week&chart_type=miles&year_offset=0`;
    const res = await fetch(url, {
      credentials: "include",
      headers: {
        Accept:
          "text/javascript, application/javascript, application/ecmascript, application/x-ecmascript, application/json, text/html, */*",
        "X-Requested-With": "XMLHttpRequest",
      },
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
  async function walkWeekIntervals(athleteId, maxActivities) {
    const byId = new Map();
    let { year, week } = isoWeekParts(new Date());
    let emptyStreak = 0;
    let authError = null;
    const visited = [];

    for (let i = 0; i < MAX_WEEK_INTERVALS && byId.size < maxActivities; i++) {
      const label = formatWeekInterval(year, week);
      visited.push(label);
      try {
        const page = await fetchAthleteWeekInterval(athleteId, label);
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
      await sleep(160);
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
        await sleep(400);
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
    const id = payload?.id != null ? String(payload.id) : parseActivityIdFromUrl(sourceUrl);
    if (!id) return null;

    const start =
      payload.startLocal ??
      payload.start_date_local ??
      payload.startDateLocal ??
      payload.start_time ??
      payload.startDate ??
      "";
    let date = String(start).slice(0, 10);
    // Unix seconds / millis from training / interval JSON
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof payload.start_date_local_raw === "number") {
      date = new Date(payload.start_date_local_raw * 1000).toISOString().slice(0, 10);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

    const sportRaw =
      payload.activityKind?.sportType ??
      payload.sport_type ??
      payload.sportType ??
      payload.type ??
      payload.activity_type_display_name ??
      payload.activityType;
    const sport = normalizeSport(sportRaw);

    const durationS =
      typeof payload.movingTime === "number"
        ? payload.movingTime
        : typeof payload.moving_time === "number"
          ? payload.moving_time
          : typeof payload.elapsedTime === "number"
            ? payload.elapsedTime
            : typeof payload.elapsed_time === "number"
              ? payload.elapsed_time
              : undefined;

    const distanceM =
      typeof payload.distance === "number"
        ? payload.distance
        : typeof payload.distanceMeters === "number"
          ? payload.distanceMeters
          : undefined;

    const elevationGainM =
      typeof payload.elevGain === "number"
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
      payload.locationCity ??
      payload.location_city ??
      payload.city ??
      (payload.location && typeof payload.location === "string" ? payload.location : undefined);

    const activity = {
      id: `strava-${id}`,
      sport,
      date,
      title: payload.name ?? payload.title,
      sourceUrl,
    };
    if (distanceM !== undefined) activity.distanceM = distanceM;
    if (durationS !== undefined) activity.durationS = durationS;
    if (elevationGainM !== undefined) activity.elevationGainM = elevationGainM;
    if (paceSecPerKm !== undefined) activity.paceSecPerKm = paceSecPerKm;
    if (speedMps !== undefined) activity.speedMps = speedMps;
    if (geoZone) activity.geoZone = geoZone;

    const routeHints = [];
    if (payload.map?.summary_polyline || payload.map?.summaryPolyline) {
      routeHints.push("has-map-polyline");
    }
    if (Array.isArray(payload.segmentEfforts) && payload.segmentEfforts[0]?.name) {
      routeHints.push(String(payload.segmentEfforts[0].name));
    }
    if (routeHints.length) activity.routeHints = routeHints;

    return activity;
  }

  function collectActivityHrefs(doc = document) {
    const hrefs = [...doc.querySelectorAll('a[href*="/activities/"]')]
      .map((a) => a.href)
      .filter((h) => parseActivityIdFromUrl(h));
    return [...new Set(hrefs)];
  }

  /** Walk Next.js props for nested activity-like objects. */
  function walkForActivities(node, out, depth = 0) {
    if (!node || depth > 10) return;
    if (Array.isArray(node)) {
      for (const item of node) walkForActivities(item, out, depth + 1);
      return;
    }
    if (typeof node !== "object") return;

    const looksLikeActivity =
      (node.id != null || node.activityId != null) &&
      (node.name || node.title) &&
      (node.activityKind || node.sport_type || node.sportType || node.type || node.distance != null);

    if (looksLikeActivity) {
      out.push(node);
    }

    for (const key of Object.keys(node)) {
      if (key === "athlete" || key === "currentAthlete") continue;
      walkForActivities(node[key], out, depth + 1);
    }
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
        // Keep stub — week walk / enrich will fill the date.
        date = undefined;
      }

      const activity = {
        id: key,
        sport: sport || "unknown",
        date: date || "1970-01-01",
        title: title || undefined,
        sourceUrl: `https://www.strava.com/activities/${id}`,
        _needsEnrich: !date,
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

  async function enrichFromActivityPage(url) {
    try {
      const res = await fetch(url, {
        credentials: "include",
        headers: { Accept: "text/html" },
      });
      if (!res.ok) return null;
      const html = await res.text();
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
      sport_type: stub.sport_type,
      start_date_local: stub.start_date_local,
      start_date_local_raw: stub.start_date_local_raw,
      distance: typeof stub.distance === "number" ? stub.distance : undefined,
      moving_time: typeof stub.moving_time === "number" ? stub.moving_time : undefined,
      elevGain: typeof stub.elevGain === "number" ? stub.elevGain : undefined,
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
    return row;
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

    const nextData = readNextDataFromDocument();
    const pageProps = pagePropsFromNextData(nextData) ?? {};
    const athlete = pageProps.athlete ?? null;
    const athleteId =
      (athlete?.id != null ? String(athlete.id) : null) ?? parseAthleteIdFromUrl(location.href);
    const isLoggedIn =
      pageProps.isLoggedIn === true || Boolean(pageProps.currentAthlete);

    if (!athleteId) {
      throw new Error("Could not parse Strava athlete id from this tab.");
    }

    // 1) Week-interval page walk (primary).
    const weekWalk = await walkWeekIntervals(athleteId, maxActivities);
    if (weekWalk.weeksVisited[0]) {
      await syncHashToWeek(weekWalk.weeksVisited[0]);
    }

    // 2) DOM scroll as a supplement (first screen + load-more).
    await scrollFeed();

    const byId = new Map();

    for (const stub of weekWalk.stubs) {
      const row = stubToActivity(stub);
      if (row) {
        byId.set(row.id, { ...row, _fromInterval: true });
      } else {
        byId.set(`strava-${stub.id}`, {
          id: `strava-${stub.id}`,
          sport: "unknown",
          date: approximateDateFromInterval(stub.interval) || "1970-01-01",
          sourceUrl: stub.sourceUrl,
          _needsEnrich: true,
        });
      }
    }

    for (const row of activitiesFromPageProps(pageProps, profileUrl)) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
    for (const row of activitiesFromDomFeed()) {
      const prev = byId.get(row.id);
      if (!prev) byId.set(row.id, row);
      else if (prev.date === "1970-01-01" && row.date !== "1970-01-01") byId.set(row.id, row);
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
        });
      }
    }

    // 3) Enrich via same-origin activity page fetches (session cookies).
    const stubs = [...byId.values()].slice(0, maxActivities);
    for (const stub of stubs) {
      const enriched = await enrichFromActivityPage(stub.sourceUrl);
      if (!enriched) {
        if (stub._needsEnrich && stub.date === "1970-01-01") {
          byId.delete(stub.id);
        }
        continue;
      }
      byId.set(enriched.id, {
        ...stub,
        ...enriched,
        _needsEnrich: undefined,
        _fromInterval: undefined,
      });
      await sleep(100);
    }

    const activities = [...byId.values()]
      .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date !== "1970-01-01")
      .map(({ _needsEnrich, _fromInterval, ...rest }) => rest)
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
        "Logged-in session detected, but no activity rows were extracted from week intervals or the feed. Open the athlete page, confirm activities are visible, then retry.";
    } else {
      notes =
        `Chrome extension scrape (week intervals + feed). Walked ${weekWalk.weeksVisited.length} week page(s) ` +
        `(cap ${MAX_WEEK_INTERVALS} weeks / ${maxActivities} activities). ` +
        `Drop the zip under packages/shared-state/.`;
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
        strategy: "athlete-week-interval",
        intervalType: "week",
        maxWeekIntervals: MAX_WEEK_INTERVALS,
        maxActivities,
        weeksVisitedCount: weekWalk.weeksVisited.length,
      },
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
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
