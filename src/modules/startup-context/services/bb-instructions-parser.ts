import type { ContextBlock, SkillCatalogExtract } from "../models/types.ts";

const ACP_OPEN = "<system_instructions>";
const ACP_CLOSE = "</system_instructions>";
const ACP_SKILLS_PREAMBLE =
  "bb skills are reusable instruction folders. When the current task matches a listed skill description";
const ACP_SKILLS_HEADING = "Available bb skills:";

interface HeaderMatch {
  headerStart: number;
  bodyStart: number;
  id: string;
  kind: ContextBlock["kind"];
  title: string;
  subtitle: string | null;
  pluginId?: string;
  toolName?: string;
}

const HEADER_PATTERNS: readonly {
  regex: RegExp;
  build: (match: RegExpExecArray, bodyOffset: number, seq: number) => HeaderMatch;
}[] = [
  {
    regex:
      /(?:^|\n\n)(You are working across these folders:\n[\s\S]*?Run git commands from inside the repository you mean to change\.)(?=\n\n|$)/g,
    build: (m, _bodyOffset, seq) => {
      const lead = m[0].startsWith("\n\n") ? 2 : 0;
      const start = m.index + lead;
      return {
        headerStart: start,
        bodyStart: start,
        id: `bb-folders-${seq}`,
        kind: "bb-workspace-folders",
        title: "workspace-folders",
        subtitle: "BB core",
      };
    },
  },
  {
    regex:
      /(?:^|\n\n)(If the user asks you to move this thread to another checkout, worktree, or directory,[^\n]*)(?=\n\n|$)/g,
    build: (m, _bodyOffset, seq) => {
      const lead = m[0].startsWith("\n\n") ? 2 : 0;
      const start = m.index + lead;
      return {
        headerStart: start,
        bodyStart: start,
        id: `bb-core-tool-${seq}`,
        kind: "bb-core-tool",
        title: "update_environment_directory",
        subtitle: "BB core tool",
        toolName: "update_environment_directory",
      };
    },
  },
  {
    regex:
      /(?:^|\n\n)The following (?:(dynamic) )?instructions come from the BB plugin "([^"]+)"(?: for its tool "([^"]+)")?:\n\n/g,
    build: (m, _bodyOffset, seq) => {
      const lead = m[0].startsWith("\n\n") ? 2 : 0;
      const isDynamic = m[1] === "dynamic";
      const pluginId = m[2] ?? "unknown";
      const toolName = m[3];
      const kind: ContextBlock["kind"] = toolName
        ? "bb-plugin-tool"
        : isDynamic
          ? "bb-plugin-dynamic"
          : "bb-plugin";
      return {
        headerStart: m.index + lead,
        bodyStart: m.index + m[0].length,
        id: `bb-plugin-${pluginId}-${toolName ?? (isDynamic ? "dyn" : "static")}-${seq}`,
        kind,
        title: toolName ? `${pluginId} · ${toolName}` : pluginId,
        subtitle: toolName
          ? "BB plugin tool"
          : isDynamic
            ? "BB plugin (dynamic)"
            : "BB plugin",
        pluginId,
        ...(toolName ? { toolName } : {}),
      };
    },
  },
  {
    regex: /(?:^|\n\n)The following user instructions come from (<dataDir>\/[^\n:]+):\n\n/g,
    build: (m, _bodyOffset, seq) => {
      const lead = m[0].startsWith("\n\n") ? 2 : 0;
      const sourcePath = m[1] ?? "<dataDir>/AGENTS.md";
      return {
        headerStart: m.index + lead,
        bodyStart: m.index + m[0].length,
        id: `bb-user-agents-${seq}`,
        kind: "bb-user-agents",
        title: sourcePath,
        subtitle: "BB global user rules",
      };
    },
  },
  {
    regex: /(?:^|\n\n)The following workspace instructions come from ([^\n:]+):\n\n/g,
    build: (m, _bodyOffset, seq) => {
      const lead = m[0].startsWith("\n\n") ? 2 : 0;
      const sourcePath = m[1] ?? ".bb/AGENTS.md";
      return {
        headerStart: m.index + lead,
        bodyStart: m.index + m[0].length,
        id: `bb-workspace-agents-${seq}`,
        kind: "bb-workspace-agents",
        title: sourcePath,
        subtitle: "BB workspace rules",
      };
    },
  },
];

