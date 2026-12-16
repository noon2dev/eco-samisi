(() => {
  const STYLE_ID = 'agent-actions-style';
  let stopped=false, activeController=null, activeRun=null;
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .agent-cursor { position: fixed; top: 24px; left: 24px; width: 22px; height: 22px; z-index: 999999; pointer-events: none; transition: transform .45s cubic-bezier(.2,.8,.2,1), opacity .2s; opacity: 0; filter: drop-shadow(0 2px 6px rgba(0,0,0,.25)); }
      .agent-cursor.visible { opacity: 1; }
      .agent-cursor svg { width: 100%; height: 100%; display: block; }
      .agent-click-ring { position: fixed; width: 28px; height: 28px; margin-left: -14px; margin-top: -14px; border: 2px solid #cc785c; border-radius: 50%; z-index: 999998; pointer-events: none; animation: agent-ring .55s ease-out forwards; }
      @keyframes agent-ring { from { transform: scale(.4); opacity: .9; } to { transform: scale(1.8); opacity: 0; } }
      .agent-confirm { position: fixed; inset: 0; z-index: 1000000; display: grid; place-items: center; padding: 20px; background: rgba(15,23,28,.45); backdrop-filter: blur(3px); animation: agent-fade .18s ease-out; }
      .agent-confirm-card { width: min(440px, 100%); background: #fff; color: #141413; border-radius: 16px; padding: 22px; box-shadow: 0 24px 60px rgba(0,0,0,.25); display: grid; gap: 10px; }
      .agent-confirm-card .agent-confirm-eyebrow { margin: 0; font-size: .75rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #b4542f; }
      .agent-confirm-card h3 { margin: 0; font-size: 1.1rem; line-height: 1.35; }
      .agent-confirm-card .agent-confirm-detail { margin: 0; color: #4b5560; white-space: pre-line; word-break: break-word; }
      .agent-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
      .agent-confirm-card .agent-confirm-ok { background: #b42318; border-color: #b42318; color: #fff; }
      .agent-confirm-card .agent-confirm-ok:hover { background: #912018; }
      @keyframes agent-fade { from { opacity: 0; } to { opacity: 1; } }
      .agent-highlight { outline: 2px solid #cc785c !important; outline-offset: 3px; border-radius: 6px; transition: outline-color .2s; }
    `;
    document.head.appendChild(style);
  }

  function getCursor() {
    let c = document.getElementById('agent-cursor');
    if (c) return c;
    ensureStyle();
    c = document.createElement('div');
    c.id = 'agent-cursor';
    c.className = 'agent-cursor';
    c.innerHTML = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 3L19 12L12 13L9 20L5 3Z" fill="#141413" stroke="#faf9f5" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    return c;
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  async function moveTo(x, y) {
    const c = getCursor();
    c.classList.add('visible');
    c.style.transform = `translate(${Math.max(0, x)}px, ${Math.max(0, y)}px)`;
    await sleep(480);
  }

  async function moveToElement(el) {
    const r = el.getBoundingClientRect();
    const x = r.left + Math.min(r.width * 0.5, 40);
    const y = r.top + Math.min(r.height * 0.5, 20);
    await moveTo(x, y);
    return { x, y };
  }

  function clickRing(x, y) {
    const ring = document.createElement('div');
    ring.className = 'agent-click-ring';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    document.body.appendChild(ring);
    setTimeout(() => ring.remove(), 600);
  }

  function highlight(el) {
    el.classList.add('agent-highlight');
    setTimeout(() => el.classList.remove('agent-highlight'), 1400);
  }

  function findElement(target) {
    if (!target) return null;
    if (target.selector) {
      try { const el = document.querySelector(target.selector); if (el) return el; } catch {}
    }
    if (target.text) {
      const wanted = String(target.text).toLowerCase().trim();
      const els = Array.from(document.querySelectorAll('button,a,input,label,[role="button"],[role="menuitem"]'));
      const found = els.find(el => (el.textContent || el.value || el.placeholder || '').toLowerCase().replace(/\s+/g,' ').trim().includes(wanted));
      if (found) return found;
    }
    return null;
  }

  const builderIds=new Set(['open-question-builder','close-question-builder','question-topic','question-count','question-difficulty','question-language','question-format','generate-questions','use-question-draft','save-generated-test']);
  const editorIds=new Set(['new-test-btn','test-title','test-desc','add-question-btn','save-test-btn','questions-per-attempt','shuffle-questions','shuffle-options']);
  // ---- Typed workspace actions. They call the same server routes as the page buttons, so the server still checks
  // teacher, administrator and test ownership. The assistant only refers to tests and students by name; the runner
  // resolves them and refuses ambiguous matches instead of guessing.
  let currentUser=null;
  const t=text=>window.I18n?.t(text)??text;
  const TYPED=['update_test','open_test','open_monitor','extend_time','pause_time','resume_time','set_grade','export_results','delete_test','end_attempt','allow_retake','add_teacher','remove_teacher','set_ai_limits'];
  async function api(path,{method='GET',body}={}){
    const response=await fetch(path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:activeController?.signal});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||('Request failed ('+response.status+').'));return data;
  }
  const norm=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
  function pick(items,wanted,label,fields){
    const key=norm(wanted);if(!key)throw Error('Say which '+label+' to use.');
    const exact=items.filter(item=>fields(item).some(field=>norm(field)===key));if(exact.length===1)return exact[0];
    const matches=exact.length?exact:items.filter(item=>fields(item).some(field=>norm(field).includes(key)));if(matches.length===1)return matches[0];
    if(!matches.length)throw Error('No '+label+' matches "'+wanted+'".');
    throw Error('Several '+label+'s match "'+wanted+'": '+matches.slice(0,5).map(item=>fields(item)[0]).join(', ')+'. Please be more specific.');
  }
  const testName=test=>'"'+test.title+'"'+(test.roomId?' ('+test.roomId+')':'');
  async function findTest(ref){const{tests=[]}=await api('/api/teacher/tests');return pick(tests,ref,'test',test=>[test.title,test.roomId||'',test._id]);}
  async function findStudent(test,ref,{active=false}={}){
    const{participants=[]}=await api('/api/teacher/tests/'+encodeURIComponent(test._id)+'/monitor');
    const list=participants.filter(p=>p.isLatest!==false&&(!active||p.status==='active'));
    return pick(list,ref,active?'student currently taking '+testName(test):'student in '+testName(test),p=>[p.fullName,p.id]);
  }
  const wholeClass=ref=>ref===undefined||ref===null||['','all','everyone','class','whole class','all students'].includes(norm(ref));
  const duration=seconds=>seconds%60?Math.floor(seconds/60)+' min '+seconds%60+' s':seconds/60+' min';
  function secondsFrom(item){const seconds=item.seconds!==undefined?Number(item.seconds):Math.round(Number(item.minutes)*60);if(!Number.isInteger(seconds)||seconds<10||seconds>3600)throw Error('Question time must be 10–3600 seconds.');return seconds;}
  // A confirmation drawn by the page, never by the assistant: it names the resolved target and needs a real click.
  function confirmAction(title,detail){
    return new Promise((resolve,reject)=>{
      ensureStyle();const overlay=document.createElement('div');overlay.className='agent-confirm';
      overlay.innerHTML='<div class="agent-confirm-card" role="alertdialog" aria-modal="true"><p class="agent-confirm-eyebrow"></p><h3></h3><p class="agent-confirm-detail"></p><div class="agent-confirm-actions"><button type="button" class="secondary" data-choice="cancel"></button><button type="button" class="agent-confirm-ok" data-choice="ok"></button></div></div>';
      overlay.querySelector('.agent-confirm-eyebrow').textContent=t('The assistant is asking for your confirmation');
      overlay.querySelector('h3').textContent=title;overlay.querySelector('.agent-confirm-detail').textContent=detail||'';
      overlay.querySelector('[data-choice="cancel"]').textContent=t('Cancel');overlay.querySelector('[data-choice="ok"]').textContent=t('Confirm');
      const signal=activeController?.signal;
      const finish=ok=>{overlay.remove();signal?.removeEventListener('abort',onAbort);ok?resolve():reject(new DOMException('Cancelled','AbortError'));};
      const onAbort=()=>finish(false);signal?.addEventListener('abort',onAbort);
      overlay.addEventListener('click',event=>{const choice=event.target.closest('[data-choice]')?.dataset.choice;if(!choice||!event.isTrusted)return;finish(choice==='ok');});
      document.getElementById('agent-cursor')?.classList.remove('visible');document.body.append(overlay);overlay.querySelector('[data-choice="cancel"]').focus();
    }).finally(()=>getCursor().classList.add('visible'));
  }
  const done=message=>({kind:'done',message});
  async function onTeacherPage(action,remaining,workflowId){if(location.pathname!=='/teacher.html')return navigate('/teacher.html',[action,...remaining],workflowId);await workspace();return null;}
  async function performTyped(type,action,remaining,workflowId){
    if(['add_teacher','remove_teacher','set_ai_limits'].includes(type)&&!currentUser?.isAdmin)throw Error('Only administrators can change this.');
    if(type==='set_ai_limits'){
      const current=await api('/api/admin/settings');const body={dailyLimit:action.dailyLimit??current.dailyLimit,sessionDurationMinutes:action.sessionDurationMinutes??current.sessionDurationMinutes};
      for(const[key,min,max]of[['dailyLimit',1,5000],['sessionDurationMinutes',5,1440]])if(!Number.isInteger(Number(body[key]))||body[key]<min||body[key]>max)throw Error(key==='dailyLimit'?'The daily AI limit must be 1–5000 requests.':'The AI session length must be 5–1440 minutes.');
      const saved=await api('/api/admin/settings/ai-limits',{method:'POST',body});return done('AI limits: '+saved.dailyLimit+' requests a day, sessions of '+saved.sessionDurationMinutes+' min.');
    }
    if(type==='add_teacher'||type==='remove_teacher'){
      const{users=[]}=await api('/api/admin/users');const user=pick(users,action.user,'user',u=>[u.fullName||[u.firstName,u.lastName].filter(Boolean).join(' ')||u.username||String(u.telegramId),String(u.telegramId),u.username||'']);
      const name=user.fullName||[user.firstName,user.lastName].filter(Boolean).join(' ')||String(user.telegramId);
      if(type==='add_teacher'){if(user.isTeacher)return done(name+' already has teacher access.');await confirmAction(t('Give teacher access?'),name+' · Telegram ID '+user.telegramId+'\n'+t('They will be able to create tests, supervise students and use the AI studio.'));await api('/api/admin/teachers',{method:'POST',body:{telegramId:String(user.telegramId)}});return done('Teacher access given to '+name+'.');}
      if(!user.isTeacher)return done(name+' does not have teacher access.');if(String(user.telegramId)===String(currentUser.telegramId))throw Error('You cannot remove your own teacher access here.');
      await confirmAction(t('Remove teacher access?'),name+' · Telegram ID '+user.telegramId+'\n'+t('Their tests stay saved, but they can no longer open the teacher workspace.'));
      await api('/api/admin/teachers/'+encodeURIComponent(user.telegramId),{method:'DELETE'});return done('Teacher access removed from '+name+'.');
    }
    if(type==='open_test'||type==='open_monitor'){
      const moved=await onTeacherPage(action,remaining,workflowId);if(moved)return moved;const test=await findTest(action.test);
      if(type==='open_test'){window.TeacherWorkspace.open(test);document.getElementById('editor-card')?.scrollIntoView({behavior:'smooth',block:'start'});return done('Opened '+testName(test)+' in the editor.');}
      window.openTestMonitor(test);return done('Opened the live monitor for '+testName(test)+'.');
    }
    const test=await findTest(action.test);const id=encodeURIComponent(test._id);
    if(type==='update_test'){
      const next={title:test.title,description:test.description||'',questions:test.questions.map(q=>({...q})),delivery:{...(test.delivery||{questionsPerAttempt:test.questions.length,shuffleQuestions:false,shuffleOptions:false})}};
      const allQuestions=next.delivery.questionsPerAttempt>=test.questions.length,changes=[];
      if(action.title!==undefined){next.title=String(action.title);changes.push('title "'+next.title+'"');}
      if(action.description!==undefined){next.description=String(action.description);changes.push('description');}
      for(const item of action.editQuestions||[]){const index=Number(item.number)-1;if(!next.questions[index])throw Error('Question '+item.number+' does not exist.');const{number,...fields}=item;next.questions[index]={...next.questions[index],...(fields.question||fields)};changes.push('question '+item.number+' edited');}
      if(action.allMinutes!==undefined||action.allSeconds!==undefined){const seconds=secondsFrom({minutes:action.allMinutes,seconds:action.allSeconds});next.questions.forEach(q=>{q.timeLimitSeconds=seconds;});changes.push('every question '+duration(seconds));}
      for(const item of action.questionTimes||[]){const q=next.questions[Number(item.number)-1];if(!q)throw Error('Question '+item.number+' does not exist.');q.timeLimitSeconds=secondsFrom(item);changes.push('question '+item.number+' '+duration(q.timeLimitSeconds));}
      const removing=[...new Set((action.removeQuestions||[]).map(Number))].sort((a,b)=>b-a);
      for(const number of removing)if(!next.questions[number-1])throw Error('Question '+number+' does not exist.');
      const removedText=removing.map(number=>number+'. '+next.questions[number-1].text.slice(0,80)).reverse();
      for(const number of removing)next.questions.splice(number-1,1);
      for(const question of action.addQuestions||[])next.questions.push(question);
      if(action.addQuestions?.length)changes.push((action.addQuestions.length)+' question(s) added');
      if(removing.length)changes.push(removing.length+' question(s) removed');
      if(action.questionsPerAttempt!==undefined){next.delivery.questionsPerAttempt=Number(action.questionsPerAttempt);changes.push(next.delivery.questionsPerAttempt+' questions per attempt');}
      else if(allQuestions||next.delivery.questionsPerAttempt>next.questions.length)next.delivery.questionsPerAttempt=next.questions.length;
      for(const key of ['shuffleQuestions','shuffleOptions'])if(action[key]!==undefined){next.delivery[key]=action[key]===true;changes.push((key==='shuffleQuestions'?'shuffle questions ':'shuffle options ')+(action[key]===true?'on':'off'));}
      if(!changes.length)throw Error('Tell the assistant what to change in '+testName(test)+'.');
      if(!next.questions.length)throw Error('A test needs at least one question.');
      if(removing.length)await confirmAction(t('Remove questions from this test?')+' '+testName(test),removedText.join('\n')+'\n\n'+t('Removed questions cannot be restored.'));
      await api('/api/teacher/tests/'+id,{method:'PUT',body:next});
      if(location.pathname==='/teacher.html')window.TeacherWorkspace?.reload?.();
      return done('Updated '+testName(test)+': '+changes.join(', ')+'.');
    }
    if(type==='export_results'){const link=document.createElement('a');link.href='/api/teacher/tests/'+id+'/results.csv'+(action.details?'?details=answers':'');link.download='';document.body.append(link);link.click();link.remove();return done('Downloading '+(action.details?'detailed answers':'results')+' for '+testName(test)+'.');}
    if(type==='delete_test'){
      await confirmAction(t('Delete this test?')+' '+testName(test),test.questions.length+' '+t('questions')+'\n'+t('The test and its room code are removed for good. This cannot be undone.'));
      await api('/api/teacher/tests/'+id,{method:'DELETE'});if(location.pathname==='/teacher.html')window.TeacherWorkspace?.reload?.();return done('Deleted '+testName(test)+'.');
    }
    if(['extend_time','pause_time','resume_time'].includes(type)){
      const kind={extend_time:'extend',pause_time:'pause',resume_time:'resume'}[type],body={action:kind,...(kind==='extend'?{minutes:Number(action.minutes)}:{})};
      if(kind==='extend'&&(!Number.isInteger(body.minutes)||body.minutes<1||body.minutes>60))throw Error('Add between 1 and 60 minutes.');
      if(wholeClass(action.student)){
        if(kind==='pause')await confirmAction(t('Pause the whole class?')+' '+testName(test),t('Every student taking this test stops until you resume. Their time is kept.'));
        const result=await api('/api/teacher/tests/'+id+'/time',{method:'POST',body});
        return done({extend:'Added '+body.minutes+' min for',pause:'Paused',resume:'Resumed'}[kind]+' '+result.updated+' student(s) in '+testName(test)+'.');
      }
      const student=await findStudent(test,action.student,{active:true});
      await api('/api/teacher/attempts/'+encodeURIComponent(student.id)+'/time',{method:'POST',body});
      return done({extend:'Added '+body.minutes+' min for',pause:'Paused',resume:'Resumed'}[kind]+' '+student.fullName+' in '+testName(test)+'.');
    }
    const student=await findStudent(test,action.student);const attemptId=encodeURIComponent(student.id);
    if(type==='set_grade'){
      const answer=(student.openAnswers||[]).find(a=>a.index===Number(action.number)-1);if(!answer)throw Error('Question '+action.number+' is not an open answer in '+student.fullName+"'s attempt.");
      const score=Number(action.score);if(![0,0.5,1].includes(score))throw Error('Grade must be 0, 0.5 or 1.');
      await api('/api/teacher/attempts/'+attemptId+'/grade',{method:'POST',body:{index:answer.index,score,feedback:String(action.feedback??answer.grade?.feedback??'')}});
      return done('Graded question '+action.number+' for '+student.fullName+': '+score+' point(s).');
    }
    if(type==='end_attempt'){
      if(student.status!=='active')throw Error(student.fullName+' is not taking '+testName(test)+' right now.');
      const reason=String(action.reason||'Ended by the teacher').slice(0,300);
      await confirmAction(t('End this attempt now?')+' '+student.fullName,testName(test)+'\n'+t('Reason')+': '+reason+'\n'+t('The student is stopped immediately and scored on the answers given so far.'));
      await api('/api/teacher/attempts/'+attemptId+'/end',{method:'POST',body:{reason}});return done('Ended '+student.fullName+"'s attempt.");
    }
    if(type==='allow_retake'){
      const reason=String(action.reason||'Retake allowed by the teacher').slice(0,300);
      await confirmAction(t('Allow one retake?')+' '+student.fullName,testName(test)+'\n'+t('Reason')+': '+reason+'\n'+t('The previous attempt stays in the results.'));
      await api('/api/teacher/attempts/'+attemptId+'/retake',{method:'POST',body:{reason}});return done('Allowed '+student.fullName+' one retake of '+testName(test)+'.');
    }
    throw Error('Unsupported website action: '+type);
  }
  function cancelled(){if(stopped)throw new DOMException('Stopped','AbortError');}
  async function ready(getter,description){const deadline=Date.now()+20000;while(Date.now()<deadline){cancelled();const value=getter();if(value)return value;await sleep(100);}throw Error('Timed out waiting for '+description+'.');}
  async function workspace(){const value=await ready(()=>window.TeacherWorkspace,'the teacher editor');let timer;try{await Promise.race([value.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('The teacher editor did not finish loading.')),30000);})]);}finally{clearTimeout(timer);}cancelled();return value;}
  function remember(actions,workflowId){sessionStorage.setItem('agentPendingActions',JSON.stringify({actions,workflowId,expiresAt:Date.now()+600000}));}
  function navigate(url,remaining,workflowId){const target=new URL(url,location.origin);const pages=['/','/ai.html','/teacher.html',...(currentUser?.isAdmin?['/admin.html']:[])];if(target.origin!==location.origin||!pages.includes(target.pathname))throw Error('This assistant can navigate within the teacher workspace only.');remember(remaining,workflowId);location.href=target.pathname+target.search;return{kind:'navigation'};}
  async function perform(action,remaining,workflowId,index){
    cancelled();const type=String(action?.type||'').toLowerCase();
    if(TYPED.includes(type))return performTyped(type,action,remaining,workflowId);
    if(!['create_test','generate_questions','navigate','wait','scroll','click','open','type','fill'].includes(type))throw Error('Unsupported website action: '+type);
    if(['create_test','generate_questions'].includes(type)){
      if(location.pathname!=='/ai.html')return navigate('/ai.html',[action,...remaining],workflowId);
      const builder=await ready(()=>window.QuestionBuilder,'the question builder');
      if(type==='create_test'){const test=await builder.create(action,{requestId:workflowId+'-'+index,signal:activeController.signal});return{kind:'test',testId:test._id,roomId:test.roomId,title:test.title};}
      const draft=await builder.generate(action);return{kind:'draft',count:draft.questions.length,title:draft.title};
    }
    if(type==='navigate')return navigate(String(action.url||'/'),remaining,workflowId);
    if(type==='wait'){await sleep(Math.max(0,Math.min(5000,Number(action.ms)||500)));cancelled();return{kind:'wait'};}
    const targetId=String(action.selector||'').replace(/^#/,'');
    if(builderIds.has(targetId)&&location.pathname!=='/ai.html')return navigate('/ai.html',[action,...remaining],workflowId);
    if(editorIds.has(targetId)&&location.pathname!=='/teacher.html')return navigate('/teacher.html',[action,...remaining],workflowId);
    if(editorIds.has(targetId)||String(action.selector||'').startsWith('#questions-editor')){
      const editor=await workspace();
      if(['test-title','test-desc','add-question-btn'].includes(targetId)&&document.getElementById('editor-card').classList.contains('hidden'))editor.open();
    }
    if(type==='scroll'){const el=findElement(action);if(!el)throw Error('Element not found: '+(action.selector||action.text||''));el.scrollIntoView({behavior:'smooth',block:'center'});return{kind:'scroll'};}
    const el=await ready(()=>{const node=findElement(action);return node&&!node.disabled&&!node.hidden&&!node.closest('.hidden,[hidden]')?node:null;},action.selector||action.text||'the requested control');
    if(!builderIds.has(el.id)&&!editorIds.has(el.id)&&!el.id.startsWith('check-generated-')&&!el.closest('#questions-editor'))throw Error('This action requires direct teacher control.');
    if(el.matches('button.danger,.danger'))throw Error('This action requires direct teacher control.');
    el.scrollIntoView({behavior:'smooth',block:'center'});const{x,y}=await moveToElement(el);cancelled();highlight(el);
    if(['type','fill'].includes(type)){
      if(!['INPUT','TEXTAREA','SELECT'].includes(el.tagName))throw Error('This control does not accept text.');
      const value=String(action.value??action.text??'');
      if(el.tagName==='SELECT'){
        const aliases={medium:'Intermediate',easy:'Introductory',beginner:'Introductory',hard:'Advanced',uz:'Uzbek',ru:'Russian',en:'English',multiple_choice:'choice','multiple-choice':'choice',mcq:'choice',written:'text'};const wanted=aliases[value.toLowerCase()]||value;
        const option=Array.from(el.options).find(o=>o.value.toLowerCase()===wanted.toLowerCase()||o.textContent.trim().toLowerCase()===value.toLowerCase());if(!option)throw Error('Unsupported option: '+value);el.value=option.value;
      }else el.value=value;
      el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return{kind:'fill'};
    }
    if(!['click','open'].includes(type))throw Error('Unsupported website action: '+type);
    clickRing(x,y);
    if(el.id==='generate-questions'){await window.QuestionBuilder.generate();return{kind:'draft'};}
    if(el.id==='save-generated-test'){const test=await window.QuestionBuilder.save();return{kind:'test',testId:test._id,roomId:test.roomId,title:test.title};}
    if(el.id==='use-question-draft'){remember(remaining,workflowId);await window.QuestionBuilder.transfer();return{kind:'navigation'};}
    if(el.id==='save-test-btn'){const test=await(await workspace()).save();return{kind:'test',testId:test._id,roomId:test.roomId,title:test.title};}
    el.click();return{kind:'click'};
  }
  async function runActions(actions,options={}){
    if(activeRun)throw Error('A website task is already running.');
    const workflowId=options.workflowId||crypto.randomUUID();
    if(!Array.isArray(actions)||!actions.length||actions.length>50)throw Error('Invalid website action list.');
    stopped=false;activeController=new AbortController();
    activeRun=(async()=>{
      const response=await fetch('/api/me'),data=await response.json();if(!response.ok||!(data.user?.isTeacher||data.user?.isAdmin))throw Error('Teacher access required.');currentUser=data.user;
      ensureStyle();getCursor().classList.add('visible');const results=[];
      for(let index=0;index<actions.length;index++){
        cancelled();window.__agentRemainingActions=actions.slice(index+1);
        window.dispatchEvent(new CustomEvent('samisi:agent-state',{detail:{step:index+1,total:actions.length}}));
        const result=await perform(actions[index],actions.slice(index+1),workflowId,index);results.push(result);
        if(result.kind==='navigation')return{status:'navigated',results};
      }
      cancelled();sessionStorage.removeItem('agentPendingActions');return{status:'completed',results};
    })();
    try{return await activeRun;}catch(error){sessionStorage.removeItem('agentPendingActions');throw error;}finally{activeRun=null;activeController=null;window.__agentRemainingActions=[];document.getElementById('agent-cursor')?.classList.remove('visible');}
  }
  window.AgentActions={runActions,findElement,stop(){stopped=true;activeController?.abort();window.QuestionBuilder?.cancel();sessionStorage.removeItem('agentPendingActions');document.getElementById('agent-cursor')?.classList.remove('visible');}};
  document.addEventListener('keydown',event=>{if(event.key==='Escape')window.AgentActions.stop();});
  window.addEventListener('load',async()=>{
    const pending=sessionStorage.getItem('agentPendingActions');if(!pending)return;sessionStorage.removeItem('agentPendingActions');
    try{const data=JSON.parse(pending),actions=Array.isArray(data)?data:data.actions;if(!Array.isArray(data)&&data.expiresAt<Date.now())throw Error('The previous task expired. Please try again.');const outcome=await runActions(actions,{workflowId:data.workflowId});window.dispatchEvent(new CustomEvent('samisi:agent-result',{detail:outcome}));const reports=outcome.results.filter(result=>result.kind==='done').map(result=>result.message);const status=document.getElementById('status');if(status&&reports.length)status.textContent=reports.join(' ');}
    catch(error){window.dispatchEvent(new CustomEvent('agent-action-error',{detail:{error:error.message}}));const status=document.getElementById('status');if(status)status.textContent='Action failed: '+error.message;}
  });
})();
