"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import {
  AgentIcon,
  CalendarStar,
  Code,
  Compass,
  Lightbulb,
  MessageCircle,
  PenLine,
  PieChart,
  TrendingUp,
  Users,
  type AppIcon,
} from "@/components/icons";
import { getPresignedUrl } from "@/lib/api/signed-url";
import { cn } from "@/lib/utils";

// Load the player only when an agent actually has custom animation data.
const Animation = dynamic(() => import("./lottie"), { ssr: false });

type Identity = {
  id: string;
  name: string;
  category?: string | null;
  image?: string | null;
  animation_idle?: string | null;
  animation_responding?: string | null;
};

type Props = {
  agent: Identity;
  className?: string;
  /** In chat, an animation for the current state takes priority over a portrait. */
  status?: "ready" | "submitted" | "streaming" | "error";
};

const colours = [
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
] as const;

// Prefer the category supplied by the editor. Older agents may only have
// a free-form name. Keep the generic mark stable across renames.
const categories: Record<string, [AppIcon, number]> = {
  research: [Compass, 0],
  knowledge: [Compass, 0],
  finance: [PieChart, 1],
  sales: [TrendingUp, 1],
  product: [Lightbulb, 2],
  coding: [Code, 3],
  marketing: [PenLine, 3],
  hr: [Users, 4],
  support: [MessageCircle, 4],
};

function fallback(agent: Identity): [AppIcon, string] {
  const category = agent.category?.trim().toLowerCase();
  if (category && Object.hasOwn(categories, category)) {
    const [icon, colour] = categories[category];
    return [icon, colours[colour]];
  }
  if (/budget|finanz|finance|costs?|kosten/i.test(agent.name))
    return [PieChart, colours[1]];
  if (/editor|copywrit|redaktion|text(er|ing)/i.test(agent.name))
    return [PenLine, colours[3]];
  if (/event|calendar|kalender|termin/i.test(agent.name))
    return [CalendarStar, colours[2]];
  if (/research|knowledge|wissen|recherche/i.test(agent.name))
    return [Compass, colours[0]];
  let hash = 0;
  for (const char of agent.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return [AgentIcon, colours[hash % colours.length]];
}

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribe(notify: () => void) {
  const media = window.matchMedia?.(motionQuery);
  media?.addEventListener("change", notify);
  return () => media?.removeEventListener("change", notify);
}
const reduced = () => window.matchMedia?.(motionQuery).matches ?? false;
const serverReduced = () => true;

/** Guest pages may use a complete public URL but cannot presign private keys. */
export function publicPortrait(src?: string | null) {
  return src && /^(https?:\/\/|\/(?!\/)|blob:|data:image\/)/i.test(src)
    ? src
    : undefined;
}

function Portrait({ src, onError }: { src: string; onError: () => void }) {
  const [url, setUrl] = useState(() => publicPortrait(src));
  useEffect(() => {
    if (url) return;
    let cancelled = false;
    getPresignedUrl(src).then(
      (signed) => {
        if (!cancelled) {
          if (signed) setUrl(signed);
          else onError();
        }
      },
      () => {
        if (!cancelled) onError();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [src, url, onError]);

  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      src={url}
      onError={onError}
      className="size-full object-cover"
    />
  ) : null;
}

export function AgentAvatar({ agent, className, status }: Props) {
  const reduce = useSyncExternalStore(subscribe, reduced, serverReduced);
  const [failed, setFailed] = useState<string[]>([]);
  const image =
    agent.image && !failed.includes(agent.image) ? agent.image : null;
  const idle =
    agent.animation_idle && !failed.includes(agent.animation_idle)
      ? agent.animation_idle
      : null;
  const response =
    agent.animation_responding && !failed.includes(agent.animation_responding)
      ? agent.animation_responding
      : null;
  const current = (status === "streaming" && response) || idle;
  const portrait = image && (!status || reduce || !current) ? image : null;
  // A responding-only animation supplies a still frame outside a response.
  const animation = !portrait && (current || response);
  const [Icon, tint] = fallback(agent);
  const source = portrait || animation;
  const onError = useCallback(() => {
    if (source) setFailed((prev) => [...prev, source]);
  }, [source]);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full",
        portrait || animation ? "bg-muted/40" : tint,
        className,
      )}
    >
      {portrait ? (
        <Portrait key={portrait} src={portrait} onError={onError} />
      ) : animation ? (
        <Animation
          key={animation}
          src={animation}
          play={!reduce && Boolean(current)}
          onError={onError}
        />
      ) : (
        <Icon weight="duotone" className="size-3/5" />
      )}
    </span>
  );
}
