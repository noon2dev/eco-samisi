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
 if(settings.shuffleOptions)chosen=chosen.map(question=>{if(question.type==='text')return question;const indices=shuffled(question.options.map((_,index)=>index),random);return{...question,options:indices.map(index=>question.options[index]),correctIndex:indices.indexOf(question.correctIndex)};});
 return chosen;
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
export function summarizeAttempt(attempt,now,isLatest=true){const value=advanceExpired(attempt,now),results=scoreAnswers(value.questionsSnapshot,value.answers);return{id:value._id,fullName:value.fullName,status:value.status,questionIndex:value.questionIndex,questionCount:value.questionsSnapshot.length,answeredCount:value.answers.filter(a=>a!==null&&a!=='').length,updatedAt:value.updatedAt,deadlineAt:value.deadlineAt,startedAt:value.startedAt,finishedAt:value.finishedAt||null,finishReason:value.finishReason||'',cheatingFlagged:!!value.cheatingFlagged,events:value.events,score:value.status==='active'?null:results.filter(r=>r.isCorrect).length,total:results.length,attemptNumber:value.attemptNumber||1,isLatest,retakeAvailable:!!(isLatest&&value.retakeAuthorization&&!value.retakeAuthorization.consumedAt),retakeReason:value.retakeAuthorization?.reason||''};}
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
 return{id:value._id,testId:value.testId,status:value.status,title:value.title,roomId:value.roomId,questionIndex:value.questionIndex,questionCount:value.questionsSnapshot.length,attemptNumber:value.attemptNumber||1,retakeAvailable:!!(value.retakeAuthorization&&!value.retakeAuthorization.consumedAt),deadlineAt:value.deadlineAt,serverNow:now,answer:ended?null:value.answers[value.questionIndex],question:ended?null:publicQuestion(value.questionsSnapshot[value.questionIndex],value.questionIndex),answeredCount:value.answers.filter(a=>a!==null&&a!=='').length,cheatingFlagged:!!value.cheatingFlagged,finishReason:value.finishReason||'',...(ended?{score:results.filter(r=>r.isCorrect).length,total:results.length,answers:value.answers}: {})};
}
