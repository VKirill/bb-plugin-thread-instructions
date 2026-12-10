import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { readHostStartupSample } from "../src/modules/startup-context/repositories/host-session-repo.ts";

test("host-session-repo reads pooled Antigravity, pooled Claude, Devin SQLite, OpenCode SQLite, and ZCode SQLite across OS paths", async (t) => {
  const tempHome = await mkdtemp(join(tmpdir(), "bb-ti-host-"));
  t.after(async () => {
    await rm(tempHome, { recursive: true, force: true });
  });

  const pluginDataDir = join(tempHome, "plugin-data");
  await mkdir(pluginDataDir, { recursive: true });

  // 1. Pooled Antigravity (.agy-pool/accounts/account-2/...)
  const agySession = "987e4e2c-55d8-4a7c-8239-ccbaf4016df1";
  const agyLogs = join(
    tempHome,
    ".agy-pool",
    "accounts",
    "account-2",
    "home",
    ".gemini",
    "antigravity-cli",
    "brain",
    agySession,
    ".system_generated",
    "logs",
  );
  await mkdir(agyLogs, { recursive: true });
  await writeFile(
    join(agyLogs, "transcript_full.jsonl"),
    [
      JSON.stringify({
        step_index: 0,
        type: "USER_INPUT",
        content:
          '<USER_REQUEST><system_instructions>The following instructions come from the BB plugin "bb-guide":\n\nGuide</system_instructions>user prompt</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 1,
        source: "MODEL",
        type: "PLANNER_RESPONSE",
        model: "gemini-4-neon",
        input_tokens: 33487,
        cache_read_tokens: 0,
      }),
    ].join("\n"),
    "utf8",
  );

  const agySample = await readHostStartupSample(
    { reader: "antigravity", session: agySession, startedAt: Date.now() },
    { homeDir: tempHome, pluginDataDir, env: {} },
  );
  assert.equal(agySample?.usage?.input, 33487);
  assert.ok(agySample?.bbInstructionsText?.includes("bb-guide"));

  // 2. Pooled Claude (.claude-pool/accounts/account-2/projects/...)
  const claudeSession = "claude-sess-42";
  const claudeProj = join(
    tempHome,
    ".claude-pool",
    "accounts",
    "account-2",
    "projects",
    "my-repo",
  );
  await mkdir(claudeProj, { recursive: true });
  await writeFile(
    join(claudeProj, `${claudeSession}.jsonl`),
    JSON.stringify({
      sessionId: claudeSession,
      type: "assistant",
      message: {
        role: "assistant",
        usage: { input_tokens: 500, cache_read_input_tokens: 1500 },
      },
    }),
    "utf8",
  );

  const claudeSample = await readHostStartupSample(
    { reader: "claude", session: claudeSession, startedAt: Date.now() },
    { homeDir: tempHome, pluginDataDir, env: {} },
  );
  assert.equal(claudeSample?.usage?.input, 2000);

  // 3. Devin pool SQLite (.devin-pool/sessions/cli/sessions.db)
  const devinDbDir = join(tempHome, ".devin-pool", "sessions", "cli");
  await mkdir(devinDbDir, { recursive: true });
  const devinDb = new DatabaseSync(join(devinDbDir, "sessions.db"));
  devinDb.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, model TEXT NOT NULL);
    CREATE TABLE message_nodes (node_id INTEGER, parent_node_id INTEGER, session_id TEXT, chat_message TEXT, metadata TEXT);
    CREATE TABLE session_window_tools (session_id TEXT PRIMARY KEY, window_tools_json TEXT);
  `);
  devinDb.prepare("INSERT INTO sessions (id, model) VALUES (?, ?)").run("desert-ringer", "swe-2");
  devinDb
    .prepare(
      "INSERT INTO message_nodes (node_id, parent_node_id, session_id, chat_message, metadata) VALUES (?, ?, ?, ?, ?)",
    )
    .run(
      1,
      null,
      "desert-ringer",
      JSON.stringify({ role: "system", content: "You are Devin, an agent." }),
      null,
    );
  devinDb
    .prepare(
      "INSERT INTO message_nodes (node_id, parent_node_id, session_id, chat_message, metadata) VALUES (?, ?, ?, ?, ?)",
    )
    .run(
      2,
      1,
      "desert-ringer",
      JSON.stringify({ role: "assistant", content: "Done" }),
      JSON.stringify({ num_tokens_preceding: 22737 }),
    );
  devinDb.close();

  const devinSample = await readHostStartupSample(
    { reader: "devin", session: "desert-ringer", startedAt: Date.now() },
    { homeDir: tempHome, pluginDataDir, env: {} },
  );
  assert.equal(devinSample?.usage?.input, 22737);
  assert.equal(devinSample?.cliBlocks.length, 1);

  // 4. OpenCode v2 SQLite (.local/share/opencode/opencode.db)
  const ocDir = join(tempHome, ".local", "share", "opencode");
  await mkdir(ocDir, { recursive: true });
  const ocDb = new DatabaseSync(join(ocDir, "opencode.db"));
  ocDb.exec(`
    CREATE TABLE session_v2 (id TEXT PRIMARY KEY, model TEXT, parent_id TEXT, fork_session_id TEXT);
    CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, seq INTEGER, data TEXT);
  `);
  ocDb
    .prepare("INSERT INTO session_v2 (id, model, parent_id, fork_session_id) VALUES (?, ?, NULL, NULL)")
    .run("ses_abc123", '{"id":"gpt-6","providerID":"openai"}');
  ocDb
    .prepare("INSERT INTO session_message (id, session_id, time_created, seq, data) VALUES (?, ?, ?, ?, ?)")
    .run(
      "m1",
      "ses_abc123",
      1,
      1,
      JSON.stringify({ agent: "build", tokens: { input: 3000, cache: { read: 7000, write: 0 } } }),
    );
  ocDb.close();

  const ocSample = await readHostStartupSample(
    { reader: "opencode", session: "ses_abc123", startedAt: Date.now() },
    { homeDir: tempHome, pluginDataDir, env: {} },
  );
  assert.equal(ocSample?.usage?.input, 10000);

  // 5. ZCode ACP SQLite (.zcode-bridge/native-acp/<id>/db.sqlite)
  const zcSession = "bb-native-test-1";
  const zcDir = join(tempHome, ".zcode-bridge", "native-acp", zcSession);
  await mkdir(zcDir, { recursive: true });
  const zcDb = new DatabaseSync(join(zcDir, "db.sqlite"));
  zcDb.exec(`
    CREATE TABLE model_usage (session_id TEXT, started_at INTEGER, input_tokens INTEGER, cache_read_input_tokens INTEGER, cache_creation_input_tokens INTEGER, model_id TEXT, agent TEXT, mode TEXT);
    CREATE TABLE input_history (session_id TEXT, time_created INTEGER, text TEXT);
  `);
  zcDb
    .prepare(
      "INSERT INTO model_usage (session_id, started_at, input_tokens, cache_read_input_tokens, cache_creation_input_tokens, model_id, agent, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(zcSession, 10, 21790, 2432, 0, "GLM-5.4", "zcode-agent", "yolo");
  zcDb
    .prepare("INSERT INTO input_history (session_id, time_created, text) VALUES (?, ?, ?)")
    .run(
      zcSession,
      9,
      '<system_instructions>The following instructions come from the BB plugin "env-catalog":\n\nVault</system_instructions>secret user prompt',
    );
  zcDb.close();

  const zcSample = await readHostStartupSample(
    { reader: "zcode", session: zcSession, startedAt: Date.now() },
    { homeDir: tempHome, pluginDataDir, env: {} },
  );
  assert.equal(zcSample?.usage?.input, 21790);
  assert.ok(zcSample?.bbInstructionsText?.includes("env-catalog"));

  // 6. Codex archived_sessions fallback
  const archivedCodexSession = "01a25dae-21a9-7a80-a749-3ba468ae06a4";
  const archivedCodexDir = join(tempHome, ".codex", "archived_sessions");
  await mkdir(archivedCodexDir, { recursive: true });
  await writeFile(
    join(archivedCodexDir, `rollout-2026-12-10T03-00-22-${archivedCodexSession}.jsonl`),
    [
      JSON.stringify({ type: "session_meta", payload: { id: archivedCodexSession, dynamic_tools: [] } }),
      JSON.stringify({
        type: "response_item",
        payload: {
          role: "developer",
          type: "message",
          content: [{ type: "input_text", text: "You are Codex." }],
        },
      }),
      JSON.stringify({
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            last_token_usage: { input_tokens: 19400, output_tokens: 55 },
            total_token_usage: { input_tokens: 19400, output_tokens: 55 },
          },
        },
      }),
    ].join("\n"),
    "utf8",
  );
  const codexArchivedSample = await readHostStartupSample(
    { reader: "codex", session: archivedCodexSession, startedAt: Date.now() },
    { homeDir: tempHome, pluginDataDir, env: {} },
  );
  assert.equal(codexArchivedSample?.usage?.input, 19400);
  assert.equal(codexArchivedSample?.cliBlocks.length, 1);

  // 7. Reject path traversal in session ID
  await assert.rejects(() =>
    readHostStartupSample(
      { reader: "pi", session: "../escape", startedAt: Date.now() },
      { homeDir: tempHome, pluginDataDir, env: {} },
    ),
  );
});
