import { z } from "zod";
import type { TokenMeter } from "../../models/types.ts";

const nonNegInt = z.number().int().nonnegative();
const piUsageSchema = z.object({
  input: nonNegInt,
  cacheRead: nonNegInt,
  cacheWrite: nonNegInt,
});

export function createPiTranscriptScanner() {
  let usage: TokenMeter | null | undefined = undefined;

  return {
    get done() {
      return usage !== undefined;
    },
    get usage(): TokenMeter | null {
      return usage ?? null;
    },
    accept(raw: unknown) {
      if (usage !== undefined || !raw || typeof raw !== "object") return;
      const d = raw as Record<string, unknown>;
      if (d.type === "session" && d.parentSession) {
        usage = null;
        return;
      }
      const m =
        d.message && typeof d.message === "object"
          ? (d.message as Record<string, unknown>)
          : null;
      if (d.type !== "message" || m?.role !== "assistant") return;
      const parsed = piUsageSchema.safeParse(m.usage);
      if (!parsed.success) {
        usage = null;
        return;
      }
      const { input, cacheRead, cacheWrite } = parsed.data;
      const total = input + cacheRead + cacheWrite;
      usage =
        total > 0
          ? { input: total, read: cacheRead, write: cacheWrite }
          : null;
    },
  };
}
