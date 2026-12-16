(() => {
 let selected=null,timer=null,loading=false,statusHold=0;
 const $=id=>document.getElementById(id);
 const section=document.createElement('section');section.className='card hidden monitoring-panel';section.id='live-monitor';
 section.innerHTML='<div class="panel-heading"><div><p class="eyebrow">Live supervision</p><h2 id="monitor-title">Participants</h2></div><button id="close-monitor" type="button">Close monitor</button></div><p class="muted">Camera images refresh about every 2.5 seconds. Only active participants who accepted camera sharing appear here. Images are not recorded.</p><div class="monitor-toolbar"><label>Show<select id="attempt-view"><option value="latest">Latest attempts</option><option value="history">All attempt history</option></select></label><div class="row"><a id="export-results" class="btn small-btn">Export results (CSV)</a><a id="export-answers" class="btn small-btn">Export answers (CSV)</a></div></div><div class="class-time" id="class-time"><div><strong>Whole class</strong><span class="muted">Applies to the current question of every student taking the test.</span></div><div class="time-actions"><button type="button" data-class-time="extend" data-minutes="1">+1 min</button><button type="button" data-class-time="extend" data-minutes="5">+5 min</button><button type="button" data-class-time="pause">Pause all</button><button type="button" data-class-time="resume">Resume all</button></div></div><p class="muted">Exports include every attempt. Detailed answers include finished attempts only. Times in exports use UTC.</p><div id="monitor-metrics" class="metric-grid"></div><p id="monitor-status" role="status"></p><div id="participant-grid" class="participant-grid"></div>';
 document.getElementById('teacher-content').prepend(section);
 $('close-monitor').onclick=()=>{selected=null;clearInterval(timer);section.classList.add('hidden');};
 $('attempt-view').onchange=()=>refresh();
 const minutesLabel=minutes=>minutes+' min';
 const announce=text=>{statusHold=Date.now()+6000;$('monitor-status').textContent=text;};
 async function timeCommand(url,body){const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
 section.querySelectorAll('[data-class-time]').forEach(button=>button.onclick=async()=>{
  if(!selected)return;const action=button.dataset.classTime,minutes=Number(button.dataset.minutes||0);
  if(action==='pause'&&!confirm(window.I18n.t('Pause the timer for every student who is taking this test now?')))return;
  button.disabled=true;
  try{const data=await timeCommand('/api/teacher/tests/'+encodeURIComponent(selected._id)+'/time',{action,minutes});const verb=action==='extend'?'Added '+minutesLabel(minutes):action==='pause'?'Paused':'Resumed';announce(window.I18n.t(data.updated?verb+' · '+data.updated+' updated':'No students are taking this test right now.'));await refresh();}
  catch(e){$('monitor-status').textContent=e.message;}finally{button.disabled=false;}
 });
 const clock=ms=>{const seconds=Math.max(0,Math.ceil(ms/1000));return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');};
 // Remaining time ticks locally between server refreshes.
 setInterval(()=>{for(const node of section.querySelectorAll('.participant-time[data-deadline]')){const left=Number(node.dataset.deadline)-Date.now();node.querySelector('strong').textContent=clock(left);node.classList.toggle('time-low',left<=30000);}},1000);
 window.openTestMonitor=test=>{
  selected=test;section.classList.remove('hidden');$('monitor-title').textContent=test.title;$('participant-grid').replaceChildren();
  $('export-results').href='/api/teacher/tests/'+encodeURIComponent(test._id)+'/results.csv';$('export-answers').href=$('export-results').href+'?details=answers';
  section.scrollIntoView({behavior:'smooth'});clearInterval(timer);refresh();timer=setInterval(refresh,3000);
 };
 const SIGNAL_LABELS={multiple:'Another person in view',absent:'Face not visible',direction:'Head turned away',gaze:'Eyes off screen',talking:'Talking',distance:'Too far from camera'};
 const LEVEL_LABELS={none:'No camera concerns',low:'Low · minor camera notes',medium:'Medium · review recommended',high:'High · review carefully'};
 const label=value=>({active:'In progress',submitted:'Submitted',auto_submitted:'Focus violation',terminated:'Ended by teacher'}[value]||value);
 async function command(id,operation,reason){const response=await fetch('/api/teacher/attempts/'+encodeURIComponent(id)+'/'+operation,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason})});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
 function createCard(p){
  const card=document.createElement('article');card.className='participant-card';card.dataset.id=p.id;
  card.innerHTML='<div class="participant-camera"><img alt="Live camera" hidden><span class="camera-placeholder">Waiting for camera</span></div><div class="participant-details"><h3 data-user-content></h3><span class="participant-status"></span><p class="attempt-number muted"></p><p class="participant-progress"></p><p class="camera-freshness muted"></p><div class="participant-time"><span class="participant-time-label">Time left on this question</span><strong>–</strong></div><div class="time-actions participant-time-actions"><button type="button" data-time="extend" data-minutes="1">+1 min</button><button type="button" data-time="extend" data-minutes="2">+2 min</button><button type="button" data-time="extend" data-minutes="5">+5 min</button><button type="button" class="pause-toggle" data-time="pause">Pause</button></div><div class="camera-review"><span class="review-level"></span><ul class="review-signals"></ul></div><details class="open-answers" hidden><summary>Open answers</summary><p class="grading-note muted"></p><button type="button" class="retry-grading small-btn" hidden>Retry AI grading</button><div class="open-answer-list"></div></details><details><summary>Activity</summary><ul class="participant-events"></ul></details><p class="retake-note muted" data-user-content></p><button type="button" class="danger end-attempt">End attempt</button><button type="button" class="allow-retake">Allow one retake</button></div>';
  card.querySelector('.end-attempt').onclick=async()=>{const reason=prompt(window.I18n.t('Why are you ending this attempt? This reason will be shown to the student and saved.'));if(!reason?.trim())return;try{await command(p.id,'end',reason);refresh();}catch(e){$('monitor-status').textContent=e.message;}};
  card.querySelector('.allow-retake').onclick=async event=>{const reason=prompt(window.I18n.t('Why are you allowing a retake? The original result and incidents will remain saved.'));if(!reason?.trim())return;const button=event.currentTarget;button.disabled=true;let granted=false;try{await command(p.id,'retake',reason);granted=true;await refresh();}catch(e){$('monitor-status').textContent=e.message;}finally{button.disabled=granted;}};
  card.querySelectorAll('[data-time]').forEach(button=>button.onclick=async()=>{
   const action=button.dataset.time,minutes=Number(button.dataset.minutes||0);button.disabled=true;
   try{await timeCommand('/api/teacher/attempts/'+encodeURIComponent(p.id)+'/time',{action,minutes});announce(window.I18n.t((action==='extend'?'Added '+minutesLabel(minutes):action==='pause'?'Paused':'Resumed')+' · '+p.fullName));await refresh();}
   catch(e){$('monitor-status').textContent=e.message;}finally{button.disabled=false;}
  });
  card.querySelector('.retry-grading').onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{await timeCommand('/api/teacher/attempts/'+encodeURIComponent(p.id)+'/regrade',{});announce(window.I18n.t('AI grading restarted.'));setTimeout(refresh,1500);}catch(e){announce(e.message);}finally{button.disabled=false;}};
  card.querySelector('.open-answer-list').addEventListener('click',async event=>{const button=event.target.closest('[data-score]');if(!button)return;const item=button.closest('.open-answer');button.disabled=true;try{await timeCommand('/api/teacher/attempts/'+encodeURIComponent(p.id)+'/grade',{index:Number(item.dataset.index),score:Number(button.dataset.score),feedback:item.querySelector('.grade-feedback')?.dataset.aiFeedback||''});announce(window.I18n.t('Grade saved.'));await refresh();}catch(e){announce(e.message);}finally{button.disabled=false;}});
  const img=card.querySelector('img');img.onerror=()=>{img.hidden=true;card.querySelector('.camera-placeholder').hidden=false;};
  return card;
 }
 const GRADE_LABELS={1:'Correct',0.5:'Partly correct',0:'Incorrect'};
 // Finished attempts list each open answer with its AI or teacher grade; one click overrides it.
 function renderOpenAnswers(card,p){
  const box=card.querySelector('.open-answers'),items=p.openAnswers||[];box.hidden=!items.length;if(!items.length)return;
  // Rebuild only when grades change, so open details and focus survive the 2.5 s refresh.
  const signature=JSON.stringify([p.grading,items,window.I18n.language]);if(box.dataset.signature===signature)return;box.dataset.signature=signature;
  box.querySelector('.grading-note').textContent=window.I18n.t(p.grading==='pending'?'AI is grading these answers…':p.grading==='needs_review'?'AI could not grade some answers. Grade them or retry.':'Graded. Click a grade to change it.');
  box.querySelector('.retry-grading').hidden=p.grading!=='needs_review';
  const list=box.querySelector('.open-answer-list');list.replaceChildren();
  for(const item of items){
   const row=document.createElement('div');row.className='open-answer';row.dataset.index=item.index;
   const question=document.createElement('p');question.className='open-question';question.dataset.userContent='';question.textContent=(item.index+1)+'. '+item.question;
   const answer=document.createElement('blockquote');answer.dataset.userContent='';answer.textContent=item.answer||window.I18n.t('No answer');
   const grade=document.createElement('p');grade.className='grade-feedback';grade.dataset.userContent='';
   const g=item.grade;grade.dataset.aiFeedback=g?.feedback||'';
   grade.textContent=item.pending?window.I18n.t('Waiting for AI grade…'):g?.status==='failed'?window.I18n.t('AI grading failed')+': '+g.error:g?(window.I18n.t(GRADE_LABELS[g.score])+' · '+window.I18n.t(g.by==='teacher'?'by you':'by AI')+(g.feedback?' — '+g.feedback:'')):'';
   const reference=document.createElement('details');reference.innerHTML='<summary></summary><p data-user-content></p>';reference.querySelector('summary').textContent=window.I18n.t('Reference answer');reference.querySelector('p').textContent=item.modelAnswer||'';
   const buttons=document.createElement('div');buttons.className='grade-buttons';
   for(const score of [1,0.5,0]){const button=document.createElement('button');button.type='button';button.dataset.score=score;button.textContent=window.I18n.t(GRADE_LABELS[score]);button.classList.toggle('primary',g?.status==='graded'&&g.score===score);buttons.append(button);}
   row.append(question,answer,grade,reference,buttons);list.append(row);
  }
 }
 async function refresh(){
  if(!selected||loading||document.hidden)return;loading=true;const test=selected;
  try{
   const r=await fetch('/api/teacher/tests/'+encodeURIComponent(test._id)+'/monitor');const data=await r.json();if(!r.ok)throw Error(data.error);if(selected!==test)return;
   const participants=data.participants;if(Date.now()>statusHold)$('monitor-status').textContent=participants.length?'Live · updated '+new Date().toLocaleTimeString():'Waiting for students. Share room code '+test.roomId+' to begin.';
   $('monitor-metrics').replaceChildren();
   for(const[value,text]of [[participants.filter(p=>p.status==='active').length,'In progress'],[participants.filter(p=>p.cheatingFlagged).length,'Flagged for review'],[participants.filter(p=>p.isLatest!==false&&['medium','high'].includes(p.review?.level)).length,'Needs camera review'],[participants.filter(p=>p.status!=='active').length,'Finished']]){const metric=document.createElement('div');metric.className='metric-card';metric.innerHTML='<strong>'+value+'</strong><span>'+text+'</span>';$('monitor-metrics').append(metric);}
   const visible=participants.filter(p=>$('attempt-view').value==='history'||p.isLatest!==false),grid=$('participant-grid'),ids=new Set(visible.map(p=>p.id));
   for(const card of [...grid.children])if(!ids.has(card.dataset.id))card.remove();
   for(const p of visible){
    let card=[...grid.children].find(e=>e.dataset.id===p.id);if(!card){card=createCard(p);grid.append(card);}
    card.querySelector('h3').textContent=p.fullName;card.querySelector('.participant-status').textContent=p.status==='active'&&p.paused?'Paused':label(p.status);card.classList.toggle('participant-flagged',p.cheatingFlagged);
    card.querySelector('.attempt-number').textContent='Attempt '+(p.attemptNumber||1);
    card.querySelector('.participant-progress').textContent=p.status==='active'?'Question '+Math.min(p.questionIndex+1,p.questionCount)+' / '+p.questionCount+' · '+p.answeredCount+' answered':'Score '+p.score+' / '+p.total+(p.grading==='pending'?' · AI grading…':p.grading==='needs_review'?' · needs your grading':'');
    renderOpenAnswers(card,p);
    card.querySelector('.end-attempt').hidden=p.status!=='active';
    const active=p.status==='active',time=card.querySelector('.participant-time'),toggle=card.querySelector('.pause-toggle');
    time.hidden=!active;card.querySelector('.participant-time-actions').hidden=!active;card.classList.toggle('participant-paused',active&&!!p.paused);
    if(active){time.querySelector('.participant-time-label').textContent=p.paused?'Paused · time saved':'Time left on this question';if(p.paused){delete time.dataset.deadline;time.querySelector('strong').textContent=clock(p.remainingMs);time.classList.remove('time-low');}else{time.dataset.deadline=Date.now()+p.remainingMs;time.querySelector('strong').textContent=clock(p.remainingMs);}}
    toggle.dataset.time=p.paused?'resume':'pause';toggle.textContent=p.paused?'Resume':'Pause';toggle.classList.toggle('primary',!!p.paused);
    const retake=card.querySelector('.allow-retake');retake.hidden=p.status==='active'||p.isLatest===false;retake.disabled=!!p.retakeAvailable;retake.textContent=p.retakeAvailable?'Retake authorized':'Allow one retake';
    card.querySelector('.retake-note').textContent=p.retakeReason||'';
    const review=p.review||{level:'none',signals:{}},reviewBox=card.querySelector('.camera-review');reviewBox.dataset.level=review.level;
    reviewBox.querySelector('.review-level').textContent=window.I18n.t(LEVEL_LABELS[review.level]||review.level);
    const signalList=reviewBox.querySelector('.review-signals');signalList.replaceChildren();
    for(const[signal,value]of Object.entries(review.signals).sort((a,b)=>b[1].count-a[1].count)){const li=document.createElement('li');li.textContent=window.I18n.t(SIGNAL_LABELS[signal]+' · '+value.count+'× · '+value.seconds+'s');signalList.append(li);}
    const img=card.querySelector('img'),placeholder=card.querySelector('.camera-placeholder'),fresh=p.cameraUpdatedAt&&Date.now()-p.cameraUpdatedAt<12000&&p.status==='active';img.hidden=!fresh;placeholder.hidden=!!fresh;
    if(fresh)img.src='/api/teacher/tests/'+encodeURIComponent(test._id)+'/frames/'+encodeURIComponent(p.id)+'?t='+p.cameraUpdatedAt;
    else{img.removeAttribute('src');placeholder.textContent=p.status==='active'?'Camera unavailable':'Attempt finished';}
    card.querySelector('.camera-freshness').textContent=fresh?'Live camera · '+Math.max(0,Math.round((Date.now()-p.cameraUpdatedAt)/1000))+'s ago':'No live image';
    const events=card.querySelector('.participant-events');events.replaceChildren();
    for(const event of p.events){const li=document.createElement('li');li.classList.toggle('camera-event',event.type.startsWith('camera_'));li.textContent=event.type.startsWith('camera_')?new Date(event.at).toLocaleTimeString()+' · '+window.I18n.t(SIGNAL_LABELS[event.type.slice(7)]+' · '+(event.seconds||0)+'s'):new Date(event.at).toLocaleTimeString()+' · '+window.I18n.t({focus_loss:'Tab or app switch · automatically submitted',teacher_ended:'Teacher ended attempt',question_timeout:'Question timed out',retake_authorized:'Retake authorized',paused:'Paused by teacher',resumed:'Resumed by teacher',focus_loss_paused:'Left the test page while paused'}[event.type]||(event.type==='time_extended'?'Teacher added '+minutesLabel(Math.round((event.seconds||0)/60)):event.type));events.append(li);}
    if(!p.events.length){const li=document.createElement('li');li.textContent='No incidents';events.append(li);}
   }
  }catch(e){$('monitor-status').textContent=e.message;}finally{loading=false;}
 }
})();
