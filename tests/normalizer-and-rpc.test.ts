import assert from "node:assert/strict";
import test from "node:test";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createStartupContextRpcHandlers } from "../src/modules/startup-context/handlers/rpc-handlers.ts";
import { normalizeStartupContext } from "../src/modules/startup-context/services/normalizer.ts";

test("normalizeStartupContext never double-counts BB instructions when present in both VK snapshot and ACP host transcript", () => {
  const bbSnapshotText = [
    "If the user asks you to move this thread to another checkout, worktree, or directory, call update_environment_directory.",
    'The following instructions come from the BB plugin "bb-guide":\n\nUse bb status.',
  ].join("\n\n");

  const bbSkillsText = [
    "bb skills are reusable instruction folders. When the current task matches a listed skill description, read SKILL.md.",
    "",
    "Available bb skills:",
    "- ci-testing: Run 3-OS benches. (SKILL.md: /runtime/global-skills/h/skills/ci-testing/SKILL.md)",
  ].join("\n");

  const report = normalizeStartupContext({
    providerId: "antigravity-pool",
    vkFeatureAvailable: true,
    startSnapshot: {
      text: bbSnapshotText,
      capturedAt: 1796932792000,
      providerId: "antigravity-pool",
      model: "gemini-4-neon",
    },
    latestSnapshot: null,
    firstTurn: {
      isThreadStart: true,
      startedAt: 1796932790000,
      initiator: "user",
      originPluginId: "project-folders",
      model: "gemini-4-neon",
      reasoningLevel: "high",
      userTextChars: 202,
      agentOnlyBlocks: [],
      attachments: [{ kind: "image", label: "shot.png", detail: "localImage" }],
    },
    envEntries: [
      { name: "BB_THREAD_ID", sourceKind: "bb-shell", sourceLabel: "BB runtime", preview: "thr_1" },
    ],
    commands: null,
    piStart: null,
    reportedTurnInput: null,
    hostSample: {
      usage: { input: 33487, read: 0, write: null },
      bbInstructionsText: bbSnapshotText,
      bbSkills: { text: bbSkillsText, count: 1, verifiedInRequest: true },
      cliSkills: null,
      cliBlocks: [
        {
          id: "agy-meta",
          kind: "cli-environment",
          title: "ADDITIONAL_METADATA",
          subtitle: "Antigravity CLI",
          chars: 64,
          text: "The current local time is 2026-12-10.",
        },
      ],
      tools: null,
      turnWrappers: [
        {
          id: "agy-acp-wrapper",
          kind: "turn-wrapper",
          title: "<system_instructions>",
          subtitle: "ACP prefix",
          chars: bbSnapshotText.length + bbSkillsText.length + 45,
          text: "<system_instructions>…</system_instructions>",
        },
      ],
      resolvedModel: "gemini-4-neon-high",
    },
  });

  assert.equal(report.providerLabel, "Antigravity Pool");
  assert.equal(report.meter.usage?.input, 33487);
  // BB totalChars equals snapshot + BB skills once, NEVER snapshot * 2!
  assert.equal(report.bb.totalChars, bbSnapshotText.length + bbSkillsText.length);
  assert.equal(report.bb.blocks.length, 3); // 2 instruction blocks + 1 BB skills catalog
  assert.equal(report.bb.skillCount, 1);
  assert.equal(report.cli.totalRecordedChars, 64);
  // <system_instructions> wrapper is not double-counted in firstTurn.extraCharsTotal
  assert.equal(report.firstTurn.extraCharsTotal, 0);
  assert.equal(report.firstTurn.attachments.length, 1);
});

test("RPC handlers recover BB blocks from host sample even when VK core feature is absent", async () => {
  const hostBbText =
    'The following instructions come from the BB plugin "env-catalog":\n\nEncrypted secrets.';

  const fakeBb = {
    sdk: {
      threads: {
        async get() {
          return {
            id: "thr_test",
            providerId: "antigravity-pool",
            environmentId: "env_1",
          };
        },
        events: {
          async list() {
            return [
              {
                type: "client/turn/requested",
                createdAt: 1796932790000,
                data: {
                  request: { method: "thread/start", params: {} },
                  target: { kind: "thread-start" },
                  initiator: "user",
                  input: [{ type: "text", text: "Hello agent", mentions: [] }],
                },
              },
              {
                type: "thread/identity",
                data: { providerThreadId: "987e4e2c-55d8-4a7c-8239-ccbaf4016df1" },
              },
            ];
          },
        },
      },
      environments: {
        async get() {
          return { id: "env_1", hostId: "host_1" };
        },
      },
    },
    hosts: {
      experimental_client() {
        return {
          async call() {
            return {
              usage: { input: 12000, read: 4000, write: null },
              bbInstructionsText: hostBbText,
              bbSkills: null,
              cliSkills: null,
              cliBlocks: [],
              tools: null,
              turnWrappers: [],
              resolvedModel: "gemini-4-neon",
            };
          },
        };
      },
    },
  } as unknown as BbPluginApi;

  const handlers = createStartupContextRpcHandlers(fakeBb);
  const legacy = await handlers.instructions_get({ threadId: "thr_test" });
  assert.equal(legacy.available, false);

  const report = await handlers.context_get({ threadId: "thr_test" });
  assert.equal(report.vkFeatureAvailable, false);
  assert.equal(report.meter.usage?.input, 12000);
  assert.equal(report.bb.blocks.length, 1);
  assert.equal(report.bb.blocks[0]?.meta?.pluginId, "env-catalog");
  assert.equal(report.firstTurn.userTextChars, 11);
});
