(() => {
  const dictionary = window.SamisiTranslations || {};
  const supported = ['en', 'uz', 'ru'];
  const locales = { en:'en-GB', uz:'uz-UZ', ru:'ru-RU' };
  let saved;
  try { saved = localStorage.getItem('samisi-language'); } catch {}
  const requested = new URLSearchParams(location.search).get('lang');
  let language = supported.includes(requested) ? requested : supported.includes(saved) ? saved : supported.includes(navigator.language?.slice(0,2)) ? navigator.language.slice(0,2) : 'en';
  const textSources = new WeakMap();
  const attributeSources = new WeakMap();
  const originalTitle = document.title;
  const excluded = 'script,style,noscript,code,pre,textarea,svg,canvas,video,[data-user-content],[data-i18n-ignore],.bubble,#profile-name,#menu-name,#avatar-wrap,#test-form .q-title,#test-form .opt span,.test-item h3,.test-item>p,#generated-questions h3,#generated-questions strong,#generated-questions ol';
  const templates = [
    [/^(Another person in view|Face not visible|Head turned away|Eyes off screen|Talking|Too far from camera) · (\d+)× · (\d+)s$/, (m,l)=>`${translate(m[1],l)} · ${m[2]}× · ${m[3]} ${l==='uz'?'son':'с'}`],
    [/^(Another person in view|Face not visible|Head turned away|Eyes off screen|Talking|Too far from camera) · (\d+)s$/, (m,l)=>`${translate(m[1],l)} · ${m[2]} ${l==='uz'?'son':'с'}`],
    [/^Added (\d+) min · (.+)$/s, (m,l)=>l==='uz'?`${m[1]} daqiqa qo‘shildi · ${translate(m[2],l)}`:`Добавлено ${m[1]} мин · ${translate(m[2],l)}`],
    [/^(Paused|Resumed) · (.+)$/s, (m,l)=>`${m[1]==='Paused'?(l==='uz'?'To‘xtatildi':'Пауза'):(l==='uz'?'Davom ettirildi':'Возобновлено')} · ${translate(m[2],l)}`],
    [/^(\d+) updated$/, (m,l)=>l==='uz'?`${m[1]} ta talaba`:`студентов: ${m[1]}`],
    [/^Teacher added (\d+) min$/, (m,l)=>l==='uz'?`O‘qituvchi ${m[1]} daqiqa qo‘shdi`:`Преподаватель добавил ${m[1]} мин`],
    [/^Your teacher added (\d+) min to this question\.$/, (m,l)=>l==='uz'?`O‘qituvchingiz bu savolga ${m[1]} daqiqa qo‘shdi.`:`Преподаватель добавил ${m[1]} мин к этому вопросу.`],
    [/^(\d+) questions? · (.+) in total$/, (m,l)=>{const d=m[2].replace(/(\d+) min/,l==='uz'?'$1 daqiqa':'$1 мин').replace(/(\d+) sec/,l==='uz'?'$1 soniya':'$1 с');return l==='uz'?`${m[1]} ta savol · jami ${d}`:`Вопросов: ${m[1]} · всего ${d}`;}],
    [/^Welcome back, (.*)\.$/s, (m, l) => l === 'uz' ? `Xush kelibsiz, ${m[1]}.` : `С возвращением, ${m[1]}.`],
    [/^Signed in as (.*)\.$/s, (m,l) => l === 'uz' ? `Siz ${m[1]} sifatida kirdingiz.` : `Вы вошли как ${m[1]}.`],
    [/^Your account · (.+)$/s, (m,l) => `${l==='uz'?'Hisobingiz':'Ваш аккаунт'} · ${translate(m[1],l)}`],
    [/^(\d+) answered$/, (m,l)=>l==='uz'?`${m[1]} ta javob berilgan`:`Отвечено: ${m[1]}`],
    [/^Review (\d+) \/ (\d+)$/, (m,l)=>l==='uz'?`Tekshirish ${m[1]} / ${m[2]}`:`Проверка ${m[1]} / ${m[2]}`],
    [/^(\d+) min total$/, (m,l)=>l==='uz'?`Jami ${m[1]} daqiqa`:`Всего ${m[1]} мин`],
    [/^Score ([\d.]+) \/ (\d+)( · AI grading…| · needs your grading)?$/, (m,l)=>(l==='uz'?`Natija ${m[1]} / ${m[2]}`:`Результат ${m[1]} / ${m[2]}`)+(m[3]?' · '+translate(m[3].slice(3),l):'')],
    [/^(Correct|Partly correct|Incorrect) · (by you|by AI)( — .*)?$/s, (m,l)=>`${translate(m[1],l)} · ${translate(m[2],l)}${m[3]||''}`],
    [/^AI grading failed: (.*)$/s, (m,l)=>`${translate('AI grading failed',l)}: ${translate(m[1],l)}`],
    [/^Waiting for students. Share room code (.+) to begin.$/, (m,l)=>l==='uz'?`Talabalar kutilmoqda. Boshlash uchun ${m[1]} xona kodini ulashing.`:`Ожидание студентов. Поделитесь кодом комнаты ${m[1]}, чтобы начать.`],
    [/^Live · updated (.+)$/, (m,l)=>l==='uz'?`Jonli · yangilandi ${m[1]}`:`Онлайн · обновлено ${m[1]}`],
    [/^Live camera · (\d+)s ago$/, (m,l)=>l==='uz'?`Jonli kamera · ${m[1]} soniya oldin`:`Камера · ${m[1]} с назад`],
    [/^Bank size: (\d+)$/, (m,l)=>l==='uz'?`Bankdagi savollar: ${m[1]}`:`Вопросов в банке: ${m[1]}`],
    [/^Attempt (\d+)$/, (m,l)=>l==='uz'?`${m[1]}-urinish`:`Попытка ${m[1]}`],
    [/^(\d+) of (\d+) questions per attempt( · Randomized)?$/, (m,l)=>l==='uz'?`Har bir urinishda ${m[2]} tadan ${m[1]} ta savol${m[3]?' · Tasodifiy':''}`:`${m[1]} из ${m[2]} вопросов на попытку${m[3]?' · Случайный порядок':''}`],
    [/^(\d+)–(\d+) min total$/, (m,l)=>l==='uz'?`Jami ${m[1]}–${m[2]} daqiqa`:`Всего ${m[1]}–${m[2]} мин`],
    [/^Step (\d+) of (\d+)$/, (m,l)=>l==='uz'?`${m[2]} bosqichdan ${m[1]}-bosqich`:`Шаг ${m[1]} из ${m[2]}`],
    [/^Test saved. Room code: (.+)$/, (m,l)=>l==='uz'?`Test saqlandi. Xona kodi: ${m[1]}`:`Тест сохранён. Код комнаты: ${m[1]}`],
    [/^Question (\d+) \/ (\d+) · (\d+) answered$/, (m,l)=>l==='uz'?`Savol ${m[1]} / ${m[2]} · ${m[3]} ta javob`:`Вопрос ${m[1]} / ${m[2]} · отвечено: ${m[3]}`],
    [/^Question (\d+) of (\d+)$/, (m,l) => l==='uz' ? `${m[2]} ta savoldan ${m[1]}-savol` : `Вопрос ${m[1]} из ${m[2]}`],
    [/^Question (\d+)$/, (m,l) => l==='uz' ? `${m[1]}-savol` : `Вопрос ${m[1]}`],
    [/^Question (\d+): text is required\.$/, (m,l) => l==='uz' ? `${m[1]}-savol: matnni kiriting.` : `Вопрос ${m[1]}: введите текст.`],
    [/^Question (\d+): at least 2 options required\.$/, (m,l) => l==='uz' ? `${m[1]}-savol: kamida 2 ta variant kerak.` : `Вопрос ${m[1]}: нужно не менее 2 вариантов.`],
    [/^Question (\d+): all options must have text\.$/, (m,l) => l==='uz' ? `${m[1]}-savol: barcha variantlarni to‘ldiring.` : `Вопрос ${m[1]}: заполните все варианты.`],
    [/^Question (\d+): select a correct answer\.$/, (m,l) => l==='uz' ? `${m[1]}-savol: to‘g‘ri javobni belgilang.` : `Вопрос ${m[1]}: выберите правильный ответ.`],
    [/^(\d+) of (\d+) answered$/, (m,l) => l==='uz' ? `${m[2]} ta savoldan ${m[1]} tasiga javob berildi` : `Ответов: ${m[1]} из ${m[2]}`],
    [/^(\d+) answered$/, (m,l) => l==='uz' ? `${m[1]} ta javob berildi` : `Ответов: ${m[1]}`],
    [/^Correct answer: (.+)$/, (m,l) => `${l==='uz'?'To‘g‘ri javob':'Правильный ответ'}: ${m[1]}`],
    [/^Full name for (.+)$/s, (m,l) => l==='uz' ? `${m[1]} — ism va familiya` : `Полное имя: ${m[1]}`],
    [/^Document: (.+)$/s, (m,l) => `${l==='uz'?'Hujjat':'Документ'}: ${m[1]}`],
    [/^Document loaded \((\d+) chars\)\.$/, (m,l) => l==='uz' ? `Hujjat yuklandi (${m[1]} belgi).` : `Документ загружен (${m[1]} символов).`],
    [/^Action failed: (.+)$/s, (m,l) => `${l==='uz'?'Amal bajarilmadi':'Не удалось выполнить действие'}: ${translate(m[1],l)}`],
    [/^Error: (.+)$/s, (m,l) => `${l==='uz'?'Xato':'Ошибка'}: ${translate(m[1],l)}`],
    [/^OpenRouter: (.+) · Groq: (.+) · Active: (.+) · Plan: (.+)(.*)$/s, (m,l) => {
      const configured = value => value.replace(/not configured/g,l==='uz'?'sozlanmagan':'не настроен').replace(/configured \(env\)/g,l==='uz'?'sozlangan (muhit)':'настроен (окружение)').replace(/configured \(database\)/g,l==='uz'?'sozlangan (baza)':'настроен (база)');
      return `OpenRouter: ${configured(m[1])} · Groq: ${configured(m[2])} · ${l==='uz'?'Faol':'Активный'}: ${m[3]} · ${l==='uz'?'Tarif':'Тариф'}: ${m[4].replace(/Free/g,translate('Free',l)).replace(/Paid/g,translate('Paid',l)).replace(/Model:/g,l==='uz'?'Model:':'Модель:').replace(/Override: on/g,l==='uz'?'Boshqa model: yoqilgan':'Другая модель: включена')}${m[5]}`;
    }],
  ];
  function translate(source, lang = language) {
    if (lang === 'en' || !source) return source;
    if (Object.hasOwn(dictionary, source)) return dictionary[source][lang === 'uz' ? 0 : 1];
    for (const [pattern, render] of templates) { const match = source.match(pattern); if (match) return render(match,lang); }
    return source;
  }
  function translateNode(node) {
    if (!node.parentElement || node.parentElement.closest(excluded)) return;
    const text = node.nodeValue;
    const prior = textSources.get(node);
    const source = prior && text === prior.rendered ? prior.source : text;
    const trimmed = source.trim();
    const translated = translate(trimmed);
    const rendered = source.replace(trimmed, translated);
    textSources.set(node, { source, rendered });
    if (text !== rendered) node.nodeValue = rendered;
  }
  function translateAttributes(element) {
    if (element.tagName === 'OPTION' && !element.hasAttribute('value')) element.value = element.textContent;
    const sources = attributeSources.get(element) || new Map();
    for (const name of ['placeholder','aria-label','title','alt']) {
      if (!element.hasAttribute(name)) continue;
      const current = element.getAttribute(name);
      const prior = sources.get(name);
      const source = prior && current === prior.rendered ? prior.source : current;
      const rendered = translate(source);
      sources.set(name,{source,rendered});
      if (rendered !== current) element.setAttribute(name, rendered);
    }
    attributeSources.set(element,sources);
    if (element.matches('[data-local-time]')) {
      const timestamp = Number(element.dataset.localTime);
      const text = timestamp ? new Date(timestamp).toLocaleString(locales[language]) : '—';
      if (element.textContent !== text) element.textContent = text;
    }
    if (element.matches('.test-meta[data-timestamp]')) {
      const n = Number(element.dataset.questionCount);
      const words = language==='uz' ? `${n} ta savol` : language==='ru' ? `Вопросов: ${n}` : `${n} questions`;
      const room = element.dataset.room ? ` · ${language==='uz'?'Xona':language==='ru'?'Комната':'Room'}: ${element.dataset.room}` : '';
      const date = new Date(Number(element.dataset.timestamp)).toLocaleString(locales[language]);
      const text = `${words}${room} · ${language==='uz'?'Yangilangan':language==='ru'?'Обновлено':'Updated'} ${date}`;
      if (element.textContent!==text) element.textContent=text;
    }
  }
  function apply(root = document.body) {
    if (!root) return;
    if (root.nodeType === 3) { translateNode(root); return; }
    if (root.nodeType === 1 && root.tagName === 'TD') { const heading=root.closest('table')?.querySelectorAll('thead th')[root.cellIndex]; if(heading)root.dataset.label=heading.textContent; }
    if (root.nodeType !== 1 || root.closest(excluded)) return;
    translateAttributes(root);
    if (root.matches('[data-local-time],.test-meta[data-timestamp]')) return;
    for (const child of Array.from(root.childNodes)) apply(child);
  }
  function setLanguage(next) {
    if (!supported.includes(next)) return;
    language = next; document.documentElement.lang = next;
    try { localStorage.setItem('samisi-language',next); } catch {}
    document.querySelectorAll('.language-select').forEach(select => select.value=next);
    document.title=translate(originalTitle);
    apply();
    const questionLanguage=document.getElementById('question-language');
    if(questionLanguage && !questionLanguage.dataset.manuallyChosen) questionLanguage.value={en:'English',uz:'Uzbek',ru:'Russian'}[next];
    window.dispatchEvent(new CustomEvent('samisi:language',{detail:{language:next,locale:locales[next]}}));
  }
  window.I18n = { t:translate, apply, setLanguage, get language(){return language;}, get locale(){return locales[language];}, get aiLanguage(){return {en:'English',uz:'Uzbek',ru:'Russian'}[language];} };
  document.documentElement.lang=language;
  const nativeConfirm=window.confirm.bind(window), nativeAlert=window.alert.bind(window);
  window.confirm=text=>nativeConfirm(translate(String(text)));
  window.alert=text=>nativeAlert(translate(String(text)));
  document.addEventListener('DOMContentLoaded',()=>{
    document.getElementById('question-language')?.addEventListener('change',event=>event.target.dataset.manuallyChosen='true');
    setLanguage(language);
    const pending=new Set();let scheduled=false;
    new MutationObserver(records=>{
      for(const record of records) {
        if(record.type==='childList') for(const node of record.addedNodes) pending.add(node);
        else pending.add(record.target);
      }
      if(scheduled||!pending.size)return;
      scheduled=true;queueMicrotask(()=>{scheduled=false;const nodes=[...pending];pending.clear();for(const node of nodes)if(node.isConnected)apply(node);});
    }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label','title','alt']});
  });
})();
