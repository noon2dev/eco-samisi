export function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));return value;}
export function signingMessage(name,payload,expiresAt){return JSON.stringify([name,canonical(payload),expiresAt]);}
export async function verifyServerProof(name,payload,proof,secret,now=Date.now()){
 if(!secret||!proof||!Number.isFinite(proof.expiresAt)||proof.expiresAt<now||proof.expiresAt>now+180000||!/^[a-f0-9]{64}$/.test(proof.signature))throw Error('Server authorization required.');
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const signature=Uint8Array.from(proof.signature.match(/../g),s=>parseInt(s,16));if(!await crypto.subtle.verify('HMAC',key,signature,enc.encode(signingMessage(name,payload,proof.expiresAt))))throw Error('Server authorization required.');
}
