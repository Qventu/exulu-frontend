"use client";

/**
 * EditorView — agent workbench client root.
 *
 * - EditorHeader (PageHeader with breadcrumb / leading avatar / Active +
 *   actions).
 * - Body grid `lg:grid-cols-[200px_1fr] gap-8` (single column below lg — the
 *   legacy `grid-flow-col` 390 px bug dies by construction, review #1).
 * - SectionNav (sticky rail ≥lg / chip row <lg) wired to useScrollSpy.
 * - Sections rendered in ladder order within `max-w-3xl space-y-12`.
 * - SaveBar + useUnsavedChangesGuard (handles Back, hard nav, programmatic
 *   nav and the delete dialog has its own ConfirmDialog inside the header).
 * - The Sidekick (use-sidekick-sync.ts): the page registers the agent and its
 *   dirty flag, and reloads when the Sidekick changes this agent. The form is
 *   seeded from the agent once, so a reload remounts the body (`version`)
 *   with the fresh agent; with unsaved edits a notice offers the reload
 *   instead of discarding them.
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { PageShell } from "@/components/primitives/page-shell";
import { Button } from "@/components/ui/button";
import {
  SaveBar,
  useUnsavedChangesGuard,
} from "@/components/primitives/save-bar";
import { SectionNav } from "@/components/primitives/section-nav";
import { ConfigContext } from "@/components/shell/config-context";
import { Separator } from "@/components/ui/separator";
import type { Agent } from "@/types/models/agent";

import {
  useAgentEditor,
  useEditorReferenceData,
  useScrollSpy,
} from "../hooks";
import { AGENT_FIREWALL_SUPPORTED } from "../queries";
import { useSidekickEditorSync } from "../use-sidekick-sync";
import { AccessSection } from "../sections/access";
import { GuestAccessSection } from "../sections/guest-access";
import { AppearanceSection } from "../sections/appearance";
import { BasicsSection } from "../sections/basics";
import { ChannelsSection } from "../sections/channels";
import { ChatExperienceSection } from "../sections/chat-experience";
import { DeveloperSection } from "../sections/developer";
import { InstructionsSection } from "../sections/instructions";
import { KnowledgeSection } from "../sections/knowledge";
import { SafetySection } from "../sections/safety";
import { SessionOptimizationSection } from "../sections/session-optimization";
import { ToolsSection } from "../sections/tools";
import { EditorHeader } from "./editor-header";

// Safety section is gated on AGENT_FIREWALL_SUPPORTED — when the backend
// schema does not carry the firewall field, the whole section (and its
// SectionNav anchor) is omitted; agents.md item 69 remains deferred per
// the page-doc's "unsupported" path.
const ALL_SECTION_IDS = [
  "basics",
  "instructions",
  "tools",
  "knowledge",
  "chat-experience",
  "session-optimization",
  "access",
  "guest-access",
  "channels",
  "safety",
  "appearance",
  "developer",
] as const;
const SECTION_IDS = ALL_SECTION_IDS.filter(
  (id) => id !== "safety" || AGENT_FIREWALL_SUPPORTED,
);

// The channels section needs the "channels" entitlement from the backend
// config; ChannelsSection hides itself without it, and so does the nav entry.
// Session optimization works the same way with its own entitlement.
function sectionIdsFor(
  channelsEntitled: boolean,
  optimizationEntitled: boolean,
): readonly string[] {
  return SECTION_IDS.filter(
    (id) =>
      (id !== "channels" || channelsEntitled) &&
      (id !== "session-optimization" || optimizationEntitled),
  );
}

export function EditorView({ agent }: { agent: Agent }) {
  // The agent the body was last built from: the server's, then each reload's.
  const [current, setCurrent] = React.useState({ agent, version: 0 });
  const handleLoaded = React.useCallback((fresh: Agent) => {
    setCurrent((prev) => ({ agent: fresh, version: prev.version + 1 }));
  }, []);
  return <EditorBody key={current.version} agent={current.agent} onLoaded={handleLoaded} />;
}

function EditorBody({ agent, onLoaded }: { agent: Agent; onLoaded: (agent: Agent) => void }) {
  const t = useTranslations("agents");
  const tSidekick = useTranslations("sidekick");

  const editor = useAgentEditor(agent);
  const sidekick = useSidekickEditorSync({
    agent,
    dirty: editor.dirty,
    save: editor.save,
    discard: editor.discard,
    onLoaded,
  });
  const refs = useEditorReferenceData(agent.id);
  const channelsEntitled =
    React.useContext(ConfigContext)?.entitlements?.channels === true;
  const optimizationEntitled =
    React.useContext(ConfigContext)?.entitlements?.["session-optimization"] === true;
  const sectionIds = React.useMemo(
    () => sectionIdsFor(channelsEntitled, optimizationEntitled) as string[],
    [channelsEntitled, optimizationEntitled],
  );
  const activeId = useScrollSpy(sectionIds);
  const { confirmIfDirty, guardDialog } = useUnsavedChangesGuard(editor.dirty);

  const sections = React.useMemo(
    () =>
      sectionIds.map((id) => ({
        id,
        label: t(`editor.sections.${camel(id)}` as any),
      })),
    [t, sectionIds],
  );

  const handleSelect = React.useCallback((id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    // Move focus to the section heading for keyboard / screen-reader users.
    target.setAttribute("tabindex", "-1");
    (target as HTMLElement).focus({ preventScroll: true });
  }, []);

  const sectionProps = { agent, editor, refs };

  return (
    <PageShell variant="content">
      <EditorHeader
        agent={agent}
        editor={editor}
        confirmIfDirty={confirmIfDirty}
      />
      <Separator />

      {sidekick.changedInBackground || sidekick.loadFailed ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          {sidekick.changedInBackground ? (
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium">{tSidekick("change.changedInBackground")}</p>
              <p className="text-xs text-muted-foreground">{tSidekick("change.changedInBackgroundHint")}</p>
            </div>
          ) : (
            <p className="min-w-0 text-sm font-medium">{tSidekick("change.loadLatestFailed")}</p>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={sidekick.reloading}
            onClick={() => void sidekick.reload()}
          >
            {sidekick.changedInBackground ? tSidekick("change.reload") : tSidekick("retry")}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[200px_1fr]">
        <SectionNav
          sections={sections}
          activeId={activeId}
          onSelect={handleSelect}
        />

        <div className="min-w-0">
          <div className="mx-auto max-w-3xl space-y-12">
            <BasicsSection {...sectionProps} />
            <InstructionsSection {...sectionProps} />
            <ToolsSection {...sectionProps} />
            <KnowledgeSection {...sectionProps} />
            <ChatExperienceSection {...sectionProps} />
            <SessionOptimizationSection {...sectionProps} />
            <AccessSection {...sectionProps} />
            <GuestAccessSection {...sectionProps} />
            <ChannelsSection {...sectionProps} />
            {AGENT_FIREWALL_SUPPORTED ? (
              <SafetySection {...sectionProps} />
            ) : null}
            <AppearanceSection {...sectionProps} />
            <DeveloperSection {...sectionProps} />
          </div>
        </div>
      </div>

      <SaveBar
        dirty={editor.dirty}
        saving={editor.saving}
        onSave={() => editor.save()}
        onDiscard={() => editor.discard()}
        summary={t("editor.unsavedChanges")}
      />

      {guardDialog}
    </PageShell>
  );
}

function camel(id: string): string {
  return id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}
