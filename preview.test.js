import test from "node:test";
import assert from "node:assert/strict";
import { createPreviewMiddleware } from "./preview.js";

function request(middleware, path, { method = "GET", session = {}, body = {}, host = "localhost:3000", address = "127.0.0.1", origin, query = {} } = {}) {
  const req = { path, method, session, body, query, protocol: "http", headers: { host, ...(origin ? { origin } : {}) }, socket: { remoteAddress: address } };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, sendStatus(code) { this.statusCode = code; }, json(body) { this.body = body; return this; }, set(headers){this.headers=headers;return this;},send(body){this.body=body;return this;}, type() { return this; }, end(body) { this.body = body; } };
  let next = false;
  middleware(req, res, () => { next = true; });
  return { req, res, next };
}

test("preview login is restricted to direct local requests and same origin", () => {
  const middleware = createPreviewMiddleware();
  for (const options of [{ host: "example.com" }, { address: "192.168.1.2" }, { origin: "https://example.com" }]) {
    const result = request(middleware, "/api/preview/login", { method: "POST", ...options });
    assert.ok([403, 404].includes(result.res.statusCode));
    assert.equal(result.req.session.previewId, undefined);
  }
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    assert.equal(request(middleware, "/api/preview/login", { method: "POST" }).res.statusCode, 404);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous;
  }
});

test("preview sessions isolate edits and never fall through to live APIs", () => {
  const middleware = createPreviewMiddleware();
  const session = request(middleware, "/api/preview/login", { method: "POST" }).req.session;
  const otherSession = request(middleware, "/api/preview/login", { method: "POST" }).req.session;
  const call = (path, options) => request(middleware, path, { session, ...options });
  assert.equal(call("/api/me").res.body.user.isAdmin, true);
  assert.equal(call("/api/admin/settings").next, false);
  assert.equal(call("/api/admin/settings/bot-token", { method: "POST", body: { token: "fake" } }).res.statusCode, 403);
  assert.equal(call("/api/unhandled").next, false);
  assert.equal(call("/api/teacher/tests/preview-test", { method: "PUT", body: { title: "Edited", description: "Preview only", questions: [{ text: "Question", options: ["A", "B"], correctIndex: 1 }] } }).res.body.test.title, "Edited");
  assert.equal(request(middleware, "/api/teacher/tests", { session: otherSession }).res.body.tests[0].title, "Introduction to econometrics");
  assert.equal(call('/api/tests/DEMO01').res.statusCode,403);
  assert.equal(call('/api/tests/DEMO01/attempt',{method:'POST',body:{}}).res.statusCode,400);
  const attempt=call('/api/tests/DEMO01/attempt',{method:'POST',body:{monitoringConsent:true}}).res.body.attempt;
  assert.equal(attempt.question.correctIndex,undefined);
  const ended=call('/api/attempts/'+attempt.id+'/action',{method:'POST',body:{kind:'focus_loss',index:0,answer:1}}).res.body.attempt;
  assert.equal(ended.score,1);assert.equal(ended.cheatingFlagged,true);
  assert.equal(call('/api/teacher/tests/preview-test/monitor').res.body.participants[0].status,'auto_submitted');
  assert.match(call("/api/ai/chat", { method: "POST", body: { message: "Hello" } }).res.body, /sample response/);
  assert.equal(call("/api/me", { host: "example.com" }).res.statusCode, 401);
  call("/api/logout", { method: "POST" });
  assert.equal(call("/api/me").res.statusCode, 401);
  assert.equal(request(middleware, "/api/me").next, true);
});


