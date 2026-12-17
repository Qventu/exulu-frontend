"use client";

/**
 * ToolConfigurationElement — extracted from the legacy form.tsx (lines
 * 1541-1653). Item 65 config field types: string (textarea), number (input),
 * boolean (switch), reranker (RerankerSelector — shared read-only), default /
 * variable (VariableSelectionElement).
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { RerankerSelector } from "@/components/reranker-selector";
import { TextPreview } from "@/components/custom/text-preview";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ExuluTool } from "@/types/models/tool";

import { DEFAULT_WEB_SEARCH_PROVIDER, WEB_SEARCH_PROVIDERS } from "@/lib/web-search-providers";
import { VariableSelectionElement } from "./variable-selection-element";

export type ToolConfigEntry = {
  name: string;
  variable: string | boolean | number;
  type: "string" | "number" | "boolean" | "variable" | "json";
};

interface ToolConfigurationElementProps {
  tool: ExuluTool;
  update: (value: any, name: string) => void;
  config: ToolConfigEntry[];
  variables: any[];
}

export function ToolConfigurationElement({
  tool,
  update,
  config,
  variables,
}: ToolConfigurationElementProps) {
  const t = useTranslations("agents.editor.tools");
  return (
    <>
      {tool.config?.map((configItem, configIndex) => {
        const configEntry = config.find((c) => c.name === configItem.name);
        const currentValue = configEntry?.variable ?? "";

        if (tool.id === "internet_search" && configItem.name === "automatic_web_search" && configItem.type === "boolean") {
          return <div key={configItem.name} className="space-y-2 rounded-md border p-3">
            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              {t("automaticSearch")}
              <Switch aria-label={t("automaticSearch")} checked={currentValue === "true" || currentValue === true}
                onCheckedChange={value => update(String(value),configItem.name)} />
            </label>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("automaticSearchHint")}</p>
          </div>;
        }

        if (tool.id === "internet_search" && configItem.name === "provider") {
          const provider = String(currentValue || DEFAULT_WEB_SEARCH_PROVIDER);
          return <div key={configItem.name} className="space-y-2 rounded-md border p-3">
            <div className="text-sm font-medium">{t("providerLabel")}</div>
            <Select disabled={!configEntry} value={provider} onValueChange={value => update(value, configItem.name)}>
              <SelectTrigger aria-label={t("providerLabel")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {WEB_SEARCH_PROVIDERS.map(p => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>;
        }

        if (configItem.name === "reranker") {
          return (
            <div
              key={configIndex}
              className="space-y-2 rounded-md border p-3"
            >
              <div className="text-sm font-medium capitalize">
                {configItem.name.replace(/_/g, " ")}
              </div>
              {configItem.description && (
                <TextPreview
                  text={configItem.description}
                  sliceLength={200}
                />
              )}
              <RerankerSelector
                disabled={!configEntry}
                value={currentValue as string}
                onSelect={(value) => update(value, configItem.name)}
              />
            </div>
          );
        }

        switch (configItem.type) {
          case "string":
            return (
              <div
                key={configIndex}
                className="space-y-2 rounded-md border p-3"
              >
                <div className="text-sm font-medium capitalize">
                  {configItem.name.replace(/_/g, " ")}
                </div>
                {configItem.description && (
                  <TextPreview
                    text={configItem.description}
                    sliceLength={200}
                  />
                )}
                <Textarea
                  disabled={!configEntry}
                  value={(currentValue as string) || ""}
                  onChange={(e) => update(e.target.value, configItem.name)}
                />
              </div>
            );
          case "number":
            return (
              <div
                key={configIndex}
                className="space-y-2 rounded-md border p-3"
              >
                <div className="text-sm font-medium capitalize">
                  {configItem.name.replace(/_/g, " ")}
                </div>
                {configItem.description && (
                  <TextPreview
                    text={configItem.description}
                    sliceLength={200}
                  />
                )}
                <Input
                  type="number"
                  disabled={!configEntry}
                  value={currentValue?.toString() || ""}
                  onChange={(e) =>
                    update(Number(e.target.value), configItem.name)
                  }
                />
              </div>
            );
          case "boolean":
            return (
              <div
                key={configIndex}
                className="space-y-2 rounded-md border p-3"
              >
                <div className="text-sm font-medium capitalize">
                  {configItem.name.replace(/_/g, " ")}
                </div>
                {configItem.description && (
                  <TextPreview
                    text={configItem.description}
                    sliceLength={200}
                  />
                )}
                <Switch
                  disabled={!configEntry}
                  checked={
                    currentValue === "true" ||
                    currentValue === true ||
                    currentValue === 1
                  }
                  onCheckedChange={(value) =>
                    update(value ? "true" : "false", configItem.name)
                  }
                />
              </div>
            );
          case "json":
            return (
              <div
                key={configIndex}
                className="space-y-2 rounded-md border p-3"
              >
                <div className="text-sm font-medium capitalize">
                  {configItem.name.replace(/_/g, " ")}
                </div>
                {configItem.description && (
                  <TextPreview
                    text={configItem.description}
                    sliceLength={200}
                  />
                )}
                <Textarea
                  disabled={!configEntry}
                  className="font-mono text-xs"
                  rows={6}
                  placeholder={
                    typeof configItem.default === "string"
                      ? configItem.default
                      : JSON.stringify(configItem.default ?? {})
                  }
                  value={
                    typeof currentValue === "object" && currentValue !== null
                      ? JSON.stringify(currentValue, null, 2)
                      : (currentValue as string) || ""
                  }
                  onChange={(e) => update(e.target.value, configItem.name)}
                />
              </div>
            );
          default: {
            const isSearchApiKey = tool.id === "internet_search" && configItem.name === "api_key";
            return (
              <div
                key={configIndex}
                className="space-y-2 rounded-md border p-3"
              >
                <div className={isSearchApiKey ? "text-sm font-medium" : "text-sm font-medium capitalize"}>
                  {isSearchApiKey ? t("apiKeyLabel") : configItem.name.replace(/_/g, " ")}
                </div>
                {configItem.description && (
                  <TextPreview
                    text={configItem.description}
                    sliceLength={200}
                  />
                )}
                <VariableSelectionElement
                  disabled={!configEntry}
                  configItem={configItem}
                  currentValue={currentValue}
                  variables={variables}
                  onVariableSelect={(variableName) =>
                    update(variableName, configItem.name)
                  }
                />
              </div>
            );
          }
        }
      })}
    </>
  );
}
