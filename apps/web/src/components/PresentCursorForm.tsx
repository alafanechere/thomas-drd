"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function PresentCursorForm({
  athleteId,
  initialDate,
  labels,
}: {
  athleteId: string;
  initialDate: string;
  labels: {
    presentCursor: string;
    presentHint: string;
    saveCursor: string;
    saved: string;
    invalidDate: string;
  };
}) {
  const router = useRouter();
  const [date, setDate] = useState(initialDate);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setMessage(labels.invalidDate);
      return;
    }
    startTransition(async () => {
      const res = await fetch("/api/present-cursor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ athleteId, date }),
      });
      if (!res.ok) {
        setMessage(labels.invalidDate);
        return;
      }
      setMessage(labels.saved);
      router.refresh();
    });
  }

  return (
    <form className="form-row" onSubmit={onSubmit}>
      <label>
        {labels.presentCursor}
        <input
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setMessage(null);
          }}
        />
      </label>
      <button className="btn primary" type="submit" disabled={pending}>
        {labels.saveCursor}
      </button>
      <p style={{ flexBasis: "100%", margin: 0, color: "var(--ink-muted)" }}>
        {labels.presentHint}
        {message ? ` · ${message}` : ""}
      </p>
    </form>
  );
}
