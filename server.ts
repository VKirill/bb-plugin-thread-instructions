// Thread Instructions — backend. One RPC reads the instructions BB core recorded for a thread.
// The data comes from the VK core feature `thread-instructions`
// (bb.sdk.threads.experimental_vkThreadInstructions); without it the app says so.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { firstPiStart, piStartSchema } from "./lib/pi-start";

import { catalogSchema } from './lib/claude-catalog';
import { nativeProvider, hostContract, meter } from './lib/start-meter';

import {firstCommands,commandList} from './lib/start-commands';
import {recordedSchema} from './lib/recorded';

const startup = z.object({ provider: z.string(), commands:commandList.nullable(), recorded:recordedSchema.nullable(), usage: meter.nullable(), catalog: catalogSchema.nullable(), userChars: z.number().nullable(), reportedInput: z.number().nullable() });
export type Startup = z.infer<typeof startup>;
const threadInput = z.object({ threadId: z.string().min(1).max(200) });

const snapshotSchema = z.object({
  text: z.string(),
  capturedAt: z.number(),
  providerId: z.string(),
  model: z.string(),
});
export type InstructionsSnapshot = z.infer<typeof snapshotSchema>;

export const rpcContract = defineRpcContract({
  startup_get: { input: threadInput, output: startup },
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
    async startup_get({threadId}) {
      const thread = await bb.sdk.threads.get({threadId});
      const provider = thread.providerId;
      const first = await bb.sdk.threads.events.list({threadId,order:'asc',limit:'1',types:['client/turn/requested']});
      const req = z.object({target:z.object({kind:z.literal('thread-start')}),input:z.array(z.unknown())}).safeParse(first[0]?.data);
      const texts = req.success ? req.data.input.flatMap(b=>{const v=z.object({type:z.literal('text'),text:z.string()}).safeParse(b);return v.success?[v.data.text]:[];}) : [];
      const commands=req.success?firstCommands(await bb.sdk.threads.events.list({threadId,order:'asc',limit:'16',types:['thread/extensionState/updated','item/started','turn/completed']})):null;
      const result: Startup = {provider,commands,recorded:null,usage:null,catalog:null,userChars:texts.length?texts.reduce((n,s)=>n+s.length,0):null,reportedInput:null};
      const native = nativeProvider.safeParse(provider);
      if(native.success && thread.environmentId && req.success) {
        const [identity] = await bb.sdk.threads.events.list({threadId,order:'asc',limit:'1',types:['thread/identity']});
        const session = z.object({providerThreadId:hostContract.first_input.input.shape.session}).safeParse(identity?.data);
        if(session.success && first[0]) {
          const env = await bb.sdk.environments.get({environmentId:thread.environmentId});
          const sample = await bb.hosts.experimental_client({contract:hostContract}).call('first_input',{provider:native.data,session:session.data.providerThreadId,startedAt:first[0].createdAt},{hostId:env.hostId}).catch(()=>null);
          if(sample){result.usage=sample.usage;result.catalog=sample.catalog;result.recorded=sample.recorded;}
        }
      }
      if(!result.usage && req.success) {
        const [start, next] = await bb.sdk.threads.events.list({threadId,order:'asc',limit:'2',types:['turn/started','thread/tokenUsage/updated','turn/completed']});
        if(start?.type==='turn/started' && next?.type==='thread/tokenUsage/updated' && start.scope.kind==='turn' && next.scope.kind==='turn' && next.scope.turnId===start.scope.turnId){
          const v=z.object({tokenUsage:z.object({last:z.object({inputTokens:z.number().int().nonnegative()})})}).safeParse(next.data);
          if(v.success)result.reportedInput=v.data.tokenUsage.last.inputTokens;
        }
      }
      return result;
    },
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
