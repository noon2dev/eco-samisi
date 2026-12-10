import { mutation, query } from "./serverGuard.js";
import { v } from "convex/values";

export const get = query("settings:get", {
  args: { key: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
  },
});

export const set = mutation("settings:set", {
  args: { key: v.string(), value: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { value: args.value });
      return { ok: true };
    }
    await ctx.db.insert("settings", { key: args.key, value: args.value });
    return { ok: true };
  },
});
