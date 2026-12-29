"use client";

/**
 * The composer's prefill seed channel, shared by the internal chat controller
 * (hooks.ts) and the guest one (use-public-chat-session.ts). See the doc
 * comment on ChatSessionController's `pendingInput` for why it exists.
 *
 * The nonce is the whole point: a seed repeated with the SAME text must
 * still register as a fresh event, so the composer keys its effect on the
 * nonce rather than diffing text, then consumes the slot.
 */

import * as React from "react";

export type InputSeedMode = boolean | "inline";

export interface PendingInput {
  text: string;
  nonce: number;
  append?: InputSeedMode;
}

export function useInputSeed() {
  const [pendingInput, setPendingInput] = React.useState<PendingInput | null>(null);
  const nonceRef = React.useRef(0);
  const seedInput = React.useCallback((text: string, append: InputSeedMode = false) => {
    nonceRef.current += 1;
    setPendingInput({ text, nonce: nonceRef.current, ...(append && { append }) });
  }, []);
  const consumePendingInput = React.useCallback(() => {
    setPendingInput(null);
  }, []);
  return { pendingInput, seedInput, consumePendingInput };
}
