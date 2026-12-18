import {
  type AppIcon,
  Code2,
  Database,
  Edit,
  FileEdit,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  HelpCircle,
  List,
  ListChecks,
  Network,
  PackageOpen,
  Search,
  Terminal,
  Trash2,
  Wrench,
} from "@/components/icons";
import { cn } from "@/lib/utils";

const web = "bg-[hsl(var(--chart-6)/0.12)] text-[hsl(var(--chart-6))]";
const commerce = "bg-[hsl(var(--chart-3)/0.12)] text-[hsl(var(--chart-3))]";

// Specific integrations take precedence over general verbs like "search".
const tools: [RegExp, AppIcon, string?][] = [
  [/hubspot|salesforce/i, Network, commerce],
  [/product|shopify/i, PackageOpen, commerce],
  [/(internet|web)[_ -]?search/i, Globe, web],
  [/read_?file|^read$/i, FileText],
  [/write_?file|^write$/i, FileEdit],
  [/^edit$|replace|update/i, Edit],
  [/^(bash|shell|exec)$|command|terminal/i, Terminal, "bg-info/10 text-info"],
  [/question|ask/i, HelpCircle],
  [/search|grep|find/i, Search, web],
  [/listdir|^(ls|list_files|list)$/i, List],
  [/folder|directory|dir_/i, FolderOpen],
  [/todo/i, ListChecks],
  [/web|fetch|url|http/i, Globe, web],
  [/delete|remove|rm_|^rm$/i, Trash2],
  [/git/i, GitBranch],
  [/code|script/i, Code2],
  [/context|knowledge/i, Database],
];

// Keep the same symbol in chat, the sequence and the individual steps.
export function ToolIcon({
  name,
  variant = "summary",
}: {
  name: string;
  variant?: "summary" | "step" | "chip";
}) {
  const match = tools.find(([pattern]) => pattern.test(name));
  const Icon = match?.[1] ?? Wrench;
  if (variant === "chip")
    return <Icon aria-hidden="true" className="size-3 text-primary" />;
  const compact = variant === "step";
  return (
    <span
      className={
        compact
          ? "inline-flex shrink-0 rounded-full bg-background ring-2 ring-background"
          : "inline-flex shrink-0"
      }
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full",
          compact ? "size-6" : "size-7",
          match?.[2] ?? "bg-primary/10 text-primary",
        )}
      >
        <Icon
          className="size-4"
          weight={Icon === Terminal ? "bold" : "duotone"}
        />
      </span>
    </span>
  );
}
