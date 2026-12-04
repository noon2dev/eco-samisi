import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieSession from "cookie-session";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set("trust proxy", 1);
const port = Number(process.env.PORT || 3000);
const botUsername = process.env.BOT_USERNAME || "Econometrics_SamISI_bot";
const sessionSecret = process.env.SESSION_SECRET || "dev-insecure-session-secret";
const convexUrl = process.env.CONVEX_URL || "";
const defaultAdminIds = String(process.env.ADMIN_IDS || "8724948884")
  .split(",")
  .map((id) => id.trim())
  .filter((id) => /^\d+$/.test(id));

let botTokenCache = { value: "", expiresAt: 0 };

async function getBotToken() {
  const envToken = String(process.env.BOT_TOKEN || "").trim();
  if (envToken) return envToken;
  if (!convex) return "";
  if (botTokenCache.expiresAt > Date.now()) return botTokenCache.value;
  try {
    const setting = await convex.query(api.settings.get, { key: "BOT_TOKEN" });
    const value = String(setting?.value || "").trim();
    botTokenCache = { value, expiresAt: Date.now() + 30_000 };
    return value;
  } catch {
    return "";
  }
}

const convex = convexUrl ? new ConvexHttpClient(convexUrl) : null;
const api = anyApi;

app.use(express.json());
app.use(
  cookieSession({
    name: "eco_session",
    keys: [sessionSecret],
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 24 * 30,
  }),
);

function requireConvex(res) {
  if (!convex) {
    res.status(503).json({
      error: "CONVEX_URL is not configured. Run Convex setup and set CONVEX_URL in .env.",
    });
    return false;
  }
  return true;
}

function normalizeTelegramId(id) {
  const value = String(id ?? "").trim();
  return /^\d+$/.test(value) ? value : "";
}

function verifyTelegramAuth(data, token) {
  if (!token) {
    return { ok: false, error: "BOT_TOKEN is not configured" };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Invalid payload" };
  }

  const hash = String(data.hash || "");
  if (!/^[a-f0-9]{64}$/i.test(hash)) {
    return { ok: false, error: "Invalid Telegram hash" };
  }

  const authDate = Number(data.auth_date);
  if (!Number.isFinite(authDate)) {
    return { ok: false, error: "Invalid auth_date" };
  }
  const ageSeconds = Math.floor(Date.now() / 1000) - authDate;
  if (ageSeconds > 86400 || ageSeconds < -60) {
    return { ok: false, error: "Telegram auth data is too old" };
  }

  const checkString = Object.keys(data)
    .filter((key) => key !== "hash" && data[key] !== undefined && data[key] !== null)
    .sort()
    .map((key) => `${key}=${data[key]}`)
    .join("\n");

  const secret = crypto.createHash("sha256").update(token).digest();
  const computed = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
  const hashBuf = Buffer.from(hash, "hex");
  const computedBuf = Buffer.from(computed, "hex");
  if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
    return { ok: false, error: "Telegram auth verification failed" };
  }

  const telegramId = normalizeTelegramId(data.id);
  if (!telegramId) {
    return { ok: false, error: "Invalid Telegram user id" };
  }

  return {
    ok: true,
    user: {
      telegramId,
      firstName: String(data.first_name || ""),
      lastName: String(data.last_name || ""),
      username: String(data.username || ""),
      photoUrl: String(data.photo_url || ""),
      authDate,
    },
  };
}

