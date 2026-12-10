import { describeProvider, formatModelLabel } from "../models/providers.ts";
import type {
  CommandEntry,
  ContextBlock,
  EnvEntrySummary,
  HostStartupSample,
  InstructionsSnapshot,
  StartupContextReport,
  ToolDeclaration,
} from "../models/types.ts";
import {
  isLikelyBbDynamicToolName,
  type ParsedFirstTurn,
  type ParsedPiStart,
} from "./bb-events-parser.ts";
import { parseBbInstructionsBlocks } from "./bb-instructions-parser.ts";

export interface NormalizeStartupContextArgs {
  providerId: string;
  vkFeatureAvailable: boolean;
  startSnapshot: InstructionsSnapshot | null;
  latestSnapshot: InstructionsSnapshot | null;
  firstTurn: ParsedFirstTurn;
  envEntries: readonly EnvEntrySummary[];
  commands: readonly CommandEntry[] | null;
  piStart: ParsedPiStart | null;
  reportedTurnInput: number | null;
  hostSample: HostStartupSample | null;
}

export function normalizeStartupContext(
  args: NormalizeStartupContextArgs,
): StartupContextReport {
  const descriptor = describeProvider(args.providerId);

  const matchingStart =
    args.startSnapshot && args.startSnapshot.providerId === args.providerId
      ? args.startSnapshot
      : args.startSnapshot;

  const effectiveBbInstructionsText =
    matchingStart?.text ??
    args.hostSample?.bbInstructionsText ??
    args.piStart?.bbAddendumText ??
    null;

  const parsedBbBlocks = parseBbInstructionsBlocks(effectiveBbInstructionsText);

  // Build map of toolName -> pluginId from BB tool instruction headers
  const toolPluginByName = new Map<string, string>();
  const knownBbToolNames = new Set<string>();
  for (const b of parsedBbBlocks) {
    if (b.meta?.toolName) {
      knownBbToolNames.add(b.meta.toolName);
      if (b.meta.pluginId) toolPluginByName.set(b.meta.toolName, b.meta.pluginId);
    }
  }

  const bbSkills = args.hostSample?.bbSkills ?? args.piStart?.bbSkills ?? null;
  const bbBlocks: ContextBlock[] = [...parsedBbBlocks];
  if (bbSkills && (bbSkills.text.length > 0 || bbSkills.count > 0)) {
    bbBlocks.push({
      id: "bb-skills-catalog",
      kind: "bb-skills-catalog",
      title: "bb-skills",
      subtitle: "BB skills catalog",
      chars: bbSkills.text.length,
      text: bbSkills.text,
      meta: {
        skillCount: bbSkills.count,
        ...(bbSkills.verifiedInRequest !== null
          ? { verifiedInRequest: bbSkills.verifiedInRequest }
          : {}),
      },
    });
  }
  bbBlocks.sort((a, b) => b.chars - a.chars);

  const bbTotalChars =
    (effectiveBbInstructionsText?.length ?? 0) + (bbSkills?.text.length ?? 0);

  const rawTools: readonly ToolDeclaration[] | null =
    args.hostSample?.tools ?? args.piStart?.tools ?? null;

  let bbTools: ToolDeclaration[] | null = null;
  let cliTools: ToolDeclaration[] | null = null;
  if (rawTools !== null) {
    bbTools = [];
    cliTools = [];
    for (const tool of rawTools) {
      const reclassifiedAsBb =
        tool.source === "bb" || isLikelyBbDynamicToolName(tool.name, knownBbToolNames);
      const pluginId = tool.pluginId ?? toolPluginByName.get(tool.name) ?? null;
      if (reclassifiedAsBb) {
        bbTools.push({ ...tool, source: "bb", pluginId });
      } else {
        cliTools.push({ ...tool, source: "cli" });
      }
    }
  }

  const cliSkills = args.hostSample?.cliSkills ?? args.piStart?.cliSkills ?? null;
  const hostHasCliBlocks = (args.hostSample?.cliBlocks.length ?? 0) > 0;
  const cliBlocks: ContextBlock[] = [
    ...(hostHasCliBlocks ? [] : (args.piStart?.cliBlocks ?? [])),
    ...(args.hostSample?.cliBlocks ?? []),
  ];
  if (cliSkills && (cliSkills.text.length > 0 || cliSkills.count > 0)) {
    cliBlocks.push({
      id: "cli-skills-catalog",
      kind: "cli-skills-catalog",
      title: "cli-skills",
      subtitle: "CLI skills catalog",
      chars: cliSkills.text.length,
      text: cliSkills.text,
      meta: {
        skillCount: cliSkills.count,
        ...(cliSkills.verifiedInRequest !== null
          ? { verifiedInRequest: cliSkills.verifiedInRequest }
          : {}),
      },
    });
  }
  cliBlocks.sort((a, b) => b.chars - a.chars);
  const cliTotalRecordedChars = cliBlocks.reduce((sum, b) => sum + b.chars, 0);

  const resumedChangedBlocks = args.latestSnapshot
    ? parseBbInstructionsBlocks(args.latestSnapshot.text).sort((a, b) => b.chars - a.chars)
    : [];

  const wrappers = args.hostSample?.turnWrappers ?? [];
  const agentOnlyChars = args.firstTurn.agentOnlyBlocks.reduce((s, b) => s + b.chars, 0);
  const nonBbWrapperChars = wrappers
    .filter((w) => w.title !== "<system_instructions>")
    .reduce((s, w) => s + w.chars, 0);

  const rawModel =
    matchingStart?.model ?? args.hostSample?.resolvedModel ?? args.firstTurn.model ?? null;
  const modelForLabel =
    args.hostSample?.resolvedModel ?? matchingStart?.model ?? args.firstTurn.model ?? null;
  const baseModelLabel = formatModelLabel(modelForLabel);
  const modelLabel =
    baseModelLabel &&
    args.firstTurn.reasoningLevel &&
    !baseModelLabel.includes(`(${args.firstTurn.reasoningLevel})`) &&
    !baseModelLabel.endsWith(`-${args.firstTurn.reasoningLevel}`)
      ? `${baseModelLabel} (${args.firstTurn.reasoningLevel})`
      : baseModelLabel;

  return {
    providerId: args.providerId,
    providerLabel: descriptor.label,
    model: rawModel,
    modelLabel,
    capturedAt: matchingStart?.capturedAt ?? args.firstTurn.startedAt ?? null,
    vkFeatureAvailable: args.vkFeatureAvailable,
    meter: {
      usage: args.hostSample?.usage ?? null,
      reportedTurnInput: args.hostSample?.usage ? null : args.reportedTurnInput,
    },
    bb: {
      hasInstructionsSnapshot: matchingStart !== null,
      rawInstructionsText: effectiveBbInstructionsText,
      blocks: bbBlocks,
      totalChars: bbTotalChars,
      skillCount: bbSkills ? bbSkills.count : null,
      tools: bbTools,
      envEntries: [...args.envEntries],
      resumedChangedSnapshot: args.latestSnapshot,
      resumedChangedBlocks,
    },
    cli: {
      transcriptObserved: Boolean(args.hostSample || args.piStart),
      blocks: cliBlocks,
      totalRecordedChars: cliTotalRecordedChars,
      skillCount: cliSkills ? cliSkills.count : null,
      tools: cliTools,
      commands: args.commands ? [...args.commands] : null,
      deliveryMode: descriptor.deliveryMode,
    },
    firstTurn: {
      hasTurnRecord: args.firstTurn.isThreadStart,
      initiator: args.firstTurn.initiator,
      originPluginId: args.firstTurn.originPluginId,
      userTextChars: args.firstTurn.userTextChars,
      agentOnlyBlocks: args.firstTurn.agentOnlyBlocks,
      wrappers,
      attachments: args.firstTurn.attachments,
      extraCharsTotal: agentOnlyChars + nonBbWrapperChars,
    },
  };
}
