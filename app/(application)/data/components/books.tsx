"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { UserContext } from "@/app/(application)/authenticated";
import { Pin, Check, Compass } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ContextIcon } from "@/components/primitives/context-icon/context-icon";
import type { ContextLibraryRow } from "../hooks";
import styles from "./books.module.css";
import { useLibraryDrag } from "./folder-browser";

const colors = [
  "#282053",
  "#103e43",
  "#5c281c",
  "#222c52",
  "#58254a",
  "#243c2b",
];
export function coverFor(id: string, cover?: number | null) {
  if (cover != null && colors[cover]) return cover;
  // Stable defaults for bases predating covers, unaffected by sorting or renames.
  const hash = Array.from(id).reduce(
    (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619),
    2166136261,
  );
  return ((hash >>> 16) + 2) % colors.length;
}
export function jacket(i: number): React.CSSProperties {
  return {
    backgroundImage: `url("/knowledge/jacket${i}.jpg")`,
    color: colors[i],
  };
}
export function Book({
  cover,
  large,
  className,
}: {
  cover: number;
  large?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(styles.book, large && styles.large, className)}
      style={jacket(cover)}
    />
  );
}
function PreviewLink({ row, icon }: { row: ContextLibraryRow; icon?: string }) {
  const drag = useLibraryDrag({ type: "base", id: row.id }, row.name);
  return (
    <Link
      {...drag}
      href={`/data/${row.id}`}
      prefetch={false}
      title={row.name}
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-[13px] text-foreground/85 hover:bg-accent hover:text-primary focus-visible:ring-2 focus-visible:ring-ring",
        drag.draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      {icon ? (
        <ContextIcon name={icon} className="size-4 shrink-0" />
      ) : (
        <span
          aria-hidden
          className="h-[18px] w-4 shrink-0 rounded-[3px] bg-cover bg-center shadow-sm"
          style={jacket(coverFor(row.id, row.cover))}
        />
      )}
      <span className="truncate">{row.name}</span>
    </Link>
  );
}

export function FolderPreview({
  memberIds,
  rows,
  icons,
  open,
}: {
  memberIds: string[];
  rows: ContextLibraryRow[];
  icons: Record<string, string>;
  open: () => void;
}) {
  const t = useTranslations("knowledge.library.folders");
  if (!rows.length) return null;
  // Moves append to context_ids. Use the most recently filed entries, but
  // only if they belong to the folder's visible rows after access checks.
  const byId = new Map(rows.map((row) => [row.id, row]));
  const recent: ContextLibraryRow[] = [];
  for (let i = memberIds.length - 1; i >= 0 && recent.length < 3; i--) {
    const row = byId.get(memberIds[i]);
    if (row) {
      recent.push(row);
      byId.delete(row.id);
    }
  }
  const branch =
    "relative pl-4 before:absolute before:left-0 before:top-0 before:h-1/2 before:w-3 before:rounded-bl-md before:border-b before:border-l before:border-foreground/20 after:absolute after:bottom-0 after:top-1/2 after:left-0 after:border-l after:border-foreground/20 last:after:hidden";
  return (
    <ul className="ml-8 -mt-2 pb-3 pr-3">
      {recent.map((row) => (
        <li key={row.id} className={branch}>
          <PreviewLink row={row} icon={icons[row.id]} />
        </li>
      ))}
      {byId.size > 0 && (
        <li className={branch}>
          <button
            type="button"
            onClick={open}
            className="rounded px-2 py-1 text-xs text-muted-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("moreBases", { count: byId.size })}
          </button>
        </li>
      )}
    </ul>
  );
}

