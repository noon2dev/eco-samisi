import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createFacingGate} from './public/facing-gate.js';
import {createSignalTracker} from './public/proctor-signals.js';
import {projectFacePoint} from './public/face-overlay.js';
import {cameraFailure} from './public/camera-errors.js';
function element(hidden=false){
 const classes=new Set(hidden?['hidden']:[]);
 return {classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle(x,force){if(force??!classes.has(x))classes.add(x);else classes.delete(x);}},dataset:{},style:{},listeners:{},children:[],textContent:'',innerHTML:'',disabled:false,addEventListener(name,fn){this.listeners[name]=fn;},setAttribute(){},appendChild(x){this.children.push(x);},querySelectorAll(){return[];},scrollIntoView(){this.scrolled=true;}};
}
test('different camera failures give actionable, specific guidance',()=>{
 assert.match(cameraFailure('NotAllowedError').title,/blocked/);
 assert.match(cameraFailure('NotFoundError').title,/No camera/);
 assert.match(cameraFailure('NotReadableError').help,/other apps/);
 assert.match(cameraFailure('OtherError').help,/stays locked/);
});
test('denied camera access displays help and keeps access locked',async()=>{
 const ids=new Map();const get=id=>{if(!ids.has(id))ids.set(id,element(id==='camera-help'));return ids.get(id);};
 const states=[];const window={isSecureContext:true,Worker:function(){},createImageBitmap(){},addEventListener(){},dispatchEvent:event=>states.push(event.detail.active)};
 const document={getElementById:get,addEventListener(){}};
 const context=vm.createContext({document,window,navigator:{mediaDevices:{getUserMedia:async()=>{const error=new Error();error.name='NotAllowedError';throw error;}}},cameraFailure,createFacingGate,createSignalTracker,performance,CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},setTimeout:()=>1,clearTimeout(){}});
 const source=fs.readFileSync('public/face-monitor.js','utf8').replace(/^import[^\n]*\n/gm,'');
 new vm.Script(source).runInContext(context);await get('camera-toggle').listeners.click();
 assert.deepEqual(states,[false]);assert.equal(get('camera-help').classList.contains('hidden'),false);assert.equal(get('camera-help-title').textContent,'Camera access is blocked');assert.equal(get('camera-toggle').disabled,false);assert.equal(get('camera-status').textContent,'Camera off');
});


test('face contours align with the mirrored, cropped camera preview',()=>{
 const centre=projectFacePoint(.5,.5,640,480,160,110);assert.equal(centre.x,80);assert.equal(centre.y,55);
 const left=projectFacePoint(0,0,640,480,160,110);assert.equal(left.x,160);assert.equal(left.y,-5);
 const right=projectFacePoint(1,1,640,480,160,110);assert.equal(right.x,0);assert.equal(right.y,115);
});

test('sustained left or right turns pause the test and facing forward resumes it',()=>{
 for(const yaw of [-35,35]){
  const gate=createFacingGate();const centred={count:1,yaw:0,pitch:0};
  assert.equal(gate.update(centred,0).active,false);
  assert.equal(gate.update(centred,1000).active,true);
  assert.equal(gate.update({...centred,yaw},1100).active,true);
  assert.equal(gate.update({...centred,yaw},2400).active,false);
  assert.equal(gate.update({...centred,yaw:18},2500).active,false);
  assert.equal(gate.update(centred,2600).active,false);
  assert.equal(gate.update(centred,3600).active,true);
 }
});
test('brief glances do not flicker the gate; lost, multiple or untracked faces cannot unlock it',()=>{
 const gate=createFacingGate();const centred={count:1,yaw:0,pitch:0};
 gate.update(centred,0);gate.update(centred,1000);
 gate.update({...centred,yaw:40},1100);
 assert.equal(gate.update(centred,1600).active,true);
 gate.update({...centred,count:0},1700);
 assert.equal(gate.update({...centred,count:0},3000).active,false);
 assert.equal(gate.update({...centred,count:2},4500).active,false);
 assert.equal(gate.update({...centred,yaw:null,pitch:null},6000).active,false);
 gate.reset();assert.equal(gate.update(centred,7000).active,false);
});
