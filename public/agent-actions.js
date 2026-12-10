(() => {
  const STYLE_ID = 'agent-actions-style';
  let stopped=false;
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

  async function doAction(action) {
    const type = String(action?.type || '').toLowerCase();
    if (type === 'navigate') {
      const target=new URL(String(action.url||'/'),location.origin);if(target.origin!==location.origin||!['/','/ai.html','/teacher.html'].includes(target.pathname))throw Error('This assistant can navigate within the teacher workspace only.');
      const url=target.pathname+target.search;
      sessionStorage.setItem('agentPendingActions', JSON.stringify(window.__agentRemainingActions || []));
      window.location.href = url;
      return 'navigated';
    }
    if (type === 'wait') {
      await sleep(Math.max(0, Math.min(5000, Number(action.ms || 500))));
      return 'waited';
    }
    if (type === 'scroll') {
      if (action.selector) {
        const el = findElement({ selector: action.selector });
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.scrollTo({ top: Number(action.y || 0), behavior: 'smooth' });
      }
      await sleep(500);
      return 'scrolled';
    }
    const el = findElement(action);
    if (!el) {
      window.dispatchEvent(new CustomEvent('agent-action-error', { detail: { action, error: 'Element not found' } }));
      return 'not_found';
    }
    if(el.disabled||el.closest('.hidden')||el.hidden)throw Error('This control is not ready. Wait for the previous action to finish.');
    const allowed=['open-question-builder','question-topic','question-count','question-difficulty','question-language','question-format','generate-questions','use-question-draft','new-test-btn','test-title','test-desc','add-question-btn'];
    if(!allowed.includes(el.id)&&!el.id.startsWith('check-generated-')&&!el.closest('#questions-editor'))throw Error('This action requires direct teacher control.');
    if(el.matches('button.danger,.danger,#save-test-btn'))throw Error('This action requires direct teacher control.');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(350);
    const { x, y } = await moveToElement(el);
    highlight(el);
    if (type === 'click' || type === 'open') {
      clickRing(x, y);
      await sleep(120);
      el.click();
      await sleep(350);
      return 'clicked';
    }
    if (type === 'type' || type === 'fill') {
      clickRing(x, y);
      await sleep(120);
      el.focus();
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
        el.value = String(action.text || action.value || '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      await sleep(250);
      return 'typed';
    }
    return 'unknown';
  }

  async function runActions(actions) {
    const response=await fetch('/api/me');const {user}=await response.json();if(!(user?.isTeacher||user?.isAdmin))throw Error('Teacher access required.');
    if(!Array.isArray(actions)||actions.length>50)throw Error('Too many assistant actions.');
    stopped=false;
    ensureStyle();
    getCursor().classList.add('visible');
    for (let i = 0; i < actions.length; i++) {
      if(stopped)break;
      window.__agentRemainingActions = actions.slice(i + 1);
      const result = await doAction(actions[i]);
      if (result === 'navigated') return;
    }
    window.__agentRemainingActions = [];
    sessionStorage.removeItem('agentPendingActions');
    setTimeout(() => { const c = document.getElementById('agent-cursor'); if (c) c.classList.remove('visible'); }, 800);
  }

  window.AgentActions = { runActions, findElement, stop(){stopped=true;sessionStorage.removeItem('agentPendingActions');document.getElementById('agent-cursor')?.classList.remove('visible');} };
  document.addEventListener('keydown',event=>{if(event.key==='Escape')window.AgentActions.stop();});
  window.addEventListener('load', async () => {
    const pending = sessionStorage.getItem('agentPendingActions');
    if (!pending) return;
    sessionStorage.removeItem('agentPendingActions');
    try {
      const actions = JSON.parse(pending);
      if (Array.isArray(actions) && actions.length) {
        await sleep(500);
        runActions(actions);
      }
    } catch {}
  });
})();