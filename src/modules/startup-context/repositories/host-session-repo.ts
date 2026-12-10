import { createReadStream } from "node:fs";
import { access, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import {
  safeSessionIdSchema,
  type HostReaderKind,
  type HostStartupSample,
} from "../models/types.ts";
import { createAntigravityTranscriptScanner } from "../services/host-parsers/antigravity-parser.ts";
import { createClaudeTranscriptScanner } from "../services/host-parsers/claude-parser.ts";
import { createCodexRolloutScanner } from "../services/host-parsers/codex-parser.ts";
import {
  parseDevinSessionData,
  type RawDevinNodeRow,
} from "../services/host-parsers/devin-parser.ts";
import { parseGeminiAppSessionRecord } from "../services/host-parsers/gemini-app-parser.ts";
import { parseOpenCodeSessionData } from "../services/host-parsers/opencode-parser.ts";
import { createPiTranscriptScanner } from "../services/host-parsers/pi-parser.ts";
import { parseZcodeSessionData } from "../services/host-parsers/zcode-parser.ts";

const MAX_STREAM_BYTES = 8 * 1024 * 1024;

export interface HostReadEnvironment {
  homeDir?: string;
  pluginDataDir: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}

async function fileExists(candidate: string): Promise<boolean> {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}

async function streamJsonlLines(
  filePath: string,
  signal: AbortSignal | undefined,
  onRecord: (record: unknown) => boolean,
): Promise<void> {
  const stream = createReadStream(filePath, {
    end: MAX_STREAM_BYTES - 1,
    ...(signal ? { signal } : {}),
  });
  try {
    const rl = createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        continue;
      }
      const stop = onRecord(parsed);
      if (stop) break;
    }
  } finally {
    stream.destroy();
  }
}

