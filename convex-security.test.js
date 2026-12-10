import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {build} from 'esbuild';import {signingMessage} from './server-auth.js';import {newAttempt} from './assessment-model.js';
async function load(file){const r=await build({entryPoints:[file],bundle:true,write:false,platform:'node',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));}
const secret='test-guard-only';function proof(name,payload){const expiresAt=Date.now()+120000;return{expiresAt,signature:crypto.createHmac('sha256',secret).update(signingMessage(name,payload,expiresAt)).digest('hex')};}
test('database calls reject direct unsigned requests before reading questions, roles or keys',async()=>{const previous=process.env.PROFILE_WRITE_SECRET;process.env.PROFILE_WRITE_SECRET=secret;try{for(const[file,name,args]of [['tests','get',{id:'test'}],['admins','add',{telegramId:'attacker'}],['settings','get',{key:'GROQ_API_KEY'}],['ai','listRuns',{limit:10}]]){const mod=await load('convex/'+file+'.js');const ctx={db:new Proxy({},{get(){throw Error('Database accessed before authorization');}})};await assert.rejects(mod[name]._handler(ctx,args),/Server authorization required/);}const mod=await load('convex/tests.js');const payload={id:'test'};assert.deepEqual(await mod.get._handler({db:{get:async()=>({title:'Private test'})}},{...payload,_serverProof:proof('tests:get',payload)}),{title:'Private test'});}finally{if(previous===undefined)delete process.env.PROFILE_WRITE_SECRET;else process.env.PROFILE_WRITE_SECRET=previous;}});
test('signed attempt mutations enforce student and teacher ownership',async()=>{const previous=process.env.PROFILE_WRITE_SECRET;process.env.PROFILE_WRITE_SECRET=secret;try{const mod=await load('convex/attempts.js');let value={...newAttempt({_id:'test',title:'Private',teacherTelegramId:'teacher',questions:[{text:'Q',options:['A','B'],correctIndex:0}]},{telegramId:'student',fullName:'Student'},Date.now()),_id:'attempt',_creationTime:Date.now()};const ctx={db:{get:async()=>value,patch:async(id,patch)=>{value={...value,...patch};}}};const call=payload=>mod.act._handler(ctx,{payload,authorization:proof('attempts:act',payload)});await assert.rejects(call({id:'attempt',actorId:'outsider',action:{kind:'answer',index:0,answer:0}}),/Not your attempt/);await assert.rejects(call({id:'attempt',actorId:'other-teacher',isAdmin:false,action:{kind:'terminate'}}),/Not your test/);const result=await call({id:'attempt',actorId:'teacher',isAdmin:false,action:{kind:'terminate',reason:'Teacher review'}});assert.equal(result.status,'terminated');assert.equal(value.events[0].type,'teacher_ended');const unsigned={id:'attempt',actorId:'student',action:{kind:'heartbeat'}};await assert.rejects(mod.act._handler(ctx,{payload:unsigned,authorization:{expiresAt:Date.now()+10000,signature:'0'.repeat(64)}}),/Server authorization required/);}finally{if(previous===undefined)delete process.env.PROFILE_WRITE_SECRET;else process.env.PROFILE_WRITE_SECRET=previous;}});

