import { z } from "zod";
import type {
  CommandEntry,
  ContextBlock,
  EnvEntrySummary,
  SkillCatalogExtract,
  ToolDeclaration,
  TurnAttachmentSummary,
} from "../models/types.ts";
import { partitionUnifiedSkillsText } from "./bb-instructions-parser.ts";

export interface RawBbEventRow {
  type: string;
  data: unknown;
  createdAt?: number;
  scope?: { kind: string; turnId?: string };
}

function basenameOf(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? normalized : normalized.slice(idx + 1) || normalized;
}

const SECRET_ENV_NAME =
  /(?:TOKEN|SECRET|KEY|PASSWORD|PASSWD|AUTH|COOKIE|CREDENTIAL|BEARER|PRIVATE|HEADER)/i;

const mentionSchema = z.object({
  resource: z.looseObject({
    kind: z.string(),
    label: z.string().optional(),
    name: z.string().optional(),
    path: z.string().optional(),
    pluginId: z.string().optional(),
    threadId: z.string().optional(),
  }),
});

export interface ParsedFirstTurn {
  isThreadStart: boolean;
  startedAt: number | null;
  initiator: string | null;
  originPluginId: string | null;
  model: string | null;
  reasoningLevel: string | null;
  userTextChars: number | null;
  agentOnlyBlocks: ContextBlock[];
  attachments: TurnAttachmentSummary[];
}

function detectAgentOnlyTitle(text: string, index: number): string {
  const lower = text.toLowerCase();
  if (lower.includes("skill") && (lower.includes("suggest") || lower.includes("skill.md"))) {
    return "skills-suggest";
  }
  if (lower.includes("summary_") || lower.includes("auto-reload & compact") || lower.includes("arc")) {
    return "ARC context";
  }
  if (text.startsWith("[bb message from thread:")) {
    return "BB thread message";
  }
  return `agent-only #${index}`;
}

export function parseFirstTurnRequest(row: RawBbEventRow | undefined): ParsedFirstTurn {
  const empty: ParsedFirstTurn = {
    isThreadStart: false,
    startedAt: null,
    initiator: null,
    originPluginId: null,
    model: null,
    reasoningLevel: null,
    userTextChars: null,
    agentOnlyBlocks: [],
    attachments: [],
  };
  if (!row || !row.data || typeof row.data !== "object") return empty;

  const d = row.data as Record<string, unknown>;
  const target = d.target && typeof d.target === "object" ? (d.target as Record<string, unknown>) : null;
  const req = d.request && typeof d.request === "object" ? (d.request as Record<string, unknown>) : null;
  const isThreadStart =
    target?.kind === "thread-start" || req?.method === "thread/start";
  if (!isThreadStart) return empty;

  const execution =
    d.execution && typeof d.execution === "object"
      ? (d.execution as Record<string, unknown>)
      : null;
  const rawModel = typeof execution?.model === "string" ? execution.model : null;
  const reasoningLevel =
    typeof execution?.reasoningLevel === "string" ? execution.reasoningLevel : null;

  const input = Array.isArray(d.input) ? d.input : [];
  let userChars = 0;
  let hasUserText = false;
  let agentOnlySeq = 0;
  const agentOnlyBlocks: ContextBlock[] = [];
  const attachments: TurnAttachmentSummary[] = [];

  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const block = item as Record<string, unknown>;
    const visibility = typeof block.visibility === "string" ? block.visibility : null;

    if (block.type === "text" && typeof block.text === "string") {
      if (visibility === "agent-only") {
        const idx = ++agentOnlySeq;
        agentOnlyBlocks.push({
          id: `turn-agent-only-${idx}`,
          kind: "turn-agent-only",
          title: detectAgentOnlyTitle(block.text, idx),
          subtitle: "visibility: agent-only",
          chars: block.text.length,
          text: block.text,
        });
      } else {
        hasUserText = true;
        userChars += block.text.length;
      }

      if (Array.isArray(block.mentions)) {
        for (const rawMention of block.mentions) {
          const parsed = mentionSchema.safeParse(rawMention);
          if (!parsed.success) continue;
          const r = parsed.data.resource;
          const label =
            r.label ||
            r.name ||
            (r.path ? basenameOf(r.path) : null) ||
            r.threadId ||
            r.pluginId ||
            r.kind;
          attachments.push({
            kind: "mention",
            label: `@${label}`,
            detail: r.pluginId ? `${r.kind} · ${r.pluginId}` : r.kind,
          });
        }
      }
      continue;
    }

    if (block.type === "localImage" && typeof block.path === "string") {
      attachments.push({
        kind: "image",
        label: basenameOf(block.path),
        detail: visibility === "agent-only" ? "localImage · agent-only" : "localImage",
      });
      continue;
    }

    if (block.type === "image" && typeof block.url === "string") {
      attachments.push({
        kind: "image",
        label: basenameOf(block.url),
        detail: "image",
      });
      continue;
    }

    if (block.type === "localFile" && typeof block.path === "string") {
      const name =
        typeof block.name === "string" && block.name
          ? block.name
          : basenameOf(block.path);
      const parts: string[] = [];
      if (typeof block.mimeType === "string" && block.mimeType) parts.push(block.mimeType);
      if (typeof block.sizeBytes === "number") {
        parts.push(`${block.sizeBytes.toLocaleString()} B`);
      }
      if (visibility === "agent-only") parts.push("agent-only");
      attachments.push({
        kind: "file",
        label: name,
        detail: parts.join(" · ") || "localFile",
      });
    }
  }

  return {
    isThreadStart: true,
    startedAt: typeof row.createdAt === "number" ? row.createdAt : null,
    initiator: typeof d.initiator === "string" ? d.initiator : null,
    originPluginId: typeof d.originPluginId === "string" ? d.originPluginId : null,
    model: rawModel,
    reasoningLevel,
    userTextChars: hasUserText ? userChars : null,
    agentOnlyBlocks,
    attachments,
  };
}

