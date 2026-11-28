import type { Locale } from "./i18n";

export function metersToKm(m: number | undefined): number | undefined {
  if (m == null || Number.isNaN(m)) return undefined;
  return m / 1000;
}

export function formatDistanceKm(
  meters: number | undefined,
  locale: Locale,
): string {
  const km = metersToKm(meters);
  if (km == null) return "—";
  return (
    new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
      maximumFractionDigits: 1,
    }).format(km) + " km"
  );
}

export function formatElevation(
  meters: number | undefined,
  locale: Locale,
): string {
  if (meters == null || Number.isNaN(meters)) return "—";
  return (
    new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
      maximumFractionDigits: 0,
    }).format(meters) + " m"
  );
}

export function formatDuration(sec: number | undefined): string {
  if (sec == null || Number.isNaN(sec)) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function formatDateTime(iso: string, locale: Locale): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    dateStyle: "medium",
    timeStyle: iso.length > 10 ? "short" : undefined,
  }).format(d);
}

export function formatDate(iso: string, locale: Locale): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    dateStyle: "medium",
  }).format(d);
}
