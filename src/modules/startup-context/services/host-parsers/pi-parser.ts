import { z } from "zod";
import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
  TokenMeter,
  ToolDeclaration,
} from "../../models/types.ts";
import { isLikelyBbDynamicToolName, PI_BUILTIN_TOOLS } from "../bb-events-parser.ts";
import { partitionUnifiedSkillsText } from "../bb-instructions-parser.ts";

const nonNegInt = z.number().int().nonnegative();
const piUsageSchema = z.object({
  input: nonNegInt,
  cacheRead: nonNegInt,
  cacheWrite: nonNegInt,
});

const piSystemMsgSchema = z.object({
  role: z.literal("system"),
  sections: z.record(z.string(), z.string()).optional(),
  content: z
    .union([
      z.string(),
      z.array(z.object({ type: z.literal("text"), text: z.string() })),
    ])
    .optional(),
  toolsAdded: z.array(z.looseObject({ name: z.string() })).optional(),
});

export function createPiTranscriptScanner() {
  let usage: TokenMeter | null | undefined = undefined;
  let seenNonSystemMessage = false;
  let seenSystemMessage = false;
  let bbInstructionsText: string | null = null;
  let bbSkills: SkillCatalogExtract | null = null;
  let cliSkills: SkillCatalogExtract | null = null;
  const cliBlocks: ContextBlock[] = [];
  let tools: ToolDeclaration[] | null = null;
  let resolvedModel: string | null = null;

  return {
    get done() {
      return usage !== undefined;
    },
    get usage(): TokenMeter | null {
      return usage ?? null;
    },
    buildSample(): HostStartupSample | null {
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
        resolvedModel,
      };
    },
    accept(raw: unknown) {
      if (usage !== undefined || !raw || typeof raw !== "object") return;
      const d = raw as Record<string, unknown>;
      if (d.type === "session" && d.parentSession) {
        usage = null;
        return;
      }
      if (d.type === "model_change" && typeof d.modelId === "string") {
        resolvedModel =
          typeof d.provider === "string" && d.provider
            ? `${d.provider}/${d.modelId}`
            : d.modelId;
        return;
      }
      if (d.type !== "message") return;

      const m =
        d.message && typeof d.message === "object"
          ? (d.message as Record<string, unknown>)
          : null;
      if (!m) return;

      if (m.role === "system" && !seenNonSystemMessage && !seenSystemMessage) {
        const parsedSys = piSystemMsgSchema.safeParse(m);
        if (parsedSys.success) {
          seenSystemMessage = true;
          const sections = parsedSys.data.sections ?? {};
          for (const [key, text] of Object.entries(sections)) {
            if (!text) continue;
            if (key === "addendum") {
              bbInstructionsText = text;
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

          const rawContent = parsedSys.data.content;
          const contentText =
            typeof rawContent === "string"
              ? rawContent
              : Array.isArray(rawContent)
                ? rawContent.map((b) => b.text).join("")
                : "";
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

          if (parsedSys.data.toolsAdded) {
            const emptyKnown = new Set<string>();
            tools = parsedSys.data.toolsAdded.map((tool) => {
              const isBb =
                !PI_BUILTIN_TOOLS.has(tool.name) &&
                isLikelyBbDynamicToolName(tool.name, emptyKnown);
              return {
                name: tool.name,
                source: isBb ? ("bb" as const) : ("cli" as const),
                pluginId: null,
                definition: JSON.stringify(tool, null, 2),
              };
            });
          }
        }
        return;
      }

      seenNonSystemMessage = true;
      if (m.role !== "assistant") return;

      if (typeof m.model === "string" && m.model) {
        resolvedModel =
          typeof m.provider === "string" && m.provider
            ? `${m.provider}/${m.model}`
            : m.model;
      }
      const parsed = piUsageSchema.safeParse(m.usage);
      if (!parsed.success) {
        usage = null;
        return;
      }
      const { input, cacheRead, cacheWrite } = parsed.data;
      const total = input + cacheRead + cacheWrite;
      usage =
        total > 0
          ? { input: total, read: cacheRead, write: cacheWrite }
          : null;
    },
  };
}
