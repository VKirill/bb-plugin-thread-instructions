import { z } from "zod";

const nonNegInt = z.number().int().nonnegative();

export const safeSessionIdSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,199}$/)
  .refine((value) => !value.includes(".."), "invalid_session_id");

export const hostReaderKindSchema = z.enum([
  "pi",
  "claude",
  "codex",
  "antigravity",
  "devin",
  "opencode",
  "zcode",
  "gemini-app",
]);
export type HostReaderKind = z.infer<typeof hostReaderKindSchema>;

export const tokenMeterSchema = z.object({
  input: nonNegInt,
  read: nonNegInt.nullable(),
  write: nonNegInt.nullable(),
});
export type TokenMeter = z.infer<typeof tokenMeterSchema>;

export const contextBlockKindSchema = z.enum([
  "bb-core-tool",
  "bb-workspace-folders",
  "bb-plugin",
  "bb-plugin-dynamic",
  "bb-plugin-tool",
  "bb-user-agents",
  "bb-workspace-agents",
  "bb-skills-catalog",
  "bb-raw",
  "cli-system-prompt",
  "cli-rules-file",
  "cli-skills-catalog",
  "cli-mcp-servers",
  "cli-subagents",
  "cli-environment",
  "cli-memory-hook",
  "cli-section",
  "turn-agent-only",
  "turn-wrapper",
]);
export type ContextBlockKind = z.infer<typeof contextBlockKindSchema>;

export const contextBlockMetaSchema = z.object({
  pluginId: z.string().optional(),
  toolName: z.string().optional(),
  skillCount: nonNegInt.optional(),
  verifiedInRequest: z.boolean().optional(),
  sectionKey: z.string().optional(),
});
export type ContextBlockMeta = z.infer<typeof contextBlockMetaSchema>;

export const contextBlockSchema = z.object({
  id: z.string(),
  kind: contextBlockKindSchema,
  title: z.string(),
  subtitle: z.string().nullable(),
  chars: nonNegInt,
  text: z.string(),
  meta: contextBlockMetaSchema.optional(),
});
export type ContextBlock = z.infer<typeof contextBlockSchema>;

export const toolDeclarationSchema = z.object({
  name: z.string(),
  source: z.enum(["bb", "cli"]),
  pluginId: z.string().nullable(),
  definition: z.string(),
});
export type ToolDeclaration = z.infer<typeof toolDeclarationSchema>;

export const commandEntrySchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
});
export type CommandEntry = z.infer<typeof commandEntrySchema>;

export const envEntrySummarySchema = z.object({
  name: z.string(),
  sourceKind: z.enum(["bb-shell", "bb-git", "bb-plugin", "other"]),
  sourceLabel: z.string(),
  preview: z.string(),
});
export type EnvEntrySummary = z.infer<typeof envEntrySummarySchema>;

export const turnAttachmentSummarySchema = z.object({
  kind: z.enum(["image", "file", "mention"]),
  label: z.string(),
  detail: z.string().nullable(),
});
export type TurnAttachmentSummary = z.infer<typeof turnAttachmentSummarySchema>;

export const instructionsSnapshotSchema = z.object({
  text: z.string(),
  capturedAt: z.number(),
  providerId: z.string(),
  model: z.string(),
});
export type InstructionsSnapshot = z.infer<typeof instructionsSnapshotSchema>;

export const skillCatalogExtractSchema = z.object({
  text: z.string(),
  count: nonNegInt,
  verifiedInRequest: z.boolean().nullable(),
});
export type SkillCatalogExtract = z.infer<typeof skillCatalogExtractSchema>;

export const hostStartupSampleSchema = z.object({
  usage: tokenMeterSchema.nullable(),
  bbInstructionsText: z.string().nullable(),
  bbSkills: skillCatalogExtractSchema.nullable(),
  cliSkills: skillCatalogExtractSchema.nullable(),
  cliBlocks: z.array(contextBlockSchema),
  tools: z.array(toolDeclarationSchema).nullable(),
  turnWrappers: z.array(contextBlockSchema),
  resolvedModel: z.string().nullable(),
});
export type HostStartupSample = z.infer<typeof hostStartupSampleSchema>;

export const hostContract = {
  first_input: {
    input: z.object({
      reader: hostReaderKindSchema,
      providerId: z.string().min(1).max(120),
      session: safeSessionIdSchema,
      startedAt: nonNegInt,
    }),
    output: hostStartupSampleSchema.nullable(),
  },
};

export const deliveryModeSchema = z.enum([
  "system-channel",
  "acp-message-prefix",
  "session-api",
  "chat-wrapper",
]);
export type DeliveryMode = z.infer<typeof deliveryModeSchema>;

export const startupContextReportSchema = z.object({
  providerId: z.string(),
  providerLabel: z.string(),
  model: z.string().nullable(),
  modelLabel: z.string().nullable(),
  capturedAt: z.number().nullable(),
  vkFeatureAvailable: z.boolean(),
  meter: z.object({
    usage: tokenMeterSchema.nullable(),
    reportedTurnInput: nonNegInt.nullable(),
  }),
  bb: z.object({
    hasInstructionsSnapshot: z.boolean(),
    rawInstructionsText: z.string().nullable(),
    blocks: z.array(contextBlockSchema),
    totalChars: nonNegInt,
    skillCount: nonNegInt.nullable(),
    tools: z.array(toolDeclarationSchema).nullable(),
    envEntries: z.array(envEntrySummarySchema),
    resumedChangedSnapshot: instructionsSnapshotSchema.nullable(),
    resumedChangedBlocks: z.array(contextBlockSchema),
  }),
  cli: z.object({
    transcriptObserved: z.boolean(),
    blocks: z.array(contextBlockSchema),
    totalRecordedChars: nonNegInt,
    skillCount: nonNegInt.nullable(),
    tools: z.array(toolDeclarationSchema).nullable(),
    commands: z.array(commandEntrySchema).nullable(),
    deliveryMode: deliveryModeSchema,
  }),
  firstTurn: z.object({
    hasTurnRecord: z.boolean(),
    initiator: z.string().nullable(),
    originPluginId: z.string().nullable(),
    userTextChars: nonNegInt.nullable(),
    agentOnlyBlocks: z.array(contextBlockSchema),
    wrappers: z.array(contextBlockSchema),
    attachments: z.array(turnAttachmentSummarySchema),
    extraCharsTotal: nonNegInt,
  }),
});
export type StartupContextReport = z.infer<typeof startupContextReportSchema>;

export const threadIdInputSchema = z.object({
  threadId: z.string().min(1).max(200),
});