test('retake grants are owner-only, consumed once and preserve both attempts and their snapshots',async()=>{
 const previous=process.env.PROFILE_WRITE_SECRET;process.env.PROFILE_WRITE_SECRET=secret;
 try{
  const mod=await load('convex/attempts.js');
  const testDoc={_id:'test',teacherTelegramId:'teacher',title:'Econometrics',questions:[{text:'Original',options:['Correct','Wrong'],correctIndex:0,timeLimitSeconds:60},{text:'Other',options:['Yes','No'],correctIndex:1,timeLimitSeconds:60}],delivery:{questionsPerAttempt:1,shuffleQuestions:true,shuffleOptions:true}};
  const docs=new Map([['test',testDoc]]);let serial=0;
  const ctx={db:{get:async id=>structuredClone(docs.get(id)||null),patch:async(id,patch)=>docs.set(id,{...docs.get(id),...structuredClone(patch)}),insert:async(table,value)=>{const id='attempt-'+(++serial);docs.set(id,{...structuredClone(value),_id:id,_creationTime:Date.now()});return id;},query:table=>({withIndex(name,fn){const filters=[];const q={eq(key,value){filters.push([key,value]);return q;}};fn(q);return{collect:async()=>[...docs.values()].filter(doc=>doc.testId&&filters.every(([key,value])=>doc[key]===value)).map(doc=>structuredClone(doc))};}})}};
  const call=(name,payload)=>mod[name]._handler(ctx,{payload,authorization:proof('attempts:'+name,payload)});
  const start=()=>call('start',{testId:'test',user:{telegramId:'student',fullName:'Aziza'}});
  const first=await start(),snapshot=JSON.stringify(docs.get(first.id).questionsSnapshot);assert.equal(first.questionCount,1);
  testDoc.questions[0].text='Edited later';testDoc.questions[1].text='Edited later';assert.equal((await start()).id,first.id);assert.equal(JSON.stringify(docs.get(first.id).questionsSnapshot),snapshot);
  await assert.rejects(call('allowRetake',{id:first.id,actorId:'teacher',reason:'Review approved'}),/End the active/);
  await call('act',{id:first.id,actorId:'student',action:{kind:'focus_loss',index:0,answer:0}});
  await assert.rejects(call('allowRetake',{id:first.id,actorId:'other-teacher',reason:'Review approved'}),/Not your test/);
  await assert.rejects(call('report',{testId:'test',actorId:'other-teacher'}),/Not your test/);
  assert.equal((await start()).id,first.id);
  await call('allowRetake',{id:first.id,actorId:'teacher',reason:'Review approved'});
  const eligible=await call('eligibility',{testId:'test',actorId:'student'});assert.equal(eligible.retakeAvailable,true);
  assert.equal((await call('eligibility',{testId:'test',actorId:'someone-else'})).retakeAvailable,false);
  const second=await start();assert.notEqual(second.id,first.id);assert.equal(second.attemptNumber,2);assert.equal((await start()).id,second.id);assert.equal(docs.get(second.id).previousAttemptId,first.id);assert.equal(docs.get(first.id).cheatingFlagged,true);assert.ok(docs.get(first.id).retakeAuthorization.consumedAt);assert.equal(JSON.stringify(docs.get(first.id).questionsSnapshot),snapshot);
  await assert.rejects(call('allowRetake',{id:first.id,actorId:'teacher',reason:'Replay grant'}),/Only the latest/);
  const report=await call('report',{testId:'test',actorId:'teacher'});assert.equal(report.length,2);
  const monitor=await call('monitor',{testId:'test',actorId:'teacher'});assert.equal(monitor.find(a=>a.id===first.id).isLatest,false);assert.equal(monitor.find(a=>a.id===second.id).isLatest,true);
 }finally{if(previous===undefined)delete process.env.PROFILE_WRITE_SECRET;else process.env.PROFILE_WRITE_SECRET=previous;}
});

test('creation retries return the same saved test, scoped to the teacher',async()=>{
 const previous=process.env.PROFILE_WRITE_SECRET;process.env.PROFILE_WRITE_SECRET=secret;
 try{const mod=await load('convex/tests.js');const docs=new Map();let inserts=0;
  const ctx={db:{get:async id=>docs.get(id),insert:async(table,value)=>{const id='test-'+(++inserts);docs.set(id,{...value,_id:id});return id;},query:()=>({withIndex(name,fn){const filters=[];const q={eq(key,value){filters.push([key,value]);return q;}};fn(q);return{unique:async()=>[...docs.values()].find(doc=>filters.every(([key,value])=>doc[key]===value))||null};}})}};
  const payload={teacherTelegramId:'teacher',creationRequestId:'workflow-123',title:'Econometrics',questions:[{text:'Question',options:['A','B'],correctIndex:0}]};
  const call=args=>mod.create._handler(ctx,{...args,_serverProof:proof('tests:create',args)});
  const a=await call(payload),b=await call(payload);assert.equal(a._id,b._id);assert.equal(a.roomId,b.roomId);assert.equal(inserts,1);
  const other=await call({...payload,teacherTelegramId:'other-teacher'});assert.notEqual(other._id,a._id);assert.equal(inserts,2);
 }finally{if(previous===undefined)delete process.env.PROFILE_WRITE_SECRET;else process.env.PROFILE_WRITE_SECRET=previous;}
});