async function findClaudeSessionFile(
  session: string,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<string | null> {
  const roots: string[] = [];
  if (env.CLAUDE_CONFIG_DIR) {
    roots.push(join(env.CLAUDE_CONFIG_DIR, "projects"));
  }
  roots.push(join(home, ".claude", "projects"));

  const poolDir = env.BB_CLAUDE_POOL_DIR?.trim() || join(home, ".claude-pool");
  const poolAccountsDir = join(poolDir, "accounts");
  const accountEntries = await readdir(poolAccountsDir, { withFileTypes: true }).catch(
    () => [],
  );
  for (const acc of accountEntries) {
    if (!acc.isDirectory()) continue;
    roots.push(join(poolAccountsDir, acc.name, "projects"));
    roots.push(join(poolAccountsDir, acc.name, "home", ".claude", "projects"));
  }

  for (const projectsRoot of roots) {
    const dirs = await readdir(projectsRoot, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs) {
      if (!dir.isDirectory()) continue;
      const candidate = join(projectsRoot, dir.name, `${session}.jsonl`);
      if (await fileExists(candidate)) return candidate;
    }
  }
  return null;
}

async function findCodexSessionFile(
  session: string,
  startedAt: number,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<string | null> {
  const codexHomes: string[] = [];
  if (env.CODEX_HOME) codexHomes.push(env.CODEX_HOME);
  codexHomes.push(join(home, ".codex"));

  const poolDir = env.BB_CODEX_POOL_DIR?.trim() || join(home, ".codex-pool");
  const poolAccounts = await readdir(join(poolDir, "accounts"), {
    withFileTypes: true,
  }).catch(() => []);
  for (const acc of poolAccounts) {
    if (!acc.isDirectory()) continue;
    codexHomes.push(join(poolDir, "accounts", acc.name));
    codexHomes.push(join(poolDir, "accounts", acc.name, ".codex"));
  }

  for (const codexRoot of codexHomes) {
    const sessionsRoot = join(codexRoot, "sessions");
    for (const delta of [0, -1, 1]) {
      const dateParts = new Date(startedAt + delta * 86_400_000)
        .toISOString()
        .slice(0, 10)
        .split("-");
      const dayDir = join(sessionsRoot, ...dateParts);
      const files = await readdir(dayDir).catch(() => [] as string[]);
      const match = files.find(
        (name) => name.startsWith("rollout-") && name.endsWith(`-${session}.jsonl`),
      );
      if (match) return join(dayDir, match);
    }

    const archivedDir = join(codexRoot, "archived_sessions");
    const archivedFiles = await readdir(archivedDir).catch(() => [] as string[]);
    const archivedMatch = archivedFiles.find(
      (name) => name.startsWith("rollout-") && name.endsWith(`-${session}.jsonl`),
    );
    if (archivedMatch) return join(archivedDir, archivedMatch);
  }
  return null;
}

async function findAntigravityTranscriptFile(
  session: string,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<string | null> {
  const brainRoots: string[] = [];
  if (env.AGY_DATA_DIR) {
    brainRoots.push(join(env.AGY_DATA_DIR, "brain"));
  }
  const agyPoolDir = env.BB_AGY_POOL_DIR?.trim() || join(home, ".agy-pool");
  const poolAccountsDir = join(agyPoolDir, "accounts");
  const poolAccounts = await readdir(poolAccountsDir, { withFileTypes: true }).catch(
    () => [],
  );
  for (const acc of poolAccounts) {
    if (!acc.isDirectory()) continue;
    brainRoots.push(
      join(poolAccountsDir, acc.name, "home", ".gemini", "antigravity-cli", "brain"),
    );
  }
  brainRoots.push(join(home, ".gemini", "antigravity-cli", "brain"));
  if (env.APPDATA) {
    brainRoots.push(join(env.APPDATA, "antigravity-cli", "brain"));
  }

  for (const brainRoot of brainRoots) {
    const logsDir = join(brainRoot, session, ".system_generated", "logs");
    const fullPath = join(logsDir, "transcript_full.jsonl");
    if (await fileExists(fullPath)) return fullPath;
    const compactPath = join(logsDir, "transcript.jsonl");
    if (await fileExists(compactPath)) return compactPath;
  }
  return null;
}

async function readDevinFromSqlite(
  session: string,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<HostStartupSample | null> {
  const candidates: string[] = [];
  const poolDir = env.BB_DEVIN_POOL_DIR?.trim() || join(home, ".devin-pool");
  candidates.push(join(poolDir, "sessions", "cli", "sessions.db"));
  candidates.push(join(poolDir, "sessions", "sessions.db"));

  const poolAccounts = await readdir(join(poolDir, "accounts"), {
    withFileTypes: true,
  }).catch(() => []);
  for (const acc of poolAccounts) {
    if (!acc.isDirectory()) continue;
    candidates.push(join(poolDir, "accounts", acc.name, "data", "devin", "cli", "sessions.db"));
  }

  if (env.XDG_DATA_HOME) {
    candidates.push(join(env.XDG_DATA_HOME, "devin", "cli", "sessions.db"));
  }
  if (env.LOCALAPPDATA) {
    candidates.push(join(env.LOCALAPPDATA, "devin", "cli", "sessions.db"));
  }
  candidates.push(join(home, ".local", "share", "devin", "cli", "sessions.db"));

  const { DatabaseSync } = await import("node:sqlite");
  for (const dbPath of candidates) {
    if (!(await fileExists(dbPath))) continue;
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const sessionRow = db
        .prepare("SELECT model FROM sessions WHERE id = ? LIMIT 1")
        .get(session) as { model?: string } | undefined;
      if (!sessionRow) continue;

      const nodes = db
        .prepare(
          "SELECT node_id, parent_node_id, chat_message, metadata FROM message_nodes WHERE session_id = ? ORDER BY node_id ASC LIMIT 120",
        )
        .all(session) as unknown as RawDevinNodeRow[];

      const toolsRow = db
        .prepare("SELECT window_tools_json FROM session_window_tools WHERE session_id = ? LIMIT 1")
        .get(session) as { window_tools_json?: string } | undefined;

      return parseDevinSessionData({
        model: typeof sessionRow.model === "string" ? sessionRow.model : null,
        nodes,
        windowToolsJson:
          typeof toolsRow?.window_tools_json === "string"
            ? toolsRow.window_tools_json
            : null,
      });
    } finally {
      db.close();
    }
  }
  return null;
}

async function readOpenCodeFromSqlite(
  session: string,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<HostStartupSample | null> {
  const candidates: string[] = [];
  if (env.OPENCODE_DB_PATH) candidates.push(env.OPENCODE_DB_PATH);
  if (env.XDG_DATA_HOME) candidates.push(join(env.XDG_DATA_HOME, "opencode", "opencode.db"));
  if (env.LOCALAPPDATA) candidates.push(join(env.LOCALAPPDATA, "opencode", "opencode.db"));
  candidates.push(join(home, ".local", "share", "opencode", "opencode.db"));

  const { DatabaseSync } = await import("node:sqlite");
  for (const dbPath of candidates) {
    if (!(await fileExists(dbPath))) continue;
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const sRow = db
        .prepare(
          "SELECT model, parent_id, fork_session_id FROM session_v2 WHERE id = ? LIMIT 1",
        )
        .get(session) as
        | {
            model?: string | null;
            parent_id?: string | null;
            fork_session_id?: string | null;
          }
        | undefined;
      if (!sRow) continue;

      const msgRows = db
        .prepare(
          "SELECT data FROM session_message WHERE session_id = ? ORDER BY time_created ASC, seq ASC LIMIT 12",
        )
        .all(session) as Array<{ data?: string }>;

      return parseOpenCodeSessionData({
        sessionModelJson: typeof sRow.model === "string" ? sRow.model : null,
        hasForkOrParent: Boolean(sRow.parent_id || sRow.fork_session_id),
        messageDataList: msgRows
          .map((r) => r.data)
          .filter((d): d is string => typeof d === "string"),
      });
    } finally {
      db.close();
    }
  }
  return null;
}

async function readZcodeFromSqlite(
  session: string,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<HostStartupSample | null> {
  const bridgeRoot = env.BB_ZCODE_BRIDGE_DIR?.trim() || join(home, ".zcode-bridge");
  const dbPath = join(bridgeRoot, "native-acp", session, "db.sqlite");
  if (!(await fileExists(dbPath))) return null;

  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const usageRow = db
      .prepare(
        "SELECT input_tokens, cache_read_input_tokens, cache_creation_input_tokens, model_id, agent, mode FROM model_usage WHERE session_id = ? ORDER BY started_at ASC LIMIT 1",
      )
      .get(session) as
      | {
          input_tokens: number;
          cache_read_input_tokens: number | null;
          cache_creation_input_tokens: number | null;
          model_id: string | null;
          agent: string | null;
          mode: string | null;
        }
      | undefined;

    let firstInputText: string | null = null;
    try {
      const inputRow = db
        .prepare(
          "SELECT text FROM input_history WHERE session_id = ? ORDER BY time_created ASC LIMIT 1",
        )
        .get(session) as { text?: string } | undefined;
      if (typeof inputRow?.text === "string") {
        firstInputText = inputRow.text;
      }
    } catch {
      // fallback to part table
    }

    if (!firstInputText) {
      try {
        const partRows = db
          .prepare(
            "SELECT data FROM part WHERE session_id = ? ORDER BY time_created ASC, sequence ASC LIMIT 3",
          )
          .all(session) as Array<{ data?: string }>;
        for (const pRow of partRows) {
          if (typeof pRow.data !== "string") continue;
          const parsed: unknown = JSON.parse(pRow.data);
          if (
            parsed &&
            typeof parsed === "object" &&
            typeof (parsed as Record<string, unknown>).text === "string"
          ) {
            firstInputText = (parsed as Record<string, string>).text!;
            break;
          }
        }
      } catch {
        // optional
      }
    }

    return parseZcodeSessionData({
      firstUsageRow: usageRow ?? null,
      firstInputText,
    });
  } finally {
    db.close();
  }
}

async function readGeminiAppSession(
  session: string,
  home: string,
  env: NodeJS.ProcessEnv,
): Promise<HostStartupSample | null> {
  const root = env.BB_GEMINI_APP_BRIDGE_DIR?.trim() || join(home, ".gemini-app-bridge");
  const filePath = join(root, "acp-sessions.json");
  if (!(await fileExists(filePath))) return null;

  const rawText = await readFile(filePath, "utf8");
  const parsed: unknown = JSON.parse(rawText);
  if (!parsed || typeof parsed !== "object") return null;
  const container = parsed as Record<string, unknown>;
  const sessionsMap =
    container.sessions && typeof container.sessions === "object"
      ? (container.sessions as Record<string, unknown>)
      : container;
  return parseGeminiAppSessionRecord(sessionsMap[session]);
}

export async function readHostStartupSample(
  params: {
    reader: HostReaderKind;
    session: string;
    startedAt: number;
  },
  runtime: HostReadEnvironment,
): Promise<HostStartupSample | null> {
  const session = safeSessionIdSchema.parse(params.session);
  const home = runtime.homeDir ?? homedir();
  const env = runtime.env ?? process.env;

  try {
    if (params.reader === "pi") {
      const piDir =
        env.BB_PI_BRIDGE_SESSION_DIR ||
        resolve(runtime.pluginDataDir, "../../provider-pi/bridge-data/sessions");
      const file = join(piDir, `${session}.jsonl`);
      if (!(await fileExists(file))) return null;
      const scanner = createPiTranscriptScanner();
      await streamJsonlLines(file, runtime.signal, (rec) => {
        scanner.accept(rec);
        return scanner.done;
      });
      return scanner.buildSample();
    }

    if (params.reader === "claude") {
      const file = await findClaudeSessionFile(session, home, env);
      if (!file) return null;
      const scanner = createClaudeTranscriptScanner(session);
      await streamJsonlLines(file, runtime.signal, (rec) => {
        scanner.accept(rec);
        return scanner.done;
      });
      return scanner.buildSample();
    }

    if (params.reader === "codex") {
      const file = await findCodexSessionFile(session, params.startedAt, home, env);
      if (!file) return null;
      const scanner = createCodexRolloutScanner(session);
      await streamJsonlLines(file, runtime.signal, (rec) => {
        scanner.accept(rec);
        return scanner.done;
      });
      return scanner.buildSample();
    }

    if (params.reader === "antigravity") {
      const file = await findAntigravityTranscriptFile(session, home, env);
      if (!file) return null;
      const scanner = createAntigravityTranscriptScanner();
      await streamJsonlLines(file, runtime.signal, (rec) => {
        scanner.accept(rec);
        return scanner.done;
      });
      return scanner.buildSample();
    }

    if (params.reader === "devin") {
      return await readDevinFromSqlite(session, home, env);
    }

    if (params.reader === "opencode") {
      return await readOpenCodeFromSqlite(session, home, env);
    }

    if (params.reader === "zcode") {
      return await readZcodeFromSqlite(session, home, env);
    }

    if (params.reader === "gemini-app") {
      return await readGeminiAppSession(session, home, env);
    }
  } catch {
    // Missing, locked, truncated, or unsupported session store degrades gracefully to null.
  }

  return null;
}
