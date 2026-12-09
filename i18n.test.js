import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { sampleQuestionSet } from './sample-questions.js';
function runtime(search='',saved='en') {
  const storage=new Map([['samisi-language',saved]]);
  const document={title:'Your workspace · Eco SamISI',documentElement:{},addEventListener(){},querySelectorAll:()=>[],getElementById:()=>null};
  const window={confirm:x=>x,alert:x=>x,dispatchEvent(){}};
  const context=vm.createContext({window,document,navigator:{language:'en-GB'},location:{search},URLSearchParams,CustomEvent:class {},localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}});
  vm.runInContext(fs.readFileSync('public/translations.js','utf8'),context);
  vm.runInContext(fs.readFileSync('public/i18n.js','utf8'),context);
  return {i18n:window.I18n,storage,document,window};
}
test('all catalog entries provide Uzbek and Russian translations',()=>{
  const {window}=runtime();
  assert.ok(Object.keys(window.SamisiTranslations).length>270);
  for(const [source,translations]of Object.entries(window.SamisiTranslations)){assert.equal(translations.length,2,source);assert.ok(translations.every(t=>typeof t==='string'&&t.trim()),source);}
});
test('language choices persist and URL choice overrides the saved preference',()=>{
  const r=runtime('?lang=uz','ru');assert.equal(r.i18n.language,'uz');
  r.i18n.setLanguage('ru');assert.equal(r.storage.get('samisi-language'),'ru');assert.equal(r.document.documentElement.lang,'ru');
  assert.equal(r.i18n.aiLanguage,'Russian');assert.equal(r.i18n.t('Save name'),'Сохранить имя');
  r.i18n.setLanguage('bad');assert.equal(r.i18n.language,'ru');
  assert.equal(runtime('?lang=bad','uz').i18n.language,'uz');
});
test('translated dynamic labels preserve names, codes, counts and filenames',()=>{
  const {i18n}=runtime();
  assert.equal(i18n.t('Welcome back, Aziz Karimov.','uz'),'Xush kelibsiz, Aziz Karimov.');
  assert.equal(i18n.t('3 of 5 answered','ru'),'Ответов: 3 из 5');
  assert.equal(i18n.t('Document: seminar.docx','uz'),'Hujjat: seminar.docx');
  assert.equal(i18n.t('Question 2: select a correct answer.','ru'),'Вопрос 2: выберите правильный ответ.');
  assert.equal(i18n.t('DEMO01','ru'),'DEMO01');
  assert.equal(i18n.t('Student-authored question','uz'),'Student-authored question');
});
test('sample questions use the requested language without changing the answer key',()=>{
  const en=sampleQuestionSet('English',3),uz=sampleQuestionSet('Uzbek',3),ru=sampleQuestionSet('Russian',3);
  assert.match(uz.title,/Ekonometrika/);assert.match(ru.questions[0].text,/корреляция/);
  assert.deepEqual(uz.questions.map(q=>q.correctIndex),en.questions.map(q=>q.correctIndex));
  assert.deepEqual(ru.questions.map(q=>q.correctIndex),en.questions.map(q=>q.correctIndex));
});