export function parseProviderEnvResolved(rows: readonly RawBbEventRow[]): EnvEntrySummary[] {
  const row = rows.find((r) => r.type === "provider.env-resolved");
  if (!row || !row.data || typeof row.data !== "object") return [];
  const entries = (row.data as Record<string, unknown>).entries;
  if (!Array.isArray(entries)) return [];

  const result: EnvEntrySummary[] = [];
  for (const rawEntry of entries) {
    if (!rawEntry || typeof rawEntry !== "object") continue;
    const e = rawEntry as Record<string, unknown>;
    const name = typeof e.name === "string" ? e.name : null;
    if (!name) continue;

    let sourceKind: EnvEntrySummary["sourceKind"] = "other";
    let sourceLabel = "host";
    const src = e.source;
    if (src === "shell") {
      sourceKind = name.startsWith("BB_") || name === "PATH" ? "bb-shell" : "other";
      sourceLabel = name.startsWith("BB_") ? "BB runtime" : "shell";
    } else if (src && typeof src === "object") {
      const sObj = src as Record<string, unknown>;
      if (sObj.core === "machine-git") {
        sourceKind = "bb-git";
        sourceLabel = "BB machine-git";
      } else if (typeof sObj.plugin === "string") {
        sourceKind = "bb-plugin";
        sourceLabel = `plugin:${sObj.plugin}`;
      } else if (typeof sObj.pluginId === "string") {
        sourceKind = "bb-plugin";
        sourceLabel = `plugin:${sObj.pluginId}`;
      } else if (typeof sObj.core === "string") {
        sourceKind = "bb-shell";
        sourceLabel = `BB ${sObj.core}`;
      }
    }

    const val = e.value;
    let preview = "••••";
    const isMaskedObj =
      val !== null && typeof val === "object" && (val as Record<string, unknown>).masked === true;
    const isSecretName =
      SECRET_ENV_NAME.test(name) || name.startsWith("GIT_CONFIG_VALUE_");

    if (!isMaskedObj && !isSecretName && typeof val === "string") {
      if (name === "PATH") {
        const sep = val.includes(";") && !val.includes(":") ? ";" : ":";
        const count = val.split(sep).filter(Boolean).length;
        preview = `${count} dirs`;
      } else {
        preview = val.length > 64 ? `${val.slice(0, 61)}…` : val;
      }
    }

    result.push({ name, sourceKind, sourceLabel, preview });
  }
  return result;
}

const commandListSchema = z.array(
  z.object({
    name: z.string(),
    description: z.string().nullish(),
  }),
);

const providerCommandsEventSchema = z.object({
  kind: z.literal("bb/provider-commands"),
  payload: z.object({ commands: commandListSchema }),
});

export function parseStartupCommands(rows: readonly RawBbEventRow[]): CommandEntry[] | null {
  for (const row of rows) {
    if (row.type === "item/started" || row.type === "turn/completed") break;
    if (row.type !== "thread/extensionState/updated") continue;
    const parsed = providerCommandsEventSchema.safeParse(row.data);
    if (parsed.success) {
      return parsed.data.payload.commands.map((c) => ({
        name: c.name,
        description: c.description ?? null,
      }));
    }
  }
  return null;
}

export const PI_BUILTIN_TOOLS = new Set([
  "codemode",
  "read",
  "write",
  "edit",
  "bash",
  "grep",
  "find",
  "ls",
  "glob",
  "webfetch",
  "websearch",
  "subagent",
  "todo_write",
  "todo_read",
  "ask_user",
]);

const piSystemMessageSchema = z.object({
  role: z.literal("system"),
  sections: z.record(z.string(), z.string()).optional(),
  content: z.union([
    z.string(),
    z.array(z.object({ type: z.literal("text"), text: z.string() })),
  ]),
  toolsAdded: z.array(z.looseObject({ name: z.string() })).optional(),
});

