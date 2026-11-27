// Thread Instructions — a collapsible section on the thread Info tab with the exact
// system instructions BB core sent to the thread's agent.
import { useCallback, useEffect, useState } from "react";
import {
  definePluginApp,
  experimental_InfoSection as InfoSection,
  experimental_THREAD_INFO_SECTION_GROUPS as SECTION_GROUPS,
  useRpc,
  type ExperimentalThreadInfoProps,
} from "@get-bb/plugin-sdk/app";
import type { InstructionsSnapshot, rpcContract } from "./server";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const RU = {
  title: "Системная инструкция",
  start: "При старте сессии",
  latest: "После возобновления (текст изменился)",
  chars: "симв.",
  copy: "Копировать",
  copied: "Скопировано",
  refresh: "Обновить",
  loading: "Загрузка…",
  none: "Не записана: тред начат до включения записи или запись выключена в настройках «Функции VK».",
  unavailable: "Ядро BB без функции thread-instructions: точный текст недоступен.",
};
const EN: typeof RU = {
  title: "System instructions",
  start: "At session start",
  latest: "After resume (text changed)",
  chars: "chars",
  copy: "Copy",
  copied: "Copied",
  refresh: "Refresh",
  loading: "Loading…",
  none: "Not recorded: the thread started before recording was on, or it is off in VK features settings.",
  unavailable: "This BB core has no thread-instructions feature: the exact text is unavailable.",
};
const t = typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("ru") ? RU : EN;

type Result = { available: boolean; start: InstructionsSnapshot | null; latest: InstructionsSnapshot | null };

function Snapshot({ label, snapshot }: { label: string; snapshot: InstructionsSnapshot }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(snapshot.text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <details className="group rounded-md border border-border">
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
        <Icon name="ChevronRight" className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
        <span className="font-medium text-foreground">{label}</span>
        <span className="min-w-0 truncate">
          {snapshot.providerId} · {snapshot.model} · {new Date(snapshot.capturedAt).toLocaleString()} ·{" "}
          {snapshot.text.length.toLocaleString()} {t.chars}
        </span>
      </summary>
      <div className="border-t border-border">
        <div className="flex justify-end px-2 pt-2">
          <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={copy}>
            <Icon name={copied ? "Check" : "Copy"} className="size-3.5" />
            {copied ? t.copied : t.copy}
          </Button>
        </div>
        <pre className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words px-3 pb-3 font-mono text-[11px] leading-relaxed text-foreground">
          {snapshot.text}
        </pre>
      </div>
    </details>
  );
}

function ThreadInstructionsSection({ threadId }: ExperimentalThreadInfoProps) {
  const rpc = useRpc<typeof rpcContract>();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    rpc.call("instructions_get", { threadId }).then(
      (next) => {
        setResult(next);
        setError(null);
      },
      (cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)),
    );
  }, [rpc, threadId]);
  useEffect(load, [load]);

  const count = (result?.start ? 1 : 0) + (result?.latest ? 1 : 0);
  return (
    <InfoSection
      label={t.title}
      {...(count > 0 ? { count } : {})}
      trailing={
        <Button variant="ghost" size="icon" className="size-6" aria-label={t.refresh} onClick={load}>
          <Icon name="RefreshCw" className="size-3.5" />
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        {error !== null ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : result === null ? (
          <p className="text-xs text-muted-foreground">{t.loading}</p>
        ) : !result.available ? (
          <p className="text-xs text-muted-foreground">{t.unavailable}</p>
        ) : count === 0 ? (
          <p className="text-xs text-muted-foreground">{t.none}</p>
        ) : (
          <>
            {result.start && <Snapshot label={t.start} snapshot={result.start} />}
            {result.latest && <Snapshot label={t.latest} snapshot={result.latest} />}
          </>
        )}
      </div>
    </InfoSection>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_threadInfoSection({
    id: "thread-instructions",
    group: SECTION_GROUPS.storage,
    order: 50,
    component: ThreadInstructionsSection,
  });
});
