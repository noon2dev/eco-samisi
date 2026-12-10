import { mutation, query } from "./serverGuard.js";
import { v } from "convex/values";

const DEFAULT_SESSION_MS = 1000 * 60 * 60 * 6;

export const getActiveSession = query("ai:getActiveSession", {
  args: { telegramId: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const sessions = await ctx.db
      .query("aiSessions")
      .withIndex("by_telegramId_status", (q) => q.eq("telegramId", args.telegramId).eq("status", "active"))
      .collect();
    const active = sessions
      .filter((s) => s.expiresAt > now)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    return active || null;
  },
});

export const createSession = mutation("ai:createSession", {
  args: { telegramId: v.string(), durationMs: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const durationMs = Math.max(60_000, Number(args.durationMs || DEFAULT_SESSION_MS));
    const existing = await ctx.db
      .query("aiSessions")
      .withIndex("by_telegramId_status", (q) => q.eq("telegramId", args.telegramId).eq("status", "active"))
      .collect();
    for (const s of existing) {
      await ctx.db.patch(s._id, { status: "closed", updatedAt: now });
    }
    const id = await ctx.db.insert("aiSessions", {
      telegramId: args.telegramId,
      status: "active",
      createdAt: now,
      updatedAt: now,
      expiresAt: now + durationMs,
      title: "New session",
    });
    return await ctx.db.get(id);
  },
});

export const touchSession = mutation("ai:touchSession", {
  args: { sessionId: v.id("aiSessions") },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.status !== "active") return null;
    const now = Date.now();
    if (session.expiresAt <= now) {
      await ctx.db.patch(args.sessionId, { status: "closed", updatedAt: now });
      return null;
    }
    await ctx.db.patch(args.sessionId, { updatedAt: now });
    return await ctx.db.get(args.sessionId);
  },
});

export const resetSession = mutation("ai:resetSession", {
  args: { telegramId: v.string(), durationMs: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("aiSessions")
      .withIndex("by_telegramId_status", (q) => q.eq("telegramId", args.telegramId).eq("status", "active"))
      .collect();
    for (const s of existing) {
      await ctx.db.patch(s._id, { status: "closed", updatedAt: now });
    }
    const durationMs = Math.max(60_000, Number(args.durationMs || DEFAULT_SESSION_MS));
    const id = await ctx.db.insert("aiSessions", {
      telegramId: args.telegramId,
      status: "active",
      createdAt: now,
      updatedAt: now,
      expiresAt: now + durationMs,
      title: "New session",
    });
    return await ctx.db.get(id);
  },
});

export const setSessionDocument = mutation("ai:setSessionDocument", {
  args: {
    sessionId: v.id("aiSessions"),
    documentName: v.optional(v.string()),
    documentContext: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.sessionId, {
      documentName: args.documentName || "",
      documentContext: args.documentContext || "",
      updatedAt: Date.now(),
    });
    return await ctx.db.get(args.sessionId);
  },
});

export const listMessages = query("ai:listMessages", {
  args: { sessionId: v.id("aiSessions") },
  handler: async (ctx, args) => {
    const msgs = await ctx.db
      .query("aiMessages")
      .withIndex("by_sessionId", (q) => q.eq("sessionId", args.sessionId))
      .collect();
    return msgs.sort((a, b) => a.createdAt - b.createdAt);
  },
});

export const appendMessage = mutation("ai:appendMessage", {
  args: {
    sessionId: v.id("aiSessions"),
    telegramId: v.string(),
    role: v.string(),
    content: v.string(),
    model: v.optional(v.string()),
    provider: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const id = await ctx.db.insert("aiMessages", {
      sessionId: args.sessionId,
      telegramId: args.telegramId,
      role: args.role,
      content: args.content,
      createdAt: now,
      model: args.model,
      provider: args.provider,
    });
    await ctx.db.patch(args.sessionId, { updatedAt: now });
    return await ctx.db.get(id);
  },
});

export const logUsage = mutation("ai:logUsage", {
  args: {
    telegramId: v.string(),
    provider: v.string(),
    model: v.string(),
    promptTokens: v.optional(v.number()),
    completionTokens: v.optional(v.number()),
    totalTokens: v.optional(v.number()),
    kind: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("aiUsage", {
      telegramId: args.telegramId,
      provider: args.provider,
      model: args.model,
      promptTokens: args.promptTokens,
      completionTokens: args.completionTokens,
      totalTokens: args.totalTokens,
      createdAt: Date.now(),
      kind: args.kind || "chat",
    });
    return { ok: true };
  },
});

export const listUsage = query("ai:listUsage", {
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(200, Number(args.limit || 50)));
    const rows = await ctx.db.query("aiUsage").collect();
    return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  },
});

export const usageByTelegramId = query("ai:usageByTelegramId", {
  args: { telegramId: v.string(), since: v.number() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("aiUsage")
      .withIndex("by_telegramId", (q) => q.eq("telegramId", args.telegramId))
      .collect();
    return rows.filter((r) => r.createdAt >= args.since);
  },
});

export const createRun = mutation("ai:createRun", {
  args: {
    telegramId: v.string(),
    sessionId: v.optional(v.id("aiSessions")),
    instruction: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const id = await ctx.db.insert("aiRuns", {
      telegramId: args.telegramId,
      sessionId: args.sessionId,
      status: "running",
      instruction: args.instruction,
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.get(id);
  },
});

export const updateRun = mutation("ai:updateRun", {
  args: {
    id: v.id("aiRuns"),
    status: v.string(),
    result: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      status: args.status,
      result: args.result,
      error: args.error,
      updatedAt: Date.now(),
    });
    return await ctx.db.get(args.id);
  },
});

export const listRuns = query("ai:listRuns", {
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(200, Number(args.limit || 50)));
    const rows = await ctx.db.query("aiRuns").collect();
    return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  },
});
