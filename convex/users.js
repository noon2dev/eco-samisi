import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const upsertFromTelegram = mutation({
  args: {
    telegramId: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    username: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    authDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", args.telegramId))
      .unique();

    const patch = {
      telegramId: args.telegramId,
      firstName: args.firstName ?? "",
      lastName: args.lastName ?? "",
      username: args.username ?? "",
      photoUrl: args.photoUrl ?? "",
      authDate: args.authDate,
      lastSeen: Date.now(),
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return { ...existing, ...patch };
    }

    const id = await ctx.db.insert("users", patch);
    return { _id: id, ...patch };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    return users.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  },
});

export const getByTelegramId = query({
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", args.telegramId))
      .unique();
  },
});
