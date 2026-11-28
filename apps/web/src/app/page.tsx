import { ATHLETES_DIR, MVP_SPORTS } from "@thomas-drd/shared-state";

export default function HomePage() {
  return (
    <main style={{ fontFamily: "system-ui", padding: "2rem", maxWidth: 40 + "rem" }}>
      <h1>Fake Athlete — Local Viewer</h1>
      <p>
        Stub app. Wire screens (feed, detail, profile, goals/plan) to a Shared State
        workspace under <code>{ATHLETES_DIR}/</code>.
      </p>
      <p>
        MVP sports: {MVP_SPORTS.join(", ")}.
      </p>
    </main>
  );
}
