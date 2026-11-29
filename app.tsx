// Thread Instructions — a collapsible section on the thread Info tab with the exact
// system instructions BB core sent to the thread's agent.
import { useEffect, useState } from "react";
import {
  definePluginApp,
  experimental_InfoSection as InfoSection,
  experimental_THREAD_INFO_SECTION_GROUPS as SECTION_GROUPS,
  useRealtime,
  useRpc,
  type ExperimentalThreadInfoProps,
} from "@get-bb/plugin-sdk/app";
import type { InstructionsSnapshot, rpcContract } from "./server";
import type { PiStart } from "./lib/pi-start";

// Same value as INSTRUCTIONS_CHANGED in server.ts (the app bundle cannot import server code).
const INSTRUCTIONS_CHANGED = "instructions-changed";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const RU = {
  title: "Системная инструкция",
  start: "Инструкция от BB при старте сессии",
  pi: "Что записал Pi в начале чата",
  scope: "Тексты разделов и отдельно — определения инструментов. Это запись Pi, не сетевой запрос и не число токенов. Инструкция BB уже может входить в раздел addendum — не прибавляйте её повторно.",
  missing: "Стартовая системная запись Pi недоступна. Состав не восстановлен по предположениям.",
  sections: "Текст разделов", definitions: "Определения инструментов", content: "Текст вне разделов",
  sectionNames: { preamble: "Роль агента", tools: "Краткое описание инструментов", rules: "Правила работы", docs: "Справка Pi", addendum: "Дополнение BB", project_context: "Правила проекта", skills: "Каталог навыков", cwd: "Рабочая папка" } as Record<string, string>,
  latest: "После возобновления (текст изменился)",
  chars: "симв.",
  copy: "Копировать",
  copied: "Скопировано",
  loading: "Загрузка…",
  none: "Пока нет: текст появится, когда агент треда запустится. У тредов, начатых до включения записи или при выключенной записи («Функции VK»), его не будет.",
  unavailable: "Ядро BB без функции thread-instructions: точный текст недоступен.",
};
const EN: typeof RU = {
  title: "System instructions",
  start: "BB instructions at session start",
  pi: "What Pi recorded at the start of the thread",
  scope: "Section texts and, separately, tool definitions. This is Pi’s record, not a wire request or a token count. The BB instructions may already appear in addendum; do not add them twice.",
  missing: "Pi’s initial system record is unavailable. Its contents have not been inferred.",
  sections: "Section text", definitions: "Tool definitions", content: "Text outside sections",
  sectionNames: { preamble: "Agent role", tools: "Tool overview", rules: "Working rules", docs: "Pi documentation", addendum: "BB addendum", project_context: "Project instructions", skills: "Skill catalog", cwd: "Working directory" },
  latest: "After resume (text changed)",
  chars: "chars",
  copy: "Copy",
  copied: "Copied",
  loading: "Loading…",
  none: "Not yet: the text appears when the thread's agent starts. Threads started before recording was on, or with it off in VK features, have none.",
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
      <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2 text-xs [&::-webkit-details-marker]:hidden">
        <Icon name="ChevronRight" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium text-foreground">{label}</span>
          <span className="break-words text-[11px] text-muted-foreground">
            {snapshot.providerId} · {snapshot.model} · {new Date(snapshot.capturedAt).toLocaleString()} ·{" "}
            {snapshot.text.length.toLocaleString()} {t.chars}
          </span>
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

function PiRecord({ threadId, version }: { threadId: string; version: number }) {
  const rpc = useRpc<typeof rpcContract>();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<PiStart | null | undefined>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || data) return;
    let current = true;
    rpc.call("pi_start_get", { threadId }).then(v => { if (current) { setData(v); setError(""); } },
      (e: unknown) => { if (current) setError(String(e)); });
    return () => { current = false; };
  }, [open, data, rpc, threadId, version]);
  const parts = Object.entries(data?.sections ?? {});
  if (data?.content) parts.push(["", data.content]);
  return <details className="rounded-md border border-border p-2 text-xs" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">{t.pi}</summary>
    {open && (data ? <div className="mt-2 flex flex-col gap-2">
      <p className="text-muted-foreground">{t.scope}</p>
      <strong>{t.sections}: {parts.reduce((n, [, v]) => n + v.length, 0).toLocaleString()} {t.chars}</strong>
      {parts.map(([k, v]) => <details key={k}><summary className="cursor-pointer">{k ? t.sectionNames[k] ?? k : t.content} · {v.length.toLocaleString()} {t.chars}</summary>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words">{v}</pre></details>)}
      <details><summary className="cursor-pointer">{t.definitions}: {data.tools.length}</summary>
        {data.tools.map((tool, i) => <details key={i}><summary className="cursor-pointer">{tool.name}</summary>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words">{tool.definition}</pre></details>)}
      </details>
    </div> : <p>{error || (data === null ? t.missing : t.loading)}</p>)}
  </details>;
}

function ThreadInstructionsSection({ threadId }: ExperimentalThreadInfoProps) {
  const rpc = useRpc<typeof rpcContract>();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useRealtime(INSTRUCTIONS_CHANGED, (payload) => {
    if ((payload as { threadId?: unknown } | null)?.threadId === threadId) setVersion((v) => v + 1);
  });
  useEffect(() => {
    let current = true;
    rpc.call("instructions_get", { threadId }).then(
      (next) => {
        if (!current) return;
        setResult(next);
        setError(null);
      },
      (cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : String(cause)); },
    );
    return () => { current = false; };
  }, [rpc, threadId, version]);

  const count = (result?.start ? 1 : 0) + (result?.latest ? 1 : 0);
  return (
    <InfoSection
      label={t.title}
      {...(count > 0 ? { count } : {})}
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
            {result.start?.providerId === "pi" && <PiRecord threadId={threadId} version={version} />}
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
    component: props => <ThreadInstructionsSection key={props.threadId} {...props} />,
  });
});
