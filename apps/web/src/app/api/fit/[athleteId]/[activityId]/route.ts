import { promises as fs } from "node:fs";
import { NextResponse } from "next/server";
import {
  resolveInWorkspace,
  timelineActivityFitPath,
} from "@thomas-drd/shared-state";
import { getSharedStateRoot } from "@/lib/workspace";

export async function GET(
  _request: Request,
  context: { params: Promise<{ athleteId: string; activityId: string }> },
) {
  const { athleteId, activityId } = await context.params;
  const fitPath = resolveInWorkspace(
    getSharedStateRoot(),
    timelineActivityFitPath(athleteId, activityId),
  );

  try {
    const data = await fs.readFile(fitPath);
    return new NextResponse(data, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${activityId}.fit"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "FIT not found" }, { status: 404 });
  }
}
