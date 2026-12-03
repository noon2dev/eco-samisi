import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const questionValidator = v.object({
  text: v.string(),
  options: v.array(v.string()),
  correctIndex: v.number(),
});

function makeRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

async function generateUniqueRoomId(ctx) {
  for (let i = 0; i < 20; i++) {
    const roomId = makeRoomId();
    const existing = await ctx.db
      .query("tests")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .unique();
    if (!existing) return roomId;
  }
  throw new Error("Failed to generate room ID");
}

function normalizeQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error("At least one question is required");
  }
  return questions.map((q, i) => {
    const text = String(q.text || "").trim();
    if (!text) throw new Error(`Question ${i + 1} text is required`);
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => String(o || "").trim());
    if (options.length < 2) throw new Error(`Question ${i + 1} must have at least 2 options`);
    if (options.some((o) => !o)) throw new Error(`Question ${i + 1} has an empty option`);
    const correctIndex = Number(q.correctIndex);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      throw new Error(`Question ${i + 1} has an invalid correct answer`);
    }
    return { text, options, correctIndex };
  });
}

export const listByTeacher = query({
  args: { teacherTelegramId: v.string() },
  handler: async (ctx, args) => {
    const tests = await ctx.db
      .query("tests")
      .withIndex("by_teacherTelegramId", (q) => q.eq("teacherTelegramId", args.teacherTelegramId))
      .collect();
    return tests.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const tests = await ctx.db.query("tests").collect();
    return tests.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },
});

export const create = mutation({
  args: {
    teacherTelegramId: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    questions: v.array(questionValidator),
  },
  handler: async (ctx, args) => {
    const title = String(args.title || "").trim();
    if (!title) throw new Error("Title is required");
    const questions = normalizeQuestions(args.questions);
    const now = Date.now();
    const roomId = await generateUniqueRoomId(ctx);
    const id = await ctx.db.insert("tests", {
      title,
      description: String(args.description || "").trim(),
      teacherTelegramId: String(args.teacherTelegramId),
      roomId,
      questions,
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.get(id);
  },
});

export const update = mutation({
  args: {
    id: v.id("tests"),
    title: v.string(),
    description: v.optional(v.string()),
    questions: v.array(questionValidator),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Test not found");
    const title = String(args.title || "").trim();
    if (!title) throw new Error("Title is required");
    const questions = normalizeQuestions(args.questions);
    await ctx.db.patch(args.id, {
      title,
      description: String(args.description || "").trim(),
      questions,
      updatedAt: Date.now(),
    });
    return await ctx.db.get(args.id);
  },
});

export const remove = mutation({
  args: { id: v.id("tests") },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) return { ok: true };
    await ctx.db.delete(args.id);
    return { ok: true };
  },
});

export const get = query({
  args: { id: v.id("tests") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const getByRoomId = query({
  args: { roomId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("tests")
      .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId))
      .unique();
  },
});
