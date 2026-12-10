export function normalizeQuestion(question,index=0) {
  const text=String(question.text||'').trim();if(!text||text.length>4000)throw new Error(`Question ${index+1}: enter a question.`);
  const type=question.type==='text'?'text':'choice';
  const timeLimitSeconds=Number(question.timeLimitSeconds??60);if(!Number.isInteger(timeLimitSeconds)||timeLimitSeconds<10||timeLimitSeconds>3600)throw new Error('Question time must be 10–3600 seconds.');
  if(type==='text'){
    const acceptedAnswers=(question.acceptedAnswers||[]).map(a=>String(a).trim()).filter(Boolean);if(!acceptedAnswers.length)throw new Error(`Question ${index+1}: enter an accepted answer.`);
    return{text,type,options:[],correctIndex:-1,acceptedAnswers,timeLimitSeconds};
  }
  const options=(question.options||[]).map(o=>String(o).trim());const correctIndex=Number(question.correctIndex);
  if(options.length<2||options.length>8||options.some(o=>!o)||!Number.isInteger(correctIndex)||correctIndex<0||correctIndex>=options.length)throw new Error(`Question ${index+1}: check options and correct answer.`);
  return{text,type,options,correctIndex,timeLimitSeconds};
}
export function normalizeTextAnswer(value){return String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();}
export function scoreAnswers(questions,answers){return questions.map((q,index)=>({index,isCorrect:q.type==='text'?(q.acceptedAnswers||[]).some(a=>normalizeTextAnswer(a)===normalizeTextAnswer(answers[index])):answers[index]!==null&&answers[index]!==undefined&&Number(answers[index])===q.correctIndex,selected:answers[index]??null}));}
export function publicQuestion(question,index){return{index,text:question.text,type:question.type||'choice',options:question.type==='text'?[]:question.options,timeLimitSeconds:question.timeLimitSeconds||60};}
export function newAttempt(test,user,now){return{testId:test._id,teacherTelegramId:test.teacherTelegramId,studentTelegramId:user.telegramId,fullName:user.fullName||[user.firstName,user.lastName].filter(Boolean).join(' ')||'Student',status:'active',questionIndex:0,answers:test.questions.map(()=>null),questionStartedAt:now,deadlineAt:now+(test.questions[0].timeLimitSeconds||60)*1000,startedAt:now,updatedAt:now,consentedAt:now,focusViolations:0,events:[],questionsSnapshot:test.questions,title:test.title,roomId:test.roomId||''};}
export function advanceExpired(attempt,now){
 const next={...attempt,answers:[...attempt.answers],events:attempt.events.map(event=>({...event}))};let changed=false;
 while(next.status==='active'&&now>=next.deadlineAt){
  const boundary=next.deadlineAt;next.events.push({type:'question_timeout',at:boundary,questionIndex:next.questionIndex});next.questionIndex++;changed=true;
  if(next.questionIndex>=next.questionsSnapshot.length){next.status='submitted';next.finishedAt=boundary;next.finishReason='time_expired';break;}
  next.questionStartedAt=boundary;next.deadlineAt=boundary+(next.questionsSnapshot[next.questionIndex].timeLimitSeconds||60)*1000;
 }
 if(changed)next.updatedAt=now;return next;
}
export function applyAttemptAction(attempt,action,now){
 let next=advanceExpired(attempt,now);if(next.status!=='active')return next;
 if(action.kind==='focus_loss'){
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
function sanitizeAnswer(question,value){if(value===null||value===undefined)return null;if(question.type==='text')return String(value).slice(0,4000);if(!Number.isInteger(value)||value<0||value>=question.options.length)throw new Error('Invalid answer option.');return value;}
export function publicAttempt(attempt,now){
 const value=advanceExpired(attempt,now);const results=scoreAnswers(value.questionsSnapshot,value.answers);const ended=value.status!=='active';
 return{id:value._id,testId:value.testId,status:value.status,title:value.title,roomId:value.roomId,questionIndex:value.questionIndex,questionCount:value.questionsSnapshot.length,deadlineAt:value.deadlineAt,serverNow:now,answer:ended?null:value.answers[value.questionIndex],question:ended?null:publicQuestion(value.questionsSnapshot[value.questionIndex],value.questionIndex),answeredCount:value.answers.filter(a=>a!==null&&a!=='').length,cheatingFlagged:!!value.cheatingFlagged,finishReason:value.finishReason||'',...(ended?{score:results.filter(r=>r.isCorrect).length,total:results.length,answers:value.answers}: {})};
}
