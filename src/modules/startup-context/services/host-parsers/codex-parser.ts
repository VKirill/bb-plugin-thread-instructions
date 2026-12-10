import { z } from "zod";
import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
  TokenMeter,
  ToolDeclaration,
} from "../../models/types.ts";
import { partitionUnifiedSkillsText } from "../bb-instructions-parser.ts";

const nonNegInt = z.number().int().nonnegative();

const sessionMetaSchema = z.object({
  id: z.string(),
  forked_from_id: z.unknown().nullish(),
  dynamic_tools: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().optional(),
        inputSchema: z.unknown().optional(),
      }),
    )
    .optional(),
});

const messagePayloadSchema = z.object({
  role: z.enum(["developer", "user"]),
  type: z.literal("message"),
  content: z.array(
    z.object({
      type: z.literal("input_text"),
      text: z.string(),
    }),
  ),
});

const codexUsageItemSchema = z.object({
  input_tokens: nonNegInt,
  output_tokens: nonNegInt,
  cached_input_tokens: nonNegInt.optional(),
  cache_write_input_tokens: nonNegInt.optional(),
});

const codexTokenInfoSchema = z.object({
  last_token_usage: codexUsageItemSchema,
  total_token_usage: codexUsageItemSchema,
});

function isBbInstructionsBlock(text: string): boolean {
  const t = text.trimStart();
  return (
    t.startsWith("If the user asks you to move this thread to another checkout") ||
    t.startsWith('The following instructions come from the BB plugin "') ||
    t.startsWith('The following dynamic instructions come from the BB plugin "') ||
    t.startsWith("The following user instructions come from <dataDir>/") ||
    t.startsWith("The following workspace instructions come from .bb/") ||
    t.startsWith("You are working across these folders:\n")
  );
}

function classifyCodexDeveloperBlock(
  text: string,
  index: number,
): { kind: ContextBlock["kind"]; title: string } {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("You are Codex,")) {
    return { kind: "cli-system-prompt", title: "Codex system prompt" };
  }
  const tagMatch = /^<([a-zA-Z0-9_ -]+)>/.exec(trimmed);
  if (tagMatch?.[1]) {
    return { kind: "cli-section", title: tagMatch[1].trim() };
  }
  return { kind: "cli-section", title: `developer #${index}` };
}

