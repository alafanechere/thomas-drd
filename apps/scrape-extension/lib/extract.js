/**
 * Extract Strava athlete meta + activities from the logged-in page.
 * Prefer `__NEXT_DATA__`, then DOM feed, then same-origin activity HTML fetches
 * (credentials: include — uses the user's Chrome Strava session).
 */
(function (global) {
  const SCRAPER_VERSION = "0.1.0-extension";
  const MAX_ACTIVITIES = 80;
  const MAX_SCROLL_ROUNDS = 8;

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

  async function scrollFeed() {
    for (let i = 0; i < MAX_SCROLL_ROUNDS; i++) {
      window.scrollBy(0, Math.max(1200, window.innerHeight * 1.4));
      await sleep(450);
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
      payload.startDate ??
      "";
    const date = String(start).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

    const sportRaw =
      payload.activityKind?.sportType ??
      payload.sport_type ??
      payload.sportType ??
      payload.type ??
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
      const sourceUrl = id
        ? `https://www.strava.com/activities/${id}`
        : baseUrl;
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
    // 12.3 km / 1,234 m / 45:30 / 1h 12m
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

      // Heuristic date: <time datetime> near the card
      const timeEl = card?.querySelector("time[datetime]");
      let date = timeEl?.getAttribute("datetime")?.slice(0, 10);
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        // Skip DOM stubs without a reliable date — enrichment pass fills them.
        continue;
      }

      const activity = {
        id: key,
        sport: sport || "unknown",
        date,
        title: title || undefined,
        sourceUrl: `https://www.strava.com/activities/${id}`,
      };

      const text = card?.textContent || "";
      const elevMatch = text.match(/([\d,.]+)\s*m\b/);
      const distMatch = text.match(/([\d,.]+)\s*km\b/i);
      if (distMatch) activity.distanceM = parseMetricNumber(`${distMatch[1]} km`);
      if (elevMatch && !distMatch) {
        // avoid mistaking distance units — only elevation if labeled
      }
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
        // Some layouts nest differently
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

  /**
   * Main scrape of the current athlete tab.
   * @param {{ maxActivities?: number }} [options]
   */
  async function scrapeCurrentAthletePage(options = {}) {
    const { buildSummary } = global.ThomasScrapeSummary;
    const { mvpSportsIn } = global.ThomasScrapeSports;
    const maxActivities = options.maxActivities ?? MAX_ACTIVITIES;

    const profileUrl = location.href.split("?")[0];
    if (!/\/athletes\/\d+/i.test(location.pathname)) {
      throw new Error(
        "Open a Strava athlete profile URL (https://www.strava.com/athletes/<id>) in this tab, then scrape again.",
      );
    }

    await scrollFeed();

    const nextData = readNextDataFromDocument();
    const pageProps = pagePropsFromNextData(nextData) ?? {};
    const athlete = pageProps.athlete ?? null;
    const athleteId =
      (athlete?.id != null ? String(athlete.id) : null) ?? parseAthleteIdFromUrl(location.href);
    const isLoggedIn =
      pageProps.isLoggedIn === true || Boolean(pageProps.currentAthlete);

    let activities = activitiesFromPageProps(pageProps, profileUrl);
    const fromDom = activitiesFromDomFeed();
    const byId = new Map(activities.map((a) => [a.id, a]));
    for (const row of fromDom) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }

    const hrefs = collectActivityHrefs();
    for (const href of hrefs) {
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

    // Enrich via same-origin fetches (logged-in session cookies).
    const stubs = [...byId.values()].slice(0, maxActivities);
    for (const stub of stubs) {
      const enriched = await enrichFromActivityPage(stub.sourceUrl);
      if (!enriched) {
        if (stub._needsEnrich || stub.date === "1970-01-01") {
          byId.delete(stub.id);
        }
        continue;
      }
      byId.set(enriched.id, { ...stub, ...enriched, _needsEnrich: undefined });
      await sleep(120);
    }

    activities = [...byId.values()]
      .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date !== "1970-01-01")
      .map(({ _needsEnrich, ...rest }) => rest)
      .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)))
      .slice(0, maxActivities);

    const zones = athlete ? zonesFromAthlete(athlete) : [];
    for (const a of activities) {
      if (a.geoZone) zones.push(a.geoZone);
    }
    const uniqueZones = [...new Set(zones)].sort();
    const sportsDetected = mvpSportsIn(activities.map((a) => a.sport));

    let notes;
    if (!isLoggedIn) {
      notes =
        "Extension scrape ran but Strava did not report logged-in. Log into Strava in this Chrome profile, reload the athlete page, and scrape again.";
    } else if (activities.length === 0) {
      notes =
        "Logged-in session detected, but no activity rows were extracted. Scroll the feed, confirm you can see activities, then retry.";
    } else {
      notes =
        "Chrome extension scrape using the user's logged-in Strava session (no Playwright / CDP). Drop the zip under packages/shared-state/.";
    }

    const profileMeta = {
      url: athleteId ? `https://www.strava.com/athletes/${athleteId}` : profileUrl,
      scrapedAt: new Date().toISOString(),
      sportsDetected,
      zones: uniqueZones,
      sourceAthleteId: athleteId ?? undefined,
      sourceDisplayName: athlete ? displayName(athlete) : undefined,
      scrapeMode: "extension",
      scraperVersion: SCRAPER_VERSION,
      notes,
      sessionLoggedIn: isLoggedIn,
    };

    return {
      profileMeta,
      activities,
      summary: buildSummary(activities),
    };
  }

  global.ThomasScrapeExtract = {
    SCRAPER_VERSION,
    scrapeCurrentAthletePage,
    parseAthleteIdFromUrl,
    parseActivityIdFromUrl,
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
