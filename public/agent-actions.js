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
  function cancelled(){if(stopped)throw new DOMException('Stopped','AbortError');}
  async function ready(getter,description){const deadline=Date.now()+20000;while(Date.now()<deadline){cancelled();const value=getter();if(value)return value;await sleep(100);}throw Error('Timed out waiting for '+description+'.');}
  async function workspace(){const value=await ready(()=>window.TeacherWorkspace,'the teacher editor');let timer;try{await Promise.race([value.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('The teacher editor did not finish loading.')),30000);})]);}finally{clearTimeout(timer);}cancelled();return value;}
  function remember(actions,workflowId){sessionStorage.setItem('agentPendingActions',JSON.stringify({actions,workflowId,expiresAt:Date.now()+600000}));}
  function navigate(url,remaining,workflowId){const target=new URL(url,location.origin);if(target.origin!==location.origin||!['/','/ai.html','/teacher.html'].includes(target.pathname))throw Error('This assistant can navigate within the teacher workspace only.');remember(remaining,workflowId);location.href=target.pathname+target.search;return{kind:'navigation'};}
  async function perform(action,remaining,workflowId,index){
    cancelled();const type=String(action?.type||'').toLowerCase();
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
      const response=await fetch('/api/me'),data=await response.json();if(!response.ok||!(data.user?.isTeacher||data.user?.isAdmin))throw Error('Teacher access required.');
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
    try{const data=JSON.parse(pending),actions=Array.isArray(data)?data:data.actions;if(!Array.isArray(data)&&data.expiresAt<Date.now())throw Error('The previous task expired. Please try again.');const outcome=await runActions(actions,{workflowId:data.workflowId});window.dispatchEvent(new CustomEvent('samisi:agent-result',{detail:outcome}));}
    catch(error){window.dispatchEvent(new CustomEvent('agent-action-error',{detail:{error:error.message}}));const status=document.getElementById('status');if(status)status.textContent='Action failed: '+error.message;}
  });
})();
