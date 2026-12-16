"use client";

/**
 * SidekickProvider — the Sidekick's shell-level state.
 *
 * Mounted once in app/(application)/layout.tsx, above the app shell, so the
 * panel's state survives navigation. It holds state and callbacks only; the
 * panel (sidekick-panel.tsx) and the top-bar button render from it.
 *
 * - `available`: the user may use the Sidekick (`canUseSidekick`), the config
 *   names its agent, and that agent did not come back empty when the panel
 *   host asked for it. The agent id is never hardcoded: it is
 *   `config.sidekick.agentId`.
 * - `open` and `sessionId` are mirrored to localStorage, every access in
 *   try/catch: without storage the panel still works, it just forgets.
 * - Screens say what they show with `useSidekickPage` and what has unsaved
 *   edits with `useSidekickDirty`; `getContext()` turns that into the
 *   `sidekickContext` the backend expects. A dirty screen may also hand over
 *   its own Save and Discard, so a change card in the panel can offer them
 *   (`getDirtyActions`).
 * - `language` starts as the UI locale and is always in the context, so the
 *   first message already carries it; the start screen changes it with
 *   `setLanguage`, and the choice is remembered per user (try/catch storage,
 *   like `open` and the session).
 * - `onChanged` / `emitChanged`: a plain event bus for "the Sidekick changed
 *   this resource", so an open editor can reload.
 */

import { useLocale } from "next-intl";
import { usePathname } from "next/navigation";
import * as React from "react";

import { ConfigContext } from "@/components/shell/config-context";
import { canUseSidekick, type SidekickUser } from "@/lib/sidekick/can-use";
import type {
  SidekickContext,
  SidekickEntity,
  SidekickEntityType,
} from "@/lib/sidekick/types";

export type { SidekickEntity } from "@/lib/sidekick/types";

/** A resource reference as screens and change events name it. */
export type SidekickRef = { type: string; id: string };

/** What a screen with unsaved edits lets the panel do about them. */
export type SidekickDirtyActions = {
  save?: () => unknown;
  discard?: () => void;
};

export interface SidekickApi {
  available: boolean;
  agentId: string | null;
  open: boolean;
  setOpen(open: boolean): void;
  sessionId: string | null;
  setSessionId(id: string | null): void;
  entity: SidekickEntity | null;
  dirty: SidekickRef[];
  /**
   * The Save and Discard of the screen holding unsaved edits to `ref` (the
   * most recent registration), `{}` when it registered none, null when
   * nothing on screen has unsaved edits to it.
   */
  getDirtyActions(ref: SidekickRef): SidekickDirtyActions | null;
  getContext(): SidekickContext;
  language: string;
  setLanguage(language: string): void;
  onChanged(callback: (ref: SidekickRef) => void): () => void;
  emitChanged(ref: SidekickRef): void;
}

/** What the panel host needs beyond the public API. */
interface SidekickInternals {
  /** Eligible before the agent lookup: licence, user, agent id. */
  eligible: boolean;
  /** Scopes per-user storage keys ("anonymous" without a user). */
  userKey: string;
  /** The panel host reports an agent query that came back empty. */
  setAgentMissing(missing: boolean): void;
  registerEntity(entity: SidekickEntity): () => void;
  registerDirty(ref: SidekickRef, actions?: SidekickDirtyActions): () => void;
}

type SidekickContextValue = SidekickApi & SidekickInternals;

// Scoped by user id: a shared browser must not reopen one user's Sidekick
// conversation for the next person who signs in.
const openKey = (userKey: string) => `exulu.sidekick.open.${userKey}`;
const sessionKey = (userKey: string) => `exulu.sidekick.session.${userKey}`;
/** The user's last model choice for the Sidekick (sidekick-start.tsx). */
export const modelKey = (userKey: string) => `exulu.sidekick.model.${userKey}`;
/** The user's reply-language choice for the Sidekick (sidekick-start.tsx). */
const languageKey = (userKey: string) => `exulu.sidekick.language.${userKey}`;
/** The panel element's id: the top-bar toggle names it in `aria-controls`. */
export const SIDEKICK_PANEL_ID = "sidekick-panel";

/** The backend's caps on the context strings (ee/sidekick/context.ts). */
const MAX_ROUTE = 500;
const MAX_LABEL = 200;

const ENTITY_TYPES: readonly string[] = [
  "agent",
  "skill",
  "context",
  "routine",
  "eval_set",
] satisfies SidekickEntityType[];

