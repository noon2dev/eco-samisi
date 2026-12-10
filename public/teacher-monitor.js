(() => {
 let selected=null,timer=null,loading=false;
 const $=id=>document.getElementById(id);
 const section=document.createElement('section');section.className='card hidden monitoring-panel';section.id='live-monitor';
 section.innerHTML='<div class="panel-heading"><div><p class="eyebrow">Live supervision</p><h2 id="monitor-title">Participants</h2></div><button id="close-monitor" type="button">Close monitor</button></div><p class="muted">Camera images refresh about every 2.5 seconds. Only active participants who accepted camera sharing appear here. Images are not recorded.</p><div class="monitor-toolbar"><label>Show<select id="attempt-view"><option value="latest">Latest attempts</option><option value="history">All attempt history</option></select></label><div class="row"><a id="export-results" class="btn small-btn">Export results (CSV)</a><a id="export-answers" class="btn small-btn">Export answers (CSV)</a></div></div><p class="muted">Exports include every attempt. Detailed answers include finished attempts only. Times in exports use UTC.</p><div id="monitor-metrics" class="metric-grid"></div><p id="monitor-status" role="status"></p><div id="participant-grid" class="participant-grid"></div>';
 document.getElementById('teacher-content').prepend(section);
 $('close-monitor').onclick=()=>{selected=null;clearInterval(timer);section.classList.add('hidden');};
 $('attempt-view').onchange=()=>refresh();
 window.openTestMonitor=test=>{
  selected=test;section.classList.remove('hidden');$('monitor-title').textContent=test.title;$('participant-grid').replaceChildren();
  $('export-results').href='/api/teacher/tests/'+encodeURIComponent(test._id)+'/results.csv';$('export-answers').href=$('export-results').href+'?details=answers';
  section.scrollIntoView({behavior:'smooth'});clearInterval(timer);refresh();timer=setInterval(refresh,3000);
 };
 const label=value=>({active:'In progress',submitted:'Submitted',auto_submitted:'Focus violation',terminated:'Ended by teacher'}[value]||value);
 async function command(id,operation,reason){const response=await fetch('/api/teacher/attempts/'+encodeURIComponent(id)+'/'+operation,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason})});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
 function createCard(p){
  const card=document.createElement('article');card.className='participant-card';card.dataset.id=p.id;
  card.innerHTML='<div class="participant-camera"><img alt="Live camera" hidden><span class="camera-placeholder">Waiting for camera</span></div><div class="participant-details"><h3 data-user-content></h3><span class="participant-status"></span><p class="attempt-number muted"></p><p class="participant-progress"></p><p class="camera-freshness muted"></p><details><summary>Activity</summary><ul class="participant-events"></ul></details><p class="retake-note muted" data-user-content></p><button type="button" class="danger end-attempt">End attempt</button><button type="button" class="allow-retake">Allow one retake</button></div>';
  card.querySelector('.end-attempt').onclick=async()=>{const reason=prompt(window.I18n.t('Why are you ending this attempt? This reason will be shown to the student and saved.'));if(!reason?.trim())return;try{await command(p.id,'end',reason);refresh();}catch(e){$('monitor-status').textContent=e.message;}};
  card.querySelector('.allow-retake').onclick=async event=>{const reason=prompt(window.I18n.t('Why are you allowing a retake? The original result and incidents will remain saved.'));if(!reason?.trim())return;const button=event.currentTarget;button.disabled=true;let granted=false;try{await command(p.id,'retake',reason);granted=true;await refresh();}catch(e){$('monitor-status').textContent=e.message;}finally{button.disabled=granted;}};
  const img=card.querySelector('img');img.onerror=()=>{img.hidden=true;card.querySelector('.camera-placeholder').hidden=false;};
  return card;
 }
 async function refresh(){
  if(!selected||loading||document.hidden)return;loading=true;const test=selected;
  try{
   const r=await fetch('/api/teacher/tests/'+encodeURIComponent(test._id)+'/monitor');const data=await r.json();if(!r.ok)throw Error(data.error);if(selected!==test)return;
   const participants=data.participants;$('monitor-status').textContent=participants.length?'Live · updated '+new Date().toLocaleTimeString():'Waiting for students. Share room code '+test.roomId+' to begin.';
   $('monitor-metrics').replaceChildren();
   for(const[value,text]of [[participants.filter(p=>p.status==='active').length,'In progress'],[participants.filter(p=>p.cheatingFlagged).length,'Flagged for review'],[participants.filter(p=>p.status!=='active').length,'Finished']]){const metric=document.createElement('div');metric.className='metric-card';metric.innerHTML='<strong>'+value+'</strong><span>'+text+'</span>';$('monitor-metrics').append(metric);}
   const visible=participants.filter(p=>$('attempt-view').value==='history'||p.isLatest!==false),grid=$('participant-grid'),ids=new Set(visible.map(p=>p.id));
   for(const card of [...grid.children])if(!ids.has(card.dataset.id))card.remove();
   for(const p of visible){
    let card=[...grid.children].find(e=>e.dataset.id===p.id);if(!card){card=createCard(p);grid.append(card);}
    card.querySelector('h3').textContent=p.fullName;card.querySelector('.participant-status').textContent=label(p.status);card.classList.toggle('participant-flagged',p.cheatingFlagged);
    card.querySelector('.attempt-number').textContent='Attempt '+(p.attemptNumber||1);
    card.querySelector('.participant-progress').textContent=p.status==='active'?'Question '+Math.min(p.questionIndex+1,p.questionCount)+' / '+p.questionCount+' · '+p.answeredCount+' answered':'Score '+p.score+' / '+p.total;
    card.querySelector('.end-attempt').hidden=p.status!=='active';
    const retake=card.querySelector('.allow-retake');retake.hidden=p.status==='active'||p.isLatest===false;retake.disabled=!!p.retakeAvailable;retake.textContent=p.retakeAvailable?'Retake authorized':'Allow one retake';
    card.querySelector('.retake-note').textContent=p.retakeReason||'';
    const img=card.querySelector('img'),placeholder=card.querySelector('.camera-placeholder'),fresh=p.cameraUpdatedAt&&Date.now()-p.cameraUpdatedAt<12000&&p.status==='active';img.hidden=!fresh;placeholder.hidden=!!fresh;
    if(fresh)img.src='/api/teacher/tests/'+encodeURIComponent(test._id)+'/frames/'+encodeURIComponent(p.id)+'?t='+p.cameraUpdatedAt;
    else{img.removeAttribute('src');placeholder.textContent=p.status==='active'?'Camera unavailable':'Attempt finished';}
    card.querySelector('.camera-freshness').textContent=fresh?'Live camera · '+Math.max(0,Math.round((Date.now()-p.cameraUpdatedAt)/1000))+'s ago':'No live image';
    const events=card.querySelector('.participant-events');events.replaceChildren();
    for(const event of p.events){const li=document.createElement('li');li.textContent=new Date(event.at).toLocaleTimeString()+' · '+window.I18n.t({focus_loss:'Tab or app switch · automatically submitted',teacher_ended:'Teacher ended attempt',question_timeout:'Question timed out',retake_authorized:'Retake authorized'}[event.type]||event.type);events.append(li);}
    if(!p.events.length){const li=document.createElement('li');li.textContent='No incidents';events.append(li);}
   }
  }catch(e){$('monitor-status').textContent=e.message;}finally{loading=false;}
 }
})();
