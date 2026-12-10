import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import { hostContract } from "./src/modules/startup-context/models/types.ts";
import { readHostStartupSample } from "./src/modules/startup-context/repositories/host-session-repo.ts";

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    async first_input({ reader, session, startedAt }, ctx) {
      return readHostStartupSample(
        { reader, session, startedAt },
        {
          pluginDataDir: ctx.experimental_paths.dataDir,
          signal: ctx.signal,
        },
      );
    },
  },
});
