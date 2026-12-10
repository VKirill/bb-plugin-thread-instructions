import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
  TokenMeter,
  ToolDeclaration,
} from "../../models/types.ts";
import { isLikelyBbDynamicToolName } from "../bb-events-parser.ts";
import {
  extractAcpSystemInstructions,
  partitionUnifiedSkillsText,
} from "../bb-instructions-parser.ts";

export interface RawDevinNodeRow {
  node_id: number;
  parent_node_id: number | null;
  chat_message: string;
  metadata: string | null;
}

export interface RawDevinSessionInput {
  model: string | null;
  nodes: readonly RawDevinNodeRow[];
  windowToolsJson: string | null;
}

function classifyDevinSystemNode(
  content: string,
  seq: number,
): { kind: ContextBlock["kind"]; title: string; subtitle: string } {
  const t = content.trimStart();
  if (t.startsWith("You are Devin,")) {
    return {
      kind: "cli-system-prompt",
      title: "Devin system prompt",
      subtitle: "Devin CLI core",
    };
  }
  if (t.startsWith("<rules")) {
    return {
      kind: "cli-rules-file",
      title: "CLAUDE.md / AGENTS.md",
      subtitle: "Devin always-on rules",
    };
  }
  if (t.startsWith("## Available MCP Servers")) {
    return {
      kind: "cli-mcp-servers",
      title: "Available MCP Servers",
      subtitle: "Devin MCP registry",
    };
  }
  if (t.startsWith("Available subagent profiles")) {
    return {
      kind: "cli-subagents",
      title: "Subagent profiles",
      subtitle: "Devin run_subagent",
    };
  }
  if (t.startsWith("<hindsight_pages>")) {
    return {
      kind: "cli-memory-hook",
      title: "hindsight_pages",
      subtitle: "CLI memory hook",
    };
  }
  if (t.startsWith("<hindsight_memory>")) {
    return {
      kind: "cli-memory-hook",
      title: "hindsight_memory",
      subtitle: "CLI memory hook",
    };
  }
  if (t.startsWith("<system_info>")) {
    return {
      kind: "cli-environment",
      title: "system_info",
      subtitle: "Devin environment",
    };
  }
  if (t.startsWith("## Parallel tool calls")) {
    return {
      kind: "cli-section",
      title: "Parallel tool calls",
      subtitle: "Devin execution rule",
    };
  }
  if (t.startsWith("You are powered by ")) {
    return {
      kind: "cli-environment",
      title: "Model identity",
      subtitle: "Devin model tag",
    };
  }
  return {
    kind: "cli-section",
    title: `Devin instruction #${seq}`,
    subtitle: "Devin CLI",
  };
}

