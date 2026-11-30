import test from 'node:test';
import assert from 'node:assert/strict';
import {claudeCatalog} from '../lib/claude-catalog.ts';
const attachment={type:'skill_listing',isInitial:true,content:'- bb-global-skills:one: one\n- two: two',names:['bb-global-skills:one','two'],skillCount:2};
const row=(type,props={})=>({sessionId:'s',type,...props});
const listing=row('attachment',{attachment});
const blob=row('api-request-blob',{hash:'blob',message:{role:'system',content:[{type:'text',text:`unrelated private text\n${attachment.content}\nmore private text`}]}});
function collect(...rows){const c=claudeCatalog('s');for(const r of rows)c.accept(r);return c.value;}
test('returns only the exact listing; confirms it against system text referenced by the first request',()=>{
 assert.deepEqual(collect(listing,blob,row('api-request',{tail:['blob']})),{text:attachment.content,count:2,bbCount:1,inRequest:true});
});
test('unreferenced blobs, foreign sessions and later requests cannot confirm inclusion',()=>{
 for(const b of [{...blob,sessionId:'other'},{...blob,message:{...blob.message,role:'user'}},{...blob,hash:'unreferenced'}])assert.equal(collect(listing,b,row('api-request',{tail:['blob']}),blob,row('api-request',{tail:['blob']})).inRequest,false);
 assert.equal(collect(listing).inRequest,false);
});
test('missing, late, noninitial and sidechain listings stay unknown rather than zero',()=>{
 for(const first of [row('assistant'),row('api-request')])assert.equal(collect(first,listing),null);
 for(const invalid of [{...listing,sessionId:'x'},{...listing,isSidechain:true},{...listing,attachment:{...attachment,isInitial:false}}])assert.equal(collect(invalid),null);
 assert.equal(collect({...listing,attachment:{...attachment,names:[],skillCount:0,content:''}}).count,0);
});
