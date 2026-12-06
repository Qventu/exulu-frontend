// Server-side route guard for /companion — gate from nav-config ("companion"):
// super admin only (nav-hidden must imply route-guarded). The page is a
// client component, so the guard lives in this server layout.
import type { ReactNode } from "react";

import { guardRoute } from "@/lib/route-guard";

export default async function CompanionLayout({ children }: { children: ReactNode }) {
  return (await guardRoute("companion")) ?? children;
}
