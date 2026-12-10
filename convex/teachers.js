import { mutation, query } from "./serverGuard.js";
import { v } from "convex/values";

function normalizeId(id) {
  const value = String(id).trim();
  if (!/^\d+$/.test(value)) throw new Error("Invalid Telegram ID");
  return value;
}

export const isTeacher = query("teachers:isTeacher", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const teacher = await ctx.db
      .query("teachers")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", args.telegramId))
      .unique();
    return !!teacher;
  },
});

export const list = query("teachers:list", {
  args: {},
  handler: async (ctx) => {
    const teachers = await ctx.db.query("teachers").collect();
    return teachers.map((t) => t.telegramId).sort();
  },
});

export const add = mutation("teachers:add", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const telegramId = normalizeId(args.telegramId);
    const existing = await ctx.db
      .query("teachers")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", telegramId))
      .unique();
    if (existing) return { ok: true, telegramId };
    await ctx.db.insert("teachers", { telegramId });
    return { ok: true, telegramId };
  },
});

export const remove = mutation("teachers:remove", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const telegramId = normalizeId(args.telegramId);
    const existing = await ctx.db
      .query("teachers")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", telegramId))
      .unique();
    if (!existing) return { ok: true };
    await ctx.db.delete(existing._id);
    return { ok: true };
  },
});
