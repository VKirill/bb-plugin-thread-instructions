import { z } from "zod";
import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
  TokenMeter,
  ToolDeclaration,
} from "../../models/types.ts";

const nonNegInt = z.number().int().nonnegative();

const claudeUsageSchema = z.object({
  input_tokens: nonNegInt,
  cache_read_input_tokens: nonNegInt.optional(),
  cache_creation_input_tokens: nonNegInt.optional(),
});

const skillListingSchema = z.object({
  type: z.literal("skill_listing"),
  isInitial: z.literal(true),
  content: z.string().max(500_000),
  skillCount: nonNegInt,
  names: z.array(z.string()),
});

const instructionsAttachmentSchema = z.object({
  type: z.literal("instructions"),
  files: z.array(
    z.object({
      path: z.string(),
      type: z.string().optional(),
      content: z.string().max(500_000),
    }),
  ),
});

const promptSnapshotAttachmentSchema = z.object({
  type: z.literal("prompt_snapshot"),
  systemPrompt: z.array(z.string().max(500_000)),
});

const deferredToolsAttachmentSchema = z.object({
  type: z.literal("deferred_tools_delta"),
  addedNames: z.array(z.string()),
  addedLines: z.array(z.string()).optional(),
});

const agentListingAttachmentSchema = z.object({
  type: z.literal("agent_listing_delta"),
  isInitial: z.literal(true),
  addedTypes: z.array(z.string()),
  addedLines: z.array(z.string()),
});

const systemBlobSchema = z.object({
  hash: z.string(),
  message: z.object({
    role: z.literal("system"),
    content: z.array(z.object({ text: z.string().optional() })),
  }),
});

function formatRulesFileTitle(rawPath: string): string {
  const norm = rawPath.replace(/\\/g, "/");
  if (norm.includes("/.claude/")) {
    const idx = norm.indexOf("/.claude/");
    return `~${norm.slice(idx)}`;
  }
  const parts = norm.split("/").filter(Boolean);
  if (parts.length <= 2) return norm;
  return parts.slice(-2).join("/");
}

