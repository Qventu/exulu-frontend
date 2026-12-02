import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { loginAssetsFor } from "@/app/(authentication)/login-config";
import { isCompanionRequest, readHostRoutingConfig } from "@/lib/host-routing";

// Request-time env: the package ships prebuilt, so a static route would
// bake in the empty build-time BACKEND/APP_NAME values.
export const dynamic = "force-dynamic";

// Served from the frontend origin because browsers reject cross-origin
// manifests. The icon inside may point at the backend, same as the logos:
// clients drop favicon.png into the public/ folder their backend serves.
// One 512px icon satisfies Edge/Chrome installability (>=144px), which is
// what produces the Windows taskbar / home-screen icon.
//
// On the companion host the manifest is public, so its icon must be
// same-origin: the backend address must not reach external visitors.
export async function GET() {
  const requestHeaders = await headers();
  const companion = isCompanionRequest(
    requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-host"),
    readHostRoutingConfig(),
  );
  const backend = process.env.BACKEND || "";
  const name = process.env.APP_NAME || "IMP";
  return NextResponse.json(
    {
      name,
      short_name: name,
      start_url: "/",
      display: "standalone",
      icons: [
        companion
          ? { src: loginAssetsFor(process.env, true).icon, sizes: "any", type: "image/x-icon" }
          : {
              src: `${backend}/favicon.png`,
              sizes: "512x512",
              type: "image/png",
            },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
