(() => {
  const screen = location.pathname.includes('teacher') ? 'teacher' : location.pathname.includes('admin') ? 'admin' : location.pathname.includes('ai.') ? 'ai' : location.pathname.includes('test.') ? 'test' : 'home';
  document.body.dataset.screen = screen;
  const nav = document.querySelector('.nav');
  const brand = nav?.querySelector('.brand');
  if (brand) brand.innerHTML = '<img src="/assets/samisi-logo.webp" alt="SamISI institute logo" width="46" height="46"><span>Eco SamISI<small>Learning workspace</small></span>';
  // Keep the original account handlers, but move page links out of the menu.
  document.querySelectorAll('.menu-dropdown a').forEach(a => { a.hidden = true; a.style.setProperty('display','none','important'); a.removeAttribute('role'); });
  if (screen === 'ai') nav.querySelectorAll('.nav-link').forEach(a => a.hidden = true);
  const navigation = document.createElement('div');
  navigation.className = 'workspace-nav'; navigation.setAttribute('aria-label', 'Workspace navigation'); navigation.setAttribute('role','navigation');
  nav?.insertBefore(navigation, nav.querySelector('.nav-right'));
  const controls = nav.querySelector('.nav-right') || nav.appendChild(Object.assign(document.createElement('div'),{className:'nav-right'}));
  const languageLabel=document.createElement('label');languageLabel.className='language-switcher';
  const languageSelect=document.createElement('select');languageSelect.className='language-select';languageSelect.setAttribute('aria-label','Interface language');
  for(const [value,label] of [['uz','UZ'],['ru','RU'],['en','EN']]){const option=document.createElement('option');option.value=value;option.textContent=label;languageSelect.append(option);}
  languageSelect.value=window.I18n.language;
  languageSelect.addEventListener('change',()=>{window.I18n.setLanguage(languageSelect.value);const url=new URL(location.href);url.searchParams.set('lang',languageSelect.value);history.replaceState(history.state,'',url);});
  languageLabel.append(languageSelect);controls.prepend(languageLabel);
  const footer = document.createElement('footer'); footer.className = 'app-footer';
  footer.innerHTML = '<span>Samarqand iqtisodiyot va servis instituti</span><span>Eco SamISI · Learn with clarity</span>';
  document.querySelector('.page')?.append(footer);
  const face = '<span class="assistant-face" aria-hidden="true"><i class="assistant-eye"></i><i class="assistant-eye"></i></span>';
  window.SamisiFace = face;
  if (screen !== 'test' && screen !== 'ai') {
    const assistant = document.createElement('a'); assistant.href='/ai.html'; assistant.className='assistant-launcher hidden'; assistant.setAttribute('data-teacher-only',''); assistant.innerHTML=face+'<span>Ask SamISI</span>'; document.body.append(assistant);
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && matchMedia('(pointer:fine)').matches) {
    let last = 0;
    document.addEventListener('pointermove', event => {
      if (performance.now()-last<90) return; last=performance.now();
      document.querySelectorAll('.assistant-face').forEach(el=>{
        const rect=el.getBoundingClientRect();
        el.style.setProperty('--eye-x',`${Math.max(-3,Math.min(3,(event.clientX-rect.left-rect.width/2)/100))}px`);
        el.style.setProperty('--eye-y',`${Math.max(-2,Math.min(2,(event.clientY-rect.top-rect.height/2)/100))}px`);
      });
    }, {passive:true});
  }
  function renderNavigation(user) {
    if (!user) return;
    navigation.replaceChildren();
    const links=[['home','/','Overview']];
    if(user.isTeacher||user.isAdmin) links.push(['ai','/ai.html','AI Studio']);
    if(screen==='ai'&&!(user.isTeacher||user.isAdmin)){location.replace('/');return;}
    if(user.isTeacher||user.isAdmin) links.splice(1,0,['teacher','/teacher.html','Tests']);
    if(user.isAdmin) links.push(['admin','/admin.html','Administration']);
    links.forEach(([key,url,label])=>{const a=document.createElement('a');a.href=url;a.textContent=label;if(screen===key)a.setAttribute('aria-current','page');navigation.append(a);});
    document.querySelectorAll('[data-teacher-only]').forEach(el=>el.classList.toggle('hidden',!(user.isTeacher||user.isAdmin)));
    document.querySelectorAll('[data-admin-only]').forEach(el=>el.classList.toggle('hidden',!user.isAdmin));
    if(user.isPreview && !footer.querySelector('.preview-badge')){const badge=document.createElement('span');badge.className='preview-badge';badge.textContent='LOCAL DEMO';footer.prepend(badge);}
  }
  window.addEventListener('samisi:user', event => renderNavigation(event.detail));
  fetch('/api/me').then(r=>r.ok?r.json():null).then(data=>renderNavigation(data?.user)).catch(()=>{});
})();
