# Thread Instructions — Unified Startup Context (`bb-plugin-thread-instructions`)

Collapsible **Startup context** section on the BB thread Info tab that inspects and normalizes everything entering an agent session at thread start across every CLI and provider registered in BB.

## Four Unified Layers (Zero Duplication)

Every thread renders one single card with four consistent rows regardless of provider:

1. **First model request** — exact input token usage of model call #1 (including cache read/write once and excluding output tokens), read from the session machine's local CLI store without sending any extra model calls:
   - **Claude Code & Claude Pool** (`.claude/projects`, `.claude-pool/accounts/*/projects`): `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`.
   - **Codex** (`.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`): first `token_count` (`last_token_usage === total_token_usage`).
   - **Pi** (`provider-pi/bridge-data/sessions/*.jsonl`): `input + cacheRead + cacheWrite`.
   - **Antigravity Pool, Antigravity ACP & `agy`** (`.agy-pool/accounts/*/home/.gemini/antigravity-cli/brain/<id>` and `.gemini/antigravity-cli/brain/<id>`): first `MODEL` step `input_tokens + cache_read_tokens`.
   - **Devin & Devin Pool** (`.devin-pool/sessions/cli/sessions.db`, `.local/share/devin/cli/sessions.db`): `num_tokens_preceding` on the first assistant node.
   - **OpenCode v2** (`.local/share/opencode/opencode.db`): `tokens.input + tokens.cache.read + tokens.cache.write` on the first assistant message.
   - **ZCode ACP** (`.zcode-bridge/native-acp/<id>/db.sqlite`): normalized `input_tokens` (with cache breakdown) from the first `model_usage` row.
   - Providers without a local token counter fall back honestly to BB's turn-1 `inputTokens` report (clearly marked as a turn report) or unavailable (never displayed as zero).

2. **Loaded by BB** — everything BB itself pushed into the provider at thread start, itemized and sorted by character size without double-counting:
   - **BB system instruction blocks**: core workspace folders, core `update_environment_directory` instruction, static plugin instructions (`bb-guide`, `custom-instructions`, `env-catalog`, …), dynamic plugin instructions (`hindsight-memory`, `image-studio`, `workflows`, …), plugin tool instructions, global `<dataDir>/AGENTS.md`, and project `.bb/AGENTS.md`.
   - **BB skill catalog**: staged BB skills extracted from ACP `<system_instructions>` (`Available bb skills:`), Claude `bb-global-skills:*`, Codex `<skills_instructions>`, Pi `skills`, or Gemini App `skillsMap`.
   - **BB bridge tools (`bb-bridge`)**: dynamic tools injected by BB (`dynamic_tools` in Codex, `mcp__bb-bridge__*` in Claude, `bb-bridge` tools in Devin, dynamic tools in Pi).
   - **BB session environment (`env`)**: environment variables from `provider.env-resolved` (`BB_*`, `BB machine-git`, `plugin:*`) with sensitive values masked.
   - **After resume (changed)**: shown when a resumed session received an updated BB instruction snapshot.

3. **Loaded by CLI / agent** — everything the CLI agent picked up on its own outside BB:
   - Built-in CLI system prompts (Pi `preamble`/`rules`/`docs`, Codex developer blocks, Claude `prompt_snapshot`, Devin system prefix).
   - Disk rules read directly by the CLI (`~/AGENTS.md`, `~/.claude/CLAUDE.md`, repo `AGENTS.md` / `CLAUDE.md` in Claude `instructions`, Codex pre-turn `AGENTS.md`, Pi `project_context`, Devin `<rules>`).
   - CLI's own local skills, MCP server registries, memory hooks (`<hindsight_*>`), subagent profiles, runtime metadata (`<ADDITIONAL_METADATA>`, `<USER_SETTINGS_CHANGE>`), CLI-owned tools, and startup slash commands (`bb/provider-commands`).

4. **First turn: beyond user text** — separates the user's own typed character count from hidden `visibility: "agent-only"` injections (`skills-suggest`, `ARC`, inter-thread headers), `@-mentions`, file/image attachments, and turn-1 transport wrappers (`<system_instructions>`, `Bb Gemini Commander` preamble).

## Privacy & Safety Boundaries

- `host.ts` reads only bounded prefixes (max 8 MiB) and read-only SQLite connections (`node:sqlite` `{ readOnly: true }`, zero native C++ addons).
- User conversation messages and raw host home directory paths are never returned by `host.ts`.
- BB core `experimental_vkThreadInstructions` (`vk-requires.json`: optional) provides the canonical server-side BB snapshot; when absent or disabled, the plugin degrades cleanly using BB startup events and host session records.

## Build & Verify

```sh
npm ci
npm run typecheck
npm test
bb plugin build
```
