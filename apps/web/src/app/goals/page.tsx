import { AppShell } from "@/components/AppShell";
import { PresentCursorForm } from "@/components/PresentCursorForm";
import { getI18n } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { loadAthlete, resolveDefaultAthleteId } from "@/lib/load-athlete";

export default async function GoalsPage({
  searchParams,
}: {
  searchParams: Promise<{ athlete?: string }>;
}) {
  const params = await searchParams;
  const { locale, t } = await getI18n();
  const athleteId = await resolveDefaultAthleteId(params.athlete);

  if (!athleteId) {
    return (
      <AppShell locale={locale} t={t} athleteId={null} active="goals">
        <div className="page-header">
          <h1>{t.goals.title}</h1>
          <p>{t.feed.noAthletes}</p>
        </div>
      </AppShell>
    );
  }

  const athlete = await loadAthlete(athleteId);

  return (
    <AppShell
      locale={locale}
      t={t}
      athleteId={athleteId}
      athleteName={athlete.identity?.name}
      active="goals"
    >
      <div className="page-header">
        <h1>{t.goals.title}</h1>
        <p>{t.goals.subtitle}</p>
      </div>

      <section className="panel">
        <h2>{t.goals.goal}</h2>
        {athlete.goalMarkdown ? (
          <div className="markdown">{athlete.goalMarkdown}</div>
        ) : (
          <p style={{ margin: 0 }}>{t.goals.noGoal}</p>
        )}
      </section>

      <section className="panel">
        <h2>{t.goals.presentCursor}</h2>
        <PresentCursorForm
          athleteId={athleteId}
          initialDate={athlete.presentCursor?.date ?? "2026-01-01"}
          labels={{
            presentCursor: t.goals.presentCursor,
            presentHint: t.goals.presentHint,
            saveCursor: t.goals.saveCursor,
            saved: t.goals.saved,
            invalidDate: t.goals.invalidDate,
          }}
        />
      </section>

      <section className="panel">
        <h2>{t.goals.plan}</h2>
        {athlete.planMarkdown ? (
          <div className="markdown">{athlete.planMarkdown}</div>
        ) : (
          <div className="notice">{t.goals.noPlan}</div>
        )}
        {athlete.coachNotes ? (
          <>
            <h2 style={{ marginTop: "1.25rem" }}>{t.goals.notes}</h2>
            <div className="markdown">{athlete.coachNotes}</div>
          </>
        ) : null}
      </section>

      <section className="panel">
        <h2>{t.goals.lifeEvents}</h2>
        {athlete.lifeEvents.length === 0 ? (
          <p style={{ margin: 0 }}>{t.goals.noLifeEvents}</p>
        ) : (
          <div className="activity-list">
            {athlete.lifeEvents.map((ev) => (
              <div key={ev.id} className="activity-card">
                <div>
                  <h2 style={{ textTransform: "capitalize" }}>{ev.kind}</h2>
                  <div className="meta-row">
                    <span>
                      {t.goals.from} {formatDate(ev.start, locale)} {t.goals.to}{" "}
                      {formatDate(ev.end, locale)}
                    </span>
                    {ev.note ? <span>{ev.note}</span> : null}
                  </div>
                </div>
                <span className="badge">{ev.id}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
