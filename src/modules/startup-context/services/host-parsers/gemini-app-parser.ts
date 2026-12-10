import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
} from "../../models/types.ts";
import { isBbSkillReference } from "../bb-instructions-parser.ts";

const COMMANDER_PREFIX = 'Контекст рабочей папки и коннектора "Bb Gemini Commander":';

export function parseGeminiAppSessionRecord(raw: unknown): HostStartupSample | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;

  let bbSkills: SkillCatalogExtract | null = null;
  let cliSkills: SkillCatalogExtract | null = null;

  if (rec.skillsMap && typeof rec.skillsMap === "object") {
    const entries = Object.entries(rec.skillsMap as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    );
    const bbNames: string[] = [];
    const cliNames: string[] = [];
    for (const [name, skillPath] of entries) {
      if (isBbSkillReference(skillPath)) bbNames.push(`- ${name}`);
      else cliNames.push(`- ${name}`);
    }
    if (bbNames.length > 0) {
      bbSkills = {
        text: bbNames.join("\n"),
        count: bbNames.length,
        verifiedInRequest: null,
      };
    }
    if (cliNames.length > 0) {
      cliSkills = {
        text: cliNames.join("\n"),
        count: cliNames.length,
        verifiedInRequest: null,
      };
    }
  }

  const cliBlocks: ContextBlock[] = [];
  const turnWrappers: ContextBlock[] = [];

  if (
    rec.turnCount === 1 &&
    typeof rec.lastUserPrompt === "string" &&
    rec.lastUserPrompt.startsWith(COMMANDER_PREFIX)
  ) {
    // Extract ONLY the known Gemini Commander preamble lines, never the user's message after `\n\n`
    const doubleNewline = rec.lastUserPrompt.indexOf("\n\n");
    const preamble = (
      doubleNewline === -1 ? rec.lastUserPrompt : rec.lastUserPrompt.slice(0, doubleNewline)
    )
      .replace(/(?:\/Users\/[^\s\n]+|\/home\/[^\s\n]+|[A-Za-z]:\\Users\\[^\s\n]+)/g, "…")
      .trim();
    if (preamble) {
      turnWrappers.push({
        id: "gemini-commander-preamble",
        kind: "turn-wrapper",
        title: "Bb Gemini Commander preamble",
        subtitle: "Gemini App bridge",
        chars: preamble.length,
        text: preamble,
      });
    }
  }

  const resolvedModel =
    typeof rec.model === "string" && rec.model
      ? typeof rec.effort === "string" && rec.effort
        ? `${rec.model} (${rec.effort})`
        : rec.model
      : null;

  if (!bbSkills && !cliSkills && cliBlocks.length === 0 && turnWrappers.length === 0) {
    return null;
  }

  return {
    usage: null,
    bbInstructionsText: null,
    bbSkills,
    cliSkills,
    cliBlocks,
    tools: null,
    turnWrappers,
    resolvedModel,
  };
}