function isBbAppendedPromptSection(text: string): boolean {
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

export function createClaudeTranscriptScanner(session: string) {
  let usage: TokenMeter | null | undefined = undefined;
  let preRequestClosed = false;
  let rawSkillListingText: string | null = null;
  let bbSkills: SkillCatalogExtract | null = null;
  let cliSkills: SkillCatalogExtract | null = null;
  let bbInstructionsText: string | null = null;
  let resolvedModel: string | null = null;
  const cliBlocks: ContextBlock[] = [];
  let tools: ToolDeclaration[] | null = null;
  const blobHashesWithCatalog = new Set<string>();
  let seenInstructions = false;
  let seenPromptSnapshot = false;
  let seenDeferredTools = false;
  let seenAgents = false;

  function setVerified(verified: boolean) {
    if (bbSkills) bbSkills = { ...bbSkills, verifiedInRequest: verified };
    if (cliSkills) cliSkills = { ...cliSkills, verifiedInRequest: verified };
  }

  return {
    get done() {
      return usage !== undefined;
    },
    buildSample(): HostStartupSample | null {
      if (
        usage == null &&
        !bbSkills &&
        !cliSkills &&
        cliBlocks.length === 0 &&
        !tools &&
        !bbInstructionsText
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
        resolvedModel,
      };
    },
    accept(raw: unknown) {
      if (!raw || typeof raw !== "object") return;
      const d = raw as Record<string, unknown>;
      if (d.sessionId !== session || d.isSidechain === true) return;

      if (!preRequestClosed) {
        if (d.type === "api-request") {
          preRequestClosed = true;
          if (rawSkillListingText !== null && Array.isArray(d.tail)) {
            const matched = d.tail.some(
              (h) => typeof h === "string" && blobHashesWithCatalog.has(h),
            );
            setVerified(matched);
          }
        } else if (d.type === "attachment" && d.attachment && typeof d.attachment === "object") {
          const att = d.attachment as Record<string, unknown>;
          if (att.type === "skill_listing" && rawSkillListingText === null) {
            const parsed = skillListingSchema.safeParse(att);
            if (parsed.success && parsed.data.skillCount === parsed.data.names.length) {
              rawSkillListingText = parsed.data.content;
              const lines = parsed.data.content.split("\n");
              const bbLines: string[] = [];
              const cliLines: string[] = [];
              for (const line of lines) {
                if (!line.trim()) continue;
                if (line.includes("bb-global-skills:")) bbLines.push(line);
                else cliLines.push(line);
              }
              const bbCount = parsed.data.names.filter((n) =>
                n.startsWith("bb-global-skills:"),
              ).length;
              const cliCount = parsed.data.names.length - bbCount;
              if (bbCount > 0 || parsed.data.names.length === 0) {
                bbSkills = {
                  text: bbLines.join("\n"),
                  count: bbCount,
                  verifiedInRequest: false,
                };
              }
              if (cliCount > 0) {
                cliSkills = {
                  text: cliLines.join("\n"),
                  count: cliCount,
                  verifiedInRequest: false,
                };
              }
            }
          } else if (att.type === "instructions" && !seenInstructions) {
            const parsed = instructionsAttachmentSchema.safeParse(att);
            if (parsed.success) {
              seenInstructions = true;
              parsed.data.files.forEach((f, idx) => {
                if (!f.content.trim()) return;
                cliBlocks.push({
                  id: `claude-rule-${idx}`,
                  kind: "cli-rules-file",
                  title: formatRulesFileTitle(f.path),
                  subtitle: f.type ?? "CLAUDE.md / AGENTS.md",
                  chars: f.content.length,
                  text: f.content,
                });
              });
            }
          } else if (att.type === "prompt_snapshot" && !seenPromptSnapshot) {
            const parsed = promptSnapshotAttachmentSchema.safeParse(att);
            if (parsed.success) {
              seenPromptSnapshot = true;
              let promptIdx = 0;
              for (const section of parsed.data.systemPrompt) {
                const trimmed = section.trim();
                if (!trimmed) continue;
                if (isBbAppendedPromptSection(trimmed) && bbInstructionsText === null) {
                  bbInstructionsText = trimmed;
                  continue;
                }
                promptIdx += 1;
                cliBlocks.push({
                  id: `claude-sys-${promptIdx}`,
                  kind: "cli-system-prompt",
                  title: `Claude system #${promptIdx}`,
                  subtitle: "prompt_snapshot",
                  chars: trimmed.length,
                  text: trimmed,
                });
              }
            }
          } else if (att.type === "deferred_tools_delta" && !seenDeferredTools) {
            const parsed = deferredToolsAttachmentSchema.safeParse(att);
            if (parsed.success) {
              seenDeferredTools = true;
              const lines = parsed.data.addedLines ?? [];
              tools = parsed.data.addedNames.map((name, idx) => {
                const isBb = name.startsWith("mcp__bb-bridge__");
                const cleanName = isBb ? name.slice("mcp__bb-bridge__".length) : name;
                return {
                  name: cleanName,
                  source: isBb ? "bb" : "cli",
                  pluginId: null,
                  definition: lines[idx] ?? name,
                };
              });
            }
          } else if (att.type === "agent_listing_delta" && !seenAgents) {
            const parsed = agentListingAttachmentSchema.safeParse(att);
            if (parsed.success && parsed.data.addedLines.length > 0) {
              seenAgents = true;
              const joined = parsed.data.addedLines.join("\n");
              cliBlocks.push({
                id: "claude-subagents",
                kind: "cli-subagents",
                title: `subagents (${parsed.data.addedTypes.length})`,
                subtitle: "Claude CLI agents",
                chars: joined.length,
                text: joined,
              });
            }
          }
        } else if (d.type === "api-request-blob" && rawSkillListingText) {
          const parsed = systemBlobSchema.safeParse(d);
          if (
            parsed.success &&
            parsed.data.message.content.some((b) =>
              b.text?.includes(rawSkillListingText!),
            )
          ) {
            blobHashesWithCatalog.add(parsed.data.hash);
          }
        }
      }

      if (d.type === "assistant" && usage === undefined) {
        preRequestClosed = true;
        const m =
          d.message && typeof d.message === "object"
            ? (d.message as Record<string, unknown>)
            : null;
        if (typeof m?.model === "string") resolvedModel = m.model;
        const parsedUsage = claudeUsageSchema.safeParse(m?.usage);
        if (m?.role !== "assistant" || !parsedUsage.success) {
          usage = null;
          return;
        }
        const {
          input_tokens: i,
          cache_read_input_tokens: r,
          cache_creation_input_tokens: w,
        } = parsedUsage.data;
        const total = i + (r ?? 0) + (w ?? 0);
        usage = total > 0 ? { input: total, read: r ?? null, write: w ?? null } : null;
      }
    },
  };
}
