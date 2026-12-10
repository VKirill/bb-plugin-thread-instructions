import type { ProviderDescriptor } from "../models/providers.ts";
import type { ContextBlock, DeliveryMode } from "../models/types.ts";

export interface UiStrings {
  sectionTitle: string;
  loading: string;
  chars: string;
  tokensShort: string;
  tokensFull: string;
  copy: string;
  copyAllBb: string;
  copied: string;
  internalToCli: string;
  cleanTurn: string;

  // Row 1: First model request
  rowMeterTitle: string;
  meterSubtitleSuffix: string;
  meterCacheShort: string;
  meterExactNote: string;
  meterFallbackNote: string;
  meterUnavailableNote: string;
  meterCacheRead: string;
  meterCacheWrite: string;
  meterUncached: string;
  meterCompositionHeading: string;
  meterCompBb: string;
  meterCompCliRecorded: string;
  meterCompUser: string;
  meterCompRemainingNote: string;

  // Row 2: Loaded by BB
  rowBbTitle: string;
  bbBlocksWord: (n: number) => string;
  bbSkillsWord: (n: number) => string;
  bbToolsWord: (n: number) => string;
  bbEnvWord: (n: number) => string;
  bbEmptyHint: string;
  bbVkDisabledNote: string;
  bbNoRecordYetNote: string;
  bbBlocksHeading: string;
  bbToolsHeading: string;
  bbNoToolsRecorded: string;
  bbEnvHeading: string;
  bbResumedHeading: string;
  bbCapturedAt: string;
  bbVerifiedInRequest: string;
  bbUnverifiedInRequest: string;

  // Row 3: Loaded by CLI / agent
  rowCliTitle: string;
  cliBlocksWord: (n: number) => string;
  cliOwnSkillsWord: (n: number) => string;
  cliOwnToolsWord: (n: number) => string;
  cliCommandsWord: (n: number) => string;
  cliInternalHint: string;
  cliBlocksHeading: string;
  cliNoBlocksRecorded: string;
  cliToolsHeading: string;
  cliNoToolsRecorded: string;
  cliCommandsHeading: string;

  // Row 4: First turn beyond user text
  rowTurnTitle: string;
  turnYourText: string;
  turnNoExtrasHint: string;
  turnAgentOnlyWord: (n: number) => string;
  turnAttachmentsWord: (n: number) => string;
  turnInitiator: string;
  turnOriginPlugin: string;
  turnAgentOnlyHeading: string;
  turnNoAgentOnly: string;
  turnAttachmentsHeading: string;
  turnNoAttachments: string;
  turnDeliveryHeading: string;

  blockTitle: (block: ContextBlock) => string;
  deliveryExplanation: (mode: DeliveryMode, providerLabel: string) => string;
  cliBoundaryNote: (key: ProviderDescriptor["cliBoundaryKey"], providerLabel: string) => string;
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return `${n.toLocaleString("ru-RU")} ${many}`;
  if (last > 1 && last < 5) return `${n.toLocaleString("ru-RU")} ${few}`;
  if (last === 1) return `${n.toLocaleString("ru-RU")} ${one}`;
  return `${n.toLocaleString("ru-RU")} ${many}`;
}

const PI_SECTION_RU: Readonly<Record<string, string>> = {
  preamble: "Pi: роль агента",
  tools: "Pi: обзор инструментов",
  rules: "Pi: правила работы",
  docs: "Pi: встроенная справка",
  project_context: "Правила проекта (AGENTS.md / CLAUDE.md)",
  cwd: "Рабочая папка сессии",
  content: "Системное сообщение Pi",
};

const PI_SECTION_EN: Readonly<Record<string, string>> = {
  preamble: "Pi: agent role",
  tools: "Pi: tool overview",
  rules: "Pi: working rules",
  docs: "Pi: built-in docs",
  project_context: "Project rules (AGENTS.md / CLAUDE.md)",
  cwd: "Working directory",
  content: "Pi system message",
};

