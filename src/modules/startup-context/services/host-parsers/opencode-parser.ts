import { z } from "zod";
import type { ContextBlock, HostStartupSample, TokenMeter } from "../../models/types.ts";

const nonNegInt = z.number().int().nonnegative();

const ocTokensSchema = z.object({
  input: nonNegInt,
  output: nonNegInt.optional(),
  reasoning: nonNegInt.optional(),
  cache: z
    .object({
      read: nonNegInt.optional(),
      write: nonNegInt.optional(),
    })
    .optional(),
});

export interface RawOpenCodeSessionInput {
  sessionModelJson: string | null;
  hasForkOrParent: boolean;
  messageDataList: readonly string[];
}

export function parseOpenCodeSessionData(
  input: RawOpenCodeSessionInput,
): HostStartupSample | null {
  if (input.hasForkOrParent) return null;

  let usage: TokenMeter | null = null;
  let resolvedModel: string | null = input.sessionModelJson;
  const cliBlocks: ContextBlock[] = [];

  for (const rawData of input.messageDataList) {
    let parsed: Record<string, unknown> | null = null;
    try {
      const v: unknown = JSON.parse(rawData);
      if (v && typeof v === "object") parsed = v as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!parsed) continue;
    if (!("tokens" in parsed) && !("agent" in parsed)) continue;

    const tokParsed = ocTokensSchema.safeParse(parsed.tokens);
    if (!tokParsed.success) {
      // First assistant message had unusable usage; do not substitute a later call
      break;
    }

    const read = tokParsed.data.cache?.read ?? 0;
    const write = tokParsed.data.cache?.write ?? 0;
    const total = tokParsed.data.input + read + write;
    if (total > 0) {
      usage = {
        input: total,
        read: tokParsed.data.cache?.read ?? null,
        write: tokParsed.data.cache?.write ?? null,
      };
    }

    if (parsed.model && typeof parsed.model === "object") {
      resolvedModel = JSON.stringify(parsed.model);
    }

    if (typeof parsed.agent === "string" && parsed.agent) {
      const profileText = `agent: ${parsed.agent}`;
      cliBlocks.push({
        id: "opencode-agent-profile",
        kind: "cli-environment",
        title: `OpenCode agent (${parsed.agent})`,
        subtitle: "OpenCode v2 session",
        chars: profileText.length,
        text: profileText,
      });
    }
    break;
  }

  if (!usage && cliBlocks.length === 0) return null;

  return {
    usage,
    bbInstructionsText: null,
    bbSkills: null,
    cliSkills: null,
    cliBlocks,
    tools: null,
    turnWrappers: [],
    resolvedModel,
  };
}