function verifyWebAppInitData(initData, token) {
  if (!token) {
    return { ok: false, error: "BOT_TOKEN is not configured" };
  }
  if (typeof initData !== "string" || !initData.trim()) {
    return { ok: false, error: "Invalid initData" };
  }

  const params = new URLSearchParams(initData);
  const hash = String(params.get("hash") || "");
  if (!/^[a-f0-9]{64}$/i.test(hash)) {
    return { ok: false, error: "Invalid Telegram hash" };
  }

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate)) {
    return { ok: false, error: "Invalid auth_date" };
  }
  const ageSeconds = Math.floor(Date.now() / 1000) - authDate;
  if (ageSeconds > 86400 || ageSeconds < -60) {
    return { ok: false, error: "Telegram auth data is too old" };
  }

  const checkString = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const computed = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
  const hashBuf = Buffer.from(hash, "hex");
  const computedBuf = Buffer.from(computed, "hex");
  if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
    return { ok: false, error: "Telegram auth verification failed" };
  }

  let user;
  try {
    user = JSON.parse(params.get("user") || "{}");
  } catch {
    return { ok: false, error: "Invalid Telegram user data" };
  }

  const telegramId = normalizeTelegramId(user.id);
  if (!telegramId) {
    return { ok: false, error: "Invalid Telegram user id" };
  }

  return {
    ok: true,
    user: {
      telegramId,
      firstName: String(user.first_name || ""),
      lastName: String(user.last_name || ""),
      username: String(user.username || ""),
      photoUrl: String(user.photo_url || ""),
      authDate,
    },
  };
}

async function seedAdmins() {
  if (!convex || defaultAdminIds.length === 0) return;
  await convex.mutation(api.admins.ensureSeeded, { telegramIds: defaultAdminIds });
}

async function getCurrentUser(req) {
  const telegramId = normalizeTelegramId(req.session?.telegramId);
  if (!telegramId || !convex) return null;
  const user = await convex.query(api.users.getByTelegramId, { telegramId });
  if (!user) return null;
  const [admin, teacher] = await Promise.all([
    convex.query(api.admins.isAdmin, { telegramId }),
    convex.query(api.teachers.isTeacher, { telegramId }),
  ]);
  return { ...user, isAdmin: !!admin, isTeacher: !!teacher };
}

function requireAdmin(req, res, next) {
  getCurrentUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: "Not authenticated" });
        return;
      }
      if (!user.isAdmin) {
        res.status(403).json({ error: "Admin access required" });
        return;
      }
      req.currentUser = user;
      next();
    })
    .catch((error) => {
      res.status(500).json({ error: error instanceof Error ? error.message : "Server error" });
    });
}

function requireTeacher(req, res, next) {
  getCurrentUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: "Not authenticated" });
        return;
      }
      if (!user.isTeacher && !user.isAdmin) {
        res.status(403).json({ error: "Teacher access required" });
        return;
      }
      req.currentUser = user;
      next();
    })
    .catch((error) => {
      res.status(500).json({ error: error instanceof Error ? error.message : "Server error" });
    });
}

app.get("/api/config", (_req, res) => {
  res.json({ botUsername });
});

app.post("/api/auth/telegram", async (req, res) => {
  if (!requireConvex(res)) return;
  const token = await getBotToken();
  const result = verifyTelegramAuth(req.body, token);
  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }

  try {
    await seedAdmins();
    const user = await convex.mutation(api.users.upsertFromTelegram, result.user);
    req.session.telegramId = result.user.telegramId;
    const isAdmin = await convex.query(api.admins.isAdmin, { telegramId: result.user.telegramId });
    res.json({ user: { ...user, isAdmin } });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to sign in" });
  }
});

app.post("/api/auth/webapp", async (req, res) => {
  if (!requireConvex(res)) return;
  const token = await getBotToken();
  const result = verifyWebAppInitData(req.body?.initData, token);
  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }

  try {
    await seedAdmins();
    const user = await convex.mutation(api.users.upsertFromTelegram, result.user);
    req.session.telegramId = result.user.telegramId;
    const isAdmin = await convex.query(api.admins.isAdmin, { telegramId: result.user.telegramId });
    res.json({ user: { ...user, isAdmin } });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to sign in" });
  }
});

app.get("/api/me", async (req, res) => {
  if (!requireConvex(res)) return;
  try {
    await seedAdmins();
    const user = await getCurrentUser(req);
    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load user" });
  }
});

