(() => {
  const video = document.getElementById('camera-video');
  const status = document.getElementById('camera-status');
  const caption = document.getElementById('camera-caption');
  const button = document.getElementById('camera-toggle');
  const warning = document.getElementById('monitor-warning');
  const state = document.getElementById('monitor-state');
  let worker, stream, timer, busy = false, running = false, generation = 0, lastVideoTime = -1;
  let frameDelay = 650, failureSince = 0, failureType = '', lastReport = 0;
  const summaries = { absent: 0, multiple: 0, direction: 0, hidden: 0 };
  function stop(label = 'Camera off') {
    generation++; running = false; busy = false;
    clearTimeout(timer); worker?.terminate(); worker = null;
    stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
    status.textContent = label; status.classList.remove('hidden'); caption.textContent = label;
    button.textContent = 'Enable camera checks'; button.disabled = false;
    state.textContent = 'Camera checks are off'; warning.textContent = '';
  }
  function assess(result) {
    const reason = result.count === 0 ? 'absent' : result.count > 1 ? 'multiple' : result.yaw !== null && (Math.abs(result.yaw) > 30 || Math.abs(result.pitch) > 27) ? 'direction' : '';
    const labels = { absent: 'Keep your face visible in the camera.', multiple: 'Only the person taking the test should be in view.', direction: 'Please face the screen and keep your head centred.' };
    if (!reason) { failureSince = 0; failureType = ''; warning.textContent = ''; caption.textContent = 'Face in view'; state.textContent = 'Camera checks active · processed on this device'; return; }
    caption.textContent = 'Adjust your position';
    if (failureType !== reason) { failureType = reason; failureSince = performance.now(); }
    if (performance.now() - failureSince < 2800) return;
    warning.textContent = labels[reason];
    if (performance.now() - lastReport > 10000) { summaries[reason]++; lastReport = performance.now(); }
    state.textContent = 'Position reminder · your answers are saved on this page';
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
    if (running) { stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.Worker || !window.createImageBitmap) { state.textContent = 'Camera checks are unavailable in this browser.'; return; }
    button.disabled = true; state.textContent = 'Starting camera…';
    const currentGeneration = ++generation;
    try {
      const incoming = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 10, max: 12 } } });
      if (currentGeneration !== generation) { incoming.getTracks().forEach(t=>t.stop()); return; }
      stream = incoming; video.srcObject = stream; await video.play();
      status.classList.add('hidden'); running = true;
      worker = new Worker('/face-worker.js');
      state.textContent = 'Loading face checks…'; button.textContent = 'Stop camera'; button.disabled = false;
      timer = setTimeout(() => stop('Face model could not load. Try again.'), 30000);
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') { clearTimeout(timer); frameDelay = 650; failureSince = 0; state.textContent = 'Camera checks active'; sample(); }
        else if (data.type === 'result') { busy = false; frameDelay = Math.max(650, Math.min(2200, data.elapsed * 7)); assess(data); }
        else if (data.type === 'error') stop(data.message);
      };
      worker.onerror = () => stop('Face checks unavailable. Try restarting.');
      worker.postMessage({ type: 'init' });
      stream.getVideoTracks()[0].onended = () => stop('Camera disconnected');
    } catch { stop('Camera access needed. Enable it in browser settings.'); }
  }
  button.addEventListener('click', start);
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) { summaries.hidden++; failureSince = 0; failureType = ''; } });
  window.addEventListener('pagehide', () => stop());
  window.ExamMonitor = { stop, summary: () => ({ ...summaries, informationalOnly: true }) };
})();
