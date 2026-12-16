export function normalizeQuestion(question,index=0) {
  const text=String(question.text||'').trim();if(!text||text.length>4000)throw new Error(`Question ${index+1}: enter a question.`);
  const type=question.type==='text'?'text':question.type==='open'?'open':'choice';
  const timeLimitSeconds=Number(question.timeLimitSeconds??60);if(!Number.isInteger(timeLimitSeconds)||timeLimitSeconds<10||timeLimitSeconds>3600)throw new Error('Question time must be 10–3600 seconds.');
  if(type==='open'){
    const modelAnswer=String(question.modelAnswer||'').trim();if(!modelAnswer||modelAnswer.length>4000)throw new Error(`Question ${index+1}: enter a reference answer for AI grading.`);
    const rubric=String(question.rubric||'').trim();if(rubric.length>2000)throw new Error(`Question ${index+1}: grading guidance must be under 2000 characters.`);
    return{text,type,options:[],correctIndex:-1,modelAnswer,...(rubric?{rubric}:{}),timeLimitSeconds};
  }
  if(type==='text'){
    const acceptedAnswers=(question.acceptedAnswers||[]).map(a=>String(a).trim()).filter(Boolean);if(!acceptedAnswers.length)throw new Error(`Question ${index+1}: enter an accepted answer.`);
    return{text,type,options:[],correctIndex:-1,acceptedAnswers,timeLimitSeconds};
  }
  const options=(question.options||[]).map(o=>String(o).trim());const correctIndex=Number(question.correctIndex);
  if(options.length<2||options.length>8||options.some(o=>!o)||!Number.isInteger(correctIndex)||correctIndex<0||correctIndex>=options.length)throw new Error(`Question ${index+1}: check options and correct answer.`);
  return{text,type,options,correctIndex,timeLimitSeconds};
}
export function normalizeTextAnswer(value){return String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();}
const answered=value=>value!==null&&value!==undefined&&String(value).trim()!=='';
// Open answers earn 1, ½ or 0 points from an AI or teacher grade; other questions earn 1 or 0.
export function scoreAnswers(questions,answers,grades=[]){return questions.map((q,index)=>{
 if(q.type==='open'){const grade=grades?.[index];const points=grade?.status==='graded'?grade.score:0;return{index,isCorrect:points===1,points,selected:answers[index]??null,pending:answered(answers[index])&&!grade,grade:grade||null};}
 const isCorrect=q.type==='text'?(q.acceptedAnswers||[]).some(a=>normalizeTextAnswer(a)===normalizeTextAnswer(answers[index])):answered(answers[index])&&Number(answers[index])===q.correctIndex;
 return{index,isCorrect,points:isCorrect?1:0,selected:answers[index]??null};
});}
export function scoreTotal(results){return Math.round(results.reduce((sum,result)=>sum+result.points,0)*2)/2;}
export const GRADE_SCORES=[0,.5,1];
// Open questions that still need a grade. Empty answers are graded 0 without calling the AI.
export function ungradedOpenAnswers(attempt,{includeFailed=false}={}){
 if(attempt.status==='active')return[];
 return attempt.questionsSnapshot.map((question,index)=>({question,index,answer:attempt.answers[index]})).filter(({question,index})=>question.type==='open'&&(!attempt.grades?.[index]||(includeFailed&&attempt.grades[index].status==='failed'))).map(({question,index,answer})=>({index,question:question.text,modelAnswer:question.modelAnswer,rubric:question.rubric||'',answer:answered(answer)?String(answer):''}));
}
export function applyGrades(attempt,grades,by,now){
 if(attempt.status==='active')throw new Error('Grades can be set after the attempt finishes.');
 if(!['ai','teacher'].includes(by))throw new Error('Unknown grader.');
 const next={...attempt,grades:[...(attempt.grades||attempt.questionsSnapshot.map(()=>null))]};while(next.grades.length<next.questionsSnapshot.length)next.grades.push(null);
 for(const grade of grades||[]){
  const index=Number(grade?.index);if(!Number.isInteger(index)||next.questionsSnapshot[index]?.type!=='open')throw new Error('Only open questions can be graded.');
  // The AI never replaces a teacher's decision.
  if(by==='ai'&&next.grades[index]?.by==='teacher')continue;
  if(grade.status==='failed'){if(by==='ai')next.grades[index]={status:'failed',error:String(grade.error||'AI grading failed').slice(0,300),by,at:now};continue;}
  const score=Number(grade.score);if(!GRADE_SCORES.includes(score))throw new Error('Grade must be 0, 0.5 or 1.');
  next.grades[index]={status:'graded',score,feedback:String(grade.feedback||'').trim().slice(0,1000),by,at:now};
 }
 next.updatedAt=now;return next;
}
export function gradingState(attempt){const results=scoreAnswers(attempt.questionsSnapshot,attempt.answers,attempt.grades);const open=results.filter(r=>attempt.questionsSnapshot[r.index].type==='open');return open.some(r=>r.pending)?'pending':open.some(r=>r.grade?.status==='failed')?'needs_review':open.length?'graded':'none';}
export function publicQuestion(question,index){const type=question.type||'choice';return{index,text:question.text,type,options:type==='choice'?question.options:[],timeLimitSeconds:question.timeLimitSeconds||60};}
export function normalizeDelivery(delivery,bankSize){
 const input=delivery||{};const questionsPerAttempt=Number(input.questionsPerAttempt??bankSize);
 if(!Number.isInteger(questionsPerAttempt)||questionsPerAttempt<1||questionsPerAttempt>bankSize)throw Error('Questions per attempt must be between 1 and the question bank size.');
 for(const key of ['shuffleQuestions','shuffleOptions'])if(input[key]!==undefined&&typeof input[key]!=='boolean')throw Error('Randomization settings must be true or false.');
 return{questionsPerAttempt,shuffleQuestions:input.shuffleQuestions===true,shuffleOptions:input.shuffleOptions===true};
}
function shuffled(items,random){const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;}
export function prepareAttemptQuestions(test,random=Math.random){
 const settings=normalizeDelivery(test.delivery,test.questions.length);let chosen=test.questions.map((question,bankIndex)=>({...question,bankIndex,options:[...(question.options||[])],...(question.acceptedAnswers?{acceptedAnswers:[...question.acceptedAnswers]}:{})}));
 if(settings.questionsPerAttempt<chosen.length){chosen=shuffled(chosen,random).slice(0,settings.questionsPerAttempt);if(!settings.shuffleQuestions)chosen.sort((a,b)=>a.bankIndex-b.bankIndex);}
 else if(settings.shuffleQuestions)chosen=shuffled(chosen,random);
 if(settings.shuffleOptions)chosen=chosen.map(question=>{if(question.type==='text'||question.type==='open')return question;const indices=shuffled(question.options.map((_,index)=>index),random);return{...question,options:indices.map(index=>question.options[index]),correctIndex:indices.indexOf(question.correctIndex)};});
 return chosen;
}
// Teacher time controls. Extensions apply to the student's current question only.
export const TEACHER_TIME_ACTIONS=['extend','pause','resume'];
const MAX_REMAINING_MS=3*3600*1000;
export function remainingMs(attempt,now){return attempt.pausedAt?Math.max(0,attempt.pausedRemainingMs||0):Math.max(0,attempt.deadlineAt-now);}
export function normalizeTimeAction(input){
 const kind=String(input?.action||input?.kind||'');if(!TEACHER_TIME_ACTIONS.includes(kind))throw new Error('Choose extend, pause or resume.');
 if(kind!=='extend')return{kind};
 const minutes=Number(input.minutes);if(!Number.isInteger(minutes)||minutes<1||minutes>60)throw new Error('Add between 1 and 60 minutes.');
 return{kind,seconds:minutes*60};
}
function applyTimeAction(next,action,now){
 const questionIndex=next.questionIndex;
 if(action.kind==='pause'){if(next.pausedAt)return next;next.pausedRemainingMs=Math.max(0,next.deadlineAt-now);next.pausedAt=now;next.events.push({type:'paused',at:now,questionIndex});}
 else if(action.kind==='resume'){if(!next.pausedAt)return next;next.deadlineAt=now+(next.pausedRemainingMs||0);next.pausedAt=undefined;next.pausedRemainingMs=undefined;next.events.push({type:'resumed',at:now,questionIndex});}
 else{
  const seconds=Number(action.seconds);if(!Number.isInteger(seconds)||seconds<60||seconds>3600)throw new Error('Add between 1 and 60 minutes.');
  const added=Math.min(seconds*1000,Math.max(0,MAX_REMAINING_MS-remainingMs(next,now)));if(!added)throw new Error('This question already has the maximum remaining time.');
  if(next.pausedAt)next.pausedRemainingMs=(next.pausedRemainingMs||0)+added;else next.deadlineAt+=added;
  next.events.push({type:'time_extended',at:now,questionIndex,seconds:Math.round(added/1000)});
 }
 next.updatedAt=now;return next;
}
// Camera review signals reported by the student's browser. They inform teacher review and never change the score or end an attempt.
export const PROCTOR_SIGNALS=['multiple','absent','direction','gaze','talking','distance'];
const PROCTOR_EVENT_LIMIT=200;
const PROCTOR_WEIGHTS={multiple:3,absent:1,direction:1,gaze:1,talking:1.5,distance:.5};
export function summarizeProctoring(events=[]){
 const signals={};let score=0;
 for(const event of events){if(!event.type.startsWith('camera_'))continue;const signal=event.type.slice(7);if(!(signal in PROCTOR_WEIGHTS))continue;const entry=signals[signal]||(signals[signal]={count:0,seconds:0});entry.count++;entry.seconds+=event.seconds||0;score+=PROCTOR_WEIGHTS[signal]+(signal==='absent'?Math.floor((event.seconds||0)/30):0);}
 const level=score===0?'none':score<3?'low':score<8?'medium':'high';
 return{level,score:Math.round(score*10)/10,signals};
}
export function newAttempt(test,user,now,options={}){
 const questions=prepareAttemptQuestions(test,options.random||Math.random);
 return{testId:test._id,teacherTelegramId:test.teacherTelegramId,studentTelegramId:user.telegramId,fullName:user.fullName||[user.firstName,user.lastName].filter(Boolean).join(' ')||'Student',status:'active',questionIndex:0,answers:questions.map(()=>null),questionStartedAt:now,deadlineAt:now+(questions[0].timeLimitSeconds||60)*1000,startedAt:now,updatedAt:now,consentedAt:now,attemptNumber:options.attemptNumber||1,...(options.previousAttemptId?{previousAttemptId:options.previousAttemptId}:{}),focusViolations:0,events:[],questionsSnapshot:questions,title:test.title,roomId:test.roomId||''};
}
export function latestAttempt(attempts){return [...attempts].sort((a,b)=>(b.attemptNumber||1)-(a.attemptNumber||1)||b.startedAt-a.startedAt||String(b._id).localeCompare(String(a._id)))[0]||null;}
export function authorizeRetake(attempt,actor,reason,now){
 const value=advanceExpired(attempt,now);
 if(!actor.isAdmin&&value.teacherTelegramId!==actor.telegramId)throw Error('Not your test.');
 if(value.status==='active')throw Error('End the active attempt before allowing a retake.');
 const explanation=String(reason||'').trim();if(explanation.length<3||explanation.length>300)throw Error('Enter a retake reason between 3 and 300 characters.');
 if(value.retakeAuthorization&&!value.retakeAuthorization.consumedAt)return value;
 value.retakeAuthorization={grantedAt:now,grantedBy:actor.telegramId,reason:explanation};value.events.push({type:'retake_authorized',at:now,questionIndex:Math.min(value.questionIndex,value.questionsSnapshot.length-1)});value.updatedAt=now;return value;
}
export function summarizeAttempt(attempt,now,isLatest=true){const value=advanceExpired(attempt,now),results=scoreAnswers(value.questionsSnapshot,value.answers,value.grades);return{id:value._id,fullName:value.fullName,status:value.status,questionIndex:value.questionIndex,questionCount:value.questionsSnapshot.length,answeredCount:value.answers.filter(a=>a!==null&&a!=='').length,updatedAt:value.updatedAt,deadlineAt:value.deadlineAt,startedAt:value.startedAt,finishedAt:value.finishedAt||null,finishReason:value.finishReason||'',cheatingFlagged:!!value.cheatingFlagged,events:value.events,score:value.status==='active'?null:scoreTotal(results),total:results.length,grading:value.status==='active'?'none':gradingState(value),openAnswers:value.status==='active'?[]:results.filter(r=>value.questionsSnapshot[r.index].type==='open').map(r=>({index:r.index,question:value.questionsSnapshot[r.index].text,modelAnswer:value.questionsSnapshot[r.index].modelAnswer,answer:r.selected??'',grade:r.grade,pending:!!r.pending})),attemptNumber:value.attemptNumber||1,isLatest,retakeAvailable:!!(isLatest&&value.retakeAuthorization&&!value.retakeAuthorization.consumedAt),retakeReason:value.retakeAuthorization?.reason||'',paused:!!value.pausedAt,remainingMs:value.status==='active'?remainingMs(value,now):null,review:summarizeProctoring(value.events)};}
export function advanceExpired(attempt,now){
 const next={...attempt,answers:[...attempt.answers],events:attempt.events.map(event=>({...event}))};let changed=false;
 while(next.status==='active'&&!next.pausedAt&&now>=next.deadlineAt){
  const boundary=next.deadlineAt;next.events.push({type:'question_timeout',at:boundary,questionIndex:next.questionIndex});next.questionIndex++;changed=true;
  if(next.questionIndex>=next.questionsSnapshot.length){next.status='submitted';next.finishedAt=boundary;next.finishReason='time_expired';break;}
  next.questionStartedAt=boundary;next.deadlineAt=boundary+(next.questionsSnapshot[next.questionIndex].timeLimitSeconds||60)*1000;
 }
 if(changed)next.updatedAt=now;return next;
}
export function applyAttemptAction(attempt,action,now){
 let next=advanceExpired(attempt,now);if(next.status!=='active'){if(TEACHER_TIME_ACTIONS.includes(action.kind))throw new Error('This attempt has already finished.');return next;}
 if(TEACHER_TIME_ACTIONS.includes(action.kind))return applyTimeAction(next,action,now);
 if(next.pausedAt){
  // A paused attempt keeps its answers and time; leaving the page is logged for the teacher, not penalized.
  if(action.kind==='focus_loss'){next.events.push({type:'focus_loss_paused',at:now,questionIndex:next.questionIndex});next.updatedAt=now;return next;}
  if(action.kind==='proctor')return next;
  if(['answer','next','submit'].includes(action.kind))throw new Error('Your teacher paused this test. Wait for it to resume.');
 }
 if(action.kind==='proctor'){
  if(!PROCTOR_SIGNALS.includes(action.signal))throw new Error('Unknown camera signal.');
  const seconds=Number(action.seconds);if(!Number.isInteger(seconds)||seconds<1||seconds>600)throw new Error('Invalid camera signal duration.');
  if(next.events.filter(event=>event.type.startsWith('camera_')).length<PROCTOR_EVENT_LIMIT)next.events.push({type:'camera_'+action.signal,at:now,questionIndex:next.questionIndex,seconds});
 }else if(action.kind==='focus_loss'){
  if(Number.isInteger(action.index)&&action.index===next.questionIndex&&action.answer!==undefined)next.answers[action.index]=sanitizeAnswer(next.questionsSnapshot[action.index],action.answer);
  next.focusViolations++;next.cheatingFlagged=true;next.status='auto_submitted';next.finishReason='focus_loss';next.finishedAt=now;next.events.push({type:'focus_loss',at:now,questionIndex:next.questionIndex});
 }else if(action.kind==='terminate'){
  next.status='terminated';next.finishReason=String(action.reason||'Ended by teacher').slice(0,300);next.finishedAt=now;next.events.push({type:'teacher_ended',at:now,questionIndex:next.questionIndex});
 }else if(action.kind==='submit'){
  if(action.answer!==undefined)next.answers[next.questionIndex]=sanitizeAnswer(next.questionsSnapshot[next.questionIndex],action.answer);
  if(next.questionIndex!==next.questionsSnapshot.length-1)throw new Error('Finish the current question first.');next.status='submitted';next.finishedAt=now;next.finishReason='completed';
 }else if(action.kind==='answer'||action.kind==='next'){
  if(action.index!==next.questionIndex)throw new Error('This question is no longer active.');
  if(action.answer!==undefined)next.answers[next.questionIndex]=sanitizeAnswer(next.questionsSnapshot[next.questionIndex],action.answer);
  if(action.kind==='next'){
   next.questionIndex++;if(next.questionIndex>=next.questionsSnapshot.length){next.status='submitted';next.finishedAt=now;next.finishReason='completed';}
   else{next.questionStartedAt=now;next.deadlineAt=now+(next.questionsSnapshot[next.questionIndex].timeLimitSeconds||60)*1000;}
  }
 }else if(action.kind!=='heartbeat')throw new Error('Unsupported attempt action.');
 next.updatedAt=now;return next;
}
function sanitizeAnswer(question,value){if(value===null||value===undefined)return null;if(question.type==='text'||question.type==='open')return String(value).slice(0,question.type==='open'?8000:4000);if(!Number.isInteger(value)||value<0||value>=question.options.length)throw new Error('Invalid answer option.');return value;}
export function publicAttempt(attempt,now){
 const value=advanceExpired(attempt,now);const results=scoreAnswers(value.questionsSnapshot,value.answers,value.grades);const ended=value.status!=='active';
 return{id:value._id,testId:value.testId,status:value.status,title:value.title,roomId:value.roomId,questionIndex:value.questionIndex,questionCount:value.questionsSnapshot.length,attemptNumber:value.attemptNumber||1,retakeAvailable:!!(value.retakeAuthorization&&!value.retakeAuthorization.consumedAt),deadlineAt:value.deadlineAt,serverNow:now,answer:ended?null:value.answers[value.questionIndex],question:ended?null:publicQuestion(value.questionsSnapshot[value.questionIndex],value.questionIndex),answeredCount:value.answers.filter(a=>a!==null&&a!=='').length,cheatingFlagged:!!value.cheatingFlagged,finishReason:value.finishReason||'',paused:!ended&&!!value.pausedAt,remainingMs:ended?0:remainingMs(value,now),...(ended?{score:scoreTotal(results),total:results.length,grading:gradingState(value),answers:value.answers}: {})};
}