const isEntityType = (type: string): type is SidekickEntityType =>
  ENTITY_TYPES.includes(type);

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the state still works for this page load.
  }
}

const noop = () => {};

/** Outside the provider (public routes, isolated tests) everything is inert. */
const INERT: SidekickContextValue = {
  available: false,
  agentId: null,
  open: false,
  setOpen: noop,
  sessionId: null,
  setSessionId: noop,
  entity: null,
  dirty: [],
  getDirtyActions: () => null,
  getContext: () => ({ route: "" }),
  language: "",
  setLanguage: noop,
  onChanged: () => noop,
  emitChanged: noop,
  eligible: false,
  userKey: "anonymous",
  setAgentMissing: noop,
  registerEntity: () => noop,
  registerDirty: () => noop,
};

const SidekickReactContext = React.createContext<SidekickContextValue>(INERT);

export function SidekickProvider({
  user,
  children,
}: {
  user: SidekickUser | undefined;
  children: React.ReactNode;
}) {
  const config = React.useContext(ConfigContext);
  const pathname = usePathname() ?? "";
  const locale = useLocale();

  const agentId = config?.sidekick?.agentId || null;
  const eligible = !!agentId && canUseSidekick(user, config ?? {});
  const [agentMissing, setAgentMissing] = React.useState(false);
  const available = eligible && !agentMissing;

  // --- open + session, mirrored to storage (per user) -----------------------
  const userKey = user?.id != null ? String(user.id) : "anonymous";
  const [open, setOpenState] = React.useState(false);
  const [sessionId, setSessionIdState] = React.useState<string | null>(null);
  // Read after mount so the server render and the first client render agree.
  React.useEffect(() => {
    setOpenState(readStorage(openKey(userKey)) === "true");
    setSessionIdState(readStorage(sessionKey(userKey)) || null);
  }, [userKey]);
  const setOpen = React.useCallback(
    (next: boolean) => {
      setOpenState(next);
      writeStorage(openKey(userKey), next ? "true" : null);
    },
    [userKey],
  );
  const setSessionId = React.useCallback(
    (id: string | null) => {
      setSessionIdState(id);
      writeStorage(sessionKey(userKey), id);
    },
    [userKey],
  );

  // --- what the screen shows ------------------------------------------------
  // A stack, so a nested registration (a layout and its page) unwinds to the
  // outer one instead of to nothing.
  const entityStack = React.useRef<Array<{ entity: SidekickEntity }>>([]);
  const [entity, setEntity] = React.useState<SidekickEntity | null>(null);
  const registerEntity = React.useCallback((next: SidekickEntity) => {
    const record = { entity: next };
    entityStack.current = [...entityStack.current, record];
    setEntity(next);
    return () => {
      entityStack.current = entityStack.current.filter((r) => r !== record);
      setEntity(entityStack.current.at(-1)?.entity ?? null);
    };
  }, []);

  // One record per registration, grouped per resource, so two editors of the
  // same thing do not clear each other's flag.
  const dirtyEntries = React.useRef(
    new Map<string, SidekickRef & { records: Array<{ actions: SidekickDirtyActions }> }>(),
  );
  const [dirty, setDirty] = React.useState<SidekickRef[]>([]);
  const publishDirty = React.useCallback(() => {
    setDirty(
      [...dirtyEntries.current.values()].map(({ type, id }) => ({ type, id })),
    );
  }, []);
  const registerDirty = React.useCallback(
    (ref: SidekickRef, actions: SidekickDirtyActions = {}) => {
      const key = `${ref.type}:${ref.id}`;
      const record = { actions };
      const existing = dirtyEntries.current.get(key);
      if (existing) existing.records.push(record);
      else dirtyEntries.current.set(key, { type: ref.type, id: ref.id, records: [record] });
      publishDirty();
      return () => {
        const current = dirtyEntries.current.get(key);
        if (!current) return;
        current.records = current.records.filter((r) => r !== record);
        if (current.records.length === 0) dirtyEntries.current.delete(key);
        publishDirty();
      };
    },
    [publishDirty],
  );
  // Reads the registry, so it answers for the current moment; `dirty`
  // (state) is what re-renders a caller when that changes.
  const getDirtyActions = React.useCallback(
    (ref: SidekickRef): SidekickDirtyActions | null =>
      dirtyEntries.current.get(`${ref.type}:${ref.id}`)?.records.at(-1)?.actions ?? null,
    [],
  );

  // --- language -------------------------------------------------------------
  // Remembered per user like `open` and the session; without a choice it is
  // the UI locale.
  const [chosenLanguage, setChosenLanguage] = React.useState<string | null>(null);
  React.useEffect(() => {
    setChosenLanguage(readStorage(languageKey(userKey)) || null);
  }, [userKey]);
  const setLanguage = React.useCallback(
    (next: string) => {
      setChosenLanguage(next);
      writeStorage(languageKey(userKey), next || null);
    },
    [userKey],
  );
  const language = chosenLanguage ?? locale;

  // --- the context sent with each message ----------------------------------
  // A new function whenever what it reports changes, so a caller holding the
  // latest one (the chat transport reads its options through refs) always
  // sends the current screen.
  const getContext = React.useCallback((): SidekickContext => {
    const known = dirty.filter(
      (ref): ref is { type: SidekickEntityType; id: string } =>
        isEntityType(ref.type),
    );
    // The backend refuses a context whose strings exceed its caps, which
    // would drop the whole screen context for one long agent name.
    const shown = entity
      ? { ...entity, ...(entity.label ? { label: entity.label.slice(0, MAX_LABEL) } : {}) }
      : null;
    return {
      route: pathname.slice(0, MAX_ROUTE),
      ...(shown ? { entity: shown } : {}),
      ...(known.length > 0 ? { dirty: known } : {}),
      language,
    };
  }, [pathname, entity, dirty, language]);

  // --- change events ----------------------------------------------------------
  const listeners = React.useRef(new Set<(ref: SidekickRef) => void>());
  const onChanged = React.useCallback((callback: (ref: SidekickRef) => void) => {
    listeners.current.add(callback);
    return () => {
      listeners.current.delete(callback);
    };
  }, []);
  const emitChanged = React.useCallback((ref: SidekickRef) => {
    for (const listener of [...listeners.current]) listener(ref);
  }, []);

  const value = React.useMemo<SidekickContextValue>(
    () => ({
      available,
      agentId,
      open,
      setOpen,
      sessionId,
      setSessionId,
      entity,
      dirty,
      getDirtyActions,
      getContext,
      language,
      setLanguage,
      onChanged,
      emitChanged,
      eligible,
      userKey,
      setAgentMissing,
      registerEntity,
      registerDirty,
    }),
    [
      available,
      agentId,
      open,
      setOpen,
      sessionId,
      setSessionId,
      entity,
      dirty,
      getDirtyActions,
      getContext,
      language,
      setLanguage,
      onChanged,
      emitChanged,
      eligible,
      userKey,
      registerEntity,
      registerDirty,
    ],
  );

  return (
    <SidekickReactContext.Provider value={value}>
      {children}
    </SidekickReactContext.Provider>
  );
}

