import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyProfileWrite } from './convex/profileSecurity.js';

test('profile signatures bind the account, name and expiry', async () => {
  const secret='test-secret';const now=Date.now();
  const payload={telegramId:'123',fullName:'Aziza Karimova',expiresAt:now+120000};
  payload.signature=crypto.createHmac('sha256',secret).update(JSON.stringify([payload.telegramId,payload.fullName,payload.expiresAt])).digest('hex');
  assert.equal(await verifyProfileWrite(payload,secret,now),true);
  for (const changes of [{telegramId:'456'},{fullName:'Forged Name'},{expiresAt:now+180000},{signature:'x'}]) assert.equal(await verifyProfileWrite({...payload,...changes},secret,now),false);
  assert.equal(await verifyProfileWrite(payload,'wrong-key',now),false);
  assert.equal(await verifyProfileWrite(payload,secret,now+120001),false);
  assert.equal(await verifyProfileWrite(payload,'',now),false);
});
