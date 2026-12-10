import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAttemptQuestions,normalizeDelivery,newAttempt,applyAttemptAction,authorizeRetake,latestAttempt,summarizeAttempt,scoreAnswers} from './assessment-model.js';
import {csvCell,exportResults} from './assessment-results.js';
const bank=[0,1,2,3,4].map(i=>({text:'Question '+i,type:'choice',options:['Correct '+i,'Wrong '+i,'Other '+i],correctIndex:0,timeLimitSeconds:30+i}));
const assessment={_id:'test',teacherTelegramId:'teacher',title:'Econometrics',roomId:'ABC123',questions:bank,delivery:{questionsPerAttempt:3,shuffleQuestions:true,shuffleOptions:true}};
const student={telegramId:'student',fullName:'Aziza Karimova'};
const make=()=>({...newAttempt(assessment,student,1000,{random:()=>0}),_id:'first'});
test('random banks draw a subset without repeats and keep remapped answer keys correct',()=>{
 const original=JSON.stringify(assessment);const result=prepareAttemptQuestions(assessment,()=>0);
 assert.equal(result.length,3);assert.equal(new Set(result.map(q=>q.bankIndex)).size,3);
 for(const q of result){assert.equal(q.options[q.correctIndex],'Correct '+q.bankIndex);assert.equal(q.timeLimitSeconds,bank[q.bankIndex].timeLimitSeconds);}
 assert.equal(JSON.stringify(assessment),original);assert.notEqual(result[0].options,assessment.questions[result[0].bankIndex].options);
 assert.deepEqual(scoreAnswers(result,result.map(q=>q.correctIndex)).map(r=>r.isCorrect),[true,true,true]);
});
test('random subset selection can preserve bank order and written answers are not shuffled into choices',()=>{
 const selected=prepareAttemptQuestions({...assessment,delivery:{questionsPerAttempt:3,shuffleQuestions:false,shuffleOptions:false}},()=>0);
 assert.deepEqual(selected.map(q=>q.bankIndex),[1,2,3]);
 const written={text:'Write OLS',type:'text',options:[],correctIndex:-1,acceptedAnswers:['OLS'],timeLimitSeconds:60};
 const result=prepareAttemptQuestions({...assessment,questions:[written],delivery:{questionsPerAttempt:1,shuffleQuestions:true,shuffleOptions:true}},()=>0);
 assert.deepEqual(result[0].acceptedAnswers,['OLS']);assert.deepEqual(result[0].options,[]);assert.equal(result[0].correctIndex,-1);
});
test('bank edits do not change an existing attempt snapshot; invalid draw sizes are rejected',()=>{
 const copy={...assessment,questions:bank.map(q=>({...q,options:[...q.options]}))};const attempt=newAttempt(copy,student,1000,{random:()=>0});const original=JSON.stringify(attempt.questionsSnapshot);copy.questions.forEach(q=>{q.text='Changed';q.options[0]='Changed';});assert.equal(JSON.stringify(attempt.questionsSnapshot),original);
 for(const count of [0,-1,2.5,6])assert.throws(()=>normalizeDelivery({questionsPerAttempt:count},5));assert.throws(()=>normalizeDelivery({shuffleOptions:'true'},5));assert.equal(normalizeDelivery(undefined,5).questionsPerAttempt,5);
});
test('retakes require a finished attempt, an authorized teacher and a reason; old evidence is retained',()=>{
 const attempt=make();assert.throws(()=>authorizeRetake(attempt,{telegramId:'teacher'},'Connection failure',1100),/End the active/);
 const finished=applyAttemptAction(attempt,{kind:'focus_loss',index:0,answer:0},1200);
 assert.throws(()=>authorizeRetake(finished,{telegramId:'other'},'Connection failure',1300),/Not your test/);
 assert.throws(()=>authorizeRetake(finished,{telegramId:'teacher'},'',1300),/retake reason/);
 const granted=authorizeRetake(finished,{telegramId:'teacher'},'Approved after review',1300);
 assert.equal(granted.status,'auto_submitted');assert.equal(granted.cheatingFlagged,true);assert.equal(granted.answers[0],0);assert.equal(granted.retakeAuthorization.grantedBy,'teacher');assert.equal(granted.events.at(-1).type,'retake_authorized');assert.equal(finished.retakeAuthorization,undefined);
 assert.equal(authorizeRetake(granted,{telegramId:'teacher'},'Repeat request',1400).events.length,granted.events.length);
 const next={...newAttempt(assessment,student,1500,{attemptNumber:2,previousAttemptId:granted._id,random:()=>.5}),_id:'second'};assert.equal(next.attemptNumber,2);assert.equal(next.previousAttemptId,'first');assert.equal(next.cheatingFlagged,undefined);assert.equal(next.answers.every(v=>v===null),true);assert.equal(latestAttempt([next,granted])._id,'second');assert.equal(summarizeAttempt(granted,1400,false).retakeAvailable,false);
});
test('CSV quotes commas, line breaks and quotes, and neutralizes spreadsheet formulas',()=>{
 assert.equal(csvCell('Aziza, "Student"'),'"Aziza, ""Student"""');assert.equal(csvCell('one\ntwo'),'"one\ntwo"');for(const value of ['=SUM(1,2)',' +1','-2','@cmd','\t=1','\n=1'])assert.ok(csvCell(value).startsWith('"\''));
 const a={...applyAttemptAction(make(),{kind:'focus_loss',index:0,answer:0},1200),fullName:'=HYPERLINK("bad")'};const output=exportResults([a]);assert.ok(output.startsWith('\uFEFF'));assert.match(output,/"Attempt"/);assert.match(output,/"auto_submitted"/);assert.match(output,/"Yes"/);assert.ok(output.includes('"\'=HYPERLINK(""bad"")"'));assert.doesNotMatch(output,/studentTelegramId|PROFILE_WRITE_SECRET/);
});
test('detailed exports use each saved randomized answer key and exclude active attempts',()=>{
 const a=make(),answers=a.questionsSnapshot.map(q=>q.correctIndex);let done=a;for(let index=0;index<answers.length;index++)done=applyAttemptAction(done,{kind:'next',index,answer:answers[index]},1100+index);
 const csv=exportResults([done],true);assert.equal(csv.split('\r\n').length,5);for(const q of done.questionsSnapshot)assert.ok(csv.includes('"Correct '+q.bankIndex+'"'));assert.equal(exportResults([make()],true).split('\r\n').length,2);
});
