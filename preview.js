import crypto from "node:crypto";
import {exportResults} from "./assessment-results.js";
import {newAttempt,applyAttemptAction,publicAttempt,advanceExpired,scoreAnswers,normalizeQuestion,normalizeDelivery,latestAttempt,authorizeRetake,summarizeAttempt,normalizeTimeAction,ungradedOpenAnswers,applyGrades} from "./assessment-model.js";
import {splitEmpty,demoGrade} from "./open-grading.js";
// Preview grading is instant and uses keyword overlap instead of a real AI.
function demoGradeAttempt(attempt,includeFailed=false){const items=ungradedOpenAnswers(attempt,{includeFailed});if(!items.length)return attempt;const {empty,toGrade}=splitEmpty(items);return applyGrades(attempt,[...empty,...toGrade.map(demoGrade)],'ai',Date.now());}
import { sampleQuestionSet } from "./sample-questions.js";
import { normalizeQuestionRequest } from "./question-generation.js";

// Preview requests never reach the real database or AI providers.
export function isLocalPreview(req) {
  return process.env.NODE_ENV !== "production"
    && ["localhost", "127.0.0.1", "[::1]"].includes((req.headers.host || "").replace(/:\d+$/, ""))
    && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
}

export function createPreviewMiddleware() {
  const sessions = new Map();
  return (req, res, next) => {
    const local = isLocalPreview(req);
    if (req.path === "/api/preview/login" && req.method === "POST") {
      if (!local) return res.sendStatus(404);
      if (req.headers.origin && req.headers.origin !== `${req.protocol}://${req.headers.host}`) return res.sendStatus(403);
      const now = Date.now();
      const user = { telegramId: "9000000001", fullName: "Noon Preview", firstName: "Noon", lastName: "Preview", username: "samisi_demo", photoUrl: "", authDate: Math.floor(now / 1000), isAdmin: true, isTeacher: true, isPreview: true };
      const id = crypto.randomUUID();
      const test = { _id: "preview-test", roomId: "DEMO01", title: "Introduction to econometrics", description: "A sample test for exploring the student and teacher screens.", teacherTelegramId: user.telegramId, createdAt: now, updatedAt: now, questions: [
        { text: "What does a correlation coefficient measure?", options: ["The strength and direction of a linear relationship", "The sample size", "The average price"], correctIndex: 0 },
        { text: "Which variable is predicted in a regression model?", options: ["The independent variable", "The dependent variable", "The sample size"], correctIndex: 1 },
      ] };
      // Bound memory use; preview state expires after six hours.
      for (const [key, value] of sessions) if (now - value.createdAt > 21600000) sessions.delete(key);
      if (sessions.size >= 100) sessions.delete(sessions.keys().next().value);
      sessions.set(id, { createdAt: now, user, users: [user, { telegramId: "9000000002", fullName: "Aziza Karimova", firstName: "Aziza", lastName: "Student", isAdmin: false, isTeacher: false }], tests: [test], messages: [], attempts: new Map() });
      req.session = { previewId: id };
      return res.json({ user });
    }
    // Static pages and public configuration must remain reachable after restart.
    if (!req.path.startsWith("/api/") || req.path === "/api/config") return next();
    if (!req.session?.previewId) return next();
    const state = sessions.get(req.session.previewId);
    if (!local || !state || Date.now() - state.createdAt > 21600000) {
      req.session = null;
      return res.status(401).json({ error: "Preview expired. Open the home page and start a new preview." });
    }
    if (!req.path.startsWith("/api/")) return next();
    if (req.method !== "GET" && req.headers.origin && req.headers.origin !== `${req.protocol}://${req.headers.host}`) return res.sendStatus(403);
    const { user, tests, messages } = state;
    const route = req.path;
    if (route === "/api/logout") { sessions.delete(req.session.previewId); req.session = null; return res.json({ ok: true }); }
    if (route === "/api/config") return res.json({ previewAvailable: true });
    if (route === "/api/me") return res.json({ user });
    if (route === "/api/admin/users") return res.json({ users: state.users });
    const profileMatch = route.match(/^\/api\/admin\/users\/(\d+)\/profile$/);
    if ((route === "/api/profile" || profileMatch) && req.method === "PATCH") {
      const fullName = String(req.body?.fullName || "").replace(/\s+/g, " ").trim();
      if (fullName.length < 2 || fullName.length > 100 || /[<>\x00-\x1f]/.test(fullName)) return res.status(400).json({ error: "Enter your full name (2–100 characters)." });
      const target = profileMatch ? state.users.find(u=>u.telegramId === profileMatch[1]) : user;
      if (!target) return res.status(404).json({ error: "User not found" });
      target.fullName = fullName;
      return res.json({ user: target });
    }
    if(route==='/api/ai/review-question'&&req.method==='POST')return res.json({review:'Demo review: check that the answer key is correct, the wording is unambiguous and the time limit is realistic. Live AI review is available after signing in with a real account.'});
    if (route === "/api/ai/questions" && req.method === "POST") {
      let requested;
      try { requested = normalizeQuestionRequest(req.body); } catch(error) { return res.status(400).json({ error: error.message }); }
      if(requested.count>5)return res.status(400).json({error:'The local demo includes up to 5 sample questions. Sign in with a real account to generate larger sets.'});
      return res.json(sampleQuestionSet(requested.language, requested.count));
    }
    if (route === "/api/admin/admins" && req.method === "GET") return res.json({ admins: [user.telegramId] });
    if (route === "/api/admin/teachers" && req.method === "GET") return res.json({ teachers: state.users.filter(u=>u.isTeacher).map(u=>u.telegramId) });
    if (route === "/api/admin/teachers" && req.method === "POST") { const target=state.users.find(u=>u.telegramId===String(req.body?.telegramId||''));if(!target)return res.status(400).json({error:"A numeric Telegram ID is required"});target.isTeacher=true;return res.json({ teachers: state.users.filter(u=>u.isTeacher).map(u=>u.telegramId) }); }
    const adminTeacherMatch = route.match(/^\/api\/admin\/teachers\/(\d+)$/);
    if (adminTeacherMatch && req.method === "DELETE") { const target=state.users.find(u=>u.telegramId===adminTeacherMatch[1]);if(target&&target!==user)target.isTeacher=false;return res.json({ teachers: state.users.filter(u=>u.isTeacher).map(u=>u.telegramId) }); }
    state.aiLimits ||= { sessionDurationMinutes: 360, dailyLimit: 100 };
    if (route === "/api/admin/settings/ai-limits" && req.method === "POST") { state.aiLimits = { sessionDurationMinutes: Math.max(5, Math.min(1440, Number(req.body?.sessionDurationMinutes || 360))), dailyLimit: Math.max(1, Math.min(5000, Number(req.body?.dailyLimit || 100))) }; return res.json({ ok: true, ...state.aiLimits }); }
    if (route === "/api/admin/settings" && req.method === "GET") return res.json({ aiProvider: "openrouter", aiTier: "free", aiModel: "Preview", ...state.aiLimits });
    if (route === "/api/admin/ai/usage") return res.json({ usage: [] });
    if (route === "/api/admin/ai/runs") return res.json({ runs: [] });
    if (route === "/api/teacher/tests") {
      if (req.method === "GET") return res.json({ tests });
      if (req.method === "POST") {
        try {
        if(req.body.creationRequestId){if(!/^[a-zA-Z0-9_-]{8,100}$/.test(req.body.creationRequestId))return res.status(400).json({error:'Invalid creation request.'});const existing=tests.find(t=>t.creationRequestId===req.body.creationRequestId&&t.teacherTelegramId===user.telegramId);if(existing)return res.json({test:existing});}
        const delivery=normalizeDelivery(req.body.delivery,(req.body.questions||[]).length);
        const test = { ...req.body, delivery, questions:(req.body.questions||[]).map(normalizeQuestion), _id: crypto.randomUUID(), roomId: crypto.randomBytes(3).toString("hex").toUpperCase(), teacherTelegramId: user.telegramId, createdAt: Date.now(), updatedAt: Date.now() };
        tests.push(test);
        return res.json({ test });
        }catch(e){return res.status(400).json({error:e.message});}
      }
    }
    const teacherMatch = route.match(/^\/api\/teacher\/tests\/([^/]+)$/);
    if (teacherMatch) {
      const index = tests.findIndex(test => test._id === teacherMatch[1]);
      if (index < 0) return res.status(404).json({ error: "Test not found" });
      if (req.method === "DELETE") { tests.splice(index, 1); return res.json({ ok: true }); }
      if (req.method === "PUT") {try{const questions=(req.body.questions||[]).map(normalizeQuestion),delivery=normalizeDelivery(req.body.delivery,questions.length);Object.assign(tests[index], { title: req.body.title, description: req.body.description, questions, delivery, updatedAt: Date.now() }); return res.json({ test: tests[index] });}catch(e){return res.status(400).json({error:e.message});} }
    }
    const infoMatch=route.match(/^\/api\/tests\/([^/]+)\/info$/);
    if(infoMatch && req.method==='GET') {const test=tests.find(t=>t._id===infoMatch[1]||t.roomId===infoMatch[1].toUpperCase());if(!test)return res.status(404).json({error:"Test not found"});return res.json({test:{title:test.title,description:test.description||"",questionCount:test.delivery?.questionsPerAttempt||test.questions.length}});}
    const eligibilityMatch=route.match(/^\/api\/tests\/([^/]+)\/retake-access$/);
    if(eligibilityMatch){const test=tests.find(t=>t._id===eligibilityMatch[1]||t.roomId===eligibilityMatch[1].toUpperCase());if(!test)return res.status(404).json({error:'Test not found'});const prior=latestAttempt([...state.attempts.values()].filter(a=>a.testId===test._id&&a.studentTelegramId===user.telegramId));const value=prior?advanceExpired(prior,Date.now()):null;return res.json({canStart:!value||value.status==='active'||!!(value.retakeAuthorization&&!value.retakeAuthorization.consumedAt),retakeAvailable:!!(value&&value.status!=='active'&&value.retakeAuthorization&&!value.retakeAuthorization.consumedAt)});}
    const startMatch=route.match(/^\/api\/tests\/([^/]+)\/attempt$/);
    if(startMatch&&req.method==='POST'){
      if(req.body?.monitoringConsent!==true)return res.status(400).json({error:'Camera monitoring consent is required.'});const test=tests.find(t=>t._id===startMatch[1]||t.roomId===startMatch[1].toUpperCase());if(!test)return res.status(404).json({error:'Test not found'});
      const prior=latestAttempt([...state.attempts.values()].filter(a=>a.testId===test._id&&a.studentTelegramId===user.telegramId));const now=Date.now();let attempt=prior?advanceExpired(prior,now):null;
      if(attempt)state.attempts.set(attempt._id,attempt);
      if(!attempt||(attempt.status!=='active'&&attempt.retakeAuthorization&&!attempt.retakeAuthorization.consumedAt)){
        const options=attempt?{attemptNumber:(attempt.attemptNumber||1)+1,previousAttemptId:attempt._id}:{};
        if(attempt){attempt.retakeAuthorization={...attempt.retakeAuthorization,consumedAt:now};state.attempts.set(attempt._id,attempt);}
        attempt={...newAttempt(test,user,now,options),_id:crypto.randomUUID()};state.attempts.set(attempt._id,attempt);
      }
      return res.json({attempt:publicAttempt(attempt,now)});
    }
    const actionMatch=route.match(/^\/api\/attempts\/([^/]+)\/(action|frame)$/);
    if(actionMatch&&req.method==='POST'){const attempt=state.attempts.get(actionMatch[1]);if(!attempt)return res.status(404).json({error:'Attempt not found'});if(actionMatch[2]==='frame')return res.sendStatus(204);if(!['answer','next','submit','heartbeat','focus_loss','proctor'].includes(req.body?.kind))return res.status(400).json({error:'Invalid action'});try{const next=demoGradeAttempt(applyAttemptAction(attempt,req.body,Date.now()));state.attempts.set(next._id,next);return res.json({attempt:publicAttempt(next,Date.now())});}catch(e){return res.status(400).json({error:e.message});}}
    const monitorMatch=route.match(/^\/api\/teacher\/tests\/([^/]+)\/monitor$/);
    if(monitorMatch){const attempts=[...state.attempts.values()].filter(a=>a.testId===monitorMatch[1]);const participants=attempts.map(a=>{const next=demoGradeAttempt(advanceExpired(a,Date.now()));state.attempts.set(next._id,next);const latest=latestAttempt(attempts.filter(item=>item.studentTelegramId===a.studentTelegramId));return{...summarizeAttempt(next,Date.now(),latest._id===a._id),cameraUpdatedAt:null};});return res.json({participants});}
    const retakeMatch=route.match(/^\/api\/teacher\/attempts\/([^/]+)\/retake$/);
    if(retakeMatch&&req.method==='POST'){try{const attempt=state.attempts.get(retakeMatch[1]);if(!attempt)return res.status(404).json({error:'Attempt not found'});const latest=latestAttempt([...state.attempts.values()].filter(a=>a.testId===attempt.testId&&a.studentTelegramId===attempt.studentTelegramId));if(latest._id!==attempt._id)return res.status(400).json({error:'Only the latest attempt can be authorized for a retake.'});const next=authorizeRetake(attempt,user,req.body.reason,Date.now());state.attempts.set(next._id,next);return res.json({ok:true,retakeAvailable:true});}catch(e){return res.status(400).json({error:e.message});}}
    const exportMatch=route.match(/^\/api\/teacher\/tests\/([^/]+)\/results.csv$/);
    if(exportMatch){if(!tests.some(t=>t._id===exportMatch[1]))return res.status(404).json({error:'Test not found'});const attempts=[...state.attempts.values()].filter(a=>a.testId===exportMatch[1]).map(a=>advanceExpired(a,Date.now()));const details=req.query?.details==='answers';return res.set({'Cache-Control':'no-store','Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="assessment-'+(details?'answers':'results')+'.csv"'}).send(exportResults(attempts,details));}
    const timeMatch=route.match(/^\/api\/teacher\/(attempts|tests)\/([^/]+)\/time$/);
    if(timeMatch&&req.method==='POST'){try{const action=normalizeTimeAction(req.body),now=Date.now();
      if(timeMatch[1]==='attempts'){const attempt=state.attempts.get(timeMatch[2]);if(!attempt)return res.status(404).json({error:'Attempt not found'});const next=applyAttemptAction(attempt,action,now);state.attempts.set(next._id,next);return res.json({attempt:publicAttempt(next,now)});}
      if(!tests.some(t=>t._id===timeMatch[2]))return res.status(404).json({error:'Test not found'});let updated=0;
      for(const attempt of [...state.attempts.values()].filter(a=>a.testId===timeMatch[2])){const current=advanceExpired(attempt,now);if(current.status!=='active'){state.attempts.set(current._id,current);continue;}const next=applyAttemptAction(current,action,now);state.attempts.set(next._id,next);if(next.updatedAt===now)updated++;}
      return res.json({updated});}catch(e){return res.status(400).json({error:e.message});}}
    const gradeMatch=route.match(/^\/api\/teacher\/attempts\/([^/]+)\/(grade|regrade)$/);
    if(gradeMatch&&req.method==='POST'){try{const attempt=state.attempts.get(gradeMatch[1]);if(!attempt)return res.status(404).json({error:'Attempt not found'});const next=gradeMatch[2]==='grade'?applyGrades(advanceExpired(attempt,Date.now()),[{index:Number(req.body?.index),score:Number(req.body?.score),feedback:String(req.body?.feedback||'')}],'teacher',Date.now()):demoGradeAttempt(attempt,true);state.attempts.set(next._id,next);return res.json({ok:true});}catch(e){return res.status(400).json({error:e.message});}}
    const endMatch=route.match(/^\/api\/teacher\/attempts\/([^/]+)\/end$/);if(endMatch){const attempt=state.attempts.get(endMatch[1]);if(!attempt)return res.status(404).json({error:'Attempt not found'});if(!req.body?.reason?.trim())return res.status(400).json({error:'Enter a reason'});const next=demoGradeAttempt(applyAttemptAction(attempt,{kind:'terminate',reason:req.body.reason},Date.now()));state.attempts.set(next._id,next);return res.json({attempt:publicAttempt(next,Date.now())});}
    if (route === "/api/ai/session" || route === "/api/ai/session/reset") {
      if (req.method === "POST") messages.length = 0;
      return res.json({ session: { id: "preview", status: "active", createdAt: state.createdAt, expiresAt: state.createdAt + 21600000, documentName: "" }, config: { provider: "Demo", tier: "preview", model: "Sample responses" } });
    }
    if (route === "/api/ai/messages") return res.json({ messages });
    if (route === "/api/ai/chat" && req.method === "POST") {
      let content = req.body?.language === "Uzbek" ? "Bu dizaynni sinash uchun namuna javob. O‘qituvchi bo‘limida namuna testni tahrirlashingiz yoki DEMO01 xonasini sinashingiz mumkin. Haqiqiy AI javoblari uchun o‘z hisobingiz bilan kiring." : req.body?.language === "Russian" ? "Это пример ответа для демонстрации. Вы можете отредактировать пробный тест в кабинете преподавателя или открыть комнату DEMO01. Чтобы получать настоящие ответы ИИ, войдите со своим аккаунтом." : "This is a sample response for the design preview. You can explore the Teacher panel, edit a sample test, or try room DEMO01. Live AI responses are available after signing in with a real account.";
      const instruction=String(req.body?.message||'').toLowerCase();
      // Preview only: a site-actions block typed into the chat is echoed back so website actions can be tried without an AI provider.
      const typedActions=String(req.body?.message||'').match(/```site-actions\s*[\s\S]*?```/i);if(typedActions)content='Demo: running the website actions you typed.\n\n'+typedActions[0];
      if(!typedActions&&/(?:make|create|build|yarat|tuz|созда|сдела|состав)/u.test(instruction)&&/(?:test|quiz|question|savol|тест|вопрос)/u.test(instruction)){
        const count=Number(instruction.match(/\b(\d+)\b/)?.[1]||3);
        if(count<1||count>5)content='The local demo includes up to 5 sample questions. Sign in with a real account to generate larger sets.';
        else{const action={type:/(?:test|quiz|тест)/u.test(instruction)?'create_test':'generate_questions',topic:'Introduction to econometrics',count,language:req.body?.language||'English',difficulty:'Introductory',format:/(?:mixed|aralash|смеш)/u.test(instruction)?'mixed':/(?:written|yozma|письмен)/u.test(instruction)?'text':'choice'};content=(req.body?.language==='Uzbek'?'Sinov rejimida ekonometrika bo‘yicha namuna savollardan foydalanaman.':req.body?.language==='Russian'?'В демонстрации использую пример вопросов по эконометрике.':'In this demo I will use the sample econometrics questions.')+'\n\n```site-actions\n'+JSON.stringify([action])+'\n```';}
      }
      messages.push({ id: crypto.randomUUID(), role: "user", content: String(req.body.message || ""), createdAt: Date.now() }, { id: crypto.randomUUID(), role: "assistant", content, createdAt: Date.now() });
      res.type("text/event-stream");
      return res.end(`data: ${JSON.stringify({ type: "token", token: content })}\n\ndata: ${JSON.stringify({ type: "done", provider: "Demo", model: "Sample responses" })}\n\n`);
    }
    return res.status(403).json({ error: "This action is unavailable in the local design preview. Sample tests can be edited in the Teacher panel." });
  };
}