export function useSidekick(): SidekickApi {
  return React.useContext(SidekickReactContext);
}

/** For the panel host only. */
export function useSidekickInternals(): SidekickContextValue {
  return React.useContext(SidekickReactContext);
}

/** A screen declares what it shows; cleared when the screen unmounts. */
export function useSidekickPage(entity: SidekickEntity | null): void {
  const { registerEntity } = React.useContext(SidekickReactContext);
  const type = entity?.type;
  const id = entity?.id;
  const label = entity?.label;
  React.useEffect(() => {
    if (!type || !id) return;
    return registerEntity({ type, id, ...(label ? { label } : {}) });
  }, [registerEntity, type, id, label]);
}

/**
 * A screen reports unsaved edits to a resource while `isDirty` holds, and may
 * hand over its own Save and Discard for the panel's change card to call.
 * The latest callbacks always run, so the screen may pass new functions on
 * every render.
 */
export function useSidekickDirty(
  ref: SidekickRef,
  isDirty: boolean,
  actions?: SidekickDirtyActions,
): void {
  const { registerDirty } = React.useContext(SidekickReactContext);
  const { type, id } = ref;
  const actionsRef = React.useRef(actions);
  React.useEffect(() => {
    actionsRef.current = actions;
  });
  const hasSave = !!actions?.save;
  const hasDiscard = !!actions?.discard;
  React.useEffect(() => {
    if (!isDirty) return;
    return registerDirty(
      { type, id },
      {
        ...(hasSave ? { save: () => actionsRef.current?.save?.() } : {}),
        ...(hasDiscard ? { discard: () => actionsRef.current?.discard?.() } : {}),
      },
    );
  }, [registerDirty, type, id, isDirty, hasSave, hasDiscard]);
}