export const RU: UiStrings = {
  sectionTitle: "Стартовый контекст",
  loading: "Загрузка стартового контекста…",
  chars: "симв.",
  tokensShort: "ток.",
  tokensFull: "входных токенов",
  copy: "Копировать",
  copyAllBb: "Копировать инструкцию BB",
  copied: "Скопировано",
  internalToCli: "внутри CLI",
  cleanTurn: "без вставок",

  rowMeterTitle: "Первый запрос к модели",
  meterSubtitleSuffix: "вход без токенов ответа",
  meterCacheShort: "кэш",
  meterExactNote:
    "Точный замер первого обращения к модели из локального журнала CLI на машине сессии (кэш учтён один раз, токены ответа исключены).",
  meterFallbackNote:
    "Локальный журнал первого запроса недоступен. Показано поле inputTokens из первого отчёта за ход (ход может включать несколько вызовов модели и не отражать кэш).",
  meterUnavailableNote:
    "Этот CLI не сохраняет локальный счётчик токенов первого запроса. Отсутствие числа не означает ноль.",
  meterCacheRead: "Прочитано из кэша",
  meterCacheWrite: "Записано в кэш",
  meterUncached: "Без кэша",
  meterCompositionHeading: "Из чего складывается вход старта",
  meterCompBb: "Тексты от BB (инструкции + навыки BB)",
  meterCompCliRecorded: "Записанные тексты самого CLI",
  meterCompUser: "Ваш текст + вставки первого хода",
  meterCompRemainingNote:
    "Остаток входных токенов приходится на JSON-схемы инструментов (встроенных и MCP) и внутренний системный промпт / правила CLI, которые агент не пишет в открытый журнал.",

  rowBbTitle: "Что загрузил BB",
  bbBlocksWord: (n) => pluralRu(n, "блок", "блока", "блоков"),
  bbSkillsWord: (n) => `${pluralRu(n, "навык", "навыка", "навыков")} BB`,
  bbToolsWord: (n) => `${pluralRu(n, "инструмент", "инструмента", "инструментов")} BB`,
  bbEnvWord: (n) => `${n.toLocaleString("ru-RU")} env`,
  bbEmptyHint: "Снимок инструкции BB для этого треда не записан",
  bbVkDisabledNote:
    "В этом ядре BB нет функции experimental_vkThreadInstructions — показаны только данные из журнала сессии и событий BB.",
  bbNoRecordYetNote:
    "Снимок инструкции BB появится при запуске агента (треды, начатые до включения фиксации в «Функциях VK», снимка не имеют).",
  bbBlocksHeading: "Состав загрузки от BB (по объёму)",
  bbToolsHeading: "Инструменты моста BB (bb-bridge)",
  bbNoToolsRecorded:
    "Схемы dynamicTools передаются в провайдер отдельно; этот CLI не записывает их список в стартовый журнал.",
  bbEnvHeading: "Переменные окружения сессии от BB",
  bbResumedHeading: "После возобновления сессии (инструкция BB изменилась)",
  bbCapturedAt: "Зафиксировано",
  bbVerifiedInRequest: "подтверждён в запросе #1",
  bbUnverifiedInRequest: "из стартовой записи",

  rowCliTitle: "Что загрузил сам агент (CLI)",
  cliBlocksWord: (n) => `${pluralRu(n, "раздел", "раздела", "разделов")} CLI`,
  cliOwnSkillsWord: (n) => `${pluralRu(n, "свой навык", "своих навыка", "своих навыков")}`,
  cliOwnToolsWord: (n) => `${pluralRu(n, "инструмент", "инструмента", "инструментов")} CLI`,
  cliCommandsWord: (n) => pluralRu(n, "команда", "команды", "команд"),
  cliInternalHint: "Системный промпт, AGENTS.md / CLAUDE.md и MCP читаются внутри CLI",
  cliBlocksHeading: "Собственные тексты и правила агента (по объёму)",
  cliNoBlocksRecorded:
    "Этот CLI не сохраняет свой внутренний системный промпт и прочитанные с диска AGENTS.md / CLAUDE.md в файл сессии.",
  cliToolsHeading: "Собственные инструменты CLI и его MCP",
  cliNoToolsRecorded: "Список собственных инструментов и MCP в стартовой записи не сохранён.",
  cliCommandsHeading: "Стартовые slash-команды провайдера (не инструменты модели)",

  rowTurnTitle: "Первый ход: помимо вашего текста",
  turnYourText: "Ваш текст",
  turnNoExtrasHint: "без скрытых вставок и вложений",
  turnAgentOnlyWord: (n) => pluralRu(n, "скрытая вставка", "скрытые вставки", "скрытых вставок"),
  turnAttachmentsWord: (n) => pluralRu(n, "вложение", "вложения", "вложений"),
  turnInitiator: "Инициатор",
  turnOriginPlugin: "Запущен через плагин",
  turnAgentOnlyHeading: "Скрытые вставки BB в сообщение (visibility: agent-only)",
  turnNoAgentOnly: "Скрытых agent-only вставок (skills-suggest, ARC и др.) в первом ходе нет.",
  turnAttachmentsHeading: "Вложения и @-упоминания первого хода",
  turnNoAttachments: "Файлов, изображений и @-упоминаний в первом ходе нет.",
  turnDeliveryHeading: "Транспорт стартового контекста в провайдер",

  blockTitle: (block) => {
    switch (block.kind) {
      case "bb-core-tool":
        return "Ядро BB: смена рабочей папки (update_environment_directory)";
      case "bb-workspace-folders":
        return "Ядро BB: рабочие папки и репозитории";
      case "bb-plugin":
        return `Плагин BB: ${block.meta?.pluginId ?? block.title}`;
      case "bb-plugin-dynamic":
        return `Плагин BB (динам.): ${block.meta?.pluginId ?? block.title}`;
      case "bb-plugin-tool":
        return `Инструмент плагина BB: ${block.title}`;
      case "bb-user-agents":
        return `Глобальные правила BB (${block.title})`;
      case "bb-workspace-agents":
        return `Правила проекта в BB (${block.title})`;
      case "bb-skills-catalog": {
        const cnt = block.meta?.skillCount;
        return cnt != null ? `Каталог навыков от BB (${cnt})` : "Каталог навыков от BB";
      }
      case "cli-skills-catalog": {
        const cnt = block.meta?.skillCount;
        return cnt != null ? `Собственные навыки CLI (${cnt})` : "Собственные навыки CLI";
      }
      case "cli-rules-file":
        if (block.meta?.sectionKey && PI_SECTION_RU[block.meta.sectionKey]) {
          return PI_SECTION_RU[block.meta.sectionKey]!;
        }
        return `Правила с диска (CLI): ${block.title}`;
      case "cli-system-prompt":
        if (block.meta?.sectionKey && PI_SECTION_RU[block.meta.sectionKey]) {
          return PI_SECTION_RU[block.meta.sectionKey]!;
        }
        return `Системный промпт CLI: ${block.title}`;
      case "cli-mcp-servers":
        return "Подключённые MCP-серверы CLI";
      case "cli-subagents":
        return `Профили субагентов CLI: ${block.title}`;
      case "cli-memory-hook":
        return `Хук памяти CLI: ${block.title}`;
      case "cli-environment":
        if (block.meta?.sectionKey && PI_SECTION_RU[block.meta.sectionKey]) {
          return PI_SECTION_RU[block.meta.sectionKey]!;
        }
        return `Среда CLI: ${block.title}`;
      case "cli-section":
        if (block.meta?.sectionKey && PI_SECTION_RU[block.meta.sectionKey]) {
          return PI_SECTION_RU[block.meta.sectionKey]!;
        }
        return `Раздел CLI: ${block.title}`;
      case "turn-agent-only":
        return `Скрытая вставка: ${block.title}`;
      case "turn-wrapper":
        return `Обёртка хода: ${block.title}`;
      default:
        return block.title;
    }
  },

  deliveryExplanation: (mode, providerLabel) => {
    switch (mode) {
      case "system-channel":
        return `${providerLabel} получает инструкции BB, навыки и dynamicTools по отдельному системному / developer-каналу, не смешивая их с текстом вашего сообщения.`;
      case "acp-message-prefix":
        return `По протоколу ACP мост BB оборачивает инструкции BB и каталог навыков BB в блок <system_instructions>…</system_instructions> в начале первого сообщения (объём уже учтён в разделе «Что загрузил BB»), а инструменты плагинов BB пробрасывает через MCP-прокси bb-bridge.`;
      case "session-api":
        return `${providerLabel} получает инструкцию BB отдельным запросом настройки сессии, а инструменты BB — через динамический локальный MCP-сервер сессии.`;
      case "chat-wrapper":
        return `Мост ${providerLabel} формирует стартовый контекст на уровне чат-соединения отдельно от исходного снимка инструкции BB.`;
    }
  },

  cliBoundaryNote: (key, providerLabel) => {
    switch (key) {
      case "pi":
        return "Pi записывает полный состав первого системного сообщения в журнал: дополнение BB (addendum) отнесено к «Что загрузил BB», а роль агента, справка Pi и прочитанный с диска AGENTS.md / CLAUDE.md — к собственному контексту Pi.";
      case "claude":
        return "Claude Code (включая пул аккаунтов .claude-pool) загружает свой системный промпт, файлы ~/.claude/CLAUDE.md, ~/AGENTS.md и проектные CLAUDE.md напрямую с диска, а также свои навыки и MCP-серверы (gitnexus, repowise, mcphub) поверх навыков и инструментов от BB.";
      case "codex":
        return "Codex самостоятельно читает иерархию AGENTS.md с диска и добавляет свой системный промпт GPT/Codex, правила песочницы и локальные навыки (~/.agents/skills) отдельно от блока инструкций и dynamic_tools от BB.";
      case "antigravity":
        return "Antigravity CLI (включая пул .agy-pool и acp-antigravity) фиксирует в transcript_full.jsonl точный токен-счёт запроса #1, блок <system_instructions> от BB и служебные теги <ADDITIONAL_METADATA> / <USER_SETTINGS_CHANGE>. Собственный системный промпт Antigravity, правила ~/AGENTS.md, плагины (~/.gemini/config/plugins), локальные скиллы и схемы MCP формируются внутри процесса CLI.";
      case "devin":
        return "Devin CLI (включая пул .devin-pool) сохраняет в sessions.db полное дерево первого запроса: встроенный системный промпт Devin, прочитанные самим агентом CLAUDE.md / AGENTS.md (<rules>), хуки памяти (<hindsight_*>), реестр MCP, свои навыки и все схемы инструментов окна.";
      case "opencode2":
        return "OpenCode v2 фиксирует точный расход токенов первого вызова модели в opencode.db. Собственный системный промпт агента (build/plan), прочитанные с диска AGENTS.md, локальные навыки и подключённые MCP-серверы собираются сервером OpenCode в памяти.";
      case "zcode-acp":
        return "ZCode ACP сохраняет в db.sqlite точный расход токенов первого вызова модели и переданный BB блок <system_instructions>. Собственный системный промпт ZCode, ~/.zcode/AGENTS.md, проектный AGENTS.md и схемы инструментов формируются внутри рантайма ZCode.";
      case "gemini-app":
        return "Мост Gemini App передаёт карту навыков BB и в первом ходе добавляет преамбулу рабочей папки и коннектора Bb Gemini Commander.";
      case "cursor":
        return "Cursor получает инструкции и навыки BB в блоке <system_instructions>, инструменты BB — через MCP-сервер bb-bridge, а собственные правила (.cursorrules / AGENTS.md) и MCP читает напрямую из окружения машины.";
      case "muse":
        return "Muse работает через веб-мост текстового чата и пересобирает входное сообщение на стороне коннектора; локальный токен-журнал модели недоступен.";
      default:
        return `${providerLabel} добавляет свой встроенный системный промпт, прочитанные с диска файлы правил (AGENTS.md / CLAUDE.md) и локальные MCP-инструменты поверх данных от BB.`;
    }
  },
};

