const PROVIDERS = {
  openrouter: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    modelsUrl: "https://openrouter.ai/api/v1/models",
    headers(apiKey) {
      return {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://eco-samisi.onrender.com",
        "X-Title": "Eco SamISI",
      };
    },
  },
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    modelsUrl: "https://api.groq.com/openai/v1/models",
    headers(apiKey) {
      return {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      };
    },
  },
};

export const AI_MODELS = {
  openrouter: {
    free: "meta-llama/llama-3.1-8b-instruct:free",
    paid: "openai/gpt-4o-mini",
  },
  groq: {
    free: "llama-3.3-70b-versatile",
    paid: "llama-3.3-70b-versatile",
  },
};

export function resolveAiModel(provider, tier) {
  const p = AI_MODELS[provider] ? provider : "openrouter";
  const t = tier === "paid" ? "paid" : "free";
  return AI_MODELS[p][t];
}

export function getProviderOrder(primary) {
  const p = primary === "groq" ? "groq" : "openrouter";
  return p === "groq" ? ["groq", "openrouter"] : ["openrouter", "groq"];
}

export async function fetchProviderModels(provider, apiKey) {
  const p = PROVIDERS[provider];
  if (!p || !apiKey) return [];
  try {
    const res = await fetch(p.modelsUrl, { headers: p.headers(apiKey) });
    if (!res.ok) return [];
    const data = await res.json();
    const models = Array.isArray(data?.data) ? data.data : [];
    return models.map((m) => ({
      id: String(m.id || ""),
      name: String(m.name || m.id || ""),
      free: provider === "openrouter" ? String(m.id || "").endsWith(":free") || Number(m?.pricing?.prompt || 1) === 0 : true,
      contextLength: Number(m.context_length || m.context_window || 0) || undefined,
    })).filter((m) => m.id);
  } catch {
    return [];
  }
}

function parseSSEChunk(buffer) {
  const events = [];
  let rest = buffer;
  while (true) {
    const idx = rest.indexOf("\n\n");
    if (idx === -1) break;
    const block = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    const lines = block.split("\n");
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") {
        events.push({ done: data === "[DONE]" });
        continue;
      }
      try {
        events.push({ json: JSON.parse(data) });
      } catch {
        // ignore
      }
    }
  }
  return { events, rest };
}

export async function streamAiChat({
  provider,
  apiKey,
  model,
  messages,
  signal,
  onToken,
  onMeta,
}) {
  const p = PROVIDERS[provider];
  if (!p) throw new Error(`Unknown provider: ${provider}`);
  const cleanKey = String(apiKey || "").trim().replace(/[^\x20-\x7E]/g, "");
  if (!cleanKey) throw new Error(`Missing or invalid ${provider} API key`);

  const res = await fetch(p.url, {
    method: "POST",
    headers: p.headers(cleanKey),
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
    signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let detail = "";
    try { detail = JSON.parse(text)?.error?.message || ""; } catch {}
    const err = new Error(`${provider} request failed (${res.status})${detail ? `: ${detail}` : ""}`);
    err.status = res.status;
    err.body = text.slice(0, 500);
    err.rateLimited = res.status === 429;
    throw err;
  }

  if (!res.body) throw new Error("No response body from provider");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  let usage = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSSEChunk(buffer);
    buffer = parsed.rest;
    for (const evt of parsed.events) {
      if (evt.done) continue;
      const json = evt.json;
      if (!json) continue;
      if (json.usage) usage = json.usage;
      const delta = json?.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta) {
        full += delta;
        onToken?.(delta);
      }
      const errMsg = json?.error?.message;
      if (errMsg) throw new Error(errMsg);
    }
  }

  onMeta?.({ usage, model, provider, content: full });
  return { content: full, usage, model, provider };
}
