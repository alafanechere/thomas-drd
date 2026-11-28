import Link from "next/link";
import type { Dictionary, Locale } from "@/lib/i18n";
import { LocaleSwitch } from "./LocaleSwitch";

export function AppShell({
  locale,
  t,
  athleteId,
  athleteName,
  active,
  children,
}: {
  locale: Locale;
  t: Dictionary;
  athleteId: string | null;
  athleteName?: string | null;
  active: "feed" | "profile" | "goals";
  children: React.ReactNode;
}) {
  const q = athleteId ? `?athlete=${encodeURIComponent(athleteId)}` : "";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-name">{t.appName}</span>
          <span className="brand-tag">
            {t.tagline}
            {athleteName ? ` · ${athleteName}` : ""}
          </span>
        </div>
        <nav className="nav" aria-label="Main">
          <Link href={`/${q}`} className={active === "feed" ? "active" : undefined}>
            {t.nav.feed}
          </Link>
          <Link
            href={`/profile${q}`}
            className={active === "profile" ? "active" : undefined}
          >
            {t.nav.profile}
          </Link>
          <Link
            href={`/goals${q}`}
            className={active === "goals" ? "active" : undefined}
          >
            {t.nav.goals}
          </Link>
        </nav>
        <div className="top-meta">
          <LocaleSwitch locale={locale} labels={t.locale} />
        </div>
      </header>
      {children}
      <p className="footer-note">{t.common.localOnly}</p>
    </div>
  );
}
