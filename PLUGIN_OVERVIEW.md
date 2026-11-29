See what BB actually told the agent of a thread.

## What you get

- A collapsible **System instructions** section on every thread's Info tab.
- The exact text BB core sent when the agent session started, and the newer text if a resumed session received a changed one.
- Provider, model, time and length for each BB text, with a Copy button.
- On Pi threads: the recorded initial system sections with lengths and separate tool definitions, loaded when expanded. This is not a network payload capture.

## How it works

BB core assembles a thread's instructions from plugin instructions, `<dataDir>/AGENTS.md` and the workspace `.bb/AGENTS.md`. A core with the VK `thread-instructions` feature records the text it sends; the plugin reads it with `bb.sdk.threads.experimental_vkThreadInstructions`. On a core without the feature the section says the text is unavailable. Nothing leaves the BB server.
