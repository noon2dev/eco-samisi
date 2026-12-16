import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {build} from 'esbuild';
import {newAttempt,applyAttemptAction,advanceExpired,publicAttempt,summarizeAttempt,normalizeTimeAction} from './assessment-model.js';
import {signingMessage} from './server-auth.js';

const assessment={_id:'test1',teacherTelegramId:'teacher',title:'Econometrics',roomId:'ABC123',questions:[{text:'Q1',type:'choice',options:['A','B'],correctIndex:0,timeLimitSeconds:60},{text:'Q2',type:'choice',options:['A','B'],correctIndex:1,timeLimitSeconds:30}]};
const make=()=>({...newAttempt(assessment,{telegramId:'student',fullName:'Aziza'},0),_id:'attempt1'});

test('time actions are validated as whole minutes between 1 and 60',()=>{
 assert.deepEqual(normalizeTimeAction({action:'extend',minutes:2}),{kind:'extend',seconds:120});
 assert.deepEqual(normalizeTimeAction({action:'pause'}),{kind:'pause'});
 for(const minutes of [0,61,1.5,'x'])assert.throws(()=>normalizeTimeAction({action:'extend',minutes}));
 assert.throws(()=>normalizeTimeAction({action:'terminate'}));
});

test('extending adds minutes to the current question only',()=>{
 const extended=applyAttemptAction(make(),{kind:'extend',seconds:120},10000);
 assert.equal(extended.deadlineAt,180000);assert.equal(extended.events.at(-1).type,'time_extended');assert.equal(extended.events.at(-1).seconds,120);
 const next=applyAttemptAction(extended,{kind:'next',index:0,answer:0},20000);
 assert.equal(next.deadlineAt,50000,'the next question keeps its own limit');
});

test('pausing freezes the clock, blocks answers and resumes with the saved time',()=>{
 const paused=applyAttemptAction(make(),{kind:'pause'},20000);
 assert.equal(paused.pausedRemainingMs,40000);
 const later=advanceExpired(paused,500000);assert.equal(later.status,'active');assert.equal(later.questionIndex,0,'no timeout while paused');
 const view=publicAttempt(paused,500000);assert.equal(view.paused,true);assert.equal(view.remainingMs,40000);
 assert.throws(()=>applyAttemptAction(paused,{kind:'answer',index:0,answer:1},30000),/paused/);
 assert.equal(applyAttemptAction(paused,{kind:'pause'},30000).pausedAt,20000,'pausing twice keeps the first pause');
 const extended=applyAttemptAction(paused,{kind:'extend',seconds:60},30000);assert.equal(extended.pausedRemainingMs,100000);
 const resumed=applyAttemptAction(extended,{kind:'resume'},600000);
 assert.equal(resumed.pausedAt,undefined);assert.equal(resumed.deadlineAt,700000);assert.equal(publicAttempt(resumed,600000).paused,false);
 assert.equal(summarizeAttempt(resumed,650000).remainingMs,50000);
});

test('leaving the page while paused is logged without ending the attempt',()=>{
 const paused=applyAttemptAction(make(),{kind:'pause'},1000);
 const left=applyAttemptAction(paused,{kind:'focus_loss',index:0,answer:0},2000);
 assert.equal(left.status,'active');assert.equal(left.cheatingFlagged,undefined);assert.equal(left.events.at(-1).type,'focus_loss_paused');
});

test('finished attempts reject time actions instead of reporting success',()=>{
 const ended=applyAttemptAction(make(),{kind:'terminate',reason:'Done'},1000);
 assert.throws(()=>applyAttemptAction(ended,{kind:'extend',seconds:60},2000),/already finished/);
 assert.equal(applyAttemptAction(ended,{kind:'heartbeat'},2000).status,'terminated');
});

const secret='time-guard';
function proof(name,payload){const expiresAt=Date.now()+120000;return{expiresAt,signature:crypto.createHmac('sha256',secret).update(signingMessage(name,payload,expiresAt)).digest('hex')};}
async function load(file){const r=await build({entryPoints:[file],bundle:true,write:false,platform:'node',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));}

test('only the test owner can change time, for one student or the whole class',async()=>{
 const previous=process.env.PROFILE_WRITE_SECRET;process.env.PROFILE_WRITE_SECRET=secret;
 try{
  const mod=await load('convex/attempts.js');const now=Date.now();
  const docs=new Map([['test1',{...assessment}],['a1',{...newAttempt(assessment,{telegramId:'s1',fullName:'One'},now),_id:'a1'}],['a2',{...newAttempt(assessment,{telegramId:'s2',fullName:'Two'},now),_id:'a2',status:'submitted'}]]);
  const ctx={db:{get:async id=>structuredClone(docs.get(id)||null),patch:async(id,patch)=>{const merged={...docs.get(id),...structuredClone(patch)};for(const key of Object.keys(patch))if(patch[key]===undefined)delete merged[key];docs.set(id,merged);},query:()=>({withIndex(name,fn){const filters=[];const q={eq(k,v){filters.push([k,v]);return q;}};fn(q);return{collect:async()=>[...docs.values()].filter(d=>d.testId&&filters.every(([k,v])=>d[k]===v))};}})}};
  const call=(name,payload)=>mod[name]._handler(ctx,{payload,authorization:proof('attempts:'+name,payload)});
  await assert.rejects(call('act',{id:'a1',actorId:'s1',action:{kind:'extend',seconds:600}}),/Not your test/);
  await assert.rejects(call('actAll',{testId:'test1',actorId:'other',action:{kind:'pause'}}),/Not your test/);
  await assert.rejects(call('actAll',{testId:'test1',actorId:'teacher',action:{kind:'terminate'}}),/Unsupported/);
  const before=docs.get('a1').deadlineAt;
  await call('act',{id:'a1',actorId:'teacher',action:{kind:'extend',seconds:120}});assert.equal(docs.get('a1').deadlineAt,before+120000);
  assert.deepEqual(await call('actAll',{testId:'test1',actorId:'teacher',action:{kind:'pause'}}),{updated:1});
  assert.ok(docs.get('a1').pausedAt);assert.equal(docs.get('a2').pausedAt,undefined,'finished attempts are untouched');
  await call('actAll',{testId:'test1',actorId:'teacher',action:{kind:'resume'}});assert.equal('pausedAt' in docs.get('a1'),false);
 }finally{if(previous===undefined)delete process.env.PROFILE_WRITE_SECRET;else process.env.PROFILE_WRITE_SECRET=previous;}
});
