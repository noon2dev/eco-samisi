(() => {
 const input=document.getElementById('input'),messages=document.getElementById('messages'),composer=document.querySelector('.composer'),layout=document.querySelector('.layout'),builder=document.getElementById('question-builder');
 if(!input||!messages||!composer||!layout)return;
 if(builder)layout.append(builder);
 const root=document.documentElement,viewport=window.visualViewport;
 let baseline=viewport?.height||window.innerHeight;
 function fitInput(){input.style.height='auto';const available=viewport?.height||window.innerHeight;input.style.height=Math.min(input.scrollHeight,Math.max(64,Math.min(144,available*.22)))+'px';}
 function fitViewport(){const height=viewport?.height||window.innerHeight;root.style.setProperty('--studio-viewport-height',height+'px');if(document.activeElement!==input)baseline=height;document.body.classList.toggle('keyboard-open',document.activeElement===input&&baseline-height>120);fitInput();}
 const latest=document.createElement('button');latest.type='button';latest.className='jump-to-latest hidden';latest.textContent='Latest messages ↓';latest.onclick=()=>{messages.scrollTo({top:messages.scrollHeight,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
 document.querySelector('.chat-card').append(latest);
 function syncLatest(){latest.classList.toggle('hidden',!messages.querySelector('.msg')||messages.scrollHeight-messages.scrollTop-messages.clientHeight<100);}
 messages.addEventListener('scroll',syncLatest,{passive:true});window.addEventListener('samisi:messages-rendered',()=>{fitInput();syncLatest();});
 input.addEventListener('input',fitInput);input.addEventListener('focus',fitViewport);input.addEventListener('blur',()=>{document.body.classList.remove('keyboard-open');});window.addEventListener('resize',fitViewport,{passive:true});viewport?.addEventListener('resize',fitViewport,{passive:true});
 if(window.ResizeObserver){new ResizeObserver(()=>{layout.style.setProperty('--composer-height',composer.getBoundingClientRect().height+'px');syncLatest();}).observe(composer);}
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&builder&&!builder.classList.contains('hidden')){builder.classList.add('hidden');document.getElementById('open-question-builder').focus();}});
 fitViewport();syncLatest();
})();
