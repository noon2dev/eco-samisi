export function normalizeGenerationInput(input={}) {
 const topic=String(input.topic||'').trim(),count=Number(input.count??5);
 if(topic.length<3||topic.length>500)throw Error('Enter a topic between 3 and 500 characters.');
 if(!Number.isInteger(count)||count<1||count>15)throw Error('Choose between 1 and 15 questions.');
 const language=({en:'English',english:'English',uz:'Uzbek',uzbek:'Uzbek',"o'zbek":'Uzbek',ru:'Russian',russian:'Russian'})[String(input.language||'English').toLowerCase()]||'English';
 const difficulty=({introductory:'Introductory',beginner:'Introductory',easy:'Introductory',intermediate:'Intermediate',medium:'Intermediate',advanced:'Advanced',hard:'Advanced'})[String(input.difficulty||'Intermediate').toLowerCase()]||'Intermediate';
 const format=({choice:'choice',multiple_choice:'choice','multiple-choice':'choice',mcq:'choice',text:'text',written:'text',open:'open',essay:'open',open_ended:'open','open-ended':'open',mixed:'mixed'})[String(input.format||'choice').toLowerCase()]||'choice';
 return{topic,count,language,difficulty,format};
}
export function validateGeneratedSet(data,count,format) {
 if(!data||typeof data.title!=='string'||!data.title.trim()||!Array.isArray(data.questions)||data.questions.length!==(count??data.questions.length)||!data.questions.length)throw Error('The assistant returned an incomplete question set. Please try again.');
 if(new Set(data.questions.map(q=>String(q?.text||'').trim().replace(/\s+/g,' ').toLowerCase())).size!==data.questions.length)throw Error('The question set contains duplicate questions. Please try again.');
 if(format==='text'&&data.questions.some(q=>q.type!=='text')||format==='open'&&data.questions.some(q=>q.type!=='open')||format==='choice'&&data.questions.some(q=>q.type==='text'||q.type==='open')||format==='mixed'&&data.questions.length>1&&(!data.questions.some(q=>q.type==='text')||!data.questions.some(q=>q.type!=='text')))throw Error('The assistant returned the wrong answer format. Please try again.');
 for(const q of data.questions){
  if(!q?.text?.trim())throw Error('The assistant returned an incomplete question set. Please try again.');
  if(q.timeLimitSeconds!==undefined&&(!Number.isInteger(q.timeLimitSeconds)||q.timeLimitSeconds<10||q.timeLimitSeconds>3600))throw Error('Question time must be 10–3600 seconds.');
  if(q.type==='open'){if(typeof q.modelAnswer!=='string'||!q.modelAnswer.trim())throw Error('Open questions need a reference answer.');}
  else if(q.type==='text'){if(!Array.isArray(q.acceptedAnswers)||!q.acceptedAnswers.length||q.acceptedAnswers.some(a=>typeof a!=='string'||!a.trim()))throw Error('Written questions need an accepted answer.');}
  else if(!Array.isArray(q.options)||q.options.length<2||q.options.length>8||q.options.some(o=>typeof o!=='string'||!o.trim())||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>=q.options.length)throw Error('The assistant returned an invalid answer option. Please try again.');
 }
 return data;
}
export async function requestJson(path,{body,signal,method}={}) {
 const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();const timer=setTimeout(abort,75000);
 try{
  const response=await fetch(path,{method:method||(body?'POST':'GET'),headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:controller.signal,credentials:'same-origin'});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(data?.error||`Request failed (${response.status}).`);
  if(!data)throw Error('The server returned an unreadable response. Please try again.');return data;
 }catch(e){if(controller.signal.aborted&&!signal?.aborted)throw Error('The request timed out. Please try again.');throw e;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
export function createTestWorkflow({api=requestJson,makeId=()=>crypto.randomUUID(),onStatus=()=>{}}={}){
 let draft=null,draftOwner=null,saveId=null,saving=null,savingId=null;
 const jobs=new Map();
 async function teacher(){const {user}=await api('/api/me');if(!(user?.isTeacher||user?.isAdmin))throw Error('Teacher access is required to create a test.');return user;}
 async function generate(input,{signal}={}){
  const request=normalizeGenerationInput(input);draft=null;draftOwner=null;saveId=null;const user=await teacher();onStatus('Preparing your question set…');
  let data=await api('/api/ai/questions',{body:request,signal});
  if(data.isPreview&&request.format!=='choice')data={...data,questions:data.questions.map((q,index)=>request.format==='open'?{text:q.text,type:'open',options:[],correctIndex:-1,modelAnswer:q.options[q.correctIndex],timeLimitSeconds:Math.max(q.timeLimitSeconds||60,180)}:request.format==='text'||index%2===1?{text:q.text,type:'text',options:[],correctIndex:-1,acceptedAnswers:[q.options[q.correctIndex]],timeLimitSeconds:q.timeLimitSeconds||60}:q)};
  validateGeneratedSet(data,request.count,request.format);draft=data;draftOwner=String(user.telegramId);saveId=makeId();return data;
 }
 async function save({signal,requestId=saveId,set=draft,owner=draftOwner}={}){
  if(saving){if(requestId!==savingId)throw Error('Another test is being saved. Wait for it to finish.');return saving;}
  validateGeneratedSet(set);if(!requestId)throw Error('Generate a question set before saving.');
  savingId=requestId;
  saving=(async()=>{
   const user=await teacher();if(String(user.telegramId)!==String(owner))throw Error('This draft belongs to another account. Generate a new question set.');
   if(signal?.aborted)throw new DOMException('Stopped','AbortError');onStatus('Saving your test…');
   const data=await api('/api/teacher/tests',{body:{title:set.title,description:set.description||'',questions:set.questions,creationRequestId:requestId},signal});
   if(!data.test?._id||!data.test?.roomId)throw Error('The server did not confirm a saved test. Please try again.');
   onStatus('Test saved. Your room code is ready.');return data.test;
  })();
  try{return await saving;}finally{saving=null;savingId=null;}
 }
 async function create(input,{signal,requestId=makeId()}={}){
  let job=jobs.get(requestId);if(!job){job={input:JSON.stringify(normalizeGenerationInput(input))};jobs.set(requestId,job);}
  if(job.input!==JSON.stringify(normalizeGenerationInput(input)))throw Error('This creation request belongs to a different question set.');
  if(job.result)return job.result;if(job.pending)return job.pending;
  job.pending=(async()=>{if(!job.set){job.set=await generate(input,{signal});job.owner=draftOwner;}job.result=await save({signal,requestId,set:job.set,owner:job.owner});return job.result;})();
  try{return await job.pending;}finally{job.pending=null;}
 }
 return{generate,save,create,teacher,getDraft:()=>draft,getDraftOwner:()=>draftOwner,getRequestId:()=>saveId};
}
