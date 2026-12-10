import type {
  ContextBlock,
  HostStartupSample,
  SkillCatalogExtract,
  TokenMeter,
} from "../../models/types.ts";
import { extractAcpSystemInstructions } from "../bb-instructions-parser.ts";

export interface RawZcodeSessionInput {
  firstUsageRow: {
    input_tokens: number;
    cache_read_input_tokens: number | null;
    cache_creation_input_tokens: number | null;
    model_id: string | null;
    agent: string | null;
    mode: string | null;
  } | null;
  firstInputText: string | null;
}

export function parseZcodeSessionData(
  input: RawZcodeSessionInput,
): HostStartupSample | null {
  let usage: TokenMeter | null = null;
  let resolvedModel: string | null = null;
  const cliBlocks: ContextBlock[] = [];
  const turnWrappers: ContextBlock[] = [];

  if (input.firstUsageRow) {
    const {
      input_tokens,
      cache_read_input_tokens,
      cache_creation_input_tokens,
      model_id,
      agent,
      mode,
    } = input.firstUsageRow;
    // ZCode records AI SDK normalized inputTokens, which already includes cacheReadTokens
    if (
      typeof input_tokens === "number" &&
      Number.isInteger(input_tokens) &&
      input_tokens > 0
    ) {
      usage = {
        input: input_tokens,
        read:
          typeof cache_read_input_tokens === "number" && cache_read_input_tokens >= 0
            ? cache_read_input_tokens
            : null,
        write:
          typeof cache_creation_input_tokens === "number" &&
          cache_creation_input_tokens >= 0
            ? cache_creation_input_tokens
            : null,
      };
    }
    if (model_id) resolvedModel = model_id;
    const summaryLines = [
      agent ? `agent: ${agent}` : null,
      mode ? `mode: ${mode}` : null,
    ].filter((x): x is string => x !== null);
    if (summaryLines.length > 0) {
      const text = summaryLines.join("\n");
      cliBlocks.push({
        id: "zcode-runtime-profile",
        kind: "cli-environment",
        title: `ZCode runtime (${agent ?? "default"})`,
        subtitle: "ZCode ACP",
        chars: text.length,
        text,
      });
    }
  }

  let bbInstructionsText: string | null = null;
  let bbSkills: SkillCatalogExtract | null = null;
  if (input.firstInputText) {
    const acp = extractAcpSystemInstructions(input.firstInputText);
    if (acp) {
      bbInstructionsText = acp.bbInstructionsText;
      bbSkills = acp.bbSkills;
      turnWrappers.push({
        id: "zcode-acp-wrapper",
        kind: "turn-wrapper",
        title: "<system_instructions>",
        subtitle: "ACP prefix in turn 1",
        chars: acp.fullSystemTagChars,
        text: "<system_instructions>…</system_instructions>",
      });
    }
  }

  if (
    !usage &&
    !bbInstructionsText &&
    !bbSkills &&
    cliBlocks.length === 0 &&
    turnWrappers.length === 0
  ) {
    return null;
  }

  return {
    usage,
    bbInstructionsText,
    bbSkills,
    cliSkills: null,
    cliBlocks,
    tools: null,
    turnWrappers,
    resolvedModel,
  };
}
