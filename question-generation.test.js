import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuestionRequest, parseQuestionSet } from './question-generation.js';
import { estimateHeadPose } from './public/head-pose.js';

test('question generation validates model output before it can become a test draft', () => {
  const data = { title: 'Correlation', questions: [{text:'Question?',options:['A','B','C','D'],correctIndex:2}] };
  assert.equal(parseQuestionSet('```json\n'+JSON.stringify(data)+'\n```',1).questions[0].correctIndex,2);
  for (const value of ['not json', JSON.stringify({...data,questions:[]}), JSON.stringify({...data,questions:[{...data.questions[0],correctIndex:4}]}), JSON.stringify({...data,questions:[{...data.questions[0],options:['A','A','C','D']} ]})]) assert.throws(()=>parseQuestionSet(value,1));
  assert.throws(()=>normalizeQuestionRequest({topic:'Algebra',count:Infinity}));
  assert.throws(()=>normalizeQuestionRequest({topic:'Algebra',count:1.5}));
  assert.equal(normalizeQuestionRequest({topic:' Algebra ',count:5,language:'unknown'}).language,'English');
});

test('head pose handles neutral, horizontal, vertical, and invalid transforms', () => {
  const neutral=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  assert.equal(estimateHeadPose(neutral).yaw,0);
  for(const angle of [-40,40]) {
    const a=angle*Math.PI/180;const matrix=[...neutral];matrix[8]=Math.sin(a);matrix[10]=Math.cos(a);
    assert.ok(Math.abs(estimateHeadPose(matrix).yaw-angle)<.001);
  }
  const pitched=[...neutral];pitched[9]=-Math.sin(Math.PI/6);pitched[10]=Math.cos(Math.PI/6);
  assert.ok(Math.abs(estimateHeadPose(pitched).pitch-30)<.001);
  assert.equal(estimateHeadPose(null).yaw,null);
  assert.equal(estimateHeadPose([NaN]).pitch,null);
});
