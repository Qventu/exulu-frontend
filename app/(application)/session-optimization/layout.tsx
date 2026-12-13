// Server-side route guard for /session-optimization — super admin only, from
// nav-config ("session-optimization"). The page is a client component, so the
// guard lives in this server layout.
import type { ReactNode } from "react";

import { guardRoute } from "@/lib/route-guard";

export default async function SessionOptimizationLayout({ children }: { children: ReactNode }) {
  return (await guardRoute("session-optimization")) ?? children;
}
