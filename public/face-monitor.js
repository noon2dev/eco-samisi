import { createFacingGate } from './facing-gate.js';
import { cameraFailure } from './camera-errors.js';
import { projectFacePoint } from './face-overlay.js';
import { createSignalTracker } from './proctor-signals.js';

(() => {
  const video = document.getElementById('camera-video');
  const overlay=document.getElementById('face-overlay');
  const overlayContext=overlay?.getContext?.('2d');
  let lastLines=null;
  let overlayColour='#40e2b2';
  const facingGate=createFacingGate();
  const signals=createSignalTracker();
  // Sustained incidents go to the exam page, which records them on the attempt for teacher review.
  const report=episodes=>{for(const episode of episodes)window.dispatchEvent(new CustomEvent('samisi:proctor-signal',{detail:episode}));};
  function clearOverlay(){lastLines=null;overlayContext?.clearRect(0,0,overlay.width,overlay.height);}
  function drawOverlay(lines){
    if(!overlayContext)return;
    lastLines=lines;const rect=video.getBoundingClientRect();
    if(!rect.width||!rect.height||!video.videoWidth||!video.videoHeight)return;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);
    if(overlay.width!==width)overlay.width=width;if(overlay.height!==height)overlay.height=height;
    overlayContext.setTransform(ratio,0,0,ratio,0,0);overlayContext.clearRect(0,0,rect.width,rect.height);
    overlayContext.strokeStyle=overlayColour;overlayContext.lineWidth=1.2;overlayContext.lineCap='round';overlayContext.beginPath();
    for(let i=0;lines&&i+3<lines.length;i+=4){const a=projectFacePoint(lines[i],lines[i+1],video.videoWidth,video.videoHeight,rect.width,rect.height);const b=projectFacePoint(lines[i+2],lines[i+3],video.videoWidth,video.videoHeight,rect.width,rect.height);overlayContext.moveTo(a.x,a.y);overlayContext.lineTo(b.x,b.y);}
    overlayContext.stroke();
  }
  window.addEventListener('resize',()=>{if(lastLines)drawOverlay(lastLines);});
  const status = document.getElementById('camera-status');
  const caption = document.getElementById('camera-caption');
  const button = document.getElementById('camera-toggle');
  const warning = document.getElementById('monitor-warning');
  const state = document.getElementById('monitor-state');
  const help = document.getElementById('camera-help');
  const helpTitle = document.getElementById('camera-help-title');
  const helpText = document.getElementById('camera-help-text');
  let worker, stream, timer, permissionTimer, busy = false, running = false, requesting = false, modelReady = false, generation = 0, lastVideoTime = -1;
  let lastAccess='';
  function updateAccess(active, granted=active, reason='') {
    const signature=JSON.stringify([active,granted,modelReady,reason]);if(signature===lastAccess)return;lastAccess=signature; document.getElementById('camera-stop').classList.toggle('hidden',!granted); window.dispatchEvent(new CustomEvent('samisi:camera-state', {detail:{active,granted,ready:modelReady,reason}})); }
  function showHelp(title, text) { helpTitle.textContent=title; helpText.textContent=text; help.classList.remove('hidden'); }
  let frameDelay = 650, lastReport = 0;
  const summaries = { absent: 0, multiple: 0, direction: 0, hidden: 0 };
  function stop(label = 'Camera off') {
    report(signals.flush(performance.now()));
    facingGate.reset();
    generation++; running = false; requesting = false; modelReady = false; busy = false;
    clearTimeout(permissionTimer); clearOverlay();updateAccess(false);
    clearTimeout(timer); worker?.terminate(); worker = null;
    stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
    status.textContent = 'Camera off'; status.classList.remove('hidden'); caption.textContent = 'Test locked';
    button.textContent = 'Allow camera and start'; button.disabled = false;
    state.textContent = label === 'Camera off' ? 'Camera required to open this test' : label; warning.textContent = '';
  }
  function assess(result) {
    const track=stream?.getVideoTracks()[0];
    if(!track || track.readyState!=='live' || track.muted || !track.enabled){facingGate.reset();updateAccess(false,true);return;}
    const now=performance.now(),posture=facingGate.update(result,now);
    report(signals.update(result,now));
    const soft=signals.active();
    const labels={absent:'Keep your face visible in the camera.',multiple:'Only the person taking the test should be in view.',direction:'Please face the screen and keep your head centred.',tracking:'Face tracking is unavailable. Face the camera clearly.',centering:'Face the screen and hold still briefly to continue.'};
    overlayColour=posture.reason?'#ffca66':'#40e2b2';
    updateAccess(posture.active,true,posture.reason);
    if(!posture.reason){warning.textContent=soft.includes('gaze')?'Keep your eyes on the screen.':soft.includes('talking')?'Please work quietly. Talking is noted for your teacher.':soft.includes('distance')?'Move a little closer to the camera.':'';caption.textContent='Face in view';state.textContent='Camera checks active · processed on this device';return;}
    caption.textContent=posture.active?'Face the screen':'Test paused';
    warning.textContent=labels[posture.reason];
    state.textContent=posture.active?'Keep facing the screen.':'Test paused. Face the screen to resume.';
    if(posture.reason!=='centering' && performance.now()-lastReport>10000){if(posture.reason in summaries)summaries[posture.reason]++;lastReport=performance.now();}
  }
  async function sample() {
    if (!running) return;
    const currentGeneration = generation;
    if (!document.hidden && !busy && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      busy = true; lastVideoTime = video.currentTime;
      try {
        const frame = await createImageBitmap(video, { resizeWidth: 320, resizeHeight: 240, resizeQuality: 'low' });
        if (!running || currentGeneration !== generation) frame.close();
        else worker.postMessage({ type: 'frame', frame, timestamp: performance.now() }, [frame]);
      } catch { busy = false; }
    }
    if (running && currentGeneration === generation) timer = setTimeout(sample, document.hidden ? 1500 : frameDelay);
  }
  async function start() {
    if (running || requesting) { stop(); return; }
    help.classList.add('hidden');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      stop(); showHelp('This browser cannot request camera access','Open this HTTPS test link in Chrome, Edge or Safari and allow camera access.'); return;
    }
    if (!window.Worker || !window.createImageBitmap) {
      stop(); showHelp('Camera checks are unavailable in this browser.','Open the test in a supported browser. Camera checks are required to continue.'); return;
    }
    requesting = true; button.textContent='Cancel camera request'; state.textContent = 'Waiting for camera permission…';
    const currentGeneration = ++generation;
    permissionTimer=setTimeout(()=>{
      if(requesting)showHelp('No camera popup?','Look for a camera or permissions icon beside the address bar. If access was blocked, allow Camera in site settings. In an in-app browser, open the test in Chrome, Edge or Safari.');
    },7000);
    let incoming;
    try {
      // Request directly from the click; do not await a Permissions query first.
      try { incoming = await navigator.mediaDevices.getUserMedia({ audio:false, video:{facingMode:'user',width:{ideal:320},height:{ideal:240},frameRate:{ideal:10,max:12}} }); }
      catch(error) { if(error.name!=='OverconstrainedError')throw error;if(currentGeneration!==generation)return; incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:true}); }
      clearTimeout(permissionTimer);
      if(currentGeneration !== generation){incoming.getTracks().forEach(track=>track.stop());return;}
      requesting=false; help.classList.add('hidden'); stream=incoming; video.srcObject=stream; await video.play();
      if(currentGeneration !== generation)return;
      status.classList.add('hidden'); running=true;updateAccess(false,true);
      worker=new Worker('/face-worker.js');
      state.textContent='Loading face checks…';button.textContent='Stop camera';button.disabled=false;
      timer=setTimeout(()=>{stop('Face model could not load. Try again.');showHelp('Face model could not load. Try again.','The test stays locked until camera checks are ready.');},30000);
      worker.onmessage=({data})=>{
        if(!running)return;
        if(data.type==='ready'){
          clearTimeout(timer);modelReady=true;frameDelay=650;facingGate.reset();
          state.textContent='Camera checks active';
          updateAccess(false,true,'centering');sample();
        } else if(data.type==='result'){busy=false;frameDelay=Math.max(650,Math.min(2200,data.elapsed*7));assess(data);drawOverlay(data.lines);}
        else if(data.type==='error'){stop(data.message);showHelp(data.message,'The test stays locked until camera checks are ready.');}
      };
      worker.onerror=()=>{stop('Face checks unavailable. Try restarting.');showHelp('Face checks unavailable. Try restarting.','The test stays locked until camera checks are ready.');};
      worker.postMessage({type:'init'});
      const track=stream.getVideoTracks()[0];
      track.onended=()=>stop('Camera disconnected');
      track.onmute=()=>{facingGate.reset();clearOverlay();updateAccess(false,true);state.textContent='Camera paused. The test is locked.';};
      track.onunmute=()=>{if(running&&modelReady){facingGate.reset();updateAccess(false,true,'centering');}};
    }catch(error){
      clearTimeout(permissionTimer);
      if(currentGeneration !== generation)return;
      stop();const failure=cameraFailure(error.name);state.textContent=failure.title;showHelp(failure.title,failure.help);
    }
  }
  document.getElementById('camera-stop').addEventListener('click',()=>stop());
  button.addEventListener('click', start);
  document.getElementById('copy-test-link').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);document.getElementById('camera-link-feedback').textContent='Test link copied. Open it in your browser.';}catch{document.getElementById('camera-link-feedback').textContent='Copy the test URL from the address bar and open it in your browser.';}});
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) { summaries.hidden++; report(signals.flush(performance.now())); facingGate.reset();updateAccess(false,true,'centering'); } });
  window.addEventListener('pagehide', () => stop());
  window.ExamMonitor = { stop, isRequesting: () => requesting, summary: () => ({ ...summaries, affectsScore: false }) };
})();
