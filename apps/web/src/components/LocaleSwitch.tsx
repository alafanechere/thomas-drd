"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Locale } from "@/lib/i18n";

export function LocaleSwitch({
  locale,
  labels,
}: {
  locale: Locale;
  labels: { en: string; fr: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function setLocale(next: Locale) {
    if (next === locale) return;
    startTransition(async () => {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      router.refresh();
    });
  }

  return (
    <div className="locale-switch" aria-label="Language">
      <button
        type="button"
        className={locale === "en" ? "active" : undefined}
        disabled={pending}
        onClick={() => setLocale("en")}
      >
        {labels.en}
      </button>
      <button
        type="button"
        className={locale === "fr" ? "active" : undefined}
        disabled={pending}
        onClick={() => setLocale("fr")}
      >
        {labels.fr}
      </button>
    </div>
  );
}
