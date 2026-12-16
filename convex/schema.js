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
    creationRequestId:v.optional(v.string()),
    delivery:v.optional(v.object({questionsPerAttempt:v.number(),shuffleQuestions:v.boolean(),shuffleOptions:v.boolean()})),
    title: v.string(),
    description: v.optional(v.string()),
    teacherTelegramId: v.string(),
    roomId: v.optional(v.string()),
    questions: v.array(
      v.object({
        text: v.string(),
        options: v.array(v.string()),
        correctIndex: v.number(),
        type: v.optional(v.union(v.literal("choice"),v.literal("text"),v.literal("open"))),modelAnswer:v.optional(v.string()),rubric:v.optional(v.string()),
        acceptedAnswers: v.optional(v.array(v.string())),
        timeLimitSeconds: v.optional(v.number()),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_teacherTelegramId", ["teacherTelegramId"]).index("by_roomId", ["roomId"]).index("by_creation_request",["teacherTelegramId","creationRequestId"]),
  testAttempts: defineTable({attemptNumber:v.optional(v.number()),previousAttemptId:v.optional(v.id("testAttempts")),retakeAuthorization:v.optional(v.object({grantedAt:v.number(),grantedBy:v.string(),reason:v.string(),consumedAt:v.optional(v.number())})),testId:v.id("tests"),teacherTelegramId:v.string(),studentTelegramId:v.string(),fullName:v.string(),status:v.string(),questionIndex:v.number(),answers:v.array(v.any()),questionStartedAt:v.number(),deadlineAt:v.number(),startedAt:v.number(),updatedAt:v.number(),finishedAt:v.optional(v.number()),finishReason:v.optional(v.string()),cheatingFlagged:v.optional(v.boolean()),consentedAt:v.optional(v.number()),focusViolations:v.number(),grades:v.optional(v.array(v.any())),pausedAt:v.optional(v.number()),pausedRemainingMs:v.optional(v.number()),events:v.array(v.object({type:v.string(),at:v.number(),questionIndex:v.number(),seconds:v.optional(v.number())})),questionsSnapshot:v.array(v.any()),title:v.string(),roomId:v.string()}).index("by_test",["testId"]).index("by_test_student",["testId","studentTelegramId"]),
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
