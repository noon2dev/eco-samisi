import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    telegramId: v.string(),
    fullName: v.optional(v.string()),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    username: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    authDate: v.optional(v.number()),
    lastSeen: v.number(),
  }).index("by_telegramId", ["telegramId"]),
  admins: defineTable({
    telegramId: v.string(),
  }).index("by_telegramId", ["telegramId"]),
  teachers: defineTable({
    telegramId: v.string(),
  }).index("by_telegramId", ["telegramId"]),
  tests: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    teacherTelegramId: v.string(),
    roomId: v.optional(v.string()),
    questions: v.array(
      v.object({
        text: v.string(),
        options: v.array(v.string()),
        correctIndex: v.number(),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_teacherTelegramId", ["teacherTelegramId"]).index("by_roomId", ["roomId"]),
  settings: defineTable({
    key: v.string(),
    value: v.string(),
  }).index("by_key", ["key"]),
  aiSessions: defineTable({
    telegramId: v.string(),
    status: v.string(), // active | closed
    createdAt: v.number(),
    updatedAt: v.number(),
    expiresAt: v.number(),
    title: v.optional(v.string()),
    documentContext: v.optional(v.string()),
    documentName: v.optional(v.string()),
  }).index("by_telegramId", ["telegramId"]).index("by_telegramId_status", ["telegramId", "status"]),
  aiMessages: defineTable({
    sessionId: v.id("aiSessions"),
    telegramId: v.string(),
    role: v.string(), // user | assistant | system | tool
    content: v.string(),
    createdAt: v.number(),
    model: v.optional(v.string()),
    provider: v.optional(v.string()),
  }).index("by_sessionId", ["sessionId"]).index("by_telegramId", ["telegramId"]),
  aiUsage: defineTable({
    telegramId: v.string(),
    provider: v.string(),
    model: v.string(),
    promptTokens: v.optional(v.number()),
    completionTokens: v.optional(v.number()),
    totalTokens: v.optional(v.number()),
    createdAt: v.number(),
    kind: v.optional(v.string()),
  }).index("by_telegramId", ["telegramId"]).index("by_createdAt", ["createdAt"]),
  aiRuns: defineTable({
    telegramId: v.string(),
    sessionId: v.optional(v.id("aiSessions")),
    status: v.string(), // running | completed | failed | cancelled
    instruction: v.string(),
    result: v.optional(v.string()),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_telegramId", ["telegramId"]).index("by_createdAt", ["createdAt"]),
});
