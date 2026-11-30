import { z } from 'zod';

export const catalogSchema = z.object({text:z.string(), count:z.number().int().nonnegative(), bbCount:z.number().int().nonnegative(), inRequest:z.boolean()});
const attachment = z.object({type:z.literal('attachment'), attachment:z.object({type:z.literal('skill_listing'), isInitial:z.literal(true), content:z.string().max(500_000), skillCount:z.number().int().nonnegative(), names:z.array(z.string())})});
const systemBlob = z.object({hash:z.string(), message:z.object({role:z.literal('system'),content:z.array(z.object({text:z.string().optional()}))})});

/** Keep only the catalog. An unreferenced blob is not evidence of inclusion in request #1. */
export function claudeCatalog(session:string) {
  let value:z.infer<typeof catalogSchema>|null=null, closed=false;
  const matches=new Set<string>();
  return {
    get value(){return value;},
    accept(raw:unknown){
      if(closed || !raw || typeof raw!=='object' || !('type' in raw) || !('sessionId' in raw) || raw.sessionId!==session || ('isSidechain' in raw && raw.isSidechain===true))return;
      if(raw.type==='api-request' || raw.type==='assistant') {
        closed=true;
        if(value && raw.type==='api-request' && 'tail' in raw && Array.isArray(raw.tail))value.inRequest=raw.tail.some(h=>matches.has(h));
      } else if(raw.type==='attachment' && !value){
        const v=attachment.safeParse(raw);if(!v.success)return;
        const {content:text,skillCount:count,names}=v.data.attachment;
        if(count===names.length)value={text,count,bbCount:names.filter(n=>n.startsWith('bb-global-skills:')).length,inRequest:false};
      } else if(raw.type==='api-request-blob' && value?.text){
        const v=systemBlob.safeParse(raw);
        if(v.success && v.data.message.content.some(b=>b.text?.includes(value!.text)))matches.add(v.data.hash);
      }
    },
  };
}
