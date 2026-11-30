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
import type { InstructionsSnapshot, Startup, rpcContract } from "./server";
import type { PiStart } from "./lib/pi-start";
import type { Recorded } from './lib/recorded';

// Same value as INSTRUCTIONS_CHANGED in server.ts (the app bundle cannot import server code).
const INSTRUCTIONS_CHANGED = "instructions-changed";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const RU = {
  title: "Стартовый контекст",
  prompt: "Первый запрос к модели", token: "входных токенов", meterHint: "Контекст на входе, без токенов ответа", noMeter: "Точный объём первого запроса недоступен. Это не означает ноль.", userText: "Текст первого сообщения по записи BB, символов", fromCache: "Из кэша", toCache: "Записано в кэш", sample: "Отдельно: поле inputTokens из первого отчёта за ход. Это не замер первого запроса и может не включать кэш.", source: "По первой записи расхода в журнале модели. Кэш уже учтён в общем числе.",
  start: "Инструкция от BB",
  museBoundary:"В текстовом чате Muse пересобирает сообщение: сохранённая инструкция BB не равна тексту, который получил Muse.", ocBoundary:"OpenCode 2 подключает инструкцию к сессии отдельно от сообщения. Её запись в BB не раскрывает весь запрос модели.", acpBoundary:"Команды запуска и вызовы инструментов в истории не раскрывают каталог навыков, переданный модели.",
  commands:"Команды провайдера при запуске · не инструменты модели", bbHint:"Запись BB · состав запроса модели неизвестен", skillsCount: "Навыков", fromBB: "из них от BB", verifiedCatalog: "Этот текст каталога найден в записи первого запроса Claude.", attachedCatalog: "Каталог из стартовой записи Claude. Совпадение с текстом первого запроса не подтверждено.",
  heading: "Стартовый контекст", developer: "Инструкция провайдера", observed: "Объём показанного текста", noTools: "Список инструментов не записан", unavailableText: "Текст разделов не записан", fallback: "Доступна только запись BB. Это не полный запрос модели; каталог навыков по текущим настройкам не восстановлен.", firstUser: "Первое сообщение · запись BB", charsOnly: "Учтён только текст сообщения, без вложений.", codexSource: "Начальные инструкции из журнала Codex. Инструменты — только дополнительные определения из записи запуска. Это не полный сетевой запрос.",
  piHint: "Разделы инструкции и доступные инструменты",
  scope: "Символы в записи Pi, не токены и не размер сетевого запроса. Дополнение BB уже учтено, если оно есть в записи.",
  breakdown: "Разделы по объёму",
  sections: "Объём текста", definitions: "Инструменты", content: "Текст вне разделов",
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
  title: "Startup context",
  prompt: "First model request", token: "input tokens", meterHint: "Input context, excluding the response", noMeter: "Exact size of the first request is unavailable, not zero.", userText: "Text in BB’s initial message, characters", fromCache: "Cache read", toCache: "Cache write", sample: "Separately: inputTokens from the first turn report. Not a first-request measurement; may exclude cache.", source: "From the first usage entry in the model transcript. The total already includes cache.",
  start: "Instructions from BB",
  museBoundary:"Muse rebuilds text-chat messages. BB’s instruction snapshot is not the text Muse received.", ocBoundary:"OpenCode 2 sets instructions on the session separately from the message; BB’s snapshot does not show the whole model request.", acpBoundary:"Startup commands and observed tool calls do not establish the skill catalog sent to the model.",
  commands:"Provider commands at startup · not model tools", bbHint:"BB-side record · full model input unknown", skillsCount: "Skills", fromBB: "from BB", verifiedCatalog: "This catalog text appears in Claude’s recorded first request.", attachedCatalog: "Catalog from Claude’s startup record. Inclusion in the first request has not been confirmed.",
  heading: "Startup context", developer: "Provider instruction", observed: "Size of displayed text", noTools: "Tool list not recorded", unavailableText: "Section text not recorded", fallback: "Only BB-side evidence is available. This is not the full model request; no skill catalog is inferred from current settings.", firstUser: "Initial message · BB record", charsOnly: "Text only; attachments are not included.", codexSource: "Initial developer instructions in the Codex transcript. Tools are additional declarations from the session header only. This is not the full wire request.",
  piHint: "Prompt sections and available tools",
  scope: "Characters in Pi’s record, not tokens or wire size. The BB addendum is already counted when present.",
  breakdown: "Sections by size",
  sections: "Text size", definitions: "Tools", content: "Text outside sections",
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

const row = "flex w-full min-w-0 cursor-pointer list-none items-center gap-2 rounded px-3 py-2 text-left text-xs hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden";
const code = "max-h-80 min-w-0 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded bg-muted/50 px-3 py-2 font-mono text-xs leading-relaxed text-foreground";

function RowHeading({ icon, title, hint, value }: { icon: string; title: string; hint: string; value?: string }) {
  return <summary className={`${row} [&>svg:last-child]:transition-transform [[open]>&>svg:last-child]:rotate-90`}>
    <Icon name={icon} className="size-4 shrink-0 text-muted-foreground" />
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-medium text-foreground">{title}</span>
      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{hint}</span>
    </span>
    {value && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{value}</span>}
    <Icon name="ChevronRight" className="size-3.5 shrink-0 text-muted-foreground" />
  </summary>;
}

function Snapshot({ label, snapshot }: { label: string; snapshot: InstructionsSnapshot }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(snapshot.text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <details>
      <RowHeading icon="FileText" title={label} hint={`${snapshot.providerId} · ${snapshot.model} · ${new Date(snapshot.capturedAt).toLocaleString()}`} value={`${snapshot.text.length.toLocaleString()} ${t.chars}`} />
      <div className="border-t border-border">
        <div className="flex justify-end px-2 pt-2">
          <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={copy}>
            <Icon name={copied ? "Check" : "Copy"} className="size-3.5" />
            {copied ? t.copied : t.copy}
          </Button>
        </div>
        <pre className={`${code} mx-2 mb-2`}>
          {snapshot.text}
        </pre>
      </div>
    </details>
  );
}

type Part={label:string;length:number;text:string};
function ContextRecord({ threadId, version, startup, snapshot }: { threadId: string; version: number; startup:Startup; snapshot:InstructionsSnapshot|null }) {
  const rpc = useRpc<typeof rpcContract>();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<PiStart | null | undefined>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (startup.provider!=='pi' || !open || data) return;
    let current = true;
    rpc.call("pi_start_get", { threadId }).then(v => { if (current) { setData(v); setError(""); } },
      (e: unknown) => { if (current) setError(String(e)); });
    return () => { current = false; };
  }, [open, data, rpc, threadId, version, startup.provider]);
  const {provider,catalog:c}=startup;
  const names:Record<string,string>={pi:'Pi','claude-code':'Claude Code',codex:'Codex',opencode2:'OpenCode 2','acp-opencode':'OpenCode (ACP)',agy:'Antigravity','acp-antigravity':'Antigravity (ACP)',devin:'Devin',muse:'Muse'};
  const native:Recorded|null=data??startup.recorded??(c?{sections:{skills:c.text},tools:null}:null);
  const parts:Part[]=Object.entries(native?.sections??{}).map(([k,text])=>({label:t.sectionNames[k]??(k.startsWith('developer:')?`${t.developer} ${k.slice(10)}`:k),length:text.length,text}));
  if(data?.content)parts.push({label:t.content,length:data.content.length,text:data.content});
  if(!native){
    if(snapshot?.providerId===provider)parts.push({label:t.start,length:snapshot.text.length,text:snapshot.text});
    if(startup.userChars!=null)parts.push({label:t.firstUser,length:startup.userChars,text:t.charsOnly});
  }
  parts.sort((a,b)=>b.length-a.length);
  const total=parts.reduce((n,p)=>n+p.length,0);
  const note=data?t.scope:c?`${t.skillsCount}: ${c.count} · ${t.fromBB}: ${c.bbCount}. ${c.inRequest?t.verifiedCatalog:t.attachedCatalog}`:startup.recorded?t.codexSource:t.fallback;
  const tools=native?.tools;
  const boundary=!native && (provider==='muse'?t.museBoundary:provider==='opencode2'?t.ocBoundary:['acp-opencode','acp-antigravity','agy','devin'].includes(provider)?t.acpBoundary:null);
  return <details onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
    <RowHeading icon="Layers" title={`${t.heading} · ${names[provider]??provider}`} hint={native || provider==='pi'?t.piHint:t.bbHint} />
    {open && (provider==='pi' && data===undefined ? <p className="px-3 py-2 text-xs">{error || t.loading}</p> : <div className="min-w-0 border-t border-border px-3 pb-3 text-xs">
      <div className="py-3">
        <p className="text-muted-foreground">{data?t.sections:t.observed}</p>
        <p className="mt-1 text-2xl font-semibold leading-none tracking-tight tabular-nums">{parts.length?total.toLocaleString():'—'} <span className="text-xs font-normal tracking-normal text-muted-foreground">{t.chars}</span></p>
      </div>
      <div className="flex items-baseline justify-between border-b border-border pb-1.5 font-medium">{t.breakdown}<span className="tabular-nums text-muted-foreground">{parts.length}</span></div>
      <div className="divide-y divide-border">
        {!parts.length && <p className="py-2 text-muted-foreground">{t.unavailableText}</p>}
        {parts.map(p => <details key={p.label} className="group/part">
          <summary className={`${row} px-0`}>
            <Icon name="ChevronRight" className="size-3 shrink-0 text-muted-foreground group-open/part:rotate-90" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.label}</span>
            <span aria-hidden="true" className="h-1 w-10 shrink-0 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-foreground/60" style={{ width: `${total ? p.length / total * 100 : 0}%` }} /></span>
            <span className="min-w-[6ch] shrink-0 text-right tabular-nums">{p.length.toLocaleString()}</span>
          </summary>
          <pre className={code}>{p.text}</pre>
        </details>)}
      </div>
      <details className="mt-2 border-t border-border pt-1">
        <summary className={`${row} px-0 font-medium`}><Icon name="Wrench" className="size-3.5 shrink-0 text-muted-foreground" />{t.definitions}<span className="ml-auto tabular-nums text-muted-foreground">{tools?.length??'—'}</span></summary>
        {!tools && <p className="py-2 text-muted-foreground">{t.noTools}</p>}
        {tools?.map((tool, i) => <details className="ml-2 border-l border-border pl-2" key={i}>
          <summary className="cursor-pointer py-1.5 font-mono text-xs [overflow-wrap:anywhere]">{tool.name}</summary>
          <pre className={code}>{tool.definition}</pre></details>)}
      </details>
      {startup.commands && <details className="border-t border-border pt-1"><summary className={`${row} px-0`}>{t.commands}<span className="ml-auto">{startup.commands.length}</span></summary>{startup.commands.map((cmd,i)=><p key={i} className="py-1 [overflow-wrap:anywhere]"><strong>{cmd.name}</strong> {cmd.description}</p>)}</details>}
      <p className="mt-2 max-w-prose text-xs leading-relaxed text-muted-foreground">{note} {boundary}</p>
    </div>)}
  </details>;
}