export function parseBbInstructionsBlocks(rawText: string | null | undefined): ContextBlock[] {
  if (!rawText) return [];
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const matches: HeaderMatch[] = [];
  let seq = 0;
  for (const entry of HEADER_PATTERNS) {
    const regex = new RegExp(entry.regex.source, "g");
    let m: RegExpExecArray | null;
    while ((m = regex.exec(normalized)) !== null) {
      matches.push(entry.build(m, 0, ++seq));
    }
  }

  matches.sort((a, b) => a.headerStart - b.headerStart);

  // Deduplicate overlapping matches if any body accidentally quoted a header
  const cleanMatches: HeaderMatch[] = [];
  for (const candidate of matches) {
    const prev = cleanMatches[cleanMatches.length - 1];
    if (prev && candidate.headerStart < prev.bodyStart) continue;
    cleanMatches.push(candidate);
  }

  if (cleanMatches.length === 0) {
    return [
      {
        id: "bb-raw-0",
        kind: "bb-raw",
        title: "BB instructions",
        subtitle: null,
        chars: normalized.length,
        text: normalized,
      },
    ];
  }

  const blocks: ContextBlock[] = [];
  const firstStart = cleanMatches[0]!.headerStart;
  if (firstStart > 0) {
    const prefix = normalized.slice(0, firstStart).trim();
    if (prefix.length > 0) {
      blocks.push({
        id: "bb-prefix-0",
        kind: "bb-raw",
        title: "BB preamble",
        subtitle: null,
        chars: prefix.length,
        text: prefix,
      });
    }
  }

  for (let i = 0; i < cleanMatches.length; i++) {
    const cur = cleanMatches[i]!;
    const nextStart =
      i + 1 < cleanMatches.length ? cleanMatches[i + 1]!.headerStart : normalized.length;
    const body =
      cur.bodyStart === cur.headerStart
        ? normalized.slice(cur.headerStart, nextStart).trim()
        : normalized.slice(cur.bodyStart, nextStart).trim();
    if (!body) continue;
    blocks.push({
      id: cur.id,
      kind: cur.kind,
      title: cur.title,
      subtitle: cur.subtitle,
      chars: body.length,
      text: body,
      ...(cur.pluginId || cur.toolName
        ? {
            meta: {
              ...(cur.pluginId ? { pluginId: cur.pluginId } : {}),
              ...(cur.toolName ? { toolName: cur.toolName } : {}),
            },
          }
        : {}),
    });
  }

  return blocks;
}

export interface AcpSystemExtract {
  fullSystemTagChars: number;
  bbInstructionsText: string | null;
  bbSkills: SkillCatalogExtract | null;
}

export function extractAcpSystemInstructions(text: string): AcpSystemExtract | null {
  const openIdx = text.indexOf(ACP_OPEN);
  if (openIdx === -1) return null;
  const closeIdx = text.indexOf(ACP_CLOSE, openIdx + ACP_OPEN.length);
  if (closeIdx === -1) return null;

  const inner = text.slice(openIdx + ACP_OPEN.length, closeIdx).trim();
  const fullSystemTagChars = closeIdx + ACP_CLOSE.length - openIdx;

  const skillsIdx = inner.indexOf(ACP_SKILLS_PREAMBLE);
  const altHeadingIdx = skillsIdx === -1 ? inner.indexOf(`\n${ACP_SKILLS_HEADING}\n`) : -1;
  const splitAt = skillsIdx !== -1 ? skillsIdx : altHeadingIdx !== -1 ? altHeadingIdx + 1 : -1;

  if (splitAt === -1) {
    return {
      fullSystemTagChars,
      bbInstructionsText: inner || null,
      bbSkills: null,
    };
  }

  const base = inner.slice(0, splitAt).trim();
  const skillsBlock = inner.slice(splitAt).trim();
  const skillLines = skillsBlock
    .split("\n")
    .filter((line) => /^- [A-Za-z0-9_.:-]+:\s/.test(line.trim()));

  return {
    fullSystemTagChars,
    bbInstructionsText: base || null,
    bbSkills: {
      text: skillsBlock,
      count: skillLines.length,
      verifiedInRequest: true,
    },
  };
}

export function isBbSkillReference(lineOrBlock: string): boolean {
  const normalized = lineOrBlock.replace(/\\/g, "/");
  return (
    normalized.includes("/runtime/global-skills/") ||
    normalized.includes("/.bb/skills/") ||
    normalized.includes("bb-global-skills:")
  );
}

export function partitionUnifiedSkillsText(rawText: string): {
  bbSkills: SkillCatalogExtract | null;
  cliSkills: SkillCatalogExtract | null;
} {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return { bbSkills: null, cliSkills: null };

  // Handle XML <skill>...</skill> entries (Pi / Devin) if present
  const xmlSkillMatches = [...normalized.matchAll(/<skill[\s>][\s\S]*?<\/skill>/g)];
  if (xmlSkillMatches.length > 0) {
    const bbItems: string[] = [];
    const cliItems: string[] = [];
    for (const m of xmlSkillMatches) {
      if (isBbSkillReference(m[0])) bbItems.push(m[0]);
      else cliItems.push(m[0]);
    }
    return {
      bbSkills:
        bbItems.length > 0
          ? { text: bbItems.join("\n"), count: bbItems.length, verifiedInRequest: true }
          : null,
      cliSkills:
        cliItems.length > 0
          ? { text: cliItems.join("\n"), count: cliItems.length, verifiedInRequest: true }
          : null,
    };
  }

  // Handle bullet-list entries (`- name: description (file: ...)` in Codex / Claude / ACP)
  const lines = normalized.split("\n");
  const bbLines: string[] = [];
  const cliLines: string[] = [];
  const headerLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const isBullet = /^[-*]\s+\S+/.test(trimmed);
    if (!isBullet) {
      if (bbLines.length === 0 && cliLines.length === 0 && trimmed) {
        headerLines.push(line);
      }
      continue;
    }
    if (isBbSkillReference(line)) {
      bbLines.push(line);
    } else {
      cliLines.push(line);
    }
  }

  if (bbLines.length === 0 && cliLines.length === 0) {
    return {
      bbSkills: null,
      cliSkills: { text: normalized, count: 0, verifiedInRequest: true },
    };
  }

  const headerPrefix = headerLines.length > 0 ? `${headerLines.join("\n")}\n` : "";
  return {
    bbSkills:
      bbLines.length > 0
        ? {
            text: bbLines.join("\n"),
            count: bbLines.length,
            verifiedInRequest: true,
          }
        : null,
    cliSkills:
      cliLines.length > 0
        ? {
            text: `${headerPrefix}${cliLines.join("\n")}`.trim(),
            count: cliLines.length,
            verifiedInRequest: true,
          }
        : null,
  };
}
