import { experimental_defineHostEntry } from '@get-bb/plugin-sdk/host';
import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { codexStart } from './lib/codex-start';
import { claudeCatalog } from './lib/claude-catalog';
import { firstSample, hostContract } from './lib/start-meter';

// Read only a bounded prefix on the session machine. Never return raw transcript rows or file paths.
export default experimental_defineHostEntry({ contract:hostContract, handlers:{
  async first_input({provider,session,startedAt}, ctx) {
    let file:string|undefined;
    try {
      if(provider==='pi') file=join(process.env.BB_PI_BRIDGE_SESSION_DIR || resolve(ctx.experimental_paths.dataDir,'../../provider-pi/bridge-data/sessions'),`${session}.jsonl`);
      if(provider==='claude-code') {
        const root=join(process.env.CLAUDE_CONFIG_DIR || join(homedir(),'.claude'),'projects');
        const { access }=await import('node:fs/promises');
        for(const d of await readdir(root,{withFileTypes:true})) {
          if(!d.isDirectory()) continue;
          const candidate=join(root,d.name,`${session}.jsonl`);
          try {await access(candidate);file=candidate;break;} catch { /* not this project */ }
        }
      }
      if(provider==='codex') {
        const root=join(process.env.CODEX_HOME || join(homedir(),'.codex'),'sessions');
        for(const delta of [0,-1,1]) {
          const dir=join(root,...new Date(startedAt+delta*86400000).toISOString().slice(0,10).split('-'));
          const name=(await readdir(dir).catch(()=>[] as string[])).find(n=>n.startsWith('rollout-') && n.endsWith(`-${session}.jsonl`));
          if(name){file=join(dir,name);break;}
        }
      }
      if(!file) return null;
      const stream=createReadStream(file,{end:8*1024*1024-1,signal:ctx.signal});
      try {
        const lines=createInterface({input:stream,crlfDelay:Infinity});
        const catalog=provider==='claude-code'?claudeCatalog(session):null;
        const codex=provider==='codex'?codexStart(session):null;
        for await(const line of lines){
          if(!line.trim())continue;
          const record:unknown=JSON.parse(line);
          catalog?.accept(record);
          codex?.accept(record);
          const usage=firstSample(provider,session,record);
          if(usage!==undefined)return {usage,catalog:catalog?.value??null,recorded:codex?.value??null};
        }
        if(catalog?.value || codex?.value)return {usage:null,catalog:catalog?.value??null,recorded:codex?.value??null};
      } finally {stream.destroy();}
    } catch { /* Missing, unreadable, truncated or unsupported session file. */ }
    return null;
  },
} });
