// Thread Instructions — backend. One RPC reads the instructions BB core recorded for a thread.
// The data comes from the VK core feature `thread-instructions`
// (bb.sdk.threads.experimental_vkThreadInstructions); without it the app says so.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { firstPiStart, piStartSchema } from "./lib/pi-start";

const threadInput = z.object({ threadId: z.string().min(1).max(200) });

const snapshotSchema = z.object({
  text: z.string(),
  capturedAt: z.number(),
  providerId: z.string(),
  model: z.string(),
});
export type InstructionsSnapshot = z.infer<typeof snapshotSchema>;

export const rpcContract = defineRpcContract({
  pi_start_get: { input: threadInput, output: piStartSchema.nullable() },
  instructions_get: {
    input: threadInput,
    output: z.object({
      /** False when this BB core has no `thread-instructions` feature. */
      available: z.boolean(),
      start: snapshotSchema.nullable(),
      latest: snapshotSchema.nullable(),
    }),
  },
});

// Not in the published SDK types: declared here, feature-tested at runtime.
type VkThreadInstructionsReader = (
  threadId: string,
) => Promise<{ start: InstructionsSnapshot | null; latest: InstructionsSnapshot | null } | null>;

/** Realtime channel app.tsx listens on; the payload is `{ threadId }`. */
export const INSTRUCTIONS_CHANGED = "instructions-changed";

export default async function plugin(bb: BbPluginApi) {
  const threads = bb.sdk.threads as { experimental_vkThreadInstructions?: VkThreadInstructionsReader };

  // A turn starts right after core records the instructions; an open Info tab reloads then.
  const signal = ({ thread }: { thread: { id: string } }) =>
    bb.realtime.publish(INSTRUCTIONS_CHANGED, { threadId: thread.id });
  bb.events.on("thread.active", signal);
  bb.events.on("thread.idle", signal);

  bb.rpc.register(rpcContract, {
    async pi_start_get({ threadId }) {
      const record = await threads.experimental_vkThreadInstructions?.(threadId);
      if (record?.start?.providerId !== "pi") return null;
      return firstPiStart(await bb.sdk.threads.events.list({ threadId, order: "asc", limit: "8",
        types: ["provider/unhandled", "item/started", "turn/completed"] }));
    },
    async instructions_get({ threadId }) {
      const read = threads.experimental_vkThreadInstructions;
      if (typeof read !== "function") return { available: false, start: null, latest: null };
      const record = await read.call(threads, threadId);
      return { available: true, start: record?.start ?? null, latest: record?.latest ?? null };
    },
  });
}
