/** Map Strava sportType / activity kind labels → archive sport (MVP-normalized). */
(function (global) {
  const MVP_SPORTS = ["trail", "running", "hiking", "cycling"];

  const STRAVA_SPORT_MAP = {
    run: "running",
    virtualrun: "running",
    trailrun: "trail",
    ride: "cycling",
    virtualride: "cycling",
    gravelride: "cycling",
    mountainbikeride: "cycling",
    ebikeride: "cycling",
    emountainbikeride: "cycling",
    hike: "hiking",
    walk: "hiking",
    trail: "trail",
    running: "running",
    hiking: "hiking",
    cycling: "cycling",
  };

  function normalizeSport(raw) {
    if (!raw) return "unknown";
    const key = String(raw).trim().toLowerCase().replace(/[\s_-]+/g, "");
    return STRAVA_SPORT_MAP[key] ?? String(raw).trim().toLowerCase();
  }

  function isMvpSport(sport) {
    return MVP_SPORTS.includes(sport);
  }

  function mvpSportsIn(sports) {
    const set = new Set();
    for (const s of sports) {
      if (isMvpSport(s)) set.add(s);
    }
    return MVP_SPORTS.filter((s) => set.has(s));
  }

  global.ThomasScrapeSports = {
    MVP_SPORTS,
    normalizeSport,
    isMvpSport,
    mvpSportsIn,
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
