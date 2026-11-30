import { z } from 'zod';
import type {Recorded} from './recorded.ts';

const header=z.object({id:z.string(),forked_from_id:z.unknown().nullish(),dynamic_tools:z.array(z.object({name:z.string(),description:z.string().optional(),inputSchema:z.unknown().optional()})).optional()});
const developer=z.object({role:z.literal('developer'),type:z.literal('message'),content:z.array(z.object({type:z.literal('input_text'),text:z.string()}))});

/** Only developer text before the first user/assistant item. Never inspect conversation text or infer tool availability from calls. */
export function codexStart(session:string){
  let result:Recorded|null=null, closed=false, index=0, size=0;
  return {get value(){return result;},accept(raw:unknown){
    if(closed || !raw || typeof raw!=='object' || !('type' in raw) || !('payload' in raw))return;
    if(raw.type==='session_meta'){
      if(result){closed=true;return;}
      const v=header.safeParse(raw.payload);if(!v.success || v.data.id!==session || v.data.forked_from_id){closed=true;return;}
      const tools=v.data.dynamic_tools?.map(t=>({name:t.name,definition:JSON.stringify(t,null,2)}))??null;
      result={sections:{},tools};return;
    }
    if(!result || raw.type!=='response_item')return;
    const p=raw.payload;
    if(p && typeof p==='object' && 'type' in p && p.type==='additional_tools')return;
    const v=developer.safeParse(p);if(!v.success){closed=true;return;}
    for(const b of v.data.content){
      size+=b.text.length;if(size>500000){closed=true;return;}
      const key=b.text.startsWith('<skills_instructions>') && b.text.trimEnd().endsWith('</skills_instructions>') && !('skills' in result.sections)?'skills':`developer:${++index}`;
      result.sections[key]=b.text;
    }
  }};
}
