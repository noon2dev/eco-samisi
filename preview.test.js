import test from "node:test";
import assert from "node:assert/strict";
import { createPreviewMiddleware } from "./preview.js";

function request(middleware, path, { method = "GET", session = {}, body = {}, host = "localhost:3000", address = "127.0.0.1", origin } = {}) {
  const req = { path, method, session, body, protocol: "http", headers: { host, ...(origin ? { origin } : {}) }, socket: { remoteAddress: address } };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, sendStatus(code) { this.statusCode = code; }, json(body) { this.body = body; return this; }, type() { return this; }, end(body) { this.body = body; } };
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
