(() => {
  let generated = null;
  const panel = document.getElementById('question-builder');
  const output = document.getElementById('generated-questions');
  const status = document.getElementById('generator-status');
  const button = document.getElementById('generate-questions');
  const open = () => { panel.classList.remove('hidden'); document.getElementById('question-topic').focus(); };
  document.getElementById('open-question-builder').addEventListener('click', open);
  document.getElementById('close-question-builder').addEventListener('click', () => panel.classList.add('hidden'));
  document.addEventListener('click', event => {
    const suggestion = event.target.closest('[data-prompt]');
    if (!suggestion) return;
    if (suggestion.dataset.prompt === 'questions') return open();
    const input = document.getElementById('input'); input.value = window.I18n.t(suggestion.dataset.prompt); input.focus();
  });
  button.addEventListener('click', async () => {
    button.disabled = true; generated = null; output.replaceChildren();
    document.getElementById('generator-actions').classList.add('hidden'); status.textContent = 'Preparing your question set…';
    try {
      const request = { topic: document.getElementById('question-topic').value, count: Number(document.getElementById('question-count').value), difficulty: document.getElementById('question-difficulty').value, language: document.getElementById('question-language').value };
      const response = await fetch('/api/ai/questions', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(request) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Generation failed');
      if (data.isPreview) { const {sampleQuestionSet} = await import('/sample-questions.js'); Object.assign(data,sampleQuestionSet(request.language,request.count)); }
      generated = data;
      const title = document.createElement('h3'); title.textContent = data.title; output.append(title);
      data.questions.forEach((q,index) => {
        const item = document.createElement('div'); item.className='generated-question';
        const heading=document.createElement('strong'); heading.textContent=`${index+1}. ${q.text}`; item.append(heading);
        const list=document.createElement('ol'); list.type='A'; q.options.forEach(option=>{const li=document.createElement('li');li.textContent=option;list.append(li);});item.append(list);
        const answer=document.createElement('div');answer.className='answer';answer.textContent='Correct answer: '+String.fromCharCode(65+q.correctIndex);item.append(answer);output.append(item);
      });
      status.textContent = data.isPreview ? 'Demo: these are sample econometrics questions. Sign in with a real account for generation on your topic.' : 'Ready for review. Check the questions and answer key before sharing.';
      document.getElementById('generator-actions').classList.remove('hidden');
      const me=await fetch('/api/me').then(r=>r.json());
      document.getElementById('use-question-draft').classList.toggle('hidden',!(me.user?.isTeacher||me.user?.isAdmin));
    } catch(error) { status.textContent=error.message; }
    finally { button.disabled=false; }
  });
  document.getElementById('copy-questions').addEventListener('click', async () => {
    if (!generated) return;
    const text=generated.title+'\n\n'+generated.questions.map((q,i)=>`${i+1}. ${q.text}\n${q.options.map((o,j)=>String.fromCharCode(65+j)+'. '+o).join('\n')}\n${window.I18n.t('Correct answer')}: ${String.fromCharCode(65+q.correctIndex)}`).join('\n\n');
    try{await navigator.clipboard.writeText(text);status.textContent='Question set copied.';}catch{status.textContent='Copy unavailable. You can still review the questions here.';}
  });
  document.getElementById('use-question-draft').addEventListener('click', async () => {
    if(!generated)return;
    try{
      const me=await fetch('/api/me').then(r=>r.json());
      if(!(me.user?.isTeacher||me.user?.isAdmin))throw new Error('Teacher access is required to create a test.');
      sessionStorage.setItem('samisi-question-draft',JSON.stringify({userId:me.user.telegramId,createdAt:Date.now(),test:{title:generated.title,description:generated.description,questions:generated.questions}}));
      location.href='/teacher.html?draft=ai';
    }catch(error){status.textContent=error.message;}
  });
})();
