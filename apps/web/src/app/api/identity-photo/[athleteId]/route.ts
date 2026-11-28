import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  athleteLayoutPaths,
  resolveInWorkspace,
  type AthleteIdentity,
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
  context: { params: Promise<{ athleteId: string }> },
) {
  const { athleteId } = await context.params;
  const root = getSharedStateRoot();
  const paths = athleteLayoutPaths(athleteId);
  const identityPath = resolveInWorkspace(root, paths.identity);

  let photoName = "identity-photo.svg";
  try {
    const identity = JSON.parse(
      await fs.readFile(identityPath, "utf8"),
    ) as AthleteIdentity;
    if (identity.photo) photoName = identity.photo;
  } catch {
    // fall through with default
  }

  const filePath = resolveInWorkspace(root, `${paths.assets}/${photoName}`);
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
