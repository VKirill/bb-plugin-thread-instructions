import assert from "node:assert/strict";
import test from "node:test";
import { createAntigravityTranscriptScanner } from "../src/modules/startup-context/services/host-parsers/antigravity-parser.ts";
import { createClaudeTranscriptScanner } from "../src/modules/startup-context/services/host-parsers/claude-parser.ts";
import { createCodexRolloutScanner } from "../src/modules/startup-context/services/host-parsers/codex-parser.ts";
import { parseDevinSessionData } from "../src/modules/startup-context/services/host-parsers/devin-parser.ts";
import { parseGeminiAppSessionRecord } from "../src/modules/startup-context/services/host-parsers/gemini-app-parser.ts";
import { parseOpenCodeSessionData } from "../src/modules/startup-context/services/host-parsers/opencode-parser.ts";
import { createPiTranscriptScanner } from "../src/modules/startup-context/services/host-parsers/pi-parser.ts";
import { parseZcodeSessionData } from "../src/modules/startup-context/services/host-parsers/zcode-parser.ts";

test("Claude scanner extracts usage, verifies skill_listing, and splits BB vs CLI rules/tools", () => {
  const s = createClaudeTranscriptScanner("sess-1");
  const skillText = "- bb-global-skills:wf: wf\n- ast-grep: local";
  const rows = [
    {
      sessionId: "sess-1",
      type: "attachment",
      attachment: {
        type: "skill_listing",
        isInitial: true,
        content: skillText,
        names: ["bb-global-skills:wf", "ast-grep"],
        skillCount: 2,
      },
    },
    {
      sessionId: "sess-1",
      type: "attachment",
      attachment: {
        type: "instructions",
        files: [
          { path: "/Users/alice/AGENTS.md", type: "User", content: "# Global rules" },
          { path: "/Users/alice/workspace/app/CLAUDE.md", type: "Project", content: "# Repo rules" },
        ],
      },
    },
    {
      sessionId: "sess-1",
      type: "attachment",
      attachment: {
        type: "prompt_snapshot",
        systemPrompt: [
          "You are Claude Code.",
          "If the user asks you to move this thread to another checkout, call update_environment_directory.",
        ],
      },
    },
    {
      sessionId: "sess-1",
      type: "attachment",
      attachment: {
        type: "deferred_tools_delta",
        addedNames: ["WebSearch", "mcp__bb-bridge__env_get"],
        addedLines: ["WebSearch schema", "env_get schema"],
      },
    },
    {
      sessionId: "sess-1",
      type: "api-request-blob",
      hash: "h1",
      message: { role: "system", content: [{ text: `prefix\n${skillText}\nsuffix` }] },
    },
    { sessionId: "sess-1", type: "api-request", tail: ["h1"] },
    {
      sessionId: "sess-1",
      type: "assistant",
      isSidechain: true,
      message: { role: "assistant", usage: { input_tokens: 999 } },
    },
    {
      sessionId: "sess-1",
      type: "assistant",
      message: {
        role: "assistant",
        model: "claude-sonnet-4-6",
        usage: {
          input_tokens: 10,
          cache_read_input_tokens: 20000,
          cache_creation_input_tokens: 5000,
          output_tokens: 120,
        },
      },
    },
  ];
  for (const r of rows) s.accept(r);
  const sample = s.buildSample();
  assert.ok(sample);
  assert.deepEqual(sample.usage, { input: 25010, read: 20000, write: 5000 });
  assert.equal(sample.bbSkills?.count, 1);
  assert.equal(sample.bbSkills?.verifiedInRequest, true);
  assert.equal(sample.cliSkills?.count, 1);
  // BB prompt section must be routed to bbInstructionsText, not duplicated in cliBlocks
  assert.ok(sample.bbInstructionsText?.includes("update_environment_directory"));
  assert.equal(
    sample.cliBlocks.filter((b) => b.kind === "cli-system-prompt").length,
    1,
  );
  assert.equal(
    sample.cliBlocks.filter((b) => b.kind === "cli-rules-file").length,
    2,
  );
  assert.deepEqual(
    sample.tools?.map((t) => [t.name, t.source]),
    [
      ["WebSearch", "cli"],
      ["env_get", "bb"],
    ],
  );
});

