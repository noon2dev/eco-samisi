import test from 'node:test';import assert from 'node:assert/strict';
import {readBlendshapes,faceWidth,createSignalTracker} from './public/proctor-signals.js';
import {newAttempt,applyAttemptAction,summarizeAttempt,summarizeProctoring} from './assessment-model.js';
import {exportResults} from './assessment-results.js';

const shapes=values=>Object.entries(values).map(([categoryName,score])=>({categoryName,score}));
const facing={count:1,yaw:0,pitch:0,gazeX:0,gazeDown:0,jawOpen:0,faceWidth:.3};
function run(tracker,samples,step=500,start=0){const episodes=[];samples.forEach((sample,i)=>episodes.push(...tracker.update(sample,start+i*step)));return episodes;}

test('blendshapes give eye direction and ignore blinks',()=>{
 const left=readBlendshapes(shapes({eyeLookOutLeft:.8,eyeLookInRight:.8}));assert.ok(left.gazeX>.5);
 const right=readBlendshapes(shapes({eyeLookInLeft:.8,eyeLookOutRight:.8}));assert.ok(right.gazeX<-.5);
 assert.equal(readBlendshapes(shapes({eyeLookDownLeft:.9,eyeLookDownRight:.9,eyeBlinkLeft:.9,eyeBlinkRight:.9})).gazeDown,0);
 assert.deepEqual(readBlendshapes(undefined),{gazeX:0,gazeDown:0,jawOpen:0});
 assert.ok(Math.abs(faceWidth([{x:.2},{x:.5},{x:.35}])-.3)<1e-9);assert.equal(faceWidth([]),null);
});

test('short glances are ignored; sustained eye movement away is reported once it ends',()=>{
 const tracker=createSignalTracker();
 assert.deepEqual(run(tracker,[{...facing,gazeX:.7},{...facing,gazeX:.7},facing]),[],'one second is a glance');
 const episodes=run(createSignalTracker(),[...Array(8).fill({...facing,gazeDown:.8}),facing]);
 assert.deepEqual(episodes,[{signal:'gaze',seconds:4}]);
});

test('another person is reported quickly; a turned head is not double-counted as eye movement',()=>{
 assert.deepEqual(run(createSignalTracker(),[...Array(4).fill({...facing,count:2}),facing]),[{signal:'multiple',seconds:2}]);
 const turned=run(createSignalTracker(),[...Array(8).fill({...facing,yaw:40,gazeX:.9}),facing]);
 assert.deepEqual(turned.map(e=>e.signal),['direction']);
});

test('talking needs repeated mouth movement, not one open mouth',()=>{
 const open=run(createSignalTracker(),[...Array(12).fill({...facing,jawOpen:.6}),facing]);
 assert.equal(open.length,0);
 const speech=Array.from({length:14},(_,i)=>({...facing,jawOpen:i%2?.05:.55}));
 const episodes=run(createSignalTracker(),[...speech,...Array(9).fill(facing)]);
 assert.equal(episodes[0].signal,'talking');assert.ok(episodes[0].seconds>=4);
});

test('long incidents are reported in 30-second parts and flushed when the camera stops',()=>{
 const tracker=createSignalTracker();const absent={count:0};
 const episodes=run(tracker,Array(70).fill(absent),1000);
 assert.deepEqual(episodes,[{signal:'absent',seconds:30},{signal:'absent',seconds:30}]);
 assert.deepEqual(tracker.flush(75000),[{signal:'absent',seconds:15}]);
 assert.deepEqual(tracker.flush(80000),[]);
});

const assessment={_id:'t',teacherTelegramId:'teacher',title:'Econometrics',roomId:'R1',questions:[{text:'Q',type:'choice',options:['A','B'],correctIndex:0,timeLimitSeconds:600}]};
const make=()=>({...newAttempt(assessment,{telegramId:'s',fullName:'Aziza'},0),_id:'a'});

test('camera signals are stored for review without ending the attempt or touching the score',()=>{
 let attempt=make();
 attempt=applyAttemptAction(attempt,{kind:'proctor',signal:'multiple',seconds:6},1000);
 attempt=applyAttemptAction(attempt,{kind:'proctor',signal:'gaze',seconds:4},2000);
 assert.equal(attempt.status,'active');assert.equal(attempt.cheatingFlagged,undefined);
 assert.deepEqual(attempt.events.map(e=>[e.type,e.seconds]),[['camera_multiple',6],['camera_gaze',4]]);
 const review=summarizeAttempt(attempt,3000).review;
 assert.equal(review.level,'medium');assert.deepEqual(review.signals.multiple,{count:1,seconds:6});
 assert.throws(()=>applyAttemptAction(attempt,{kind:'proctor',signal:'phone',seconds:5},4000),/Unknown/);
 assert.throws(()=>applyAttemptAction(attempt,{kind:'proctor',signal:'gaze',seconds:0},4000),/duration/);
 const paused=applyAttemptAction(applyAttemptAction(make(),{kind:'pause'},1000),{kind:'proctor',signal:'gaze',seconds:5},2000);
 assert.equal(paused.events.filter(e=>e.type.startsWith('camera_')).length,0,'paused time is not reviewed');
});

test('review levels scale with incidents and storage is capped',()=>{
 assert.equal(summarizeProctoring([]).level,'none');
 assert.equal(summarizeProctoring([{type:'camera_gaze',seconds:3}]).level,'low');
 assert.equal(summarizeProctoring(Array(3).fill({type:'camera_multiple',seconds:5})).level,'high');
 assert.equal(summarizeProctoring([{type:'focus_loss'}]).level,'none');
 let attempt=make();for(let i=0;i<205;i++)attempt=applyAttemptAction(attempt,{kind:'proctor',signal:'distance',seconds:5},1000+i);
 assert.equal(attempt.events.length,200);
});

test('the CSV summary includes the camera review level and incidents',()=>{
 const attempt=applyAttemptAction(make(),{kind:'proctor',signal:'talking',seconds:8},1000);
 const csv=exportResults([attempt]);
 assert.match(csv,/"Camera review","Camera incidents"/);assert.match(csv,/"low","Talking ×1 \(8s\)"/);
});
