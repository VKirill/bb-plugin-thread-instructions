import type { DeliveryMode, HostReaderKind } from "./types.ts";

export interface ProviderDescriptor {
  label: string;
  reader: HostReaderKind | null;
  deliveryMode: DeliveryMode;
  cliBoundaryKey:
    | "pi"
    | "claude"
    | "codex"
    | "antigravity"
    | "devin"
    | "opencode2"
    | "zcode-acp"
    | "gemini-app"
    | "cursor"
    | "muse"
    | "generic-acp";
}

const KNOWN_PROVIDERS: Readonly<Record<string, ProviderDescriptor>> = {
  pi: {
    label: "Pi",
    reader: "pi",
    deliveryMode: "system-channel",
    cliBoundaryKey: "pi",
  },
  "claude-code": {
    label: "Claude Code",
    reader: "claude",
    deliveryMode: "system-channel",
    cliBoundaryKey: "claude",
  },
  "claude-pool": {
    label: "Claude Pool",
    reader: "claude",
    deliveryMode: "system-channel",
    cliBoundaryKey: "claude",
  },
  codex: {
    label: "Codex",
    reader: "codex",
    deliveryMode: "system-channel",
    cliBoundaryKey: "codex",
  },
  "antigravity-pool": {
    label: "Antigravity Pool",
    reader: "antigravity",
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "antigravity",
  },
  "acp-antigravity": {
    label: "Antigravity (ACP)",
    reader: "antigravity",
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "antigravity",
  },
  agy: {
    label: "Antigravity (agy)",
    reader: "antigravity",
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "antigravity",
  },
  devin: {
    label: "Devin",
    reader: "devin",
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "devin",
  },
  opencode2: {
    label: "OpenCode v2",
    reader: "opencode",
    deliveryMode: "session-api",
    cliBoundaryKey: "opencode2",
  },
  "acp-zcode-cli": {
    label: "ZCode (ACP)",
    reader: "zcode",
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "zcode-acp",
  },
  zcode: {
    label: "ZCode Desktop",
    reader: null,
    deliveryMode: "chat-wrapper",
    cliBoundaryKey: "generic-acp",
  },
  "gemini-app": {
    label: "Gemini App",
    reader: "gemini-app",
    deliveryMode: "chat-wrapper",
    cliBoundaryKey: "gemini-app",
  },
  "acp-cursor": {
    label: "Cursor (ACP)",
    reader: null,
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "cursor",
  },
  cursor: {
    label: "Cursor",
    reader: null,
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "cursor",
  },
  "acp-opencode": {
    label: "OpenCode (ACP)",
    reader: null,
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "generic-acp",
  },
  muse: {
    label: "Muse",
    reader: null,
    deliveryMode: "chat-wrapper",
    cliBoundaryKey: "muse",
  },
};

function humanizeSlug(slug: string): string {
  const isAcp = slug.startsWith("acp-");
  const core = isAcp ? slug.slice(4) : slug;
  const words = core
    .split(/[-_]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  const title = words.join(" ") || slug;
  return isAcp ? `${title} (ACP)` : title;
}

export function describeProvider(providerId: string): ProviderDescriptor {
  const known = KNOWN_PROVIDERS[providerId];
  if (known) return known;
  if (providerId.includes("antigravity") || providerId.includes("agy")) {
    return {
      label: humanizeSlug(providerId),
      reader: "antigravity",
      deliveryMode: "acp-message-prefix",
      cliBoundaryKey: "antigravity",
    };
  }
  if (providerId.includes("claude")) {
    return {
      label: humanizeSlug(providerId),
      reader: "claude",
      deliveryMode: "system-channel",
      cliBoundaryKey: "claude",
    };
  }
  if (providerId.includes("devin")) {
    return {
      label: humanizeSlug(providerId),
      reader: "devin",
      deliveryMode: "acp-message-prefix",
      cliBoundaryKey: "devin",
    };
  }
  if (providerId.includes("zcode") && providerId.includes("acp")) {
    return {
      label: humanizeSlug(providerId),
      reader: "zcode",
      deliveryMode: "acp-message-prefix",
      cliBoundaryKey: "zcode-acp",
    };
  }
  return {
    label: humanizeSlug(providerId),
    reader: null,
    deliveryMode: "acp-message-prefix",
    cliBoundaryKey: "generic-acp",
  };
}

function decodeBase64Utf8(raw: string): string | null {
  if (!/^[A-Za-z0-9+/_-]{16,}={0,2}$/.test(raw)) return null;
  try {
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    if (typeof atob === "function") {
      const binary = atob(normalized);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
  } catch {
    return null;
  }
  return null;
}

function formatParsedModelObject(obj: Record<string, unknown>): string | null {
  const modelId =
    typeof obj.modelId === "string"
      ? obj.modelId
      : typeof obj.id === "string"
        ? obj.id
        : typeof obj.model === "string"
          ? obj.model
          : null;
  if (!modelId) return null;

  const providerRaw =
    typeof obj.providerID === "string"
      ? obj.providerID
      : typeof obj.providerId === "string"
        ? obj.providerId
        : null;
  const cleanProvider =
    providerRaw && !providerRaw.startsWith("account:")
      ? providerRaw
      : null;

  const opts =
    obj.options && typeof obj.options === "object"
      ? (obj.options as Record<string, unknown>)
      : null;
  const effort =
    typeof obj.variant === "string"
      ? obj.variant
      : typeof opts?.reasoningLevel === "string"
        ? opts.reasoningLevel
        : null;

  const base = cleanProvider ? `${cleanProvider} / ${modelId}` : modelId;
  return effort ? `${base} (${effort})` : base;
}

export function formatModelLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        const formatted = formatParsedModelObject(parsed as Record<string, unknown>);
        if (formatted) return formatted;
      }
    } catch {
      // keep raw
    }
  }

  if (trimmed.startsWith("eyJ")) {
    const decoded = decodeBase64Utf8(trimmed);
    if (decoded && decoded.startsWith("{")) {
      try {
        const parsed: unknown = JSON.parse(decoded);
        if (parsed && typeof parsed === "object") {
          const formatted = formatParsedModelObject(parsed as Record<string, unknown>);
          if (formatted) return formatted;
        }
      } catch {
        // keep raw
      }
    }
  }

  return trimmed.length > 80 ? `${trimmed.slice(0, 77)}…` : trimmed;
}
