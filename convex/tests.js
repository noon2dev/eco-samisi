import { mutation, query } from "./serverGuard.js";
import { v } from "convex/values";
import { normalizeQuestion, normalizeDelivery } from "../assessment-model.js";

const questionValidator = v.object({
  text: v.string(),
  options: v.array(v.string()),
  correctIndex: v.number(),
  type:v.optional(v.union(v.literal("choice"),v.literal("text"),v.literal("open"))),modelAnswer:v.optional(v.string()),rubric:v.optional(v.string()),
  acceptedAnswers:v.optional(v.array(v.string())),
  timeLimitSeconds:v.optional(v.number()),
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

function normalizeQuestions(questions){if(!Array.isArray(questions)||!questions.length)throw new Error('At least one question is required');return questions.map(normalizeQuestion);}

export const listByTeacher = query("tests:listByTeacher", {
  args: { teacherTelegramId: v.string() },
  handler: async (ctx, args) => {
    const tests = await ctx.db
      .query("tests")
      .withIndex("by_teacherTelegramId", (q) => q.eq("teacherTelegramId", args.teacherTelegramId))
      .collect();
    return tests.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },
});

export const listAll = query("tests:listAll", {
  args: {},
  handler: async (ctx) => {
    const tests = await ctx.db.query("tests").collect();
    return tests.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },
});

export const create = mutation("tests:create", {
  args: {
    teacherTelegramId: v.string(),
    creationRequestId:v.optional(v.string()),
    title: v.string(),
    description: v.optional(v.string()),
    questions: v.array(questionValidator),
    delivery:v.optional(v.object({questionsPerAttempt:v.number(),shuffleQuestions:v.boolean(),shuffleOptions:v.boolean()})),
  },
  handler: async (ctx, args) => {
    if(args.creationRequestId){
      if(!/^[a-zA-Z0-9_-]{8,100}$/.test(args.creationRequestId))throw Error('Invalid creation request.');
      const existing=await ctx.db.query('tests').withIndex('by_creation_request',q=>q.eq('teacherTelegramId',args.teacherTelegramId).eq('creationRequestId',args.creationRequestId)).unique();if(existing)return existing;
    }
    const title = String(args.title || "").trim();
    if (!title) throw new Error("Title is required");
    const questions = normalizeQuestions(args.questions);
    const now = Date.now();
    const roomId = await generateUniqueRoomId(ctx);
    const id = await ctx.db.insert("tests", {
      title,
      ...(args.creationRequestId?{creationRequestId:args.creationRequestId}:{}),
      description: String(args.description || "").trim(),
      teacherTelegramId: String(args.teacherTelegramId),
      roomId,
      questions,
      delivery:normalizeDelivery(args.delivery,questions.length),
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.get(id);
  },
});

export const update = mutation("tests:update", {
  args: {
    id: v.id("tests"),
    title: v.string(),
    description: v.optional(v.string()),
    questions: v.array(questionValidator),
    delivery:v.optional(v.object({questionsPerAttempt:v.number(),shuffleQuestions:v.boolean(),shuffleOptions:v.boolean()})),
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
      delivery:normalizeDelivery(args.delivery,questions.length),
      updatedAt: Date.now(),
    });
    return await ctx.db.get(args.id);
  },
});

export const remove = mutation("tests:remove", {
  args: { id: v.id("tests") },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) return { ok: true };
    await ctx.db.delete(args.id);
    return { ok: true };
  },
});

export const get = query("tests:get", {
  args: { id: v.id("tests") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const getByRoomId = query("tests:getByRoomId", {
  args: { roomId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("tests")
      .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId))
      .unique();
  },
});
