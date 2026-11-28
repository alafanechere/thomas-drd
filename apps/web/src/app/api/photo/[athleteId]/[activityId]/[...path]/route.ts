import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  resolveInWorkspace,
  timelineActivityPhotosDir,
} from "@thomas-drd/shared-state";
import { getSharedStateRoot } from "@/lib/workspace";

const CONTENT_TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ athleteId: string; activityId: string; path: string[] }>;
  },
) {
  const { athleteId, activityId, path: parts } = await context.params;
  if (!parts?.length || parts.some((p) => p.includes("..") || p.includes("/"))) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const photosDir = resolveInWorkspace(
    getSharedStateRoot(),
    timelineActivityPhotosDir(athleteId, activityId),
  );
  const filePath = path.join(photosDir, ...parts);
  if (!filePath.startsWith(photosDir)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    return new NextResponse(data, {
      headers: {
        "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }
}
