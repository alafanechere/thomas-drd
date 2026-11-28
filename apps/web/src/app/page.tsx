import Link from "next/link";
import { MVP_SPORTS } from "@thomas-drd/shared-state";
import { AppShell } from "@/components/AppShell";
import { getI18n } from "@/lib/i18n";
import {
  formatDateTime,
  formatDistanceKm,
  formatDuration,
  formatElevation,
} from "@/lib/format";
import {
  buildFeed,
  listAthletes,
  loadAthlete,
  resolveDefaultAthleteId,
} from "@/lib/load-athlete";
import { getSharedStateRoot } from "@/lib/workspace";

export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ athlete?: string; sport?: string }>;
}) {
  const params = await searchParams;
  const { locale, t } = await getI18n();
  const athleteIds = listAthletes();
  const athleteId = await resolveDefaultAthleteId(params.athlete);
  const sport = params.sport ?? "all";

  if (!athleteId) {
    return (
      <AppShell locale={locale} t={t} athleteId={null} active="feed">
        <div className="page-header">
          <h1>{t.feed.title}</h1>
          <p>{t.feed.noAthletes}</p>
        </div>
        <div className="notice warn">
          {t.common.sharedState}: <code>{getSharedStateRoot()}</code>
        </div>
      </AppShell>
    );
  }

  const athlete = await loadAthlete(athleteId);
  const feed = buildFeed(athlete, sport);
  const qBase = `athlete=${encodeURIComponent(athleteId)}`;

  return (
    <AppShell
      locale={locale}
      t={t}
      athleteId={athleteId}
      athleteName={athlete.identity?.name}
      active="feed"
    >
      <div className="page-header">
        <h1>{t.feed.title}</h1>
        <p>{t.feed.subtitle}</p>
      </div>

      {!athlete.archivePresent ? (
        <div className="notice warn">{t.feed.locked}</div>
      ) : null}

      {athlete.archivePresent && !athlete.timelinePresent ? (
        <div className="notice">{t.feed.waitingCoach}</div>
      ) : null}

      {athleteIds.length > 1 ? (
        <div className="filters" aria-label={t.common.athlete}>
          {athleteIds.map((id) => (
            <Link
              key={id}
              className={`chip${id === athleteId ? " active" : ""}`}
              href={`/?athlete=${encodeURIComponent(id)}&sport=${sport}`}
            >
              {id}
            </Link>
          ))}
        </div>
      ) : null}

      <div className="filters" aria-label="Sports">
        <Link
          className={`chip${sport === "all" ? " active" : ""}`}
          href={`/?${qBase}&sport=all`}
        >
          {t.feed.filterAll}
        </Link>
        {MVP_SPORTS.map((s) => (
          <Link
            key={s}
            className={`chip${sport === s ? " active" : ""}`}
            href={`/?${qBase}&sport=${s}`}
          >
            {t.sports[s]}
          </Link>
        ))}
      </div>

      {feed.length === 0 ? (
        <div className="notice">{t.feed.empty}</div>
      ) : (
        <div className="activity-list">
          {feed.map((item) => (
            <Link
              key={`${item.source}-${item.id}`}
              className="activity-card"
              href={`/activities/${encodeURIComponent(item.id)}?${qBase}`}
            >
              <div>
                <h2>{item.title}</h2>
                <div className="meta-row">
                  <span className="badge">
                    {t.sports[item.sport as keyof typeof t.sports] ?? item.sport}
                  </span>
                  <span>{formatDateTime(item.start, locale)}</span>
                  <span>{formatDistanceKm(item.distanceM, locale)}</span>
                  <span>{formatDuration(item.durationS)}</span>
                  <span>{formatElevation(item.elevationGainM, locale)}</span>
                </div>
              </div>
              <div className="meta-row" style={{ justifyContent: "flex-end" }}>
                <span className="badge">
                  {item.source === "timeline"
                    ? t.feed.sourceTimeline
                    : t.feed.sourceArchive}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
