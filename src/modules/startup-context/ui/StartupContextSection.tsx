import { useEffect, useState } from "react";
import {
  experimental_InfoSection as InfoSection,
  useRealtime,
  useRpc,
  type ExperimentalThreadInfoProps,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { rpcContract } from "../handlers/rpc-handlers.ts";
import { describeProvider } from "../models/providers.ts";
import type {
  ContextBlock,
  StartupContextReport,
  ToolDeclaration,
} from "../models/types.ts";
import { pickStrings, type UiStrings } from "./i18n.ts";
import { TI_POKECUT_CSS } from "./styles.ts";

// Duplicated constant so the frontend bundle never imports server runtime code.
const INSTRUCTIONS_CHANGED = "instructions-changed";

const ROW_SUMMARY_CLASS =
  "flex w-full min-w-0 cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 text-left text-xs transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden [&>svg:last-child]:transition-transform [[open]>&>svg:last-child]:rotate-90";

const INNER_ROW_CLASS =
  "flex w-full min-w-0 cursor-pointer list-none items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-xs transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden";

const CODE_PRE_CLASS =
  "max-h-80 min-w-0 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg border border-border/60 bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed text-foreground";

function CopyTextButton({
  text,
  label,
  copiedLabel,
}: {
  text: string;
  label: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-1.5 px-2 text-xs"
      aria-label={label}
      onClick={onCopy}
    >
      <Icon name={copied ? "Check" : "Copy"} className="size-3.5" />
      {copied ? copiedLabel : label}
    </Button>
  );
}

function LayerRowSummary({
  icon,
  title,
  subtitle,
  badge,
  badgeTone = "muted",
}: {
  icon: string;
  title: string;
  subtitle: string;
  badge?: string;
  badgeTone?: "success" | "info" | "warning" | "muted";
}) {
  return (
    <summary className={ROW_SUMMARY_CLASS}>
      <span className="ti-tile">
        <Icon name={icon} className="size-3.5 text-muted-foreground" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug text-foreground">
          {title}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {subtitle}
        </span>
      </span>
      {badge && (
        <span className={`ti-pill ti-pill-${badgeTone} shrink-0 font-mono tabular-nums`}>
          {badge}
        </span>
      )}
      <Icon name="ChevronRight" className="size-3.5 shrink-0 text-muted-foreground" />
    </summary>
  );
}

function BlocksBreakdownList({
  blocks,
  denominatorChars,
  t,
}: {
  blocks: readonly ContextBlock[];
  denominatorChars: number;
  t: UiStrings;
}) {
  const maxBase =
    denominatorChars > 0
      ? denominatorChars
      : blocks.reduce((sum, b) => sum + b.chars, 0);

  return (
    <div className="divide-y divide-border/60">
      {blocks.map((block) => {
        const pct = maxBase > 0 ? Math.min(100, (block.chars / maxBase) * 100) : 0;
        const verified = block.meta?.verifiedInRequest;
        return (
          <details key={block.id} className="group/block py-0.5">
            <summary className={INNER_ROW_CLASS}>
              <Icon
                name="ChevronRight"
                className="size-3 shrink-0 text-muted-foreground transition-transform group-open/block:rotate-90"
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="font-medium text-foreground">{t.blockTitle(block)}</span>
                {verified !== undefined && (
                  <span className="ml-1.5 text-[11px] text-muted-foreground">
                    · {verified ? t.bbVerifiedInRequest : t.bbUnverifiedInRequest}
                  </span>
                )}
              </span>
              <span
                aria-hidden="true"
                className="h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-muted"
              >
                <span
                  className="block h-full rounded-full bg-foreground/60"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="min-w-[6ch] shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                {block.chars.toLocaleString()}
              </span>
            </summary>
            <div className="px-1.5 pb-2 pt-1">
              <div className="mb-1 flex justify-end">
                <CopyTextButton text={block.text} label={t.copy} copiedLabel={t.copied} />
              </div>
              <pre className={CODE_PRE_CLASS}>{block.text}</pre>
            </div>
          </details>
        );
      })}
    </div>
  );
}

function ToolsAccordion({
  heading,
  emptyLabel,
  tools,
}: {
  heading: string;
  emptyLabel: string;
  tools: readonly ToolDeclaration[] | null;
}) {
  return (
    <details className="border-t border-border/60 pt-1.5">
      <summary className={`${INNER_ROW_CLASS} font-medium`}>
        <Icon name="Wrench" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{heading}</span>
        <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
          {tools ? tools.length.toLocaleString() : "—"}
        </span>
      </summary>
      <div className="px-1.5 pb-1 pt-1">
        {!tools || tools.length === 0 ? (
          <p className="py-1 text-xs leading-relaxed text-muted-foreground">{emptyLabel}</p>
        ) : (
          <div className="space-y-0.5 border-l border-border pl-2.5">
            {tools.map((tool, idx) => (
              <details key={`${tool.name}-${idx}`}>
                <summary className="flex cursor-pointer items-center gap-1.5 py-1 font-mono text-xs text-foreground hover:text-foreground/80 [overflow-wrap:anywhere]">
                  <span>{tool.name}</span>
                  {tool.pluginId && (
                    <span className="ti-pill ti-pill-muted font-sans">{tool.pluginId}</span>
                  )}
                </summary>
                <pre className={`${CODE_PRE_CLASS} mb-1.5`}>{tool.definition}</pre>
              </details>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

function FirstRequestRow({
  report,
  t,
}: {
  report: StartupContextReport;
  t: UiStrings;
}) {
  const { usage, reportedTurnInput } = report.meter;
  const headParts = [report.providerLabel];
  if (report.modelLabel) headParts.push(report.modelLabel);
  headParts.push(t.meterSubtitleSuffix);
  if (usage?.read && usage.read > 0) {
    headParts.push(`${t.meterCacheShort}: ${usage.read.toLocaleString()}`);
  }

  const badge = usage
    ? `${usage.input.toLocaleString()} ${t.tokensShort}`
    : reportedTurnInput !== null
      ? `~${reportedTurnInput.toLocaleString()} ${t.tokensShort}`
      : undefined;

  const badgeTone = usage ? "info" : reportedTurnInput !== null ? "warning" : "muted";
  const uncached =
    usage !== null
      ? Math.max(0, usage.input - (usage.read ?? 0) - (usage.write ?? 0))
      : null;
  const userPlusTurnChars =
    (report.firstTurn.userTextChars ?? 0) + report.firstTurn.extraCharsTotal;

  return (
    <details>
      <LayerRowSummary
        icon="Activity"
        title={t.rowMeterTitle}
        subtitle={headParts.join(" · ")}
        badge={badge}
        badgeTone={badgeTone}
      />
      <div className="space-y-2.5 border-t border-border/60 px-3 py-3 text-xs">
        {usage && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-mono text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {usage.input.toLocaleString()}{" "}
              <span className="font-sans text-xs font-normal text-muted-foreground">
                {t.tokensFull}
              </span>
            </span>
            {uncached !== null && (usage.read !== null || usage.write !== null) && (
              <span className="font-mono tabular-nums text-muted-foreground">
                {t.meterUncached}: {uncached.toLocaleString()}
              </span>
            )}
            {usage.read !== null && (
              <span className="font-mono tabular-nums text-muted-foreground">
                {t.meterCacheRead}: {usage.read.toLocaleString()}
              </span>
            )}
            {usage.write !== null && usage.write > 0 && (
              <span className="font-mono tabular-nums text-muted-foreground">
                {t.meterCacheWrite}: {usage.write.toLocaleString()}
              </span>
            )}
          </div>
        )}

        <p className="leading-relaxed text-muted-foreground">
          {usage
            ? t.meterExactNote
            : reportedTurnInput !== null
              ? `${t.meterFallbackNote} (${reportedTurnInput.toLocaleString()} ${t.tokensShort})`
              : t.meterUnavailableNote}
        </p>

        <div className="rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2">
          <p className="mb-1.5 font-medium text-foreground">{t.meterCompositionHeading}</p>
          <div className="space-y-1 text-muted-foreground">
            <div className="flex items-baseline justify-between gap-2">
              <span>{t.meterCompBb}</span>
              <span className="shrink-0 font-mono tabular-nums text-foreground">
                {report.bb.totalChars.toLocaleString()} {t.chars}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span>{t.meterCompCliRecorded}</span>
              <span className="shrink-0 font-mono tabular-nums text-foreground">
                {report.cli.totalRecordedChars > 0
                  ? `${report.cli.totalRecordedChars.toLocaleString()} ${t.chars}`
                  : t.internalToCli}
              </span>
            </div>
            {report.firstTurn.hasTurnRecord && (
              <div className="flex items-baseline justify-between gap-2">
                <span>{t.meterCompUser}</span>
                <span className="shrink-0 font-mono tabular-nums text-foreground">
                  {userPlusTurnChars.toLocaleString()} {t.chars}
                </span>
              </div>
            )}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            {t.meterCompRemainingNote}
          </p>
        </div>
      </div>
    </details>
  );
}

function LoadedByBbRow({
  report,
  t,
}: {
  report: StartupContextReport;
  t: UiStrings;
}) {
  const { bb } = report;
  const instructionBlockCount = bb.blocks.filter(
    (b) => b.kind !== "bb-skills-catalog",
  ).length;

  const summaryParts: string[] = [];
  if (instructionBlockCount > 0) summaryParts.push(t.bbBlocksWord(instructionBlockCount));
  if (bb.skillCount !== null && bb.skillCount > 0) {
    summaryParts.push(t.bbSkillsWord(bb.skillCount));
  }
  if (bb.tools !== null && bb.tools.length > 0) {
    summaryParts.push(t.bbToolsWord(bb.tools.length));
  }
  if (bb.envEntries.length > 0) {
    summaryParts.push(t.bbEnvWord(bb.envEntries.length));
  }

  const subtitle = summaryParts.length > 0 ? summaryParts.join(" · ") : t.bbEmptyHint;
  const badge =
    bb.totalChars > 0 ? `${bb.totalChars.toLocaleString()} ${t.chars}` : undefined;

  return (
    <details>
      <LayerRowSummary
        icon="Layers"
        title={t.rowBbTitle}
        subtitle={subtitle}
        badge={badge}
        badgeTone={bb.totalChars > 0 ? "success" : "muted"}
      />
      <div className="space-y-2.5 border-t border-border/60 px-3 py-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-muted-foreground">
            {report.capturedAt !== null && (
              <span>
                {t.bbCapturedAt}: {new Date(report.capturedAt).toLocaleString()}
              </span>
            )}
          </div>
          {bb.rawInstructionsText && (
            <CopyTextButton
              text={bb.rawInstructionsText}
              label={t.copyAllBb}
              copiedLabel={t.copied}
            />
          )}
        </div>

        {!report.vkFeatureAvailable && !bb.rawInstructionsText && (
          <p className="leading-relaxed text-muted-foreground">{t.bbVkDisabledNote}</p>
        )}
        {report.vkFeatureAvailable && bb.blocks.length === 0 && (
          <p className="leading-relaxed text-muted-foreground">{t.bbNoRecordYetNote}</p>
        )}

        {bb.blocks.length > 0 && (
          <div>
            <div className="mb-1 flex items-baseline justify-between border-b border-border/60 pb-1 font-medium text-foreground">
              <span>{t.bbBlocksHeading}</span>
              <span className="font-mono tabular-nums text-muted-foreground">
                {bb.blocks.length}
              </span>
            </div>
            <BlocksBreakdownList
              blocks={bb.blocks}
              denominatorChars={bb.totalChars}
              t={t}
            />
          </div>
        )}

        <ToolsAccordion
          heading={t.bbToolsHeading}
          emptyLabel={t.bbNoToolsRecorded}
          tools={bb.tools}
        />

        {bb.envEntries.length > 0 && (
          <details className="border-t border-border/60 pt-1.5">
            <summary className={`${INNER_ROW_CLASS} font-medium`}>
              <Icon name="FileText" className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {t.bbEnvHeading}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                {bb.envEntries.length}
              </span>
            </summary>
            <div className="mt-1 max-h-56 divide-y divide-border/50 overflow-auto rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1">
              {bb.envEntries.map((env, i) => (
                <div
                  key={`${env.name}-${i}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-1"
                >
                  <span className="font-mono text-xs text-foreground [overflow-wrap:anywhere]">
                    {env.name}
                    <span className="ml-1.5 font-sans text-[11px] text-muted-foreground">
                      ({env.sourceLabel})
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
                    {env.preview}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}

        {bb.resumedChangedSnapshot && (
          <details className="border-t border-border/60 pt-1.5">
            <summary className={`${INNER_ROW_CLASS} font-medium`}>
              <Icon name="FileText" className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {t.bbResumedHeading}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                {bb.resumedChangedSnapshot.text.length.toLocaleString()} {t.chars}
              </span>
            </summary>
            <div className="space-y-2 px-1.5 pb-1 pt-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                <span>
                  {bb.resumedChangedSnapshot.model} ·{" "}
                  {new Date(bb.resumedChangedSnapshot.capturedAt).toLocaleString()}
                </span>
                <CopyTextButton
                  text={bb.resumedChangedSnapshot.text}
                  label={t.copy}
                  copiedLabel={t.copied}
                />
              </div>
              <BlocksBreakdownList
                blocks={bb.resumedChangedBlocks}
                denominatorChars={bb.resumedChangedSnapshot.text.length}
                t={t}
              />
            </div>
          </details>
        )}
      </div>
    </details>
  );
}

function LoadedByCliRow({
  report,
  t,
}: {
  report: StartupContextReport;
  t: UiStrings;
}) {
  const { cli } = report;
  const descriptor = describeProvider(report.providerId);
  const nonSkillBlocksCount = cli.blocks.filter(
    (b) => b.kind !== "cli-skills-catalog",
  ).length;

  const summaryParts: string[] = [];
  if (nonSkillBlocksCount > 0) summaryParts.push(t.cliBlocksWord(nonSkillBlocksCount));
  if (cli.skillCount !== null && cli.skillCount > 0) {
    summaryParts.push(t.cliOwnSkillsWord(cli.skillCount));
  }
  if (cli.tools !== null && cli.tools.length > 0) {
    summaryParts.push(t.cliOwnToolsWord(cli.tools.length));
  }
  if (cli.commands && cli.commands.length > 0) {
    summaryParts.push(t.cliCommandsWord(cli.commands.length));
  }

  const subtitle = summaryParts.length > 0 ? summaryParts.join(" · ") : t.cliInternalHint;
  const badge =
    cli.totalRecordedChars > 0
      ? `${cli.totalRecordedChars.toLocaleString()} ${t.chars}`
      : cli.commands && cli.commands.length > 0
        ? t.cliCommandsWord(cli.commands.length)
        : t.internalToCli;

  return (
    <details>
      <LayerRowSummary
        icon="Terminal"
        title={t.rowCliTitle}
        subtitle={subtitle}
        badge={badge}
        badgeTone={cli.totalRecordedChars > 0 ? "info" : "muted"}
      />
      <div className="space-y-2.5 border-t border-border/60 px-3 py-3 text-xs">
        {cli.blocks.length > 0 ? (
          <div>
            <div className="mb-1 flex items-baseline justify-between border-b border-border/60 pb-1 font-medium text-foreground">
              <span>{t.cliBlocksHeading}</span>
              <span className="font-mono tabular-nums text-muted-foreground">
                {cli.blocks.length}
              </span>
            </div>
            <BlocksBreakdownList
              blocks={cli.blocks}
              denominatorChars={cli.totalRecordedChars}
              t={t}
            />
          </div>
        ) : (
          <p className="leading-relaxed text-muted-foreground">{t.cliNoBlocksRecorded}</p>
        )}

        <ToolsAccordion
          heading={t.cliToolsHeading}
          emptyLabel={t.cliNoToolsRecorded}
          tools={cli.tools}
        />

        {cli.commands && cli.commands.length > 0 && (
          <details className="border-t border-border/60 pt-1.5">
            <summary className={`${INNER_ROW_CLASS} font-medium`}>
              <Icon name="Terminal" className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {t.cliCommandsHeading}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                {cli.commands.length}
              </span>
            </summary>
            <div className="mt-1 max-h-56 divide-y divide-border/50 overflow-auto rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1">
              {cli.commands.map((cmd, idx) => (
                <p key={`${cmd.name}-${idx}`} className="py-1 [overflow-wrap:anywhere]">
                  <span className="font-mono font-medium text-foreground">{cmd.name}</span>
                  {cmd.description && (
                    <span className="ml-1.5 text-muted-foreground">{cmd.description}</span>
                  )}
                </p>
              ))}
            </div>
          </details>
        )}

        <p className="rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2 leading-relaxed text-muted-foreground">
          {t.cliBoundaryNote(descriptor.cliBoundaryKey, report.providerLabel)}
        </p>
      </div>
    </details>
  );
}

function FirstTurnBeyondUserRow({
  report,
  t,
}: {
  report: StartupContextReport;
  t: UiStrings;
}) {
  const { firstTurn } = report;
  const subParts: string[] = [];
  if (firstTurn.userTextChars !== null) {
    subParts.push(`${t.turnYourText}: ${firstTurn.userTextChars.toLocaleString()} ${t.chars}`);
  }
  if (firstTurn.agentOnlyBlocks.length > 0) {
    subParts.push(t.turnAgentOnlyWord(firstTurn.agentOnlyBlocks.length));
  }
  if (firstTurn.attachments.length > 0) {
    subParts.push(t.turnAttachmentsWord(firstTurn.attachments.length));
  }
  if (
    firstTurn.agentOnlyBlocks.length === 0 &&
    firstTurn.attachments.length === 0
  ) {
    subParts.push(t.turnNoExtrasHint);
  }

  let badge = t.cleanTurn;
  let badgeTone: "warning" | "info" | "muted" = "muted";
  if (firstTurn.extraCharsTotal > 0 && firstTurn.attachments.length > 0) {
    badge = `+${firstTurn.extraCharsTotal.toLocaleString()} ${t.chars} · ${firstTurn.attachments.length}`;
    badgeTone = "warning";
  } else if (firstTurn.extraCharsTotal > 0) {
    badge = `+${firstTurn.extraCharsTotal.toLocaleString()} ${t.chars}`;
    badgeTone = "warning";
  } else if (firstTurn.attachments.length > 0) {
    badge = t.turnAttachmentsWord(firstTurn.attachments.length);
    badgeTone = "info";
  }

  const nonAcpWrappers = firstTurn.wrappers.filter(
    (w) => w.title !== "<system_instructions>",
  );

  return (
    <details>
      <LayerRowSummary
        icon="MessageSquare"
        title={t.rowTurnTitle}
        subtitle={subParts.join(" · ")}
        badge={badge}
        badgeTone={badgeTone}
      />
      <div className="space-y-2.5 border-t border-border/60 px-3 py-3 text-xs">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
          {firstTurn.userTextChars !== null && (
            <span>
              {t.turnYourText}:{" "}
              <strong className="font-mono font-medium text-foreground">
                {firstTurn.userTextChars.toLocaleString()} {t.chars}
              </strong>
            </span>
          )}
          {firstTurn.initiator && (
            <span>
              {t.turnInitiator}:{" "}
              <strong className="font-mono font-medium text-foreground">
                {firstTurn.initiator}
              </strong>
            </span>
          )}
          {firstTurn.originPluginId && (
            <span>
              {t.turnOriginPlugin}:{" "}
              <strong className="font-mono font-medium text-foreground">
                {firstTurn.originPluginId}
              </strong>
            </span>
          )}
        </div>

        <div>
          <p className="mb-1 border-b border-border/60 pb-1 font-medium text-foreground">
            {t.turnAgentOnlyHeading}
          </p>
          {firstTurn.agentOnlyBlocks.length === 0 && nonAcpWrappers.length === 0 ? (
            <p className="py-1 text-muted-foreground">{t.turnNoAgentOnly}</p>
          ) : (
            <BlocksBreakdownList
              blocks={[...firstTurn.agentOnlyBlocks, ...nonAcpWrappers]}
              denominatorChars={firstTurn.extraCharsTotal}
              t={t}
            />
          )}
        </div>

        <div>
          <p className="mb-1 border-b border-border/60 pb-1 font-medium text-foreground">
            {t.turnAttachmentsHeading}
          </p>
          {firstTurn.attachments.length === 0 ? (
            <p className="py-1 text-muted-foreground">{t.turnNoAttachments}</p>
          ) : (
            <div className="divide-y divide-border/50 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1">
              {firstTurn.attachments.map((att, idx) => (
                <div
                  key={`${att.label}-${idx}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-1"
                >
                  <span className="font-mono text-foreground [overflow-wrap:anywhere]">
                    {att.label}
                  </span>
                  {att.detail && (
                    <span className="text-[11px] text-muted-foreground">{att.detail}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2">
          <p className="mb-0.5 font-medium text-foreground">{t.turnDeliveryHeading}</p>
          <p className="leading-relaxed text-muted-foreground">
            {t.deliveryExplanation(report.cli.deliveryMode, report.providerLabel)}
          </p>
        </div>
      </div>
    </details>
  );
}

export function StartupContextSection({ threadId }: ExperimentalThreadInfoProps) {
  const rpc = useRpc<typeof rpcContract>();
  const [report, setReport] = useState<StartupContextReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const t = pickStrings();

  useRealtime(INSTRUCTIONS_CHANGED, (payload) => {
    if ((payload as { threadId?: unknown } | null)?.threadId === threadId) {
      setVersion((v) => v + 1);
    }
  });

  useEffect(() => {
    let active = true;
    rpc.call("context_get", { threadId }).then(
      (next) => {
        if (!active) return;
        setReport(next);
        setError(null);
      },
      (cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [rpc, threadId, version]);

  return (
    <InfoSection label={t.sectionTitle}>
      <div data-ti-root="">
        <style>{TI_POKECUT_CSS}</style>
        {error !== null ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : report === null ? (
          <p className="text-xs text-muted-foreground">{t.loading}</p>
        ) : (
          <div className="ti-card divide-y divide-border/70 overflow-hidden">
            <FirstRequestRow report={report} t={t} />
            <LoadedByBbRow report={report} t={t} />
            <LoadedByCliRow report={report} t={t} />
            <FirstTurnBeyondUserRow report={report} t={t} />
          </div>
        )}
      </div>
    </InfoSection>
  );
}
