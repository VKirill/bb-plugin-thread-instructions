import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPiStart } from '../lib/pi-start.ts';

const system = {role:'system', sections:{skills:'one',project_context:'two',custom:'more'},content:'',toolsAdded:[{name:'read',parameters:{type:'object'}}]};
function message(m,providerId='pi') { return {type:'provider/unhandled',data:{rawType:'sdk/message_start',providerId,rawEvent:{params:{message:{type:'message_start',message:m}}}}}; }

test('keeps exact recorded sections, extra text and tool definitions separately',()=>{
 const value=firstPiStart([message({...system,content:[{type:'text',text:'abc'}]})]);
 assert.deepEqual(value.sections,system.sections);assert.equal(value.content,'abc');assert.deepEqual(JSON.parse(value.tools[0].definition),system.toolsAdded[0]);
});
test('never substitutes late system patches or non-Pi messages',()=>{
 for(const first of [{type:'turn/completed'}, {type:'item/started'}, message({role:'user',content:'private'}), message(system,'other')]) assert.equal(firstPiStart([first,message(system)]),null);
 assert.equal(firstPiStart([]),null);
});