export function createCodexRolloutScanner(session: string) {
  let validSession: boolean | null = null;
  let itemsClosed = false;
  let usage: TokenMeter | null | undefined = undefined;
  let tools: ToolDeclaration[] | null = null;
  let bbInstructionsText: string | null = null;
  let bbSkills: SkillCatalogExtract | null = null;
  let cliSkills: SkillCatalogExtract | null = null;
  const cliBlocks: ContextBlock[] = [];
  let devSeq = 0;
  let totalChars = 0;

  return {
    get done() {
      return validSession === false || usage !== undefined;
    },
    buildSample(): HostStartupSample | null {
      if (validSession !== true && usage == null) return null;
      if (
        usage == null &&
        !bbInstructionsText &&
        !bbSkills &&
        !cliSkills &&
        cliBlocks.length === 0 &&
        tools === null
      ) {
        return null;
      }
      return {
        usage: usage ?? null,
        bbInstructionsText,
        bbSkills,
        cliSkills,
        cliBlocks,
        tools,
        turnWrappers: [],
        resolvedModel: null,
      };
    },
    accept(raw: unknown) {
      if (validSession === false || !raw || typeof raw !== "object") return;
      const d = raw as Record<string, unknown>;
      const p =
        d.payload && typeof d.payload === "object"
          ? (d.payload as Record<string, unknown>)
          : null;

      if (d.type === "session_meta") {
        if (validSession !== null) {
          itemsClosed = true;
          return;
        }
        const parsed = sessionMetaSchema.safeParse(p);
        if (!parsed.success || parsed.data.id !== session || parsed.data.forked_from_id) {
          validSession = false;
          usage = null;
          return;
        }
        validSession = true;
        tools =
          parsed.data.dynamic_tools?.map((t) => ({
            name: t.name,
            source: "bb" as const,
            pluginId: null,
            definition: JSON.stringify(
              {
                name: t.name,
                ...(t.description !== undefined ? { description: t.description } : {}),
                ...(t.inputSchema !== undefined ? { inputSchema: t.inputSchema } : {}),
              },
              null,
              2,
            ),
          })) ?? null;
        return;
      }

      if (
        d.type === "turn_context" ||
        d.type === "world_state" ||
        (d.type === "event_msg" && p?.type === "user_message")
      ) {
        itemsClosed = true;
      }

      if (!itemsClosed && validSession === true && d.type === "response_item") {
        if (p?.type === "additional_tools") return;
        const parsed = messagePayloadSchema.safeParse(p);
        if (!parsed.success) {
          itemsClosed = true;
          return;
        }

        if (parsed.data.role === "developer") {
          for (const block of parsed.data.content) {
            totalChars += block.text.length;
            if (totalChars > 500_000) {
              itemsClosed = true;
              break;
            }
            const trimmed = block.text.trim();
            if (!trimmed) continue;

            if (
              trimmed.startsWith("<skills_instructions>") &&
              trimmed.endsWith("</skills_instructions>") &&
              !bbSkills &&
              !cliSkills
            ) {
              const split = partitionUnifiedSkillsText(trimmed);
              bbSkills = split.bbSkills;
              cliSkills = split.cliSkills;
              continue;
            }

            if (isBbInstructionsBlock(trimmed) && bbInstructionsText === null) {
              bbInstructionsText = trimmed;
              continue;
            }

            const seq = ++devSeq;
            const meta = classifyCodexDeveloperBlock(trimmed, seq);
            cliBlocks.push({
              id: `codex-dev-${seq}`,
              kind: meta.kind,
              title: meta.title,
              subtitle: "Codex developer",
              chars: trimmed.length,
              text: trimmed,
            });
          }
          return;
        }

        // Pre-turn_context synthetic `user` item: accept ONLY Codex's AGENTS.md & <environment_context> wrappers
        if (parsed.data.role === "user") {
          const allSynthetic = parsed.data.content.every((b) => {
            const t = b.text.trimStart();
            return (
              t.startsWith("# AGENTS.md instructions for ") ||
              (t.startsWith("<environment_context>") &&
                b.text.trimEnd().endsWith("</environment_context>"))
            );
          });
          if (!allSynthetic) {
            itemsClosed = true;
            return;
          }
          for (const block of parsed.data.content) {
            const trimmed = block.text.trim();
            if (trimmed.startsWith("# AGENTS.md instructions for ")) {
              cliBlocks.push({
                id: `codex-agents-md-${cliBlocks.length + 1}`,
                kind: "cli-rules-file",
                title: "AGENTS.md",
                subtitle: "Codex workspace discovery",
                chars: trimmed.length,
                text: trimmed,
              });
            } else if (trimmed.startsWith("<environment_context>")) {
              // Redact full cwd line inside <environment_context> to keep host paths private
              const safeText = trimmed.replace(
                /<cwd>([^<]+)<\/cwd>/g,
                (_m, rawCwd: string) => {
                  const parts = rawCwd.replace(/\\/g, "/").split("/").filter(Boolean);
                  const tail = parts.slice(-2).join("/");
                  return `<cwd>…/${tail}</cwd>`;
                },
              );
              cliBlocks.push({
                id: `codex-env-ctx-${cliBlocks.length + 1}`,
                kind: "cli-environment",
                title: "environment_context",
                subtitle: "Codex runtime",
                chars: trimmed.length,
                text: safeText,
              });
            }
          }
          itemsClosed = true;
          return;
        }
      }

      if (
        usage === undefined &&
        d.type === "event_msg" &&
        p?.type === "token_count" &&
        p.info != null
      ) {
        const parsed = codexTokenInfoSchema.safeParse(p.info);
        if (!parsed.success) {
          usage = null;
          return;
        }
        const { last_token_usage: l, total_token_usage: t } = parsed.data;
        if (
          l.input_tokens !== t.input_tokens ||
          l.output_tokens !== t.output_tokens ||
          !l.input_tokens
        ) {
          usage = null;
          return;
        }
        usage = {
          input: l.input_tokens,
          read: l.cached_input_tokens ?? null,
          write: l.cache_write_input_tokens ?? null,
        };
      }
    },
  };
}
