export async function verifyProfileWrite({ telegramId, fullName, expiresAt, signature }, secret, now = Date.now()) {
  if (!secret || !Number.isFinite(expiresAt) || expiresAt < now || expiresAt > now + 300000 || !/^[a-f0-9]{64}$/.test(signature || '')) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g), hex => parseInt(hex,16));
  return crypto.subtle.verify('HMAC', key, bytes, encoder.encode(JSON.stringify([telegramId, fullName, expiresAt])));
}
