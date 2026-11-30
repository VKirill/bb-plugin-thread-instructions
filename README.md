# Thread Instructions (BB plugin)

Collapsible section on the thread Info tab that shows the exact system instructions BB injected into the thread: plugin tool instructions, plugin and dynamic plugin instructions, `<dataDir>/AGENTS.md` and the workspace `.bb/AGENTS.md`. Use it to debug what an agent actually received.

- **At session start** — the text sent with the latest `thread.start`.
- **After resume (text changed)** — shown only when a later turn carried a different text (a resumed session gets the turn's text).

On Pi threads with a BB start snapshot, expand **Pi startup context** to inspect the first system message recorded in BB's event log. Sections are ordered by size; each row shows its character count and share of the total and expands to the original text; tool declarations are listed separately with their full schemas. The total sums recorded text only (UTF-16 code units), not JSON overhead, tokens, user messages, or a provider's final wire payload. The BB instructions may already appear inside `addendum`. Missing or unsupported start records are not reconstructed. No extra recording or model call is necessary.

On **every provider**, Info → **Startup context** → **First model request** checks for first-input usage independently of BB instruction recording. For Claude Code, Pi and Codex it reads a bounded prefix of the native session transcript on the thread’s machine and returns usage counters, not the transcript. On Claude Code, **Claude Code startup context → Skill catalog** also shows the exact initial `skill_listing` text, character count and number of names in the `bb-global-skills:` namespace. It distinguishes the recorded listing from one verified against a system blob referenced by the first request. A missing listing is unknown, not an empty catalog. Input includes cached tokens once and excludes output. The first BB user message length is separate (text only, not attachments or the full prompt). Other providers or missing transcripts show unknown, with the first available turn report only if separately identified; a turn can contain several model calls. Historical, moved, forked or custom-storage sessions may have no reliable sample. No extra model request is sent.

All providers share one startup breakdown: sections sorted by character count, bars relative to the **displayed sections**, and tool declarations separately. Codex uses only the initial developer text blocks in its matching local rollout and additional tool declarations from the header. A separately tagged skills block is shown as the catalog; private conversation messages and later turns are excluded. If native sections are not recorded (including the BB-only fallback for OpenCode, Antigravity, Devin and Muse), the card labels its source and shows the available BB snapshot and/or text length of the initial message. Missing tools are unknown, not zero. Startup commands, when announced, are separate from tools and excluded from the text size. BB and native instructions are never summed across these sources.

Each BB snapshot shows provider, model, time and length, and has a Copy button. Interface in Russian or English by the browser language.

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
