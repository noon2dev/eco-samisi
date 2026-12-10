import {query as rawQuery,mutation as rawMutation} from './_generated/server';
import {v} from 'convex/values';
import {verifyServerProof} from '../server-auth.js';
const proof=v.optional(v.object({expiresAt:v.number(),signature:v.string()}));
function guarded(builder,name,definition){return builder({...definition,args:{...definition.args,_serverProof:proof},handler:async(ctx,args)=>{const{_serverProof,...payload}=args;await verifyServerProof(name,payload,_serverProof,process.env.PROFILE_WRITE_SECRET);return definition.handler(ctx,payload);}});}
export const query=(name,definition)=>guarded(rawQuery,name,definition);
export const mutation=(name,definition)=>guarded(rawMutation,name,definition);