test("Codex scanner captures AGENTS.md discovery, separates BB instructions/skills/tools, and never leaks user message", () => {
  const s = createCodexRolloutScanner("cx-1");
  const records = [
    {
      type: "session_meta",
      payload: {
        id: "cx-1",
        dynamic_tools: [{ name: "env_get", description: "get secret", secretInternal: "x" }],
      },
    },
    {
      type: "response_item",
      payload: {
        role: "developer",
        type: "message",
        content: [{ type: "input_text", text: "You are Codex, an agent based on GPT-6." }],
      },
    },
    {
      type: "response_item",
      payload: {
        role: "developer",
        type: "message",
        content: [
          {
            type: "input_text",
            text: 'The following instructions come from the BB plugin "bb-guide":\n\nGuide body',
          },
          {
            type: "input_text",
            text: "<skills_instructions>\n- wf: wf (file: /x/runtime/global-skills/1/skills/wf/SKILL.md)\n- sg: sg (file: /x/.agents/skills/sg/SKILL.md)\n</skills_instructions>",
          },
        ],
      },
    },
    {
      type: "response_item",
      payload: {
        role: "user",
        type: "message",
        content: [
          { type: "input_text", text: "# AGENTS.md instructions for /repo\n\nAlways run tests." },
          { type: "input_text", text: "<environment_context>\n  <cwd>/Users/secret/repo</cwd>\n</environment_context>" },
        ],
      },
    },
    { type: "turn_context", payload: {} },
    {
      type: "response_item",
      payload: {
        role: "user",
        type: "message",
        content: [{ type: "input_text", text: "TOP_SECRET_USER_PROMPT" }],
      },
    },
    {
      type: "event_msg",
      payload: {
        type: "token_count",
        info: {
          last_token_usage: { input_tokens: 18400, cached_input_tokens: 12000, output_tokens: 90 },
          total_token_usage: { input_tokens: 18400, cached_input_tokens: 12000, output_tokens: 90 },
        },
      },
    },
  ];

  for (const r of records) s.accept(r);
  const sample = s.buildSample();
  assert.ok(sample);
  assert.deepEqual(sample.usage, { input: 18400, read: 12000, write: null });
  assert.ok(sample.bbInstructionsText?.includes("Guide body"));
  assert.equal(sample.bbSkills?.count, 1);
  assert.equal(sample.cliSkills?.count, 1);
  assert.equal(sample.tools?.length, 1);
  assert.ok(!sample.tools?.[0]?.definition.includes("secretInternal"));

  const serialized = JSON.stringify(sample);
  assert.ok(!serialized.includes("TOP_SECRET_USER_PROMPT"));
  assert.ok(!serialized.includes("/Users/secret"));
  assert.ok(sample.cliBlocks.some((b) => b.kind === "cli-rules-file"));
});

test("Antigravity scanner sums uncached + cache_read tokens and extracts BB <system_instructions> without user prompt", () => {
  const s = createAntigravityTranscriptScanner();
  s.accept({
    step_index: 0,
    source: "USER_EXPLICIT",
    type: "USER_INPUT",
    content: `<USER_REQUEST>
<system_instructions>
The following instructions come from the BB plugin "bb-guide":

Hello BB.

bb skills are reusable instruction folders. When the current task matches a listed skill description, read SKILL.md.

Available bb skills:
- ci-testing: Run test-bench. (SKILL.md: /Users/u/.bb-machines/hub/runtime/global-skills/h/skills/ci-testing/SKILL.md)
</system_instructions>PRIVATE_ANTIGRAVITY_USER_TEXT
</USER_REQUEST>
<ADDITIONAL_METADATA>
The current local time is: 2026-12-10T20:59:54+01:00.
- /Users/u/.agy-pool/accounts/account-2/home/upload.png
</ADDITIONAL_METADATA>
<USER_SETTINGS_CHANGE>
Model changed to Gemini 4 Neon (High).
</USER_SETTINGS_CHANGE>`,
  });
  s.accept({
    step_index: 1,
    source: "MODEL",
    type: "PLANNER_RESPONSE",
    model: "gemini-4-neon-high",
    input_tokens: 3487,
    cache_read_tokens: 30000,
    output_tokens: 456,
  });

  const sample = s.buildSample();
  assert.ok(sample);
  assert.deepEqual(sample.usage, { input: 33487, read: 30000, write: null });
  assert.equal(sample.bbSkills?.count, 1);
  assert.equal(sample.cliBlocks.length, 2);
  const dump = JSON.stringify(sample);
  assert.ok(!dump.includes("PRIVATE_ANTIGRAVITY_USER_TEXT"));
  assert.ok(!dump.includes("/Users/u/.agy-pool"));
});

