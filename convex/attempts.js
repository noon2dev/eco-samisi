import{mutation}from'./_generated/server';
import{v}from'convex/values';
import{newAttempt,applyAttemptAction,publicAttempt,advanceExpired,scoreAnswers}from'../assessment-model.js';
const proof=v.object({expiresAt:v.number(),signature:v.string()});
import{verifyServerProof}from'../server-auth.js';
const authorize=(operation,payload,authorization)=>verifyServerProof('attempts:'+operation,payload,authorization,process.env.PROFILE_WRITE_SECRET);
export const start=mutation({args:{payload:v.any(),authorization:proof},handler:async(ctx,{payload,authorization})=>{
 await authorize('start',payload,authorization);const test=await ctx.db.get(payload.testId);if(!test||!test.questions.length)throw new Error('Test not found.');
 const attempts=await ctx.db.query('testAttempts').withIndex('by_test_student',q=>q.eq('testId',test._id).eq('studentTelegramId',payload.user.telegramId)).collect();
 // One attempt per student and assessment; reconnects resume the same attempt.
 if(attempts.length){const attempt=attempts.sort((a,b)=>b.startedAt-a.startedAt)[0];const next=advanceExpired(attempt,Date.now());const{_id,_creationTime,...patch}=next;await ctx.db.patch(attempt._id,patch);return publicAttempt(next,Date.now());}
 const value=newAttempt(test,payload.user,Date.now());const id=await ctx.db.insert('testAttempts',value);return publicAttempt({...value,_id:id},Date.now());
}});
export const act=mutation({args:{payload:v.any(),authorization:proof},handler:async(ctx,{payload,authorization})=>{
 await authorize('act',payload,authorization);const attempt=await ctx.db.get(payload.id);if(!attempt)throw new Error('Attempt not found.');
 if(payload.action.kind==='terminate'){if(!payload.isAdmin&&attempt.teacherTelegramId!==payload.actorId)throw new Error('Not your test.');}
 else if(attempt.studentTelegramId!==payload.actorId)throw new Error('Not your attempt.');
 const next=applyAttemptAction(attempt,payload.action,Date.now());const {_id,_creationTime,...patch}=next;await ctx.db.patch(attempt._id,patch);return publicAttempt(next,Date.now());
}});
export const monitor=mutation({args:{payload:v.any(),authorization:proof},handler:async(ctx,{payload,authorization})=>{
 await authorize('monitor',payload,authorization);const test=await ctx.db.get(payload.testId);if(!test||(!payload.isAdmin&&test.teacherTelegramId!==payload.actorId))throw new Error('Not your test.');
 const attempts=await ctx.db.query('testAttempts').withIndex('by_test',q=>q.eq('testId',test._id)).collect();
 return Promise.all(attempts.map(async attempt=>{const next=advanceExpired(attempt,Date.now());if(next.status!==attempt.status||next.questionIndex!==attempt.questionIndex){const{_id,_creationTime,...patch}=next;await ctx.db.patch(attempt._id,patch);}const results=scoreAnswers(next.questionsSnapshot,next.answers);return{id:next._id,fullName:next.fullName,status:next.status,questionIndex:next.questionIndex,questionCount:next.questionsSnapshot.length,answeredCount:next.answers.filter(a=>a!==null&&a!=='').length,updatedAt:next.updatedAt,deadlineAt:next.deadlineAt,startedAt:next.startedAt,finishReason:next.finishReason||'',cheatingFlagged:!!next.cheatingFlagged,events:next.events,score:next.status==='active'?null:results.filter(r=>r.isCorrect).length,total:results.length};}));
}});