function FirstInput({threadId,version,snapshot}:{threadId:string;version:number;snapshot:InstructionsSnapshot|null}) {
  const rpc=useRpc<typeof rpcContract>();
  const [data,setData]=useState<Startup|null>(null), [error,setError]=useState('');
  useEffect(()=>{let current=true;rpc.call('startup_get',{threadId}).then(v=>{if(current){setData(v);setError('');}},e=>{if(current)setError(String(e));});return ()=>{current=false;};},[rpc,threadId,version]);
  const u=data?.usage;
  return <><details><RowHeading icon="Layers" title={t.prompt} hint={data?`${data.provider} · ${t.meterHint}`:t.meterHint} value={u?`${u.input.toLocaleString()} ${t.token}`:undefined}/>
    <div className="space-y-1 border-t border-border px-3 py-2 text-xs text-muted-foreground">
      <p>{error || (!data?t.loading:u?t.source:t.noMeter)}</p>
      {u?.read!=null && <p>{t.fromCache}: {u.read.toLocaleString()}</p>}{u?.write!=null && <p>{t.toCache}: {u.write.toLocaleString()}</p>}
      {data?.reportedInput!=null && <p>{t.sample} {data.reportedInput.toLocaleString()}</p>}
      {data?.userChars!=null && <p>{t.userText}: {data.userChars.toLocaleString()}</p>}
    </div></details>
    {data && <ContextRecord threadId={threadId} version={version} startup={data} snapshot={snapshot}/>}</>;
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
        <div className="min-w-0 divide-y divide-border rounded-md border border-border"><FirstInput threadId={threadId} version={version} snapshot={result?.start??null}/></div>
        {error !== null ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : result === null ? (
          <p className="text-xs text-muted-foreground">{t.loading}</p>
        ) : !result.available ? (
          <p className="text-xs text-muted-foreground">{t.unavailable}</p>
        ) : count === 0 ? (
          <p className="text-xs text-muted-foreground">{t.none}</p>
        ) : (
          <div className="min-w-0 divide-y divide-border rounded-md border border-border">
            {result.start && <Snapshot label={t.start} snapshot={result.start} />}
            {result.latest && <Snapshot label={t.latest} snapshot={result.latest} />}
          </div>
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
