import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    telegramId: v.string(),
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
  settings: defineTable({
    key: v.string(),
    value: v.string(),
  }).index("by_key", ["key"]),
});
