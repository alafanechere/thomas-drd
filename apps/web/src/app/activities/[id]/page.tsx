import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { getI18n } from "@/lib/i18n";
import {
  formatDateTime,
  formatDistanceKm,
  formatDuration,
  formatElevation,
} from "@/lib/format";
import { resolveActivity, resolveDefaultAthleteId } from "@/lib/load-athlete";

export default async function ActivityDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ athlete?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { locale, t } = await getI18n();
  const athleteId = await resolveDefaultAthleteId(sp.athlete);
  if (!athleteId) notFound();

  const resolved = await resolveActivity(athleteId, id);
  if (!resolved) notFound();

  const { athlete, item, fitAbsolutePath } = resolved;
  const q = `?athlete=${encodeURIComponent(athleteId)}`;

  return (
    <AppShell
      locale={locale}
      t={t}
      athleteId={athleteId}
      athleteName={athlete.identity?.name}
      active="feed"
    >
      <Link className="back-link" href={`/${q}`}>
        ← {t.detail.back}
      </Link>

      <div className="page-header">
        <h1>{item.title}</h1>
        <p>
          {t.sports[item.sport as keyof typeof t.sports] ?? item.sport} ·{" "}
          {formatDateTime(item.start, locale)}
        </p>
      </div>

      <section className="panel">
        <h2>{t.detail.metadata}</h2>
        <div className="stats-grid">
          <div className="stat">
            <span className="label">{t.detail.sport}</span>
            <span className="value">
              {t.sports[item.sport as keyof typeof t.sports] ?? item.sport}
            </span>
          </div>
          <div className="stat">
            <span className="label">{t.detail.distance}</span>
            <span className="value">
              {formatDistanceKm(item.distanceM, locale)}
            </span>
          </div>
          <div className="stat">
            <span className="label">{t.detail.duration}</span>
            <span className="value">{formatDuration(item.durationS)}</span>
          </div>
          <div className="stat">
            <span className="label">{t.detail.elevation}</span>
            <span className="value">
              {formatElevation(item.elevationGainM, locale)}
            </span>
          </div>
        </div>
        <div className="meta-row" style={{ marginTop: "0.9rem" }}>
          <span>
            {t.detail.source}:{" "}
            {item.source === "timeline"
              ? t.feed.sourceTimeline
              : t.feed.sourceArchive}
          </span>
          {item.geoZone ? (
            <span>
              {t.detail.zone}: {item.geoZone}
            </span>
          ) : null}
          {item.lifeEvent ? (
            <span>
              {t.detail.lifeEvent}: {item.lifeEvent}
            </span>
          ) : null}
        </div>
      </section>

      <section className="panel">
        <h2>Map</h2>
        <div className="placeholder-box">{t.detail.mapPlaceholder}</div>
      </section>

      <section className="panel">
        <h2>Stats</h2>
        <div className="placeholder-box">{t.detail.statsPlaceholder}</div>
        <div className="meta-row" style={{ marginTop: "0.9rem" }}>
          {fitAbsolutePath ? (
            <>
              <span className="badge">{t.detail.fitReady}</span>
              <a
                className="btn primary"
                href={`/api/fit/${encodeURIComponent(athleteId)}/${encodeURIComponent(id)}`}
              >
                {t.detail.downloadFit}
              </a>
            </>
          ) : (
            <span className="badge">{t.detail.fitMissing}</span>
          )}
        </div>
      </section>

      <section className="panel">
        <h2>{t.detail.photos}</h2>
        {item.photoRefs.length === 0 ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            {t.detail.noPhotos}
          </p>
        ) : (
          <div className="photo-grid">
            {item.photoRefs.map((ref) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={ref}
                src={`/api/photo/${encodeURIComponent(athleteId)}/${encodeURIComponent(id)}/${ref
                  .split("/")
                  .map(encodeURIComponent)
                  .join("/")}`}
                alt=""
              />
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
