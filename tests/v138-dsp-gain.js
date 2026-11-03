'use strict';
const fs=require('fs'); const vm=require('vm'); const assert=require('assert'); const path=require('path');
const ROOT=path.resolve(__dirname,'..');
class Param { constructor(){this.value=1;} setTargetAtTime(v){this.value=v;} }
class Node { constructor(){this.gain=new Param();this.pan=new Param();this.frequency={value:0};this.Q={value:0};this.threshold={value:0};this.knee={value:0};this.ratio={value:0};this.attack={value:0};this.release={value:0};} connect(n){return n;}getByteFrequencyData(a){a.fill(60)} }
let ctx;
class AudioCtx {
 constructor(){ctx=this;this.destination=new Node();this.currentTime=0;this.gains=[];}
 createMediaStreamSource(){return new Node()}
 createBiquadFilter(){return new Node()}
 createStereoPanner(){return new Node()}
 createGain(){const n=new Node();this.gains.push(n);return n}
 createDynamicsCompressor(){return new Node()}
 createAnalyser(){const n=new Node();n.frequencyBinCount=128;return n}
 async resume(){}async close(){}
}
const track={readyState:'live',addEventListener(){},stop(){this.readyState='ended'}};
const stream={getAudioTracks:()=>[track],getTracks:()=>[track]};
let handler;
const sandbox=vm.createContext({chrome:{runtime:{onMessage:{addListener(h){handler=h}}}},navigator:{mediaDevices:{getUserMedia:async()=>stream}},AudioContext:AudioCtx,Uint8Array,Promise,console});
for(const f of ['shared.js','audio.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),sandbox);
const send=msg=>new Promise(res=>handler({target:'audio',...msg},{},res));
(async()=>{
  await send({type:'START_CAPTURE',tabId:42,streamId:'mock',settings:{volume:80}});
  const volumeGain=ctx.gains[1].gain;
  assert.strictEqual(volumeGain.value,1,'80% Spotify não pode sofrer segunda atenuação');
  await send({type:'UPDATE_SETTINGS',settings:{volume:104}});
  assert(Math.abs(volumeGain.value-1.04)<1e-8,'104% deve receber 1.04x de ganho');
  await send({type:'UPDATE_SETTINGS',settings:{volume:300}});
  assert(Math.abs(volumeGain.value-3)<1e-8,'300% deve receber 3x de ganho');
  await send({type:'UPDATE_SETTINGS',settings:{volume:50}});
  assert.strictEqual(volumeGain.value,1,'50% deve usar Spotify 50%, e DSP 1x');
  console.log('PASS: DSP 80%→1x, 104%→1.04x, 300%→3x, 50%→1x; sem atenuação dupla');
})().catch(e=>{console.error(e);process.exitCode=1});