test("Devin parser walks first assistant parent chain, deduplicating candidate chains and splitting tools", () => {
  const sample = parseDevinSessionData({
    model: "swe-2-1-xhigh",
    nodes: [
      {
        node_id: 0,
        parent_node_id: null,
        chat_message: JSON.stringify({ role: "system", content: "<system_info>draft</system_info>" }),
        metadata: null,
      },
      {
        node_id: 10,
        parent_node_id: null,
        chat_message: JSON.stringify({ role: "system", content: "You are Devin, an interactive agent." }),
        metadata: JSON.stringify({ is_system_prefix: true }),
      },
      {
        node_id: 11,
        parent_node_id: 10,
        chat_message: JSON.stringify({ role: "system", content: '<rules type="always-on"># AGENTS</rules>' }),
        metadata: null,
      },
      {
        node_id: 12,
        parent_node_id: 11,
        chat_message: JSON.stringify({
          role: "user",
          content: "<system_instructions>If the user asks you to move this thread, call update_environment_directory.</system_instructions>SECRET_DEVIN_TASK",
        }),
        metadata: null,
      },
      {
        node_id: 13,
        parent_node_id: 12,
        chat_message: JSON.stringify({ role: "assistant", content: "Working..." }),
        metadata: JSON.stringify({ num_tokens_preceding: 30030 }),
      },
    ],
    windowToolsJson: JSON.stringify({
      sent: [
        { name: "exec", description: "run cmd" },
        { name: "env_get", description: "bb secret" },
      ],
    }),
  });

  assert.ok(sample);
  assert.deepEqual(sample.usage, { input: 30030, read: null, write: null });
  // Draft node 0 must NOT be included because chain 13 -> 12 -> 11 -> 10 does not reference 0
  assert.equal(sample.cliBlocks.length, 2);
  assert.ok(!JSON.stringify(sample).includes("SECRET_DEVIN_TASK"));
  assert.deepEqual(
    sample.tools?.map((t) => [t.name, t.source]),
    [
      ["exec", "cli"],
      ["env_get", "bb"],
    ],
  );
});

test("Pi, OpenCode, ZCode, and Gemini App parsers respect cache semantics and privacy", () => {
  const pi = createPiTranscriptScanner();
  pi.accept({
    type: "message",
    message: {
      role: "system",
      sections: {
        preamble: "You are Pi",
        project_context: "# Repo AGENTS",
        addendum: 'The following instructions come from the BB plugin "bb-guide":\n\nGuide',
      },
      toolsAdded: [{ name: "codemode" }, { name: "update_environment_directory" }],
    },
  });
  pi.accept({
    type: "message",
    message: { role: "assistant", usage: { input: 100, cacheRead: 900, cacheWrite: 50 } },
  });
  const piSample = pi.buildSample();
  assert.deepEqual(piSample?.usage, { input: 1050, read: 900, write: 50 });
  assert.equal(piSample?.cliBlocks.length, 2);
  assert.deepEqual(
    piSample?.tools?.map((t) => [t.name, t.source]),
    [
      ["codemode", "cli"],
      ["update_environment_directory", "bb"],
    ],
  );

  const oc = parseOpenCodeSessionData({
    sessionModelJson: '{"id":"glm-5","providerID":"zai"}',
    hasForkOrParent: false,
    messageDataList: [
      JSON.stringify({ text: "PRIVATE_OC_USER" }),
      JSON.stringify({
        agent: "build",
        tokens: { input: 2000, output: 80, cache: { read: 15000, write: 500 } },
      }),
    ],
  });
  assert.deepEqual(oc?.usage, { input: 17500, read: 15000, write: 500 });
  assert.ok(!JSON.stringify(oc).includes("PRIVATE_OC_USER"));

  // ZCode input_tokens already includes cache_read_input_tokens
  const zc = parseZcodeSessionData({
    firstUsageRow: {
      input_tokens: 21790,
      cache_read_input_tokens: 2432,
      cache_creation_input_tokens: 0,
      model_id: "GLM-5.4",
      agent: "zcode-agent",
      mode: "yolo",
    },
    firstInputText:
      "<system_instructions>The following instructions come from the BB plugin \"bb-guide\":\n\nHi</system_instructions>PRIVATE_ZC_PROMPT",
  });
  assert.deepEqual(zc?.usage, { input: 21790, read: 2432, write: 0 });
  assert.ok(!JSON.stringify(zc).includes("PRIVATE_ZC_PROMPT"));

  const ga = parseGeminiAppSessionRecord({
    model: "gemini-4-neon",
    effort: "high",
    turnCount: 1,
    skillsMap: {
      workflows: "/Users/u/.bb-machines/hub/runtime/global-skills/h/skills/workflows/SKILL.md",
    },
    lastUserPrompt:
      'Контекст рабочей папки и коннектора "Bb Gemini Commander":\nРабочая папка: /Users/u/repo\n\nPRIVATE_GEMINI_APP_TEXT',
  });
  assert.equal(ga?.bbSkills?.count, 1);
  assert.ok(!JSON.stringify(ga).includes("PRIVATE_GEMINI_APP_TEXT"));
});
