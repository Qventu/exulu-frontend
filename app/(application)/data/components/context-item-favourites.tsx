"use client";

/** Personal shortcuts, resolved live across knowledge bases. Empty lists stay hidden. */

import { Clock, FileText, Star } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";

import { FavoriteToggle } from "@/components/primitives/favorite-toggle";
import { cn } from "@/lib/utils";

import {
  useContextItemFavourites,
  useRecentlyViewedItems,
  useResolvedPinnedItems,
  type ResolvedPinItem,
} from "../hooks";

interface PinCardProps {
  item: ResolvedPinItem;
  contextName: string;
  isFavorite: boolean;
  favoriteLabel: string;
  onToggleFavorite: (globalId: string) => void;
}

function PinCard({
  item,
  contextName,
  isFavorite,
  favoriteLabel,
  onToggleFavorite,
}: PinCardProps) {
  return (
    <div className="flex min-w-0 items-center gap-1 rounded-lg border pr-2 transition-colors hover:border-primary/40 hover:bg-accent/40">
      <Link
        href={`/data/${item.contextId}/items/${item.itemId}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
          <FileText aria-hidden="true" className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">
            {item.name}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {contextName}
          </span>
        </span>
      </Link>
      <FavoriteToggle
        pressed={isFavorite}
        onToggle={() => onToggleFavorite(item.globalId)}
        label={favoriteLabel}
      />
    </div>
  );
}

const PREVIEW_SIZE = 2;

interface PinSectionProps {
  title: string;
  icon: React.ReactNode;
  items: ResolvedPinItem[];
  contextNames: Record<string, string>;
  isFavorite: (globalId: string) => boolean;
  favoriteLabel: string;
  unfavoriteLabel: string;
  onToggleFavorite: (globalId: string) => void;
}

function PinSection({
  title,
  icon,
  items,
  contextNames,
  isFavorite,
  favoriteLabel,
  unfavoriteLabel,
  onToggleFavorite,
}: PinSectionProps) {
  const t = useTranslations("knowledge.pins");
  const [expanded, setExpanded] = React.useState(false);
  const listId = React.useId();
  if (items.length === 0) return null;
  const visible = expanded ? items : items.slice(0, PREVIEW_SIZE);

  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          {icon}
          {title}
        </h2>
        {items.length > PREVIEW_SIZE && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded(!expanded)}
            className="text-sm text-muted-foreground hover:text-primary"
          >
            {expanded ? t("showLess") : t("showAll", { count: items.length })}
          </button>
        )}
      </div>
      <div id={listId} className="grid min-w-0 grid-cols-1 gap-2">
        {visible.map((item) => {
          const favorited = isFavorite(item.globalId);
          return (
            <PinCard
              key={item.globalId}
              item={item}
              contextName={contextNames[item.contextId] ?? item.contextId}
              isFavorite={favorited}
              favoriteLabel={favorited ? unfavoriteLabel : favoriteLabel}
              onToggleFavorite={onToggleFavorite}
            />
          );
        })}
      </div>
    </section>
  );
}

export interface ContextItemFavouritesProps {
  /** contextId → display name for the item subtitle. */
  contextNames: Record<string, string>;
}

export function ContextItemFavourites({
  contextNames,
}: ContextItemFavouritesProps) {
  const t = useTranslations("knowledge");
  const { favouriteIds, isFavorite, toggleFavorite } =
    useContextItemFavourites();
  const { recentIds } = useRecentlyViewedItems();

  const { items: favouriteItems } = useResolvedPinnedItems(favouriteIds);
  const { items: recentItems } = useResolvedPinnedItems(recentIds);

  const handleToggle = React.useCallback(
    (globalId: string) => {
      void toggleFavorite(globalId).catch(() => {
        // Optimistic state already reverted in the hook; nothing to surface.
      });
    },
    [toggleFavorite],
  );

  if (favouriteItems.length === 0 && recentItems.length === 0) return null;

  return (
    <div
      className={cn(
        "grid min-w-0 flex-[1_1_50%] grid-cols-1 gap-x-[22px] gap-y-5",
        favouriteItems.length > 0 && recentItems.length > 0 && "md:grid-cols-2",
      )}
    >
      <PinSection
        title={t("pins.favourites.title")}
        icon={
          <Star aria-hidden="true" className="size-4 text-muted-foreground" />
        }
        items={favouriteItems}
        contextNames={contextNames}
        isFavorite={isFavorite}
        favoriteLabel={t("pins.favourite")}
        unfavoriteLabel={t("pins.unfavourite")}
        onToggleFavorite={handleToggle}
      />
      <PinSection
        title={t("pins.recent.title")}
        icon={
          <Clock aria-hidden="true" className="size-4 text-muted-foreground" />
        }
        items={recentItems}
        contextNames={contextNames}
        isFavorite={isFavorite}
        favoriteLabel={t("pins.favourite")}
        unfavoriteLabel={t("pins.unfavourite")}
        onToggleFavorite={handleToggle}
      />
    </div>
  );
}

export default ContextItemFavourites;
