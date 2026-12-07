// Server-side route guard for /keys — gate from nav-config ("keys"):
// SA || role.api:w (navigation.md §1.2/§1.3 rule 5: nav-hidden must imply
// route-guarded; closes the /keys open-by-URL gap). The backend lets the
// same people issue keys, bounded by its issuer rules (see ./issuer.ts). The
// page is a client component, so the guard lives in this server layout.
import type { ReactNode } from "react";

import { guardRoute } from "@/lib/route-guard";

export default async function KeysLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (await guardRoute("keys")) ?? children;
}
