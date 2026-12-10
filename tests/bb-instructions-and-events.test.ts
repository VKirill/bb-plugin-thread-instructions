import assert from "node:assert/strict";
import test from "node:test";
import { describeProvider, formatModelLabel } from "../src/modules/startup-context/models/providers.ts";
import {
  parseFirstTurnRequest,
  parsePiMessageStart,
  parseProviderEnvResolved,
  parseStartupCommands,
} from "../src/modules/startup-context/services/bb-events-parser.ts";
import {
  extractAcpSystemInstructions,
  parseBbInstructionsBlocks,
  partitionUnifiedSkillsText,
} from "../src/modules/startup-context/services/bb-instructions-parser.ts";

test("parseBbInstructionsBlocks splits every BB core, plugin, and AGENTS.md contributor cleanly", () => {
  const sample = [
    "You are working across these folders:\n- Main folder (your working directory): /repo (git repository)\nYou can read and write files in every folder listed here that is not missing. Run git commands from inside the repository you mean to change.",
    "If the user asks you to move this thread to another checkout, worktree, or directory, make sure the target directory exists, then call `update_environment_directory` with its absolute path.",
    'The following instructions come from the BB plugin "env-catalog" for its tool "env_get":\n\nFetch a secret by name.',
    'The following instructions come from the BB plugin "custom-instructions":\n\n# Russian in replies\n\nParagraph two with blank line inside.',
    'The following dynamic instructions come from the BB plugin "hindsight-memory":\n\nCall hindsight_recall once at task start.',
    "The following user instructions come from <dataDir>/AGENTS.md:\n\n# Subthreads in BB\nUse bb thread spawn.",
    "The following workspace instructions come from .bb/AGENTS.md:\n\nWorkspace-specific BB instructions.",
  ].join("\n\n");

  const blocks = parseBbInstructionsBlocks(sample);
  assert.equal(blocks.length, 7);
  assert.deepEqual(
    blocks.map((b) => b.kind),
    [
      "bb-workspace-folders",
      "bb-core-tool",
      "bb-plugin-tool",
      "bb-plugin",
      "bb-plugin-dynamic",
      "bb-user-agents",
      "bb-workspace-agents",
    ],
  );
  const custom = blocks.find((b) => b.meta?.pluginId === "custom-instructions");
  assert.ok(custom);
  assert.ok(custom.text.includes("Paragraph two with blank line inside."));
  const toolBlock = blocks.find((b) => b.kind === "bb-plugin-tool");
  assert.equal(toolBlock?.meta?.pluginId, "env-catalog");
  assert.equal(toolBlock?.meta?.toolName, "env_get");
});

test("extractAcpSystemInstructions separates BB instructions from BB skills and drops user prompt", () => {
  const raw = `<USER_REQUEST>
<system_instructions>
If the user asks you to move this thread to another checkout, worktree, or directory, call update_environment_directory.

The following instructions come from the BB plugin "bb-guide":

Use bb status.

bb skills are reusable instruction folders. When the current task matches a listed skill description, read that skill's SKILL.md at the absolute path before proceeding.

Available bb skills:
- workflows: Author durable workflows. (SKILL.md: /runtime/global-skills/hash/skills/workflows/SKILL.md)
- env-catalog: Read secrets safely. (SKILL.md: /runtime/global-skills/hash/skills/env-catalog/SKILL.md)
</system_instructions>PRIVATE_USER_PROMPT_MUST_NOT_LEAK
</USER_REQUEST>`;

  const extracted = extractAcpSystemInstructions(raw);
  assert.ok(extracted);
  assert.ok(extracted.bbInstructionsText?.includes('BB plugin "bb-guide"'));
  assert.ok(!extracted.bbInstructionsText?.includes("Available bb skills:"));
  assert.ok(!extracted.bbInstructionsText?.includes("PRIVATE_USER_PROMPT_MUST_NOT_LEAK"));
  assert.equal(extracted.bbSkills?.count, 2);
  assert.ok(!extracted.bbSkills?.text.includes("PRIVATE_USER_PROMPT_MUST_NOT_LEAK"));
});

test("partitionUnifiedSkillsText separates BB-staged skills from CLI-native skills", () => {
  const codexSkills = `<skills_instructions>
## Skills
- workflows: BB workflow skill (file: /Users/u/.bb-machines/hub/runtime/global-skills/abc/skills/workflows/SKILL.md)
- ast-grep: Local AST search (file: /Users/u/.agents/skills/ast-grep/SKILL.md)
- custom-bb: Hub canon skill (file: /home/ubuntu/.bb/skills/custom-bb/SKILL.md)
</skills_instructions>`;

  const split = partitionUnifiedSkillsText(codexSkills);
  assert.equal(split.bbSkills?.count, 2);
  assert.equal(split.cliSkills?.count, 1);
  assert.ok(split.cliSkills?.text.includes("ast-grep"));
  assert.ok(!split.cliSkills?.text.includes("workflows"));
});

