"use client";

/**
 * Tools & skills section — enabled-only. Three groups (sub-agents, skills,
 * tools) list what this agent has, with the configure / info affordances of
 * the tool card and a remove action. The catalogue (every tool, agent and
 * skill of the instance) lives behind each group's "Add …" button in a
 * searchable picker (components/add-items-dialog.tsx), so an agent with a
 * dozen tools no longer renders eighty cards.
 */

import { BookOpen, Layers, Link2, Network, Plus, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { connectorLabel, useConnectors } from "@/lib/connectors";
import type { AgentTool } from "@/types/models/agent";
import type { ExuluTool } from "@/types/models/tool";

import { AddItemsDialog, type PickerKind } from "../components/add-items-dialog";
import { AgentToolWithDetails } from "../components/agent-hierarchy-view";
import { AgentToolCard } from "../components/agent-tool-card";
import { newToolEntry } from "../components/internet-search-config";
import { KB_EDITOR_TOOL_ID } from "../components/kb-editing/config-schema";
import { KbEditingConfigPanel } from "../components/kb-editing/kb-editing-config-panel";
import { ToolConfigurationElement, type ToolConfigEntry } from "../components/tool-config-fields";
import type { EditorSectionProps } from "./types";

/** The agent.tools row type of a connector; the row's id is the connector's id. */
const CONNECTOR_ROW_TYPE = "connector";

type SkillRef = { id: string; name: string; description?: string };

export function ToolsSection({ editor, refs }: EditorSectionProps) {
  const t = useTranslations("agents");
  const [sheetOpen, setSheetOpen] = React.useState<boolean | string>(false);
  const [picker, setPicker] = React.useState<PickerKind | null>(null);

  // The connectors switched on for this agent. Switching one off removes its row from the staged tools (saved
  // with the rest); the row stays listed, off, until the screen is left, so it can be switched back on as it was.
  const isConnectorRow = (tool: AgentTool) => tool.type === CONNECTOR_ROW_TYPE;
  const [knownConnectors, setKnownConnectors] = React.useState<AgentTool[]>(() => editor.tools.filter(isConnectorRow));
  React.useEffect(() => {
    const fresh = editor.tools.filter((tool) => isConnectorRow(tool) && !knownConnectors.some((k) => k.id === tool.id));
    if (fresh.length > 0) setKnownConnectors([...knownConnectors, ...fresh]);
  }, [editor.tools, knownConnectors]);
  const originalOrder = React.useRef<string[]>(editor.tools.map((tool) => tool.id));
  const connectorList = useConnectors(knownConnectors.length > 0).list;
  const setConnectorOn = (row: AgentTool, on: boolean) => {
    if (!on) return editor.setTools(editor.tools.filter((tool) => !(isConnectorRow(tool) && tool.id === row.id)));
    // Back where it was: ahead of the next row that followed it when the screen opened, else at the end.
    const origin = originalOrder.current;
    const pos = origin.indexOf(row.id);
    const next = pos === -1 ? undefined : origin.slice(pos + 1).find((id) => editor.tools.some((tool) => tool.id === id));
    const at = next === undefined ? editor.tools.length : editor.tools.findIndex((tool) => tool.id === next);
    editor.setTools([...editor.tools.slice(0, at), row, ...editor.tools.slice(at)]);
  };

  // The catalogue, split the way the groups are. The agentic search tool has
  // its own switch in the Knowledge section and never appears here.
  const { agentCatalogue, toolCatalogue } = React.useMemo(() => {
    const agents: ExuluTool[] = [];
    const tools: ExuluTool[] = [];
    for (const tool of refs.tools) {
      if (tool.id === "agentic_context_search") continue;
      (tool.category === "agents" ? agents : tools).push(tool);
    }
    return { agentCatalogue: agents, toolCatalogue: tools };
  }, [refs.tools]);

  const enabledIds = React.useMemo(() => new Set(editor.tools.map((t) => t.id)), [editor.tools]);
  const enabledSkillIds = React.useMemo(() => new Set(editor.skills.map((s) => s.id)), [editor.skills]);
  const byId = React.useMemo(() => new Map(refs.tools.map((t) => [t.id, t])), [refs.tools]);

  // Enabled entries in catalogue order; entries whose tool vanished from the
  // instance keep a minimal card so they can still be removed.
  const enabledAgents = agentCatalogue.filter((t) => enabledIds.has(t.id));
  const enabledTools = toolCatalogue.filter((t) => enabledIds.has(t.id));
  const orphanTools = editor.tools.filter((et) => !byId.has(et.id) && et.id !== "agentic_context_search" && !isConnectorRow(et));
  const enabledSkills: SkillRef[] = editor.skills.map((s) => refs.skills.find((r) => r.id === s.id) ?? s);

  const addTools = (tools: ExuluTool[]) => {
    editor.setTools([...editor.tools, ...tools.map(newToolEntry)]);
    const needsConfig = tools.filter((tool) => tool.config && tool.config.length > 0);
    if (needsConfig.length === 1) setSheetOpen(needsConfig[0]!.id);
  };
  const removeTool = (id: string) => editor.setTools(editor.tools.filter((t) => t.id !== id));
  const addSkills = (skills: SkillRef[]) => editor.setSkills([...editor.skills, ...skills.map((s) => ({ id: s.id, name: s.name }))]);
  const removeSkill = (id: string) => editor.setSkills(editor.skills.filter((s) => s.id !== id));

  const handleConfigUpdate = (toolId: string, value: any, name: string) => {
    editor.setTools(editor.tools.map((tool) => {
      if (tool.id !== toolId) return tool;
      const config = tool.config ?? [];
      // Tools saved before the switch existed do not have a row for it yet.
      if (tool.id === "internet_search" && name === "automatic_web_search" && !config.some(c => c.name === name)) {
        return {...tool, config: [...config, {name, type: "boolean" as const, variable: String(value)}]};
      }
      // The provider is seeded when the tool is added, but a row can still be missing.
      if (tool.id === "internet_search" && name === "provider" && !config.some(c => c.name === name)) {
        return {...tool, config: [...config, {name, type: "string" as const, variable: String(value)}]};
      }
      return {...tool, config: config.map(c => c.name === name ? {...c, variable:value} : c)};
    }));
  };

  const renderConfigElement = (tool: ExuluTool, config: any[], update: (value: any, name: string) => void) =>
    tool.id === KB_EDITOR_TOOL_ID ? (
      <KbEditingConfigPanel config={config as any} contexts={refs.contexts} update={update} />
    ) : (
      <ToolConfigurationElement tool={tool} config={config as any} variables={refs.variables} update={update} />
    );

  const cardProps = (tool: ExuluTool) => ({
    tool,
    isEnabled: true,
    config: editor.tools.find((et) => et.id === tool.id)?.config || [],
    onToggle: (enabled: boolean) => {
      if (!enabled) removeTool(tool.id);
    },
    onConfigUpdate: (value: any, name: string) => handleConfigUpdate(tool.id, value, name),
    sheetOpen,
    setSheetOpen,
    variables: refs.variables,
    renderConfigElement,
  });

  const groupHeader = (icon: React.ReactNode, title: string, hint: string, count: number, kind: PickerKind) => (
    <div className="flex items-center gap-2 border-b pb-2">
      <div className="rounded-md bg-muted p-1.5">{icon}</div>
      <div className="min-w-0">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Badge variant="secondary" className="ml-auto shrink-0">
        {count}
      </Badge>
      <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => setPicker(kind)}>
        <Plus aria-hidden="true" className="mr-1 size-4" />
        {kind === "tools" ? t("editor.tools.addTools") : kind === "agents" ? t("editor.tools.addSubAgents") : t("editor.tools.addSkills")}
      </Button>
    </div>
  );

  const empty = (text: string) => <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{text}</p>;

  return (
    <section id="tools" className="scroll-mt-20 space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-medium">{t("editor.sections.tools")}</h2>
        <p className="max-w-prose text-sm text-muted-foreground">{t("editor.tools.guide")}</p>
        <p className="text-sm text-muted-foreground">{t("editor.tools.overview", { tools: enabledTools.length + orphanTools.length, skills: enabledSkills.length, agents: enabledAgents.length })}</p>
      </div>

      {refs.toolsLoading && refs.tools.length === 0 ? (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <>
          {/* Sub-agents */}
          <div className="space-y-3">
            {groupHeader(<Network className="size-4 text-primary" />, t("editor.tools.subAgents"), t("editor.tools.subAgentsHint"), enabledAgents.length, "agents")}
            {enabledAgents.length === 0 ? empty(t("editor.tools.emptySubAgents")) : <div className="space-y-2">{enabledAgents.map((tool) => <AgentToolWithDetails key={tool.id} {...cardProps(tool)} />)}</div>}
          </div>

          {/* Skills */}
          <div className="space-y-3">
            {groupHeader(<BookOpen className="size-4 text-muted-foreground" />, t("editor.tools.skills"), t("editor.tools.skillsHint"), enabledSkills.length, "skills")}
            {enabledSkills.length === 0 ? (
              empty(t("editor.tools.emptySkills"))
            ) : (
              <ul className="divide-y rounded-lg border">
                {enabledSkills.map((skill) => (
                  <li key={skill.id} className="flex items-start gap-3 px-4 py-3">
                    <div className="rounded-md bg-muted p-2">
                      <BookOpen aria-hidden="true" className="size-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{skill.name}</p>
                      {skill.description && <p className="line-clamp-2 text-sm text-muted-foreground">{skill.description}</p>}
                    </div>
                    <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={t("editor.tools.removeAria", { name: skill.name })} title={t("editor.tools.removeAria", { name: skill.name })} onClick={() => removeSkill(skill.id)}>
                      <X aria-hidden="true" className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Connectors: only when the agent has any. Adding one stays with the Sidekick. */}
          {knownConnectors.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-b pb-2">
                <div className="rounded-md bg-muted p-1.5">
                  <Link2 aria-hidden="true" className="size-4 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-medium">{t("editor.tools.connectors")}</h3>
                  <p className="text-xs text-muted-foreground">{t("editor.tools.connectorsHint")}</p>
                </div>
              </div>
              <ul className="divide-y rounded-lg border">
                {knownConnectors.map((row) => {
                  const name = connectorLabel(connectorList ?? [], row.id, t("editor.tools.connectorFallback"));
                  const on = editor.tools.some((tool) => isConnectorRow(tool) && tool.id === row.id);
                  return (
                    <li key={row.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="rounded-md bg-muted p-2">
                        <Link2 aria-hidden="true" className="size-4 text-muted-foreground" />
                      </div>
                      <p className="min-w-0 flex-1 truncate font-medium">{name}</p>
                      <Switch checked={on} onCheckedChange={(next) => setConnectorOn(row, next)} aria-label={t("editor.tools.connectorSwitchAria", { name })} />
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">{t("editor.tools.connectorsHelp")}</p>
            </div>
          )}

          {/* Tools */}
          <div className="space-y-3">
            {groupHeader(<Layers className="size-4 text-muted-foreground" />, t("editor.tools.tools"), t("editor.tools.toolsHint"), enabledTools.length + orphanTools.length, "tools")}
            {enabledTools.length === 0 && orphanTools.length === 0 ? (
              empty(t("editor.tools.emptyTools"))
            ) : (
              <div className="space-y-2">
                {enabledTools.map((tool) => (
                  <AgentToolCard key={tool.id} {...cardProps(tool)} />
                ))}
                {orphanTools.map((et) => (
                  <div key={et.id} className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium capitalize">{et.name?.replace(/_/g, " ") ?? et.id}</p>
                      <p className="text-sm text-muted-foreground">{t("editor.tools.orphanHint")}</p>
                    </div>
                    <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={t("editor.tools.removeAria", { name: et.name ?? et.id })} onClick={() => removeTool(et.id)}>
                      <X aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <AddItemsDialog kind="tools" open={picker === "tools"} onOpenChange={(o) => setPicker(o ? "tools" : null)} items={toolCatalogue} enabledIds={enabledIds} onAdd={addTools} loading={refs.toolsLoading} />
      <AddItemsDialog kind="agents" open={picker === "agents"} onOpenChange={(o) => setPicker(o ? "agents" : null)} items={agentCatalogue} enabledIds={enabledIds} onAdd={addTools} loading={refs.toolsLoading} />
      <AddItemsDialog kind="skills" open={picker === "skills"} onOpenChange={(o) => setPicker(o ? "skills" : null)} items={refs.skills} enabledIds={enabledSkillIds} onAdd={addSkills} />
    </section>
  );
}
