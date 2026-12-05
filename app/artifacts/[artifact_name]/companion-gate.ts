import { isCompanionViewer } from "@/lib/companion/account";
import { isCompanionRequest, readHostRoutingConfig } from "@/lib/host-routing";

/**
 * On the companion host only a companion account may use an artifact route; a
 * session minted on the internal host and replayed here must not. Other hosts
 * are not touched and cost no database call.
 */
export async function companionGate(
  headers: { get(name: string): string | null },
  email: string | null | undefined,
): Promise<"not_companion" | "allowed" | "denied"> {
  if (
    !isCompanionRequest(headers.get("host"), headers.get("x-forwarded-host"), readHostRoutingConfig())
  ) {
    return "not_companion";
  }
  return (await isCompanionViewer(email)) ? "allowed" : "denied";
}