export function CoverPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (i: number) => void;
}) {
  const t = useTranslations("knowledge.studio");
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{t("cover")}</legend>
      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {colors.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={t(`jacket${i}`)}
            aria-pressed={i === value}
            style={jacket(i)}
            className="relative h-11 rounded-lg bg-cover bg-[position:75%] ring-primary ring-offset-2 ring-offset-background transition-shadow hover:shadow-md aria-pressed:ring-2 sm:h-[50px]"
            onClick={() => onChange(i)}
          >
            {value === i && (
              <Check className="absolute bottom-1 right-1 size-[18px] rounded-full bg-primary p-0.5 text-primary-foreground ring-1 ring-white" />
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
export function useBasePins() {
  const user = React.useContext(UserContext)?.user;
  const key = `exulu:knowledge:pins:${user?.id ?? "demo"}`;
  const [pins, setPins] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    const load = () => {
      try {
        const ids = JSON.parse(localStorage.getItem(key) ?? "null");
        setPins(
          Array.isArray(ids) ? ids.filter((i) => typeof i === "string") : null,
        );
      } catch {
        setPins(null);
      }
    };
    load();
    window.addEventListener("storage", load);
    return () => window.removeEventListener("storage", load);
  }, [key]);
  function toggle(id: string) {
    const next = pins?.includes(id)
      ? pins.filter((k) => k !== id)
      : [id, ...(pins ?? [])];
    setPins(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* session only */
    }
  }
  return { pins, toggle };
}
export const PinContext = React.createContext<ReturnType<
  typeof useBasePins
> | null>(null);
function ShelfLink({ row: r }: { row: ContextLibraryRow }) {
  const library = useTranslations("knowledge.library.row");
  const drag = useLibraryDrag({ type: "base", id: r.id }, r.name);
  return (
    <Link
      {...drag}
      className={cn(
        "absolute inset-0 rounded-lg pb-3 pl-7 pr-12 pt-5",
        drag.draggable && "cursor-grab active:cursor-grabbing",
      )}
      href={`/data/${r.id}`}
      title={r.name}
    >
      <h3 className="truncate text-[clamp(16px,1.4vw,20px)] font-semibold tracking-tight">
        {r.name}
      </h3>
      {r.itemCount != null && (
        <span className="text-[13px]">
          {library("itemCount", { count: r.itemCount })}
        </span>
      )}
    </Link>
  );
}
export function Shelf({
  rows,
  pins,
  toggle,
}: {
  rows: ContextLibraryRow[];
  pins: string[] | null;
  toggle: (id: string) => void;
}) {
  const t = useTranslations("knowledge.studio");
  const [open, setOpen] = React.useState(false);
  const visible =
    pins === null
      ? rows.slice(0, 3)
      : pins.flatMap((id) => rows.filter((r) => r.id === id));
  if (!rows.length) return null;
  return (
    <section
      className={cn(styles.shelfSection, visible.length === 1 && styles.single)}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <Pin className="size-4 text-muted-foreground" />
          {pins === null ? t("recent") : t("pinned")}
        </h2>
        <button
          type="button"
          className="text-sm text-muted-foreground hover:text-primary"
          onClick={() => setOpen(true)}
        >
          {t("editPins")}
        </button>
      </div>
      {visible.length > 0 && (
        <div className={styles.shelf}>
          {visible.map((r) => (
            <div
              key={r.id}
              className={styles.jacket}
              style={jacket(coverFor(r.id, r.cover))}
            >
              <ShelfLink row={r} />
              <button
                type="button"
                aria-label={t(pins === null ? "pin" : "unpin", {
                  name: r.name,
                })}
                onClick={() => toggle(r.id)}
                className="absolute right-3 top-4 grid size-8 place-items-center rounded-full bg-white/80 shadow-sm hover:bg-white"
              >
                <Pin
                  className={cn(
                    "size-3.5 rotate-45",
                    pins !== null && "fill-current",
                  )}
                />
              </button>
            </div>
          ))}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto">
          <DialogTitle>{t("editPins")}</DialogTitle>
          <p className="text-sm text-muted-foreground">{t("pinHint")}</p>
          <div className="divide-y">
            {rows.map((r) => (
              <button
                type="button"
                className="flex w-full items-center gap-3 py-2 text-left text-sm hover:text-primary"
                onClick={() => toggle(r.id)}
                key={r.id}
                aria-pressed={!!pins?.includes(r.id)}
              >
                <Book cover={coverFor(r.id, r.cover)} />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <Pin
                  className={cn(
                    "size-4",
                    pins?.includes(r.id) && "fill-primary text-primary",
                  )}
                />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
export function AgentIcon() {
  return (
    <Compass className="size-6 shrink-0 rounded-lg bg-primary/10 p-1 text-primary" />
  );
}
export function Status({
  state,
  count = 1,
}: {
  state:
    | "ready"
    | "pending"
    | "review"
    | "empty"
    | "records"
    | "searchable"
    | "unknown";
  count?: number;
}) {
  const t = useTranslations("knowledge.studio");
  const tone = {
    ready: "text-emerald-700 dark:text-emerald-400",
    searchable: "text-emerald-700 dark:text-emerald-400",
    pending: "text-blue-700 dark:text-blue-400",
    review: "text-amber-700 dark:text-amber-400",
    empty: "text-muted-foreground",
    records: "text-muted-foreground",
    unknown: "text-muted-foreground",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-xs font-medium lg:text-[13px]",
        tone[state],
      )}
    >
      <span className="size-[7px] shrink-0 rounded-full bg-current" />
      {t(state, { count })}
    </span>
  );
}
