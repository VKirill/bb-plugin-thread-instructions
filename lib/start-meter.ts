import { z } from 'zod';
import { catalogSchema } from './claude-catalog.ts';

import {recordedSchema} from './recorded.ts';

export const nativeProvider = z.enum(['claude-code', 'pi', 'codex']);
export type NativeProvider = z.infer<typeof nativeProvider>;
const n = z.number().int().nonnegative();
export const meter = z.object({ input: n, read: n.nullable(), write: n.nullable() });
export type Meter = z.infer<typeof meter>;
export const hostContract = { first_input: {
  input: z.object({ provider: nativeProvider, session: z.string().regex(/^(?:pi_)?[a-zA-Z0-9_-]{1,150}$/), startedAt: n }),
  output: z.object({usage:meter.nullable(),catalog:catalogSchema.nullable(),recorded:recordedSchema.nullable()}).nullable(),
} };
const claude = z.object({ input_tokens: n, cache_read_input_tokens: n.optional(), cache_creation_input_tokens: n.optional() });
const pi = z.object({ input: n, cacheRead: n, cacheWrite: n });
const codexUsage = z.object({input_tokens:n, output_tokens:n, cached_input_tokens:n.optional(), cache_write_input_tokens:n.optional()});
const codex = z.object({ last_token_usage:codexUsage, total_token_usage:codexUsage });
const obj = (x:unknown): Record<string,unknown> => x !== null && typeof x === 'object' ? x as Record<string,unknown> : {};

/** undefined = keep looking; null = the first record is unusable, never replace it with a later call. */
export function firstSample(provider: NativeProvider, session:string, raw:unknown): Meter | null | undefined {
  const d=obj(raw), m=obj(d.message), p=obj(d.payload);
  if(provider==='codex') {
    if(d.type==='session_meta' && (p.id!==session || p.forked_from_id)) return null;
    if(d.type!=='event_msg' || p.type!=='token_count' || p.info==null) return undefined;
    const v=codex.safeParse(p.info); if(!v.success) return null;
    const {last_token_usage:l,total_token_usage:t}=v.data;
    if(l.input_tokens!==t.input_tokens || l.output_tokens!==t.output_tokens || !l.input_tokens) return null;
    return {input:l.input_tokens,read:l.cached_input_tokens??null,write:l.cache_write_input_tokens??null};
  }
  if(provider==='claude-code') {
    if(d.type!=='assistant' || d.isSidechain===true) return undefined;
    const v=claude.safeParse(m.usage); if(d.sessionId!==session || m.role!=='assistant' || !v.success) return null;
    const {input_tokens:i,cache_read_input_tokens:r,cache_creation_input_tokens:w}=v.data;
    return i || r || w ? {input:i+(r??0)+(w??0),read:r??null,write:w??null}:null;
  }
  if(d.type==='session' && d.parentSession) return null;
  if(d.type!=='message' || m.role!=='assistant') return undefined;
  const v=pi.safeParse(m.usage); if(!v.success) return null;
  const {input,cacheRead,cacheWrite}=v.data;
  return input || cacheRead || cacheWrite ? {input:input+cacheRead+cacheWrite,read:cacheRead,write:cacheWrite}:null;
}
