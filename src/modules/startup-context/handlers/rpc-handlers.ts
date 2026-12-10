import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { describeProvider } from "../models/providers.ts";
import {
  hostContract,
  instructionsSnapshotSchema,
  safeSessionIdSchema,
  startupContextReportSchema,
  threadIdInputSchema,
  type InstructionsSnapshot,
} from "../models/types.ts";
import {
  parseFirstTurnRequest,
  parsePiMessageStart,
  parseProviderEnvResolved,
  parseStartupCommands,
  parseTurnOneReportedInput,
  type RawBbEventRow,
} from "../services/bb-events-parser.ts";
import { parseBbInstructionsBlocks } from "../services/bb-instructions-parser.ts";
import { normalizeStartupContext } from "../services/normalizer.ts";

export const INSTRUCTIONS_CHANGED = "instructions-changed";

export const rpcContract = defineRpcContract({
  context_get: {
    input: threadIdInputSchema,
    output: startupContextReportSchema,
  },
  instructions_get: {
    input: threadIdInputSchema,
    output: z.object({
      available: z.boolean(),
      start: instructionsSnapshotSchema.nullable(),
      latest: instructionsSnapshotSchema.nullable(),
    }),
  },
});

type VkThreadInstructionsReader = (
  threadId: string,
) => Promise<{
  start: InstructionsSnapshot | null;
  latest: InstructionsSnapshot | null;
} | null>;

const identityDataSchema = z.object({
  providerThreadId: safeSessionIdSchema,
});

export function createStartupContextRpcHandlers(bb: BbPluginApi) {
  const threadsWithVk = bb.sdk.threads as {
    experimental_vkThreadInstructions?: VkThreadInstructionsReader;
  };

  async function readVkSnapshots(threadId: string): Promise<{
    available: boolean;
    start: InstructionsSnapshot | null;
    latest: InstructionsSnapshot | null;
  }> {
    const read = threadsWithVk.experimental_vkThreadInstructions;
    if (typeof read !== "function") {
      return { available: false, start: null, latest: null };
    }
    const record = await read.call(threadsWithVk, threadId);
    return {
      available: true,
      start: record?.start ?? null,
      latest: record?.latest ?? null,
    };
  }

  return {
    async instructions_get({ threadId }: { threadId: string }) {
      return readVkSnapshots(threadId);
    },

    async context_get({ threadId }: { threadId: string }) {
      const [thread, vk] = await Promise.all([
        bb.sdk.threads.get({ threadId }),
        readVkSnapshots(threadId),
      ]);
      const providerId = thread.providerId;
      const descriptor = describeProvider(providerId);

      const startupEvents = (await bb.sdk.threads.events.list({
        threadId,
        order: "asc",
        limit: "48",
        types: [
          "client/turn/requested",
          "thread/identity",
          "provider.env-resolved",
          "thread/extensionState/updated",
          "provider/unhandled",
          "turn/started",
          "thread/tokenUsage/updated",
          "item/started",
          "turn/completed",
        ],
      })) as unknown as RawBbEventRow[];

      const firstTurnRow = startupEvents.find(
        (e) => e.type === "client/turn/requested",
      );
      const firstTurn = parseFirstTurnRequest(firstTurnRow);
      const envEntries = firstTurn.isThreadStart
        ? parseProviderEnvResolved(startupEvents)
        : [];
      const commands = firstTurn.isThreadStart
        ? parseStartupCommands(startupEvents)
        : null;

      // Known BB tool names from BB instructions help classify Pi tools accurately
      const knownBbTools = new Set<string>();
      for (const b of parseBbInstructionsBlocks(vk.start?.text)) {
        if (b.meta?.toolName) knownBbTools.add(b.meta.toolName);
      }

      const piStart =
        providerId === "pi"
          ? parsePiMessageStart(
              startupEvents.filter(
                (e) =>
                  e.type === "provider/unhandled" ||
                  e.type === "item/started" ||
                  e.type === "turn/completed",
              ),
              knownBbTools,
            )
          : null;

      const reportedTurnInput = firstTurn.isThreadStart
        ? parseTurnOneReportedInput(startupEvents)
        : null;

      let hostSample = null;
      if (descriptor.reader !== null && thread.environmentId && firstTurn.isThreadStart) {
        const identityRow = startupEvents.find((e) => e.type === "thread/identity");
        const parsedIdentity = identityDataSchema.safeParse(identityRow?.data);
        if (parsedIdentity.success) {
          const startedAt =
            firstTurn.startedAt ?? vk.start?.capturedAt ?? Date.now();
          const env = await bb.sdk.environments
            .get({ environmentId: thread.environmentId })
            .catch(() => null);
          if (env) {
            hostSample = await bb.hosts
              .experimental_client({ contract: hostContract })
              .call(
                "first_input",
                {
                  reader: descriptor.reader,
                  providerId,
                  session: parsedIdentity.data.providerThreadId,
                  startedAt,
                },
                { hostId: env.hostId },
              )
              .catch(() => null);
          }
        }
      }

      return normalizeStartupContext({
        providerId,
        vkFeatureAvailable: vk.available,
        startSnapshot: vk.start,
        latestSnapshot: vk.latest,
        firstTurn,
        envEntries,
        commands,
        piStart,
        reportedTurnInput,
        hostSample,
      });
    },
  };
}
