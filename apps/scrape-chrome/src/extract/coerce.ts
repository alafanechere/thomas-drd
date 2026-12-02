export function decodeHtmlEntities(str: string): string {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function safeJsonParse(raw: unknown): unknown {
  if (raw == null) return null;
  try {
    return JSON.parse(String(raw));
  } catch {
    try {
      return JSON.parse(decodeHtmlEntities(String(raw)));
    } catch {
      return null;
    }
  }
}

export function coerceDistanceM(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (value == null) return undefined;
  const s = String(value).trim();
  if (!s) return undefined;
  const mi = s.match(/([\d,.]+)\s*mi\b/i);
  if (mi?.[1]) return Number(mi[1].replace(/,/g, "")) * 1609.34;
  const km = s.match(/([\d,.]+)\s*km\b/i);
  if (km?.[1]) return Number(km[1].replace(/,/g, "")) * 1000;
  const m = s.match(/([\d,.]+)\s*m\b/i);
  if (m?.[1]) return Number(m[1].replace(/,/g, ""));
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

export function coerceDurationS(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value == null) return undefined;
  const cleaned = String(value).replace(/,/g, "").trim();
  if (!cleaned) return undefined;
  const hm = cleaned.match(/^(\d+)\s*h\s*(\d+)\s*m(?:\s*(\d+)\s*s)?/i);
  if (hm) {
    return (
      Number(hm[1]) * 3600 + Number(hm[2]) * 60 + (hm[3] != null ? Number(hm[3]) : 0)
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

export function coerceElevationM(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value == null) return undefined;
  const s = String(value).trim();
  if (!s) return undefined;
  const ft = s.match(/([\d,.]+)\s*ft\b/i);
  if (ft?.[1]) return Number(ft[1].replace(/,/g, "")) * 0.3048;
  const m = s.match(/([\d,.]+)\s*m\b/i);
  if (m?.[1]) return Number(m[1].replace(/,/g, ""));
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}