test("parseFirstTurnRequest separates user text from agent-only injections, attachments, and mentions", () => {
  const event = {
    type: "client/turn/requested",
    createdAt: 1796932782238,
    data: {
      direction: "outbound",
      source: "spawn",
      initiator: "user",
      originPluginId: "project-folders",
      request: { method: "thread/start", params: {} },
      target: { kind: "thread-start" },
      execution: { model: "gemini-4-neon", reasoningLevel: "high" },
      input: [
        {
          type: "text",
          text: "[skills-suggest] Read SKILL.md for ci-testing",
          visibility: "agent-only",
          mentions: [],
        },
        {
          type: "text",
          text: "Normalize startup context plugin",
          mentions: [
            {
              start: 0,
              end: 5,
              resource: { kind: "path", path: "/repo/server.ts", label: "server.ts" },
            },
          ],
        },
        { type: "localImage", path: "/tmp/uploads/screen-1.png" },
        {
          type: "localFile",
          path: "/tmp/uploads/spec.md",
          name: "spec.md",
          mimeType: "text/markdown",
          sizeBytes: 2048,
        },
      ],
    },
  };

  const parsed = parseFirstTurnRequest(event);
  assert.equal(parsed.isThreadStart, true);
  assert.equal(parsed.userTextChars, "Normalize startup context plugin".length);
  assert.equal(parsed.agentOnlyBlocks.length, 1);
  assert.equal(parsed.agentOnlyBlocks[0]?.title, "skills-suggest");
  assert.equal(parsed.attachments.length, 3);
  assert.deepEqual(
    parsed.attachments.map((a) => a.kind),
    ["mention", "image", "file"],
  );
});

test("parseProviderEnvResolved masks secrets and categorizes BB env sources", () => {
  const entries = parseProviderEnvResolved([
    {
      type: "provider.env-resolved",
      data: {
        entries: [
          { name: "BB_THREAD_ID", source: "shell", value: "thr_123" },
          { name: "PATH", source: "shell", value: "/usr/bin:/bin:/opt/homebrew/bin" },
          {
            name: "GIT_CONFIG_VALUE_0",
            source: { core: "machine-git" },
            value: { masked: true },
          },
          {
            name: "OPENROUTER_API_KEY",
            source: { plugin: "arc" },
            value: "sk-or-secret-should-never-appear",
          },
        ],
      },
    },
  ]);

  assert.equal(entries.length, 4);
  assert.equal(entries[0]?.preview, "thr_123");
  assert.equal(entries[1]?.preview, "3 dirs");
  assert.equal(entries[2]?.preview, "••••");
  assert.equal(entries[3]?.preview, "••••");
  assert.equal(entries[3]?.sourceLabel, "plugin:arc");
});

test("Pi startup parser separates BB addendum/tools from Pi native sections/tools and rejects late patches", () => {
  const piEvent = {
    type: "provider/unhandled",
    data: {
      providerId: "pi",
      rawType: "sdk/message_start",
      rawEvent: {
        params: {
          message: {
            type: "message_start",
            message: {
              role: "system",
              sections: {
                preamble: "You are Pi",
                project_context: "# Repo AGENTS.md",
                addendum: 'The following instructions come from the BB plugin "bb-guide":\n\nHi',
                skills:
                  "- wf: wf (SKILL.md: /x/runtime/global-skills/h/skills/wf/SKILL.md)\n- local: l (SKILL.md: /x/.agents/skills/local/SKILL.md)",
              },
              content: "",
              toolsAdded: [
                { name: "read", parameters: {} },
                { name: "update_environment_directory", parameters: {} },
                { name: "env_get", parameters: {} },
              ],
            },
          },
        },
      },
    },
  };

  const parsed = parsePiMessageStart([piEvent]);
  assert.ok(parsed);
  assert.ok(parsed.bbAddendumText?.includes('BB plugin "bb-guide"'));
  assert.equal(parsed.bbSkills?.count, 1);
  assert.equal(parsed.cliSkills?.count, 1);
  assert.equal(parsed.cliBlocks.length, 2);
  assert.deepEqual(
    parsed.tools.map((t) => [t.name, t.source]),
    [
      ["read", "cli"],
      ["update_environment_directory", "bb"],
      ["env_get", "bb"],
    ],
  );

  // Late message after turn/completed or item/started must be rejected
  assert.equal(parsePiMessageStart([{ type: "item/started", data: {} }, piEvent]), null);
  assert.equal(
    parseStartupCommands([
      {
        type: "thread/extensionState/updated",
        data: { kind: "bb/provider-commands", payload: { commands: [{ name: "/compact" }] } },
      },
    ])?.length,
    1,
  );
});

test("describeProvider and formatModelLabel decode base64 ZCode and JSON OpenCode model IDs", () => {
  assert.equal(describeProvider("antigravity-pool").label, "Antigravity Pool");
  assert.equal(describeProvider("antigravity-pool").reader, "antigravity");
  assert.equal(describeProvider("acp-custom-agent").label, "Custom Agent (ACP)");

  const zcodePayload = Buffer.from(
    JSON.stringify({
      providerId: "account:zai-individual-coding-plan",
      modelId: "GLM-5.4",
      options: { reasoningLevel: "max" },
    }),
  ).toString("base64");
  assert.equal(formatModelLabel(zcodePayload), "GLM-5.4 (max)");

  const opencodeJson = JSON.stringify({
    id: "GigaChat-4-708B",
    providerID: "cloudru",
    variant: "high",
  });
  assert.equal(formatModelLabel(opencodeJson), "cloudru / GigaChat-4-708B (high)");
});
