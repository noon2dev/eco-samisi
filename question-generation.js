import {normalizeQuestion} from './assessment-model.js';
import {validateGeneratedSet} from './public/test-workflow.js';
export function parseQuestionSet(content, expectedCount, expectedFormat) {
  const text = String(content).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('The assistant returned an invalid question set. Please try again.'); }
  if (!data || typeof data.title !== 'string' || !data.title.trim() || data.title.length > 200 || !Array.isArray(data.questions) || data.questions.length !== expectedCount) throw new Error('The assistant returned an incomplete question set. Please try again.');
  const questions = data.questions.map((q,index) => {
    if(q?.type==='text'||q?.type==='open')return normalizeQuestion(q,index);
    if (!q || typeof q.text !== 'string' || !q.text.trim() || q.text.length > 2000 || !Array.isArray(q.options) || q.options.length !== 4 || q.options.some(o => typeof o !== 'string' || !o.trim() || o.length > 1000) || new Set(q.options.map(o=>o.trim().toLowerCase())).size !== 4 || !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) throw new Error('The assistant returned an invalid answer option. Please try again.');
    return { text: q.text.trim(), options: q.options.map(o => o.trim()), correctIndex: q.correctIndex, ...(q.timeLimitSeconds!==undefined?{timeLimitSeconds:normalizeQuestion(q).timeLimitSeconds}:{}) };
  });
  return validateGeneratedSet({ title: data.title.trim(), description: typeof data.description === 'string' ? data.description.slice(0, 1000) : '', questions },expectedCount,expectedFormat);
}

export { normalizeGenerationInput as normalizeQuestionRequest } from './public/test-workflow.js';
