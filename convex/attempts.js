import { mutation } from './_generated/server';
import { v } from 'convex/values';
import { newAttempt, applyAttemptAction, publicAttempt, advanceExpired, latestAttempt, authorizeRetake, summarizeAttempt, TEACHER_TIME_ACTIONS, ungradedOpenAnswers, applyGrades } from '../assessment-model.js';
import { verifyServerProof } from '../server-auth.js';
const proof = v.object({ expiresAt: v.number(), signature: v.string() });
const authorize = (operation, payload, authorization) => verifyServerProof('attempts:' + operation, payload, authorization, process.env.PROFILE_WRITE_SECRET);
async function persist(ctx, attempt) {
  const { _id, _creationTime, ...patch } = attempt;
  await ctx.db.patch(_id, patch);
}
async function ownedTest(ctx, payload) {
  const test = await ctx.db.get(payload.testId);
  if (!test || (!payload.isAdmin && test.teacherTelegramId !== payload.actorId)) throw Error('Not your test.');
  return test;
}
async function forStudent(ctx, testId, studentId) {
  return ctx.db.query('testAttempts').withIndex('by_test_student', q => q.eq('testId', testId).eq('studentTelegramId', studentId)).collect();
}
async function updatedAttempts(ctx, testId, now) {
  const attempts = await ctx.db.query('testAttempts').withIndex('by_test', q => q.eq('testId', testId)).collect();
  return Promise.all(attempts.map(async attempt => {
    const next = advanceExpired(attempt, now);
    if (next.status !== attempt.status || next.questionIndex !== attempt.questionIndex) await persist(ctx, next);
    return next;
  }));
}
export const start = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('start', payload, authorization);
  const test = await ctx.db.get(payload.testId);
  if (!test || !test.questions.length) throw Error('Test not found.');
  const now = Date.now();
  const attempts = await forStudent(ctx, test._id, payload.user.telegramId);
  const previous = latestAttempt(attempts);
  let options = {};
  if (previous) {
    const next = advanceExpired(previous, now);
    if (next.status === 'active' || !next.retakeAuthorization || next.retakeAuthorization.consumedAt) {
      await persist(ctx, next);
      return publicAttempt(next, now);
    }
    // Consuming the grant and creating the new attempt is one atomic transaction.
    next.retakeAuthorization = { ...next.retakeAuthorization, consumedAt: now };
    await persist(ctx, next);
    options = { attemptNumber: (next.attemptNumber || 1) + 1, previousAttemptId: next._id };
  }
  const value = newAttempt(test, payload.user, now, options);
  const id = await ctx.db.insert('testAttempts', value);
  return publicAttempt({ ...value, _id: id }, now);
}});
export const act = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('act', payload, authorization);
  const attempt = await ctx.db.get(payload.id);
  if (!attempt) throw Error('Attempt not found.');
  if (payload.action.kind === 'terminate' || TEACHER_TIME_ACTIONS.includes(payload.action.kind)) {
    if (!payload.isAdmin && attempt.teacherTelegramId !== payload.actorId) throw Error('Not your test.');
  } else if (attempt.studentTelegramId !== payload.actorId) throw Error('Not your attempt.');
  const next = applyAttemptAction(attempt, payload.action, Date.now());
  await persist(ctx, next);
  return publicAttempt(next, Date.now());
}});
export const monitor = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('monitor', payload, authorization);
  const test = await ownedTest(ctx, payload), now = Date.now();
  const attempts = await updatedAttempts(ctx, test._id, now);
  const latest = new Map();
  for (const attempt of attempts) latest.set(attempt.studentTelegramId, latestAttempt([...(latest.has(attempt.studentTelegramId) ? [latest.get(attempt.studentTelegramId)] : []), attempt]));
  return attempts.map(attempt => summarizeAttempt(attempt, now, latest.get(attempt.studentTelegramId)._id === attempt._id));
}});
// Applies one time action (extend, pause or resume) to every active attempt of a test.
export const actAll = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('actAll', payload, authorization);
  if (!TEACHER_TIME_ACTIONS.includes(payload.action?.kind)) throw Error('Unsupported class action.');
  const test = await ownedTest(ctx, payload), now = Date.now();
  let updated = 0;
  for (const attempt of await updatedAttempts(ctx, test._id, now)) {
    if (attempt.status !== 'active') continue;
    const next = applyAttemptAction(attempt, payload.action, now);
    if (next !== attempt && next.updatedAt === now) { await persist(ctx, next); updated++; }
  }
  return { updated };
}});
// Open answers still to be graded for a finished attempt (server only).
export const gradingWork = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('gradingWork', payload, authorization);
  const attempt = await ctx.db.get(payload.id);
  if (!attempt) throw Error('Attempt not found.');
  if (payload.actorId !== undefined && !payload.isAdmin && attempt.teacherTelegramId !== payload.actorId) throw Error('Not your test.');
  const next = advanceExpired(attempt, Date.now());
  if (next.status !== attempt.status) await persist(ctx, next);
  const test = await ctx.db.get(next.testId);
  return { teacherTelegramId: next.teacherTelegramId, title: next.title, description: test?.description || '', items: ungradedOpenAnswers(next, { includeFailed: !!payload.includeFailed }) };
}});
// AI grades come from the server; teacher grades require ownership or administrator access.
export const setGrades = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('setGrades', payload, authorization);
  const attempt = await ctx.db.get(payload.id);
  if (!attempt) throw Error('Attempt not found.');
  if (payload.by === 'teacher' && !payload.isAdmin && attempt.teacherTelegramId !== payload.actorId) throw Error('Not your test.');
  const next = applyGrades(advanceExpired(attempt, Date.now()), payload.grades, payload.by, Date.now());
  await persist(ctx, next);
  return { ok: true };
}});
export const allowRetake = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('allowRetake', payload, authorization);
  const attempt = await ctx.db.get(payload.id);
  if (!attempt) throw Error('Attempt not found.');
  if (!payload.isAdmin && attempt.teacherTelegramId !== payload.actorId) throw Error('Not your test.');
  const latest = latestAttempt(await forStudent(ctx, attempt.testId, attempt.studentTelegramId));
  if (latest._id !== attempt._id) throw Error('Only the latest attempt can be authorized for a retake.');
  const next = authorizeRetake(attempt, { telegramId: payload.actorId, isAdmin: !!payload.isAdmin }, payload.reason, Date.now());
  await persist(ctx, next);
  return { ok: true, retakeAvailable: true };
}});
export const eligibility = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('eligibility', payload, authorization);
  const attempt = latestAttempt(await forStudent(ctx, payload.testId, payload.actorId));
  if (!attempt) return { canStart: true, retakeAvailable: false };
  const next = advanceExpired(attempt, Date.now());
  if (next.status !== attempt.status || next.questionIndex !== attempt.questionIndex) await persist(ctx, next);
  return { canStart: next.status === 'active' || !!(next.retakeAuthorization && !next.retakeAuthorization.consumedAt), retakeAvailable: next.status !== 'active' && !!(next.retakeAuthorization && !next.retakeAuthorization.consumedAt), attemptNumber: next.attemptNumber || 1 };
}});
export const report = mutation({ args: { payload: v.any(), authorization: proof }, handler: async (ctx, { payload, authorization }) => {
  await authorize('report', payload, authorization);
  const test = await ownedTest(ctx, payload);
  return updatedAttempts(ctx, test._id, Date.now());
}});