test("preview full names and generated question drafts stay in their own session", () => {
  const middleware = createPreviewMiddleware();
  const session = request(middleware, "/api/preview/login", { method: "POST" }).req.session;
  const other = request(middleware, "/api/preview/login", { method: "POST" }).req.session;
  const call = (path, options) => request(middleware, path, { session, ...options });
  assert.equal(call("/api/profile", {method:"PATCH",body:{fullName:"  Aziz   Karimov  "}}).res.body.user.fullName,"Aziz Karimov");
  assert.equal(call("/api/me").res.body.user.fullName,"Aziz Karimov");
  assert.equal(request(middleware,"/api/me",{session:other}).res.body.user.fullName,"Noon Preview");
  assert.equal(call("/api/profile",{method:"PATCH",body:{fullName:"<script>"}}).res.statusCode,400);
  assert.equal(call("/api/admin/users/9000000002/profile",{method:"PATCH",body:{fullName:"Aziza Newname"}}).res.body.user.fullName,"Aziza Newname");
  assert.equal(call("/api/ai/questions",{method:"POST",body:{topic:"econometrics",count:3}}).res.body.questions.length,3);
  assert.equal(call("/api/ai/questions",{method:"POST",body:{topic:"x",count:99}}).res.statusCode,400);
});


test("expired preview cookies cannot block the home page or public configuration", () => {
  const middleware = createPreviewMiddleware();
  const session = { previewId: "expired" };
  assert.equal(request(middleware, "/", {session}).next, true);
  assert.equal(request(middleware, "/app.css", {session}).next, true);
  assert.equal(request(middleware, "/api/config", {session}).next, true);
  assert.equal(request(middleware, "/api/me", {session}).res.statusCode, 401);
});


test('preview randomization, exports and a single authorized retake preserve attempt history',()=>{
 const middleware=createPreviewMiddleware(),session=request(middleware,'/api/preview/login',{method:'POST'}).req.session;
 const call=(path,options)=>request(middleware,path,{session,...options});
 const payload={title:'Question bank',questions:Array.from({length:4},(_,i)=>({text:'Q'+i,options:['Correct','Wrong'],correctIndex:0,timeLimitSeconds:30})),delivery:{questionsPerAttempt:2,shuffleQuestions:true,shuffleOptions:true}};
 assert.equal(call('/api/teacher/tests',{method:'POST',body:{...payload,delivery:{...payload.delivery,questionsPerAttempt:5}}}).res.statusCode,400);
 const assessment=call('/api/teacher/tests',{method:'POST',body:payload}).res.body.test;
 assert.equal(call('/api/tests/'+assessment.roomId+'/info').res.body.test.questionCount,2);
 const start=()=>call('/api/tests/'+assessment.roomId+'/attempt',{method:'POST',body:{monitoringConsent:true}}).res.body.attempt;
 const a=start();assert.equal(a.questionCount,2);assert.equal(start().id,a.id);
 assert.equal(call('/api/teacher/attempts/'+a.id+'/retake',{method:'POST',body:{reason:'Connection issue'}}).res.statusCode,400);
 call('/api/attempts/'+a.id+'/action',{method:'POST',body:{kind:'focus_loss',index:0,answer:0}});
 assert.equal(start().id,a.id);
 assert.equal(call('/api/tests/'+assessment.roomId+'/retake-access').res.body.retakeAvailable,false);
 assert.equal(call('/api/teacher/attempts/'+a.id+'/retake',{method:'POST',body:{reason:'Teacher reviewed the issue'}}).res.body.retakeAvailable,true);
 assert.equal(call('/api/tests/'+assessment.roomId+'/retake-access').res.body.retakeAvailable,true);
 const b=start();assert.notEqual(b.id,a.id);assert.equal(b.attemptNumber,2);assert.equal(start().id,b.id);
 assert.equal(call('/api/teacher/attempts/'+a.id+'/retake',{method:'POST',body:{reason:'Another attempt'}}).res.statusCode,400);
 const participants=call('/api/teacher/tests/'+assessment._id+'/monitor').res.body.participants;
 assert.equal(participants.length,2);assert.equal(participants.find(p=>p.id===a.id).cheatingFlagged,true);assert.equal(participants.find(p=>p.id===a.id).isLatest,false);assert.equal(participants.find(p=>p.id===b.id).isLatest,true);
 const result=call('/api/teacher/tests/'+assessment._id+'/results.csv');assert.match(result.res.headers['Content-Type'],/text\/csv/);assert.match(result.res.body,/auto_submitted/);assert.match(result.res.body,/active/);
 const details=call('/api/teacher/tests/'+assessment._id+'/results.csv',{query:{details:'answers'}});assert.match(details.res.body,/Accepted answer/);assert.equal(details.res.body.split('\r\n').length,4);
});
