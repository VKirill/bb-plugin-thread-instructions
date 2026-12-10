import type { BbPluginApi } from "@get-bb/plugin-sdk";
import {
  createStartupContextRpcHandlers,
  INSTRUCTIONS_CHANGED,
  rpcContract,
} from "./src/modules/startup-context/handlers/rpc-handlers.ts";

export { INSTRUCTIONS_CHANGED, rpcContract };
export type {
  InstructionsSnapshot,
  StartupContextReport,
} from "./src/modules/startup-context/models/types.ts";

export default async function plugin(bb: BbPluginApi) {
  const signal = ({ thread }: { thread: { id: string } }) =>
    bb.realtime.publish(INSTRUCTIONS_CHANGED, { threadId: thread.id });
  bb.events.on("thread.active", signal);
  bb.events.on("thread.idle", signal);

  bb.rpc.register(rpcContract, createStartupContextRpcHandlers(bb));
}
