import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";

import { getAuthOptions } from "@/app/api/auth/[...nextauth]/options";

import { companionGate } from "../companion-gate";

export const dynamic = "force-dynamic";

/**
 * `?preview=1` marks a thumbnail or list preview. The backend counts every
 * content request as an open and stamps `last_opened_at` unless the request
 * says it is a preview, so the flag has to survive this proxy — otherwise a
 * page of favourite cards would read as a dozen opens. Only the exact value
 * is forwarded; nothing else from the query string reaches the backend.
 */
function previewSuffix(req: NextRequest): string {
  let preview: string | null = null;
  try {
    preview = (req.nextUrl ?? new URL(req.url)).searchParams.get("preview");
  } catch {
    preview = null;
  }
  return preview === "1" ? "?preview=1" : "";
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ artifact_name: string }> },
) {
  const { artifact_name } = await params;
  const backend = process.env.BACKEND;
  if (!backend) {
    return NextResponse.json({ detail: "Server misconfigured." }, { status: 500 });
  }

  const metaRes = await fetch(
    `${backend}/shared-artifacts/${encodeURIComponent(artifact_name)}/meta`,
    { cache: "no-store" },
  );
  if (!metaRes.ok) return new NextResponse(null, { status: metaRes.status });
  const meta = await metaRes.json();

  // public: no credential — the share name is the capability.
  const headers: Record<string, string> = {};
  if (meta.auth_mode === "regular") {
    const session: any = await getServerSession(await getAuthOptions());
    if (!session?.user?.jwt) return new NextResponse(null, { status: 401 });
    if ((await companionGate(req.headers, session.user.email)) === "denied") {
      return new NextResponse(null, { status: 403 });
    }
    headers["Authorization"] = `Bearer ${session.user.jwt}`;
  } else if (meta.auth_mode === "password") {
    const pw = (await cookies()).get(`share_pw_${artifact_name}`)?.value;
    if (!pw) return new NextResponse(null, { status: 401 });
    headers["x-share-password"] = pw;
  }

  const contentRes = await fetch(
    `${backend}/shared-artifacts/${encodeURIComponent(artifact_name)}/content${previewSuffix(req)}`,
    { headers, cache: "no-store" },
  );
  if (!contentRes.ok) return new NextResponse(null, { status: contentRes.status });

  const buf = Buffer.from(await contentRes.arrayBuffer());
  const respHeaders = new Headers();
  respHeaders.set(
    "Content-Type",
    contentRes.headers.get("content-type") ?? "application/octet-stream",
  );
  const cd = contentRes.headers.get("content-disposition");
  if (cd) respHeaders.set("Content-Disposition", cd);
  respHeaders.set("Cache-Control", "private, no-store");
  return new NextResponse(buf, { status: 200, headers: respHeaders });
}
