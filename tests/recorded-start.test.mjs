import test from 'node:test';
import assert from 'node:assert/strict';
import {codexStart} from '../lib/codex-start.ts';
import {firstCommands} from '../lib/start-commands.ts';
const meta=(payload)=>({type:'session_meta',payload:{id:'session',...payload}});
const msg=(role,text)=>({type:'response_item',payload:{role,type:'message',content:[{type:'input_text',text}]}});
test('Codex includes only initial developer blocks, skills and declared dynamic tools',()=>{
 const c=codexStart('session');const skills='<skills_instructions>abc</skills_instructions>';
 for(const r of [meta({dynamic_tools:[{name:'read',description:'read',inputSchema:{},localOnlySecret:123}]}),msg('developer','abc'),msg('developer',skills),msg('user','private'),msg('developer','late')])c.accept(r);
 assert.deepEqual(c.value.sections,{'developer:1':'abc',skills});assert.equal(c.value.tools[0].name,'read');assert.ok(!c.value.tools[0].definition.includes('localOnlySecret'));
});
test('Codex requires matching session and distinguishes missing vs empty tools',()=>{
 for(const h of [meta({id:'wrong'}), meta({forked_from_id:'p'})]){const c=codexStart('session');c.accept(h);c.accept(msg('developer','no'));assert.equal(c.value,null);}
 for(const [h,tools] of [[meta({}),null],[meta({dynamic_tools:[]}),[]]]){const c=codexStart('session');c.accept(h);assert.deepEqual(c.value.tools,tools);}
});
test('advertised commands are launch metadata only, not tools or subsequent turn updates',()=>{
 const commands=[{name:'a',description:'b'}];const event={type:'thread/extensionState/updated',data:{kind:'bb/provider-commands',payload:{commands}}};
 assert.deepEqual(firstCommands([event]),commands);assert.equal(firstCommands([{type:'item/started',data:{}},event]),null);assert.equal(firstCommands([]),null);
});
