import { AppShell } from "@/components/AppShell";
import { getI18n } from "@/lib/i18n";
import { formatDistanceKm, formatElevation } from "@/lib/format";
import { loadAthlete, resolveDefaultAthleteId } from "@/lib/load-athlete";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ athlete?: string }>;
}) {
  const params = await searchParams;
  const { locale, t } = await getI18n();
  const athleteId = await resolveDefaultAthleteId(params.athlete);

  if (!athleteId) {
    return (
      <AppShell locale={locale} t={t} athleteId={null} active="profile">
        <div className="page-header">
          <h1>{t.profile.title}</h1>
          <p>{t.feed.noAthletes}</p>
        </div>
      </AppShell>
    );
  }

  const athlete = await loadAthlete(athleteId);
  const identity = athlete.identity;
  const summary = athlete.archiveSummary;

  const totalDistanceM = summary?.volumeBySport
    ? Object.values(summary.volumeBySport).reduce(
        (acc, v) => acc + (v?.distanceM ?? 0),
        0,
      )
    : undefined;

  return (
    <AppShell
      locale={locale}
      t={t}
      athleteId={athleteId}
      athleteName={identity?.name}
      active="profile"
    >
      <div className="page-header">
        <h1>{t.profile.title}</h1>
        <p>{t.profile.subtitle}</p>
      </div>

      <section className="panel">
        {identity ? (
          <div className="profile-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="avatar"
              src={`/api/identity-photo/${encodeURIComponent(athleteId)}`}
              alt=""
            />
            <div>
              <h2 style={{ margin: "0 0 0.35rem" }}>{identity.name}</h2>
              {identity.bio ? (
                <p style={{ margin: 0, color: "var(--ink-muted)" }}>
                  <strong>{t.profile.bio}:</strong> {identity.bio}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <p style={{ margin: 0 }}>{t.profile.noIdentity}</p>
        )}
      </section>

      <section className="panel">
        <h2>{t.profile.stats}</h2>
        {!summary ? (
          <p style={{ margin: 0 }}>{t.profile.noStats}</p>
        ) : (
          <div className="stats-grid">
            <div className="stat">
              <span className="label">{t.profile.totalActivities}</span>
              <span className="value">{summary.activityCount ?? "—"}</span>
            </div>
            <div className="stat">
              <span className="label">{t.profile.totalDistance}</span>
              <span className="value">
                {formatDistanceKm(totalDistanceM, locale)}
              </span>
            </div>
            <div className="stat">
              <span className="label">{t.profile.avgWeekly}</span>
              <span className="value">
                {summary.frequencyPerWeek != null
                  ? `${summary.frequencyPerWeek}`
                  : "—"}
              </span>
            </div>
            <div className="stat">
              <span className="label">{t.profile.timelineCount}</span>
              <span className="value">{athlete.timeline.length}</span>
            </div>
            <div className="stat">
              <span className="label">{t.profile.totalElevation}</span>
              <span className="value">
                {formatElevation(
                  athlete.archive.reduce(
                    (acc, a) => acc + (a.elevationGainM ?? 0),
                    0,
                  ),
                  locale,
                )}
              </span>
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
