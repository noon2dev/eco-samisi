import test from 'node:test';
import assert from 'node:assert/strict';
import {chatWithFallback, fallbackChatModels, resolveAiModel} from './ai-provider.js';
const config={provider:'groq',tier:'free',model:'old-model',keys:{groq:'test-key',openrouter:''}};
function answer(content){return new Response('data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});}

test('uses the supported default and excludes audio, safety and embedding models',()=>{
  assert.equal(resolveAiModel('groq','free'),'openai/gpt-oss-120b');
  const candidates=fallbackChatModels('groq','free',[{id:'whisper-large-v3'},{id:'openai/gpt-oss-safeguard-20b'},{id:'canopylabs/orpheus-v1-english'},{id:'text-embedding'},{id:'openai/gpt-oss-120b',contextLength:131072},{id:'qwen/qwen3.8-27b',contextLength:131072}]);
  assert.deepEqual(candidates,['openai/gpt-oss-120b','qwen/qwen3.8-27b']);
  assert.deepEqual(fallbackChatModels('openrouter','free',[{id:'paid',free:false},{id:'free:free',free:true}]),['free:free']);
});
test('preserves the actual provider failure when the other provider has no key',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:'Invalid API key'}}),{status:401});
  try{await assert.rejects(chatWithFallback({config,messages:[]}),/401.*Invalid API key/);}finally{globalThis.fetch=original;}
});
test('recovers from a retired model using a compatible discovered chat model',async()=>{
  const original=globalThis.fetch;const attempted=[];
  globalThis.fetch=async(url,options)=>{
    if(url.endsWith('/models'))return Response.json({data:[{id:'whisper-large-v3',active:true},{id:'openai/gpt-oss-120b',active:true,context_window:131072}]});
    const model=JSON.parse(options.body).model;attempted.push(model);
    return model==='old-model'?new Response(JSON.stringify({error:{message:'Model not found'}}),{status:404}):answer('Econometrics test: Question 1');
  };
  try{const result=await chatWithFallback({config,messages:[]});assert.equal(result.content,'Econometrics test: Question 1');assert.deepEqual(attempted,['old-model','openai/gpt-oss-120b']);}finally{globalThis.fetch=original;}
});
test('empty streams are retried and are never treated as successful answers',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async(url)=>url.endsWith('/models')?Response.json({data:[{id:'old-model',active:true}]}):answer('');
  try{await assert.rejects(chatWithFallback({config,messages:[]}),/returned no answer/);}finally{globalThis.fetch=original;}
});
test('fallback providers use their own default model',async()=>{
  const original=globalThis.fetch;const models=[];
  globalThis.fetch=async(url,options)=>{models.push(JSON.parse(options.body).model);return url.includes('groq.com')?new Response('{}',{status:429}):answer('Test ready');};
  try{const result=await chatWithFallback({config:{...config,keys:{groq:'test',openrouter:'test'}},messages:[]});assert.equal(result.provider,'openrouter');assert.equal(models[1],resolveAiModel('openrouter','free'));}finally{globalThis.fetch=original;}
});
