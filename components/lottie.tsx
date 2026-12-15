"use client";

import Lottie from "lottie-react";
import { useEffect, useState } from "react";

import { getPresignedUrl } from "@/lib/api/signed-url";

type AnimationData = { layers: unknown[] };

// The same animation can appear in the header, a list and a message together.
const cache = new Map<
  string,
  { expiresAt: number; data: Promise<AnimationData> }
>();

async function fetchAnimation(src: string): Promise<AnimationData> {
  const url = /^(https?:\/\/|\/(?!\/))/i.test(src)
    ? src
    : await getPresignedUrl(src);
  const response = await fetch(url);
  if (!response.ok) throw new Error("Animation unavailable");
  const json = await response.json();
  // Never hand an API error document to lottie-web.
  if (!Array.isArray(json?.layers)) throw new Error("Invalid animation");
  return json;
}

function loadAnimation(src: string) {
  const now = Date.now();
  const cached = cache.get(src);
  if (cached && cached.expiresAt > now) return cached.data;
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  const data = fetchAnimation(src).catch((error) => {
    if (cache.get(src)?.data === data) cache.delete(src);
    throw error;
  });
  cache.set(src, { data, expiresAt: now + 5 * 60 * 1000 });
  return data;
}

export default function AgentAnimation({
  src,
  play,
  onError,
}: {
  src: string;
  play: boolean;
  onError: () => void;
}) {
  const [data, setData] = useState<AnimationData>();
  useEffect(() => {
    let cancelled = false;
    loadAnimation(src).then(
      (json) => {
        if (!cancelled) setData(json);
      },
      () => {
        if (!cancelled) onError();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [src, onError]);

  return data ? (
    <Lottie
      key={play ? "playing" : "still"}
      className="size-full"
      animationData={data}
      autoplay={play}
      loop={play}
      onDataFailed={onError}
    />
  ) : null;
}
