/** Parse a public Strava athlete profile URL → numeric id. */
export function parseAthleteIdFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)strava\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/athletes\/(\d+)/i);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

export function parseActivityIdFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)strava\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/activities\/(\d+)/i);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

export function assertStravaAthleteUrl(url: string): string {
  const id = parseAthleteIdFromUrl(url);
  if (!id) {
    throw new Error(
      `Expected a public Strava athlete URL like https://www.strava.com/athletes/<id>, got: ${url}`,
    );
  }
  return id;
}
