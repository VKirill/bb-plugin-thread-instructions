import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
  TokenMeter,
} from "../../models/types.ts";
import { extractAcpSystemInstructions } from "../bb-instructions-parser.ts";

function extractTagContent(text: string, tagName: string): string | null {
  const open = `<${tagName}>`;
  const close = `</${tagName}>`;
  const start = text.indexOf(open);
  if (start === -1) return null;
  const end = text.indexOf(close, start + open.length);
  if (end === -1) return null;
  return text.slice(start + open.length, end).trim();
}

function sanitizeLocalPaths(text: string): string {
  return text.replace(
    /(?:\/Users\/[^\s)\n]+|\/home\/[^\s)\n]+|[A-Za-z]:\\Users\\[^\s)\n]+)/g,
    (match) => {
      const norm = match.replace(/\\/g, "/");
      const idx = norm.lastIndexOf("/");
      return idx === -1 ? match : `…/${norm.slice(idx + 1)}`;
    },
  );
}

export function createAntigravityTranscriptScanner() {
  let seenFirstUser = false;
  let seenModel = false;
  let usage: TokenMeter | null | undefined = undefined;
  let bbInstructionsText: string | null = null;
  let bbSkills: SkillCatalogExtract | null = null;
  let resolvedModel: string | null = null;
  const cliBlocks: ContextBlock[] = [];
  const turnWrappers: ContextBlock[] = [];

  return {
    get done() {
      return usage !== undefined;
    },
    buildSample(): HostStartupSample | null {
      if (
        usage == null &&
        !bbInstructionsText &&
        !bbSkills &&
        cliBlocks.length === 0 &&
        turnWrappers.length === 0
      ) {
        return null;
      }
      return {
        usage: usage ?? null,
        bbInstructionsText,
        bbSkills,
        cliSkills: null,
        cliBlocks,
        tools: null,
        turnWrappers,
        resolvedModel,
      };
    },
    accept(raw: unknown) {
      if (!raw || typeof raw !== "object") return;
      const d = raw as Record<string, unknown>;

      if (!seenFirstUser && !seenModel && d.type === "USER_INPUT" && typeof d.content === "string") {
        seenFirstUser = true;
        const content = d.content;
        const acp = extractAcpSystemInstructions(content);
        if (acp) {
          bbInstructionsText = acp.bbInstructionsText;
          bbSkills = acp.bbSkills;
          turnWrappers.push({
            id: "agy-acp-wrapper",
            kind: "turn-wrapper",
            title: "<system_instructions>",
            subtitle: "ACP prefix in step 0",
            chars: acp.fullSystemTagChars,
            text: "<system_instructions>…</system_instructions>",
          });
        }

        const addMeta = extractTagContent(content, "ADDITIONAL_METADATA");
        if (addMeta) {
          const clean = sanitizeLocalPaths(addMeta);
          cliBlocks.push({
            id: "agy-additional-metadata",
            kind: "cli-environment",
            title: "ADDITIONAL_METADATA",
            subtitle: "Antigravity CLI runtime",
            chars: addMeta.length,
            text: clean,
          });
        }

        const settingsChange = extractTagContent(content, "USER_SETTINGS_CHANGE");
        if (settingsChange) {
          cliBlocks.push({
            id: "agy-settings-change",
            kind: "cli-environment",
            title: "USER_SETTINGS_CHANGE",
            subtitle: "Antigravity CLI model notice",
            chars: settingsChange.length,
            text: settingsChange,
          });
        }
        return;
      }

      if (d.source === "MODEL") {
        seenModel = true;
        if (
          usage === undefined &&
          typeof d.input_tokens === "number" &&
          Number.isInteger(d.input_tokens) &&
          d.input_tokens >= 0
        ) {
          if (typeof d.model === "string" && d.model) {
            resolvedModel = d.model;
          }
          const read =
            typeof d.cache_read_tokens === "number" &&
            Number.isInteger(d.cache_read_tokens) &&
            d.cache_read_tokens >= 0
              ? d.cache_read_tokens
              : null;
          const total = d.input_tokens + (read ?? 0);
          usage = total > 0 ? { input: total, read, write: null } : null;
        }
      }
    },
  };
}
