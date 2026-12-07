/**
 * /companion — status of the companion server and the artifacts released
 * externally. Super admin only; the guard lives in this route's layout.tsx.
 */
import { CompanionPage } from "./components/companion-page";

export const dynamic = "force-dynamic";

export default function Page() {
  return <CompanionPage />;
}
