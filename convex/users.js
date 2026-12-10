import { mutation, query } from "./serverGuard.js";
import { v } from "convex/values";
import { verifyProfileWrite } from "./profileSecurity.js";

export const upsertFromTelegram = mutation("users:upsertFromTelegram", {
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

export const list = query("users:list", {
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    return users.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  },
});

export const getByTelegramId = query("users:getByTelegramId", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", args.telegramId))
      .unique();
  },
});

// Called by the authenticated Express profile endpoint.
export const updateFullName = mutation("users:updateFullName", {
  args: { telegramId: v.string(), fullName: v.string(), expiresAt: v.number(), signature: v.string() },
  handler: async (ctx, args) => {
    const secret = process.env.PROFILE_WRITE_SECRET || "";
    if (!await verifyProfileWrite(args, secret)) throw new Error("Profile update could not be verified. Configure the same PROFILE_WRITE_SECRET on the server and Convex.");
    const fullName = args.fullName.replace(/\s+/g, " ").trim();
    if (fullName.length < 2 || fullName.length > 100 || /[<>\x00-\x1f]/.test(fullName)) throw new Error("Invalid full name");
    const user = await ctx.db.query("users").withIndex("by_telegramId", q => q.eq("telegramId", args.telegramId)).unique();
    if (!user) throw new Error("User not found");
    await ctx.db.patch(user._id, { fullName });
    return { ...user, fullName };
  },
});
