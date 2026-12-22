"use client";

/**
 * Instructions section — item 41 custom instructions (hero), item 40 system
 * instructions (collapsed read-only disclosure when set by developer), items
 * 48/49/50 prompt templates (components/assigned-prompts.tsx).
 */

import { useTranslations } from "next-intl";
import * as React from "react";

// Cross-feature reuse preserved from the legacy form.tsx (PromptCard +
// PromptEditorModal). agents.md §4 Dependencies marks these as "reused as-is —
// coordinate any redesign of those with design/pages/prompts.md"; promoting
// them to components/widgets/ is explicitly scoped to the prompts redesign
// (codebase-structure §1 graduation rule), not this work item.
import { PromptCard } from "@/app/(application)/prompts/components/prompt-card";
import { UserContext } from "@/app/(application)/authenticated";
import { FormSection } from "@/components/primitives/form-section";
import { MarkdownEditor } from "@/components/primitives/markdown-editor";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";

import { AssignedPrompts } from "../components/assigned-prompts";
import type { EditorSectionProps } from "./types";

export function InstructionsSection({ agent, editor }: EditorSectionProps) {
  const t = useTranslations("agents");
  const { user } = React.useContext(UserContext);
  return (
    <section id="instructions" className="scroll-mt-20 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-medium">
          {t("editor.sections.instructions")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("editor.instructions.description")}
        </p>
      </div>

      <Form {...editor.form}>
        <FormField
          control={editor.form.control}
          name="instructions"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {t("editor.instructions.customLabel")}
              </FormLabel>
              <FormDescription>
                {t("editor.instructions.customDescription")}
              </FormDescription>
              <FormControl>
                {/* Markdown editor — instructions support headings/lists/code,
                    so the plain textarea was lying about its inputs. The
                    primitive lazy-loads MDEditor to keep SSR clean and
                    follows resolvedTheme automatically. */}
                <MarkdownEditor
                  value={field.value ?? ""}
                  onChange={(v) =>
                    field.onChange(v ?? "")
                  }
                  height={360}
                  preview="edit"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </Form>

      {/* System instructions (read-only) — only when set by a developer. */}
      {agent.systemInstructions && (
        <FormSection
          title={t("editor.instructions.systemTitle")}
          description={t("editor.instructions.systemDescription")}
          collapsible
        >
          <Textarea
            disabled
            rows={6}
            value={agent.systemInstructions}
            className="font-mono text-sm"
          />
        </FormSection>
      )}

      {/* Prompt templates (items 48/49/50) — searchable, paged list. */}
      <AssignedPrompts
        agentId={agent.id}
        agentName={agent.name ?? ""}
        user={user}
        renderPrompt={(prompt, onUpdate) => (
          <PromptCard minimal prompt={prompt} user={user} onUpdate={onUpdate} />
        )}
      />
    </section>
  );
}
