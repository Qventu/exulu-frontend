import "../globals.css";
import { fontVariables } from "@/lib/fonts";
import type { Viewport } from "next";
import { headers } from "next/headers";
import * as React from "react";

import { loginAssetsFor } from "@/app/(authentication)/login-config";
import { isCompanionRequest, readHostRoutingConfig } from "@/lib/host-routing";
import { cn } from "@/lib/utils";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function ArtifactsLayout({ children }: { children: React.ReactNode }) {
  // Artifact pages are also served on the companion host, where the backend
  // address must not reach external visitors: same rule as the login layout.
  const requestHeaders = await headers();
  const companion = isCompanionRequest(
    requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-host"),
    readHostRoutingConfig(),
  );
  const assets = loginAssetsFor(process.env, companion);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href={assets.icon} type={companion ? undefined : "image/png"} />
      </head>
      <body className={cn("bg-background font-sans antialiased", fontVariables)}>
        {children}
      </body>
    </html>
  );
}