export const EN: UiStrings = {
  sectionTitle: "Startup context",
  loading: "Loading startup context…",
  chars: "chars",
  tokensShort: "tok",
  tokensFull: "input tokens",
  copy: "Copy",
  copyAllBb: "Copy BB instructions",
  copied: "Copied",
  internalToCli: "inside CLI",
  cleanTurn: "no extras",

  rowMeterTitle: "First model request",
  meterSubtitleSuffix: "input context, excluding response",
  meterCacheShort: "cache",
  meterExactNote:
    "Exact measurement of the first model call from the local CLI transcript on the session machine (cache counted once, output tokens excluded).",
  meterFallbackNote:
    "No local first-request transcript was found. Showing inputTokens from the first turn report (a turn may span multiple model calls and omit cache).",
  meterUnavailableNote:
    "This CLI does not persist a local first-request token counter. Unavailable does not mean zero.",
  meterCacheRead: "Cache read",
  meterCacheWrite: "Cache write",
  meterUncached: "Uncached input",
  meterCompositionHeading: "Startup input composition",
  meterCompBb: "BB text payload (instructions + BB skills)",
  meterCompCliRecorded: "Recorded CLI-owned text",
  meterCompUser: "Your text + turn-1 injections",
  meterCompRemainingNote:
    "Remaining input tokens come from tool JSON schemas (built-in and MCP) and internal CLI system prompts/rules not written to disk transcripts.",

  rowBbTitle: "Loaded by BB",
  bbBlocksWord: (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "block" : "blocks"}`,
  bbSkillsWord: (n) => `${n.toLocaleString("en-US")} BB ${n === 1 ? "skill" : "skills"}`,
  bbToolsWord: (n) => `${n.toLocaleString("en-US")} BB ${n === 1 ? "tool" : "tools"}`,
  bbEnvWord: (n) => `${n.toLocaleString("en-US")} env`,
  bbEmptyHint: "No BB instruction snapshot recorded for this thread",
  bbVkDisabledNote:
    "This BB core does not expose experimental_vkThreadInstructions — showing only evidence from BB events and host transcripts.",
  bbNoRecordYetNote:
    "The BB snapshot appears once the agent starts (threads started before recording was enabled in VK Features have none).",
  bbBlocksHeading: "BB payload breakdown (by size)",
  bbToolsHeading: "BB bridge tools (bb-bridge)",
  bbNoToolsRecorded:
    "dynamicTools schemas are sent separately to the provider; this CLI does not record their list in its startup log.",
  bbEnvHeading: "Session environment variables from BB",
  bbResumedHeading: "After session resume (BB instructions changed)",
  bbCapturedAt: "Captured",
  bbVerifiedInRequest: "verified in request #1",
  bbUnverifiedInRequest: "from startup record",

  rowCliTitle: "Loaded by CLI agent",
  cliBlocksWord: (n) => `${n.toLocaleString("en-US")} CLI ${n === 1 ? "section" : "sections"}`,
  cliOwnSkillsWord: (n) => `${n.toLocaleString("en-US")} CLI ${n === 1 ? "skill" : "skills"}`,
  cliOwnToolsWord: (n) => `${n.toLocaleString("en-US")} CLI ${n === 1 ? "tool" : "tools"}`,
  cliCommandsWord: (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "command" : "commands"}`,
  cliInternalHint: "System prompt, AGENTS.md / CLAUDE.md, and MCPs are read inside the CLI",
  cliBlocksHeading: "Agent-owned prompts & rules (by size)",
  cliNoBlocksRecorded:
    "This CLI does not write its internal system prompt or disk-read AGENTS.md / CLAUDE.md files into the session log.",
  cliToolsHeading: "CLI native & MCP tools",
  cliNoToolsRecorded: "Native and MCP tool declarations are not recorded in the startup log.",
  cliCommandsHeading: "Provider startup slash commands (not model tools)",

  rowTurnTitle: "First turn: beyond your text",
  turnYourText: "Your text",
  turnNoExtrasHint: "no hidden injections or attachments",
  turnAgentOnlyWord: (n) => `${n.toLocaleString("en-US")} hidden ${n === 1 ? "injection" : "injections"}`,
  turnAttachmentsWord: (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "attachment" : "attachments"}`,
  turnInitiator: "Initiator",
  turnOriginPlugin: "Origin plugin",
  turnAgentOnlyHeading: "Hidden BB turn injections (visibility: agent-only)",
  turnNoAgentOnly: "No hidden agent-only blocks (skills-suggest, ARC, etc.) were injected into turn 1.",
  turnAttachmentsHeading: "Turn-1 attachments & @-mentions",
  turnNoAttachments: "No files, images, or @-mentions on turn 1.",
  turnDeliveryHeading: "How startup context reaches the provider",

  blockTitle: (block) => {
    switch (block.kind) {
      case "bb-core-tool":
        return "BB core: directory move tool (update_environment_directory)";
      case "bb-workspace-folders":
        return "BB core: workspace folders & git repos";
      case "bb-plugin":
        return `BB plugin: ${block.meta?.pluginId ?? block.title}`;
      case "bb-plugin-dynamic":
        return `BB plugin (dynamic): ${block.meta?.pluginId ?? block.title}`;
      case "bb-plugin-tool":
        return `BB plugin tool: ${block.title}`;
      case "bb-user-agents":
        return `BB global rules (${block.title})`;
      case "bb-workspace-agents":
        return `BB project rules (${block.title})`;
      case "bb-skills-catalog": {
        const cnt = block.meta?.skillCount;
        return cnt != null ? `BB skill catalog (${cnt})` : "BB skill catalog";
      }
      case "cli-skills-catalog": {
        const cnt = block.meta?.skillCount;
        return cnt != null ? `CLI own skills (${cnt})` : "CLI own skills";
      }
      case "cli-rules-file":
        if (block.meta?.sectionKey && PI_SECTION_EN[block.meta.sectionKey]) {
          return PI_SECTION_EN[block.meta.sectionKey]!;
        }
        return `Disk rules (CLI): ${block.title}`;
      case "cli-system-prompt":
        if (block.meta?.sectionKey && PI_SECTION_EN[block.meta.sectionKey]) {
          return PI_SECTION_EN[block.meta.sectionKey]!;
        }
        return `CLI system prompt: ${block.title}`;
      case "cli-mcp-servers":
        return "Connected CLI MCP servers";
      case "cli-subagents":
        return `CLI subagent profiles: ${block.title}`;
      case "cli-memory-hook":
        return `CLI memory hook: ${block.title}`;
      case "cli-environment":
        if (block.meta?.sectionKey && PI_SECTION_EN[block.meta.sectionKey]) {
          return PI_SECTION_EN[block.meta.sectionKey]!;
        }
        return `CLI runtime: ${block.title}`;
      case "cli-section":
        if (block.meta?.sectionKey && PI_SECTION_EN[block.meta.sectionKey]) {
          return PI_SECTION_EN[block.meta.sectionKey]!;
        }
        return `CLI section: ${block.title}`;
      case "turn-agent-only":
        return `Hidden injection: ${block.title}`;
      case "turn-wrapper":
        return `Turn wrapper: ${block.title}`;
      default:
        return block.title;
    }
  },

  deliveryExplanation: (mode, providerLabel) => {
    switch (mode) {
      case "system-channel":
        return `${providerLabel} receives BB instructions, skills, and dynamicTools over a dedicated system/developer channel, separate from your user message.`;
      case "acp-message-prefix":
        return `Over ACP, BB wraps its instructions and BB skill catalog inside <system_instructions>…</system_instructions> at the start of turn 1 (already counted under "Loaded by BB") and exposes BB plugin tools via the bb-bridge MCP proxy.`;
      case "session-api":
        return `${providerLabel} receives BB instructions via a dedicated session-instructions API call and BB dynamic tools via a per-session local MCP server.`;
      case "chat-wrapper":
        return `The ${providerLabel} bridge formats startup context at the chat-session layer separately from BB's raw instruction snapshot.`;
    }
  },

  cliBoundaryNote: (key, providerLabel) => {
    switch (key) {
      case "pi":
        return "Pi records the entire first system message: BB's addendum is shown under 'Loaded by BB', while Pi's role, built-in docs, and disk-read AGENTS.md / CLAUDE.md appear under CLI-owned context.";
      case "claude":
        return "Claude Code (including .claude-pool accounts) loads its own system prompt, ~/.claude/CLAUDE.md, ~/AGENTS.md, and project CLAUDE.md directly from disk alongside its own skills and MCP servers (gitnexus, repowise, mcphub).";
      case "codex":
        return "Codex independently discovers AGENTS.md files on disk and adds its own GPT/Codex system prompt, sandbox rules, and local skills (~/.agents/skills) on top of BB's instructions and dynamic_tools.";
      case "antigravity":
        return "Antigravity CLI (including .agy-pool and acp-antigravity) logs exact request #1 tokens, BB's <system_instructions>, and <ADDITIONAL_METADATA> / <USER_SETTINGS_CHANGE> in transcript_full.jsonl. Its internal system prompt, ~/AGENTS.md rules, plugins, local skills, and MCP schemas are assembled in-process.";
      case "devin":
        return "Devin CLI (including .devin-pool) records the full request #1 node chain in sessions.db: built-in Devin prompt, disk-read CLAUDE.md / AGENTS.md (<rules>), memory hooks (<hindsight_*>), MCP registry, own skills, and window tool schemas.";
      case "opencode2":
        return "OpenCode v2 records exact request #1 token usage in opencode.db. Its agent system prompt (build/plan), disk-read AGENTS.md, local skills, and MCP servers are assembled in memory by the OpenCode server.";
      case "zcode-acp":
        return "ZCode ACP records exact request #1 token usage and BB's <system_instructions> in db.sqlite. ZCode's internal system prompt, ~/.zcode/AGENTS.md, project AGENTS.md, and tool schemas are assembled inside the ZCode runtime.";
      case "gemini-app":
        return "The Gemini App bridge maps BB skills and prepends the Bb Gemini Commander workspace preamble on turn 1.";
      case "cursor":
        return "Cursor receives BB instructions and skills in <system_instructions>, BB tools via bb-bridge MCP, and reads .cursorrules / AGENTS.md and user MCPs directly from the host.";
      case "muse":
        return "Muse operates via a web text-chat bridge that reformats messages in the connector; no local model token transcript is available.";
      default:
        return `${providerLabel} adds its own built-in system prompt, disk-read AGENTS.md / CLAUDE.md rules, and local MCP tools on top of BB's payload.`;
    }
  },
};

export function pickStrings(): UiStrings {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.language === "string" &&
    navigator.language.toLowerCase().startsWith("ru")
  ) {
    return RU;
  }
  return EN;
}
