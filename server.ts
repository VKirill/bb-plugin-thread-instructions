// Thread Instructions — backend. One RPC reads the instructions BB core recorded for a thread.
// The data comes from the VK core feature `thread-instructions`
// (bb.sdk.threads.experimental_vkThreadInstructions); without it the app says so.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const snapshotSchema = z.object({
  text: z.string(),
  capturedAt: z.number(),
  providerId: z.string(),
  model: z.string(),
});
export type InstructionsSnapshot = z.infer<typeof snapshotSchema>;

export const rpcContract = defineRpcContract({
  instructions_get: {
    input: z.object({ threadId: z.string().min(1).max(200) }),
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

export default async function plugin(bb: BbPluginApi) {
  const threads = bb.sdk.threads as { experimental_vkThreadInstructions?: VkThreadInstructionsReader };

  bb.rpc.register(rpcContract, {
    async instructions_get({ threadId }) {
      const read = threads.experimental_vkThreadInstructions;
      if (typeof read !== "function") return { available: false, start: null, latest: null };
      const record = await read.call(threads, threadId);
      return { available: true, start: record?.start ?? null, latest: record?.latest ?? null };
    },
  });
}
