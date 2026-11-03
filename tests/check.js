'use strict';
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const dir = path.resolve(__dirname, '..');
const src = file => fs.readFileSync(path.join(dir, file), 'utf8');
const manifest = JSON.parse(src('manifest.json'));
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, '13.8.0');
assert(!('default_popup' in manifest.action));
assert(manifest.web_accessible_resources.some(x=>['popup.html','sidepanel.html','sidepanel.js','style.css'].every(f=>x.resources.includes(f))));
assert(manifest.permissions.includes('sidePanel'));
assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
for (const file of ['media-bridge.js','popup.html','sidepanel.html','spotify.js','shared.js','background.js','offscreen.html','audio.js','ui-common.js','popup.js','sidepanel.js','style.css','player.css','floating.js','library.html','library.css','library.js']) assert(fs.existsSync(path.join(dir,file)));
const context = vm.createContext({});
vm.runInContext(src('shared.js') + '\nthis.P = Pulse;', context);
const p = context.P;
assert.equal(p.bands.length,10);
assert.equal(p.normalize().volume,100);
assert.equal(p.normalize({volume: -5, bass: 100, treble: -2, eq:{hz32:200}}).bass,18);
assert.equal(p.normalize({volume: -5, bass: 100, treble: -2, eq:{hz32:200}}).eq.hz32,12);
assert.equal(p.normalize({volume: -5, bass: 100, treble: -2, eq:{hz32:200}}).volume,0);
assert.equal(p.formatTime(155), '2:35');
for (const key of Object.keys(p.presets)) {
  const result=p.presetSettings(key, p.defaults);
  assert.equal(Object.keys(result.eq).length,10);
  assert(Object.values(result.eq).every(v => v >= -12 && v <= 12));
}
const ids = [...src('popup.html').matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
const sideids = [...src('sidepanel.html').matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(new Set(ids).size, ids.length, 'IDs duplicados no popup');
assert.equal(new Set(sideids).size, sideids.length, 'IDs duplicados no painel');
for (const id of ['open-eq','playlist','seek','spotify-volume','previous','next','play-pause','artwork','signal-light']) assert(ids.includes(id), id);
for (const id of ['eq-bands','preset','limiter','volume','bass','treble','preamp','balance','side-toggle']) assert(sideids.includes(id), id);
console.log('PASS: manifesto, arquivos, bandas, limites, 10 presets, IDs e controles');

// Smoke test do ciclo de vida do DSP em um WebAudio simulado, sem fingir captura real.
class FakeParam { constructor(){this.value=1;} setTargetAtTime(v){this.value=v;} }
class FakeNode {
  constructor(){this.gain=new FakeParam(); this.pan=new FakeParam(); this.frequency={value:0};this.Q={value:0};this.threshold={value:0};this.knee={value:0};this.ratio={value:0};this.attack={value:0};this.release={value:0};this.fftSize=0;this.smoothingTimeConstant=0;}
  connect(node) {this.target=node;return node;}
  getByteFrequencyData(a) { a.fill(64); }
}
let lastCtx;
class FakeAudioContext {
  constructor(){this.destination=new FakeNode();this.currentTime=0;this.closed=false;lastCtx=this;}
  createMediaStreamSource(){return new FakeNode();}
  createBiquadFilter(){return new FakeNode();}
  createStereoPanner(){return new FakeNode();}
  createGain(){return new FakeNode();}
  createDynamicsCompressor(){return new FakeNode();}
  createAnalyser(){let n =new FakeNode();n.frequencyBinCount=128;return n;}
  async resume(){}
  async close(){this.closed=true;}
}
const track = {readyState:'live', stop(){this.readyState='ended';},addEventListener(){}};
const stream = {getAudioTracks(){return [track];},getTracks(){return [track];}};
let listener;
const chrome = {runtime:{onMessage:{addListener(fn){listener=fn;}}}};
const sandbox = vm.createContext({chrome, navigator:{mediaDevices:{getUserMedia: async () => stream}}, AudioContext:FakeAudioContext, Uint8Array, Math, Number, Array, Object, String, Promise});
vm.runInContext(src('shared.js')+ '\n'+src('audio.js'),sandbox);
function send(msg){return new Promise(res=>listener({target:'audio',...msg},{},res));}
(async () => {
  let result = await send({type:'GET_STATUS'});
  assert.equal(result.active,false);
  result=await send({type:'START_CAPTURE',tabId:42,streamId:'simulated_stream',settings:p.presetSettings('bass',p.defaults)});
  assert.equal(result.active,true);
  assert.equal(result.tabId,42);
  result=await send({type:'GET_SPECTRUM'});
  assert.equal(result.values.length,18);
  result=await send({type:'UPDATE_SETTINGS',settings:{...p.defaults,volume:150,bass:10,limiter:false}});
  assert.equal(result.active,true);
  result=await send({type:'STOP_CAPTURE'});
  assert.equal(result.active,false);
  assert.equal(track.readyState,'ended');
  assert.equal(lastCtx.closed,true);
  console.log('PASS: DSP simulado inicia, visualiza espectro, ajusta e para (sem teste no Brave)');
})().catch(e=>{console.error(e);process.exitCode=1;});
