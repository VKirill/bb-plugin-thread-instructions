# Thread Instructions (BB plugin)

Collapsible section on the thread Info tab that shows the exact system instructions BB injected into the thread: plugin tool instructions, plugin and dynamic plugin instructions, `<dataDir>/AGENTS.md` and the workspace `.bb/AGENTS.md`. Use it to debug what an agent actually received.

- **At session start** — the text sent with the latest `thread.start`.
- **After resume (text changed)** — shown only when a later turn carried a different text (a resumed session gets the turn's text).

Each block shows provider, model, time and length, and has a Copy button. Interface in Russian or English by the browser language.

## Requirements

BB core with the VK feature `thread-instructions` (branch `vk/experimental` of [VKirill/bb](https://github.com/VKirill/bb/tree/vk/experimental), see `VK_PATCHES.md` → *Thread instructions*). It records the text in the reserved thread metadata row `__vk.thread-instructions` and exposes `bb.sdk.threads.experimental_vkThreadInstructions(threadId)`. The plugin feature-tests it (`vk-requires.json`: optional). Without it the section says the text is unavailable. Threads started before the feature have no record. The owner can turn recording off in Settings → «Функции VK».

## Run

```sh
npm install
bb plugin build
bb plugin install .
```

Files: `server.ts` (RPC `instructions_get`), `app.tsx` (Info section).

Tags: `bb`, `bb-plugin`.
