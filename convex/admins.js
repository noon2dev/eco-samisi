import { mutation, query } from "./serverGuard.js";
import { v } from "convex/values";

export const isAdmin = query("admins:isAdmin", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const admin = await ctx.db
      .query("admins")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", args.telegramId))
      .unique();
    return !!admin;
  },
});

export const list = query("admins:list", {
  args: {},
  handler: async (ctx) => {
    const admins = await ctx.db.query("admins").collect();
    return admins.map((a) => a.telegramId).sort();
  },
});

export const ensureSeeded = mutation("admins:ensureSeeded", {
  args: { telegramIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    for (const telegramId of args.telegramIds) {
      const normalized = String(telegramId).trim();
      if (!/^\d+$/.test(normalized)) continue;
      const existing = await ctx.db
        .query("admins")
        .withIndex("by_telegramId", (q) => q.eq("telegramId", normalized))
        .unique();
      if (!existing) {
        await ctx.db.insert("admins", { telegramId: normalized });
      }
    }
  },
});

export const add = mutation("admins:add", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const telegramId = String(args.telegramId).trim();
    if (!/^\d+$/.test(telegramId)) {
      throw new Error("Invalid Telegram ID");
    }
    const existing = await ctx.db
      .query("admins")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", telegramId))
      .unique();
    if (existing) return { ok: true, telegramId };
    await ctx.db.insert("admins", { telegramId });
    return { ok: true, telegramId };
  },
});

export const remove = mutation("admins:remove", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const telegramId = String(args.telegramId).trim();
    const existing = await ctx.db
      .query("admins")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", telegramId))
      .unique();
    if (!existing) return { ok: true };
    const all = await ctx.db.query("admins").collect();
    if (all.length <= 1) {
      throw new Error("At least one admin is required");
    }
    await ctx.db.delete(existing._id);
    return { ok: true };
  },
});
