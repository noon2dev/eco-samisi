import {scoreAnswers} from './assessment-model.js';
// Quote every cell and neutralize spreadsheet formulas, including values with leading whitespace.
export function csvCell(value){let text=String(value??'');if(/^[\s\uFEFF]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}
export function csvDocument(rows){return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';}
const date=value=>value?new Date(value).toISOString():'';
export function exportResults(attempts,details=false){
 if(!details)return csvDocument([['Full name','Room','Assessment','Attempt','Status','Answered','Total','Score','Percent','Focus flag','Started (UTC)','Finished (UTC)','Finish reason','Retake authorized','Retake reason'],...attempts.map(a=>[a.fullName,a.roomId,a.title,a.attemptNumber||1,a.status,a.answers.filter(v=>v!==null&&v!=='').length,a.questionsSnapshot.length,a.status==='active'?'':scoreAnswers(a.questionsSnapshot,a.answers).filter(r=>r.isCorrect).length,a.status==='active'?'':Math.round(100*scoreAnswers(a.questionsSnapshot,a.answers).filter(r=>r.isCorrect).length/a.questionsSnapshot.length),a.cheatingFlagged?'Yes':'No',date(a.startedAt),date(a.finishedAt),a.finishReason||'',a.retakeAuthorization&&!a.retakeAuthorization.consumedAt?'Yes':'No',a.retakeAuthorization?.reason||''])]);
 const rows=[['Full name','Room','Assessment','Attempt','Status','Question position','Bank question','Question','Type','Time limit (seconds)','Answer','Accepted answer / key','Correct']];
 for(const a of attempts){if(a.status==='active')continue;const scores=scoreAnswers(a.questionsSnapshot,a.answers);a.questionsSnapshot.forEach((q,index)=>{const value=a.answers[index];const answer=q.type==='text'?(value??''):(Number.isInteger(value)?q.options[value]:'');rows.push([a.fullName,a.roomId,a.title,a.attemptNumber||1,a.status,index+1,(q.bankIndex??index)+1,q.text,q.type||'choice',q.timeLimitSeconds||60,answer,q.type==='text'?(q.acceptedAnswers||[]).join(' | '):q.options[q.correctIndex],scores[index].isCorrect?'Yes':'No']);});}
 return csvDocument(rows);
}
