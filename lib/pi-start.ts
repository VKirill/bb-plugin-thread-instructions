import { z } from "zod";

export const piStartSchema = z.object({
  sections: z.record(z.string(), z.string()),
  content: z.string(),
  tools: z.array(z.object({ name: z.string(), definition: z.string() })),
});
export type PiStart = z.infer<typeof piStartSchema>;

const system = z.object({
  role: z.literal("system"),
  sections: piStartSchema.shape.sections.optional(),
  content: z.union([z.string(), z.array(z.object({ type: z.literal("text"), text: z.string() }))]),
  toolsAdded: z.array(z.looseObject({ name: z.string() })).optional(),
});
const event = z.object({ providerId: z.literal("pi"), rawType: z.literal("sdk/message_start"),
  rawEvent: z.object({ params: z.object({ message: z.object({ type: z.literal("message_start"), message: system }) }) }),
});

/** Only inspect the beginning of the first turn. Never substitute a later prompt patch. */
export function firstPiStart(rows: readonly { type: string; data: unknown }[]): PiStart | null {
  for (const row of rows) {
    if (row.type !== "provider/unhandled") break;
    const parsed = event.safeParse(row.data);
    if (parsed.success) {
      const m = parsed.data.rawEvent.params.message.message;
      return { sections: m.sections ?? {}, content: typeof m.content === "string" ? m.content : m.content.map(b => b.text).join(""),
        tools: (m.toolsAdded ?? []).map(t => ({ name: t.name, definition: JSON.stringify(t, null, 2) })) };
    }
    // An unsupported first message cannot safely be skipped in favour of a later one.
    if (row.data && typeof row.data === "object" && "rawType" in row.data && String(row.data.rawType).startsWith("sdk/message_")) break;
  }
  return null;
}