export function parseDevinSessionData(input: RawDevinSessionInput): HostStartupSample | null {
  const byId = new Map<number, RawDevinNodeRow>();
  for (const row of input.nodes) {
    byId.set(row.node_id, row);
  }

  let firstTokenAssistant: { row: RawDevinNodeRow; tokens: number } | null = null;
  let lastStartupUserRow: RawDevinNodeRow | null = null;

  for (const row of input.nodes) {
    let parsedMsg: Record<string, unknown> | null = null;
    try {
      const m: unknown = JSON.parse(row.chat_message);
      if (m && typeof m === "object") parsedMsg = m as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!parsedMsg) continue;

    if (parsedMsg.role === "user" && !firstTokenAssistant) {
      lastStartupUserRow = row;
    }

    if (parsedMsg.role === "assistant") {
      if (row.metadata) {
        try {
          const meta: unknown = JSON.parse(row.metadata);
          if (meta && typeof meta === "object") {
            const num = (meta as Record<string, unknown>).num_tokens_preceding;
            if (typeof num === "number" && Number.isInteger(num) && num > 0) {
              firstTokenAssistant = { row, tokens: num };
              break;
            }
          }
        } catch {
          // ignore
        }
      }
    }
  }

  const usage: TokenMeter | null = firstTokenAssistant
    ? { input: firstTokenAssistant.tokens, read: null, write: null }
    : null;

  // Walk parent_node_id backward from the first assistant's parent (or last startup user row)
  const chain: RawDevinNodeRow[] = [];
  let cursorId: number | null = firstTokenAssistant
    ? firstTokenAssistant.row.parent_node_id
    : lastStartupUserRow?.node_id ?? null;
  const visited = new Set<number>();
  while (cursorId !== null && !visited.has(cursorId)) {
    visited.add(cursorId);
    const node = byId.get(cursorId);
    if (!node) break;
    chain.push(node);
    cursorId = node.parent_node_id;
  }
  chain.reverse();

  let bbInstructionsText: string | null = null;
  let bbSkills: SkillCatalogExtract | null = null;
  let cliSkills: SkillCatalogExtract | null = null;
  const cliBlocks: ContextBlock[] = [];
  const turnWrappers: ContextBlock[] = [];
  let sysSeq = 0;

  for (const node of chain) {
    let msg: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = JSON.parse(node.chat_message);
      if (parsed && typeof parsed === "object") msg = parsed as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!msg || typeof msg.content !== "string") continue;
    const content = msg.content;

    if (msg.role === "user") {
      const acp = extractAcpSystemInstructions(content);
      if (acp) {
        bbInstructionsText = acp.bbInstructionsText;
        bbSkills = acp.bbSkills;
        turnWrappers.push({
          id: "devin-acp-wrapper",
          kind: "turn-wrapper",
          title: "<system_instructions>",
          subtitle: "ACP prefix in user node",
          chars: acp.fullSystemTagChars,
          text: "<system_instructions>…</system_instructions>",
        });
      }
      continue;
    }

    if (msg.role === "system") {
      const trimmed = content.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("<available_skills>")) {
        const split = partitionUnifiedSkillsText(trimmed);
        if (split.cliSkills) {
          cliSkills = split.cliSkills;
        } else {
          const count = (trimmed.match(/<skill[\s>]|^[-*]\s+\S+/gm) ?? []).length;
          cliSkills = { text: trimmed, count, verifiedInRequest: true };
        }
        continue;
      }
      const seq = ++sysSeq;
      const meta = classifyDevinSystemNode(trimmed, seq);
      cliBlocks.push({
        id: `devin-sys-${node.node_id}`,
        kind: meta.kind,
        title: meta.title,
        subtitle: meta.subtitle,
        chars: trimmed.length,
        text: trimmed,
      });
    }
  }

  let tools: ToolDeclaration[] | null = null;
  if (input.windowToolsJson) {
    try {
      const parsed: unknown = JSON.parse(input.windowToolsJson);
      const sent =
        parsed && typeof parsed === "object"
          ? (parsed as Record<string, unknown>).sent
          : null;
      if (Array.isArray(sent)) {
        const knownEmpty = new Set<string>();
        tools = sent
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .filter((item) => typeof item.name === "string")
          .map((item) => {
            const rawName = String(item.name);
            const isBb =
              rawName.startsWith("bb-bridge") ||
              rawName.startsWith("mcp__bb-bridge__") ||
              isLikelyBbDynamicToolName(rawName, knownEmpty);
            return {
              name: rawName,
              source: isBb ? ("bb" as const) : ("cli" as const),
              pluginId: null,
              definition: JSON.stringify(item, null, 2),
            };
          });
      }
    } catch {
      tools = null;
    }
  }

  if (
    usage === null &&
    !bbInstructionsText &&
    !bbSkills &&
    !cliSkills &&
    cliBlocks.length === 0 &&
    tools === null
  ) {
    return null;
  }

  return {
    usage,
    bbInstructionsText,
    bbSkills,
    cliSkills,
    cliBlocks,
    tools,
    turnWrappers,
    resolvedModel: input.model,
  };
}