const piUnhandledEventSchema = z.object({
  providerId: z.literal("pi"),
  rawType: z.literal("sdk/message_start"),
  rawEvent: z.object({
    params: z.object({
      message: z.object({
        type: z.literal("message_start"),
        message: piSystemMessageSchema,
      }),
    }),
  }),
});

export interface ParsedPiStart {
  bbAddendumText: string | null;
  bbSkills: SkillCatalogExtract | null;
  cliSkills: SkillCatalogExtract | null;
  cliBlocks: ContextBlock[];
  tools: ToolDeclaration[];
}

export function isLikelyBbDynamicToolName(
  name: string,
  knownBbToolNames: ReadonlySet<string>,
): boolean {
  if (name === "update_environment_directory") return true;
  if (knownBbToolNames.has(name)) return true;
  if (name.startsWith("mcp__bb-bridge__")) return true;
  if (
    name.startsWith("bb_") ||
    name.startsWith("env_") ||
    name.startsWith("hindsight_") ||
    name.startsWith("image_studio_")
  ) {
    return true;
  }
  return false;
}

export function parsePiMessageStart(
  rows: readonly RawBbEventRow[],
  knownBbToolNames: ReadonlySet<string> = new Set(),
): ParsedPiStart | null {
  for (const row of rows) {
    if (row.type !== "provider/unhandled") {
      if (row.type === "item/started" || row.type === "turn/completed") break;
      continue;
    }
    const parsed = piUnhandledEventSchema.safeParse(row.data);
    if (parsed.success) {
      const m = parsed.data.rawEvent.params.message.message;
      const sections = m.sections ?? {};
      let bbAddendumText: string | null = null;
      let bbSkills: SkillCatalogExtract | null = null;
      let cliSkills: SkillCatalogExtract | null = null;
      const cliBlocks: ContextBlock[] = [];

      for (const [key, text] of Object.entries(sections)) {
        if (!text) continue;
        if (key === "addendum") {
          bbAddendumText = text;
          continue;
        }
        if (key === "skills") {
          const split = partitionUnifiedSkillsText(text);
          bbSkills = split.bbSkills;
          cliSkills = split.cliSkills;
          continue;
        }
        const kind: ContextBlock["kind"] =
          key === "project_context"
            ? "cli-rules-file"
            : key === "preamble"
              ? "cli-system-prompt"
              : key === "cwd"
                ? "cli-environment"
                : "cli-section";
        cliBlocks.push({
          id: `pi-sec-${key}`,
          kind,
          title: key,
          subtitle: "Pi section",
          chars: text.length,
          text,
          meta: { sectionKey: key },
        });
      }

      const contentText =
        typeof m.content === "string"
          ? m.content
          : m.content.map((b) => b.text).join("");
      if (contentText.trim().length > 0 && Object.keys(sections).length === 0) {
        cliBlocks.push({
          id: "pi-content",
          kind: "cli-system-prompt",
          title: "content",
          subtitle: "Pi system message",
          chars: contentText.length,
          text: contentText,
          meta: { sectionKey: "content" },
        });
      }

      const tools: ToolDeclaration[] = (m.toolsAdded ?? []).map((tool) => {
        const isBb =
          !PI_BUILTIN_TOOLS.has(tool.name) &&
          isLikelyBbDynamicToolName(tool.name, knownBbToolNames);
        return {
          name: tool.name,
          source: isBb ? "bb" : "cli",
          pluginId: null,
          definition: JSON.stringify(tool, null, 2),
        };
      });

      return {
        bbAddendumText,
        bbSkills,
        cliSkills,
        cliBlocks,
        tools,
      };
    }

    if (
      row.data &&
      typeof row.data === "object" &&
      "rawType" in row.data &&
      String((row.data as Record<string, unknown>).rawType).startsWith("sdk/message_")
    ) {
      break;
    }
  }
  return null;
}

const tokenUsageEventSchema = z.object({
  tokenUsage: z.object({
    last: z.object({
      inputTokens: z.number().int().nonnegative(),
    }),
  }),
});

export function parseTurnOneReportedInput(rows: readonly RawBbEventRow[]): number | null {
  const relevant = rows.filter(
    (r) =>
      r.type === "turn/started" ||
      r.type === "thread/tokenUsage/updated" ||
      r.type === "turn/completed",
  );
  const first = relevant[0];
  const second = relevant[1];
  if (
    first?.type === "turn/started" &&
    second?.type === "thread/tokenUsage/updated" &&
    first.scope?.kind === "turn" &&
    second.scope?.kind === "turn" &&
    first.scope.turnId &&
    first.scope.turnId === second.scope.turnId
  ) {
    const parsed = tokenUsageEventSchema.safeParse(second.data);
    if (parsed.success) return parsed.data.tokenUsage.last.inputTokens;
  }
  return null;
}
