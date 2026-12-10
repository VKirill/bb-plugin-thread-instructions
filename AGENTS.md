# AGENTS.md — `bb-plugin-thread-instructions`

Unified startup context inspector on the BB thread Info tab (`id: thread-instructions`).

## Structure
- `server.ts`, `host.ts`, `app.tsx` — Thin BB plugin entry points.
- `src/modules/startup-context/models/` — Zod contracts (`types.ts`) and provider metadata/model decoders (`providers.ts`).
- `src/modules/startup-context/services/` — Pure BB instruction splitter, BB event parser, per-CLI host parsers (`host-parsers/`), and deduplicating normalizer (`normalizer.ts`).
- `src/modules/startup-context/repositories/host-session-repo.ts` — Read-only cross-OS session discovery (including `.agy-pool`, `.claude-pool`, `.devin-pool`, `.zcode-bridge`, `.local/share/opencode`, `.gemini-app-bridge`).
- `src/modules/startup-context/handlers/rpc-handlers.ts` — RPC implementation (`context_get`, `instructions_get`).
- `src/modules/startup-context/ui/` — Bilingual UI (`ru`/`en`) with Pokecut `ti-` styling.

## Commands
- `npm run typecheck` — TypeScript strict check.
- `npm test` — Cross-platform unit and integration suite.
- `bb plugin build` — Build server, host, and app bundles.
