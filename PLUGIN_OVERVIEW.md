# Plugin Overview — Thread Instructions (`0.2.0`)

Unified **Startup context** inspector in the BB thread Info tab across all CLI providers (`claude-code` / `claude-pool`, `codex`, `pi`, `antigravity-pool` / `acp-antigravity` / `agy`, `devin` / `devin-pool`, `opencode2`, `acp-zcode-cli`, `gemini-app`, `acp-cursor`, `muse`, and generic ACP/CLI agents).

- **Entry points**: `server.ts` (`context_get`, `instructions_get`), `host.ts` (`first_input` via bounded stream & read-only `node:sqlite`), `app.tsx` (`experimental_threadInfoSection`).
- **Four non-overlapping rows**: First model request (tokens & cache), Loaded by BB (parsed BB instruction blocks, BB skill catalog, BB bridge tools, BB env, resume changes), Loaded by CLI agent (CLI prompts, disk `AGENTS.md`/`CLAUDE.md`, CLI skills, CLI tools/MCPs, startup commands), and First turn beyond user text (`agent-only` injections, attachments, `@mentions`, transport wrappers).