app.post("/api/logout", (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

app.get("/api/admin/users", requireAdmin, async (_req, res) => {
  try {
    const [users, admins, teachers] = await Promise.all([
      convex.query(api.users.list, {}),
      convex.query(api.admins.list, {}),
      convex.query(api.teachers.list, {}),
    ]);
    const adminSet = new Set(admins.map((id) => String(id)));
    const teacherSet = new Set(teachers.map((id) => String(id)));
    res.json({
      users: users.map((user) => ({
        ...user,
        isAdmin: adminSet.has(String(user.telegramId)),
        isTeacher: teacherSet.has(String(user.telegramId)),
      })),
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load users" });
  }
});

app.get("/api/admin/admins", requireAdmin, async (_req, res) => {
  try {
    const admins = await convex.query(api.admins.list, {});
    res.json({ admins });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load admins" });
  }
});

app.post("/api/admin/admins", requireAdmin, async (req, res) => {
  try {
    const telegramId = normalizeTelegramId(req.body?.telegramId);
    if (!telegramId) {
      res.status(400).json({ error: "A numeric Telegram ID is required" });
      return;
    }
    await convex.mutation(api.admins.add, { telegramId });
    const admins = await convex.query(api.admins.list, {});
    res.json({ admins });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to add admin" });
  }
});

app.delete("/api/admin/admins/:telegramId", requireAdmin, async (req, res) => {
  try {
    const telegramId = normalizeTelegramId(req.params.telegramId);
    if (!telegramId) {
      res.status(400).json({ error: "Invalid Telegram ID" });
      return;
    }
    await convex.mutation(api.admins.remove, { telegramId });
    const admins = await convex.query(api.admins.list, {});
    res.json({ admins });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to remove admin" });
  }
});

const AI_MODELS = {
  openrouter: {
    free: "meta-llama/llama-3.1-8b-instruct:free",
    paid: "openai/gpt-4o-mini",
  },
  groq: {
    free: "llama-3.1-8b-instant",
    paid: "llama-3.3-70b-versatile",
  },
};

function resolveAiModel(provider, tier) {
  const p = AI_MODELS[provider] ? provider : "openrouter";
  const t = tier === "paid" ? "paid" : "free";
  return AI_MODELS[p][t];
}

app.get("/api/admin/settings", requireAdmin, async (_req, res) => {
  try {
    const envToken = String(process.env.BOT_TOKEN || "").trim();
    const dbSetting = await convex.query(api.settings.get, { key: "BOT_TOKEN" });
    const dbToken = String(dbSetting?.value || "").trim();

    const envAiProvider = String(process.env.AI_PROVIDER || "").trim();
    const envAiTier = String(process.env.AI_TIER || "").trim().toLowerCase();
    const envOpenrouterApiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
    const envGroqApiKey = String(process.env.GROQ_API_KEY || "").trim();
    const [dbAiProvider, dbAiTier, dbOpenrouterApiKey, dbGroqApiKey] = await Promise.all([
      convex.query(api.settings.get, { key: "AI_PROVIDER" }),
      convex.query(api.settings.get, { key: "AI_TIER" }),
      convex.query(api.settings.get, { key: "AI_OPENROUTER_API_KEY" }),
      convex.query(api.settings.get, { key: "AI_GROQ_API_KEY" }),
    ]);
    const aiProviderRaw = envAiProvider || String(dbAiProvider?.value || "").trim().toLowerCase();
    const aiProvider = aiProviderRaw === "groq" ? "groq" : "openrouter";
    const aiTierRaw = envAiTier || String(dbAiTier?.value || "").trim().toLowerCase();
    const aiTier = aiTierRaw === "paid" ? "paid" : "free";
    const aiModel = resolveAiModel(aiProvider, aiTier);
    const openrouterApiKey = envOpenrouterApiKey || String(dbOpenrouterApiKey?.value || "").trim();
    const groqApiKey = envGroqApiKey || String(dbGroqApiKey?.value || "").trim();

    res.json({
      botTokenConfigured: !!(envToken || dbToken),
      botTokenSource: envToken ? "env" : dbToken ? "database" : "none",
      aiProvider,
      aiTier,
      aiModel,
      openrouterApiKeyConfigured: !!openrouterApiKey,
      openrouterApiKeySource: envOpenrouterApiKey ? "env" : String(dbOpenrouterApiKey?.value || "").trim() ? "database" : "none",
      groqApiKeyConfigured: !!groqApiKey,
      groqApiKeySource: envGroqApiKey ? "env" : String(dbGroqApiKey?.value || "").trim() ? "database" : "none",
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load settings" });
  }
});

app.post("/api/admin/settings/bot-token", requireAdmin, async (req, res) => {
  try {
    const token = String(req.body?.token || "").trim();
    if (!token) {
      res.status(400).json({ error: "BOT_TOKEN is required" });
      return;
    }
    await convex.mutation(api.settings.set, { key: "BOT_TOKEN", value: token });
    botTokenCache = { value: token, expiresAt: Date.now() + 30_000 };
    res.json({ ok: true, botTokenConfigured: true, botTokenSource: process.env.BOT_TOKEN ? "env" : "database" });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save BOT_TOKEN" });
  }
});

app.post("/api/admin/settings/ai", requireAdmin, async (req, res) => {
  try {
    const provider = String(req.body?.provider || "").trim().toLowerCase();
    const tier = String(req.body?.tier || "").trim().toLowerCase();
    const openrouterApiKey = String(req.body?.openrouterApiKey || "").trim();
    const groqApiKey = String(req.body?.groqApiKey || "").trim();
    const allowedProviders = new Set(["openrouter", "groq"]);
    const allowedTiers = new Set(["free", "paid"]);
    if (!allowedProviders.has(provider)) {
      res.status(400).json({ error: "Provider must be openrouter or groq" });
      return;
    }
    if (!allowedTiers.has(tier)) {
      res.status(400).json({ error: "Tier must be free or paid" });
      return;
    }

    const mutations = [
      convex.mutation(api.settings.set, { key: "AI_PROVIDER", value: provider }),
      convex.mutation(api.settings.set, { key: "AI_TIER", value: tier }),
    ];
    if (openrouterApiKey) mutations.push(convex.mutation(api.settings.set, { key: "AI_OPENROUTER_API_KEY", value: openrouterApiKey }));
    if (groqApiKey) mutations.push(convex.mutation(api.settings.set, { key: "AI_GROQ_API_KEY", value: groqApiKey }));
    await Promise.all(mutations);

    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save AI settings" });
  }
});

app.get("/api/admin/teachers", requireAdmin, async (_req, res) => {
  try {
    const teachers = await convex.query(api.teachers.list, {});
    res.json({ teachers });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load teachers" });
  }
});

app.post("/api/admin/teachers", requireAdmin, async (req, res) => {
  try {
    const telegramId = normalizeTelegramId(req.body?.telegramId);
    if (!telegramId) {
      res.status(400).json({ error: "A numeric Telegram ID is required" });
      return;
    }
    await convex.mutation(api.teachers.add, { telegramId });
    const teachers = await convex.query(api.teachers.list, {});
    res.json({ teachers });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to add teacher" });
  }
});

app.delete("/api/admin/teachers/:telegramId", requireAdmin, async (req, res) => {
  try {
    const telegramId = normalizeTelegramId(req.params.telegramId);
    if (!telegramId) {
      res.status(400).json({ error: "Invalid Telegram ID" });
      return;
    }
    await convex.mutation(api.teachers.remove, { telegramId });
    const teachers = await convex.query(api.teachers.list, {});
    res.json({ teachers });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to remove teacher" });
  }
});

app.get("/api/teacher/tests", requireTeacher, async (req, res) => {
  try {
    const isAdmin = !!req.currentUser?.isAdmin;
    const tests = isAdmin
      ? await convex.query(api.tests.listAll, {})
      : await convex.query(api.tests.listByTeacher, { teacherTelegramId: String(req.currentUser.telegramId) });
    res.json({ tests });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load tests" });
  }
});

app.post("/api/teacher/tests", requireTeacher, async (req, res) => {
  try {
    const test = await convex.mutation(api.tests.create, {
      teacherTelegramId: String(req.currentUser.telegramId),
      title: String(req.body?.title || ""),
      description: String(req.body?.description || ""),
      questions: Array.isArray(req.body?.questions) ? req.body.questions : [],
    });
    res.json({ test });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to create test" });
  }
});

app.put("/api/teacher/tests/:id", requireTeacher, async (req, res) => {
  try {
    const existing = await convex.query(api.tests.get, { id: req.params.id });
    if (!existing) {
      res.status(404).json({ error: "Test not found" });
      return;
    }
    if (!req.currentUser.isAdmin && String(existing.teacherTelegramId) !== String(req.currentUser.telegramId)) {
      res.status(403).json({ error: "Not your test" });
      return;
    }
    const test = await convex.mutation(api.tests.update, {
      id: req.params.id,
      title: String(req.body?.title || ""),
      description: String(req.body?.description || ""),
      questions: Array.isArray(req.body?.questions) ? req.body.questions : [],
    });
    res.json({ test });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to update test" });
  }
});

app.delete("/api/teacher/tests/:id", requireTeacher, async (req, res) => {
  try {
    const existing = await convex.query(api.tests.get, { id: req.params.id });
    if (!existing) {
      res.status(404).json({ error: "Test not found" });
      return;
    }
    if (!req.currentUser.isAdmin && String(existing.teacherTelegramId) !== String(req.currentUser.telegramId)) {
      res.status(403).json({ error: "Not your test" });
      return;
    }
    await convex.mutation(api.tests.remove, { id: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to delete test" });
  }
});

async function findTestByIdOrRoom(idOrRoom) {
  const value = String(idOrRoom || "").trim();
  if (!value) return null;
  const byRoom = await convex.query(api.tests.getByRoomId, { roomId: value.toUpperCase() });
  if (byRoom) return byRoom;
  try {
    return await convex.query(api.tests.get, { id: value });
  } catch {
    return null;
  }
}

app.get("/api/tests/:id", async (req, res) => {
  if (!requireConvex(res)) return;
  try {
    const test = await findTestByIdOrRoom(req.params.id);
    if (!test) {
      res.status(404).json({ error: "Test not found" });
      return;
    }
    res.json({
      test: {
        _id: test._id,
        roomId: test.roomId || "",
        title: test.title,
        description: test.description || "",
        questions: (test.questions || []).map((q, i) => ({
          index: i,
          text: q.text,
          options: q.options,
        })),
      },
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to load test" });
  }
});

app.post("/api/tests/:id/submit", async (req, res) => {
  if (!requireConvex(res)) return;
  try {
    const test = await findTestByIdOrRoom(req.params.id);
    if (!test) {
      res.status(404).json({ error: "Test not found" });
      return;
    }
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const results = (test.questions || []).map((q, i) => {
      const selected = Number(answers[i]);
      const correct = Number(q.correctIndex);
      const isCorrect = Number.isInteger(selected) && selected === correct;
      return {
        index: i,
        selected: Number.isInteger(selected) ? selected : null,
        correctIndex: correct,
        isCorrect,
      };
    });
    const score = results.filter((r) => r.isCorrect).length;
    res.json({ score, total: results.length, results, title: test.title });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to submit test" });
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.get(/^\/(?!api).*/, (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
  if (!convexUrl) {
    console.warn("CONVEX_URL is not set. Configure Convex before using the app.");
  }
});
