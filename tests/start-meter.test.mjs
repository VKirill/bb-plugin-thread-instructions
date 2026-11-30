import test from 'node:test';
import assert from 'node:assert/strict';
import {firstSample} from '../lib/start-meter.ts';
const session='sample';
const claude=usage=>({type:'assistant',sessionId:session,message:{role:'assistant',usage}});
test('Claude counts uncached input, cache read and creation; excludes output',()=>{
 assert.deepEqual(firstSample('claude-code',session,claude({input_tokens:2,cache_read_input_tokens:19791,cache_creation_input_tokens:28811,output_tokens:158})),{input:48604,read:19791,write:28811});
 assert.equal(firstSample('claude-code',session,{...claude({input_tokens:9}),isSidechain:true}),undefined);
 assert.equal(firstSample('claude-code',session,claude({output_tokens:100})),null);
 assert.equal(firstSample('claude-code','different',claude({input_tokens:2})),null);
});
test('Pi excludes output even if the provider reports total tokens',()=>{
 assert.deepEqual(firstSample('pi',session,{type:'message',message:{role:'assistant',usage:{input:10,cacheRead:8,cacheWrite:4,totalTokens:200}}}),{input:22,read:8,write:4});
 assert.equal(firstSample('pi',session,{type:'message',message:{role:'user'}}),undefined);
});
test('Codex cache is already included; later totals do not stand in for first input',()=>{
 const row=(total,last)=>({type:'event_msg',payload:{type:'token_count',info:{total_token_usage:total,last_token_usage:last}}});
 const one={input_tokens:251,cached_input_tokens:200,output_tokens:51};
 assert.deepEqual(firstSample('codex',session,row(one,one)),{input:251,read:200,write:null});
 assert.equal(firstSample('codex',session,row({...one,input_tokens:5000},one)),null);
});
