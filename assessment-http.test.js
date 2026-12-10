import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieSession from 'cookie-session';
import {createPreviewMiddleware} from './preview.js';

test('HTTP preview carries bank settings through consent, retake access and CSV downloads',async()=>{
 const app=express();app.use(express.json());app.use(cookieSession({name:'test_session',keys:['test-only-preview-key'],sameSite:'lax'}));app.use(createPreviewMiddleware());
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+server.address().port;let cookie='';
 async function call(path,body){const response=await fetch(base+path,{method:body?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});if(path==='/api/preview/login')cookie=response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');assert.equal(response.ok,true,await response.clone().text());return response;}
 try{
  await call('/api/preview/login',{});
  const {test:bank}=await(await call('/api/teacher/tests',{title:'Econometrics bank',questions:[{text:'What does OLS stand for?',type:'text',options:[],correctIndex:-1,acceptedAnswers:['Ordinary least squares'],timeLimitSeconds:90},{text:'What does correlation measure?',options:['A relationship','Sample size'],correctIndex:0,timeLimitSeconds:45}],delivery:{questionsPerAttempt:1,shuffleQuestions:true,shuffleOptions:true}})).json();
  const room='/api/tests/'+bank.roomId;
  assert.equal((await(await call(room+'/info')).json()).test.questionCount,1);
  const first=(await(await call(room+'/attempt',{monitoringConsent:true})).json()).attempt;
  await call('/api/attempts/'+first.id+'/action',{kind:'focus_loss',index:0,answer:first.question.type==='text'?'Ordinary least squares':null});
  await call('/api/teacher/attempts/'+first.id+'/retake',{reason:'Approved after reviewing interruption'});
  assert.equal((await(await call(room+'/retake-access')).json()).retakeAvailable,true);
  const second=(await(await call(room+'/attempt',{monitoringConsent:true})).json()).attempt;
  assert.notEqual(first.id,second.id);assert.equal(second.attemptNumber,2);
  const summary=await call('/api/teacher/tests/'+bank._id+'/results.csv');assert.match(summary.headers.get('content-disposition'),/attachment/);assert.match(summary.headers.get('content-type'),/text\/csv/);const csv=await summary.text();assert.match(csv,/auto_submitted/);assert.match(csv,/active/);assert.match(csv,/Noon Preview/);
  const details=await call('/api/teacher/tests/'+bank._id+'/results.csv?details=answers');assert.equal((await details.text()).split('\r\n').length,3);
 }finally{server.closeIdleConnections();await new Promise(resolve=>server.close(resolve));}
});

test('chat creation requests finish with a saved test and repeated saves retain one room',async()=>{
 const {createTestWorkflow}=await import('./public/test-workflow.js');
 const app=express();app.use(express.json());app.use(cookieSession({name:'task_test_session',keys:['test-only-task-key'],sameSite:'lax'}));app.use(createPreviewMiddleware());
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+server.address().port;let cookie='';
 async function api(path,options={}){const r=await fetch(base+path,{method:options.body?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),...(options.body?{'Content-Type':'application/json'}:{})},body:options.body?JSON.stringify(options.body):undefined});if(path==='/api/preview/login')cookie=r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');if(!r.ok)throw Error((await r.json()).error);return r.headers.get('content-type').includes('json')?r.json():r.text();}
 try{
  await api('/api/preview/login',{body:{}});const stream=await api('/api/ai/chat',{body:{message:'Make a test with 2 mixed questions for econometrics.',language:'English'}});
  const chunk=stream.split('\n\n').filter(Boolean).map(line=>JSON.parse(line.replace(/^data: /,''))).find(data=>data.type==='token');
  const actions=JSON.parse(chunk.token.match(/```site-actions\s*([\s\S]*?)```/)[1]);assert.equal(actions[0].type,'create_test');assert.equal(actions[0].count,2);
  const workflow=createTestWorkflow({api,makeId:()=> 'http-workflow-123'});const saved=await workflow.create(actions[0],{requestId:'http-workflow-123'});assert.ok(saved.roomId);assert.equal(saved.questions.length,2);assert.deepEqual(saved.questions.map(q=>q.type),['choice','text']);
  assert.equal((await workflow.create(actions[0],{requestId:'http-workflow-123'})).roomId,saved.roomId);const listing=await api('/api/teacher/tests');assert.equal(listing.tests.length,2);
  assert.equal((await api('/api/tests/'+saved.roomId+'/info')).test.questionCount,2);
 }finally{server.closeIdleConnections();await new Promise(resolve=>server.close(resolve));}
});
