import {
  definePluginApp,
  experimental_THREAD_INFO_SECTION_GROUPS as SECTION_GROUPS,
} from "@get-bb/plugin-sdk/app";
import { StartupContextSection } from "./src/modules/startup-context/ui/StartupContextSection.tsx";

export default definePluginApp((app) => {
  app.slots.experimental_threadInfoSection({
    id: "thread-instructions",
    group: SECTION_GROUPS.storage,
    order: 50,
    component: (props) => <StartupContextSection key={props.threadId} {...props} />,
  });
});
