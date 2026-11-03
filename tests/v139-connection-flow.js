'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const dir=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
let currentActive=41, authorizedTab=null, captureCalls=0, state={ready:false,active:false,tabId:null};
let audioReady=false, workerListener, actionListener, activatedListener, updatedListener, removedListener;
const badge=[], tabList=[
 {id:41,url:'https://www.tiktok.com/',windowId:1,active:true,audible:false,lastAccessed:10},
 {id:42,url:'https://open.spotify.com/',windowId:1,active:false,audible:true,lastAccessed:9},
 {id:43,url:'https://open.spotify.com/album/xyz',windowId:1,active:false,audible:false,lastAccessed:8}
];
const local={pulseSettings:{volume:80,enabled:true}}, session={};
const chrome={
  runtime:{getURL:p=>`chrome-extension://mock/${p}`,getContexts:async()=>audioReady?[{}]:[],onMessage:{addListener:fn=>{workerListener=fn;}},
    sendMessage:async msg=>{
      if (msg.target!=='audio') return {ok:false};
      if (msg.type==='GET_STATUS')return {ok:true,...state};
      if (msg.type==='START_CAPTURE'){
        state={ready:true,active:msg.activate!==false,tabId:msg.tabId};return {ok:true,...state};
      }
      if (msg.type==='SET_PROCESSING'){
        if(!state.ready)return {ok:false,code:'NOT_CONNECTED'};
        state.active=!!msg.enabled;return {ok:true,...state};
      }
      if(msg.type==='STOP_CAPTURE'){state={ready:false,active:false,tabId:null};return {ok:true,...state};}
      if(msg.type==='UPDATE_SETTINGS'||msg.type==='GET_SPECTRUM')return {ok:true,...state,values:[]};
      return {ok:false};
    }},
  offscreen:{createDocument:async()=>{audioReady=true;}},
  storage:{
    local:{get:async keys=>typeof keys==='string'?{[keys]:local[keys]}:Object.fromEntries((Array.isArray(keys)?keys:[]).map(k=>[k,local[k]])),set:async o=>Object.assign(local,o)},
    session:{get:async keys=>typeof keys==='string'?{[keys]:session[keys]}:clone(session),set:async o=>Object.assign(session,o),remove:async keys=>{for(const key of [].concat(keys))delete session[key]}}
  },
  tabs:{
    onActivated:{addListener:fn=>{activatedListener=fn;}},onUpdated:{addListener:fn=>{updatedListener=fn;}},onRemoved:{addListener:fn=>{removedListener=fn;}},
    query:async q=>q.url?tabList.filter(t=>t.url.startsWith('https://open.spotify.com/')):tabList.filter(t=>!q.active||t.id===currentActive),
    get:async id=>tabList.find(t=>t.id===id),
    update:async (id,opt)=>{if(opt.active){currentActive=id;tabList.forEach(t=>t.active=t.id===id);}return tabList.find(t=>t.id===id);},
    sendMessage:async (_id,m)=>m.target==='floating-control'?{open:true}:{ok:true,playing:true,title:'Música'},
  },
  windows:{update:async()=>({})},
  action:{onClicked:{addListener:fn=>{actionListener=fn;}},setBadgeText:async a=>badge.push(a),setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
  scripting:{executeScript:async()=>{}},
  tabCapture:{getMediaStreamId:async ({targetTabId})=>{
    captureCalls++;
    if(targetTabId!==authorizedTab)throw Error('activeTab permission is not granted for this tab');
    return 'stream-mock';
  }}
};
const ctx=vm.createContext({chrome,console,Promise,setTimeout,clearTimeout,Date,Number,RegExp,Array,Map,String});
vm.runInContext(read('background.js'),ctx);
function command(msg){return new Promise(resolve=>workerListener({target:'worker',...msg},{},resolve));}
(async()=>{
  assert.equal(typeof actionListener,'function');
  // No gesture yet: Spotify detected (in an inactive tab) but capture is not silently authorized.
  const noAuth=await command({type:'START',tabId:42,returnTabId:41,settings:local.pulseSettings});
  assert.equal(noAuth.code,'AUTH_REQUIRED');
  assert.equal(state.ready,false);
  assert.equal(session.pulsePendingCaptureAuthorization.tabId,42);
  // User opens Spotify and clicks extension once. Pending request completes, then returns to site.
  authorizedTab=42;
  await chrome.tabs.update(42,{active:true});
  await actionListener(tabList[1]);
  assert.equal(state.ready,true);
  assert.equal(state.active,true);
  assert.equal(state.tabId,42);
  assert.equal(currentActive,41);
  assert(!session.pulsePendingCaptureAuthorization);
  assert(badge.some(v=>v.text==='EQ'));
  // STOP keeps stream alive. START again doesn't request permission or a second stream.
  const callsAfterAuth=captureCalls;
  let r=await command({type:'STOP'});
  assert.equal(r.ready,true);assert.equal(r.active,false);
  r=await command({type:'START',tabId:42,settings:local.pulseSettings});
  assert.equal(r.ready,true);assert.equal(r.active,true);
  r=await command({type:'STOP'});assert.equal(r.ready,true);assert.equal(r.active,false);
  assert.equal(captureCalls,callsAfterAuth);
  assert(badge.some(v=>v.text==='OK'));
  // Close explicit stream, then test first click on Spotify directly prepares but does not activate.
  await command({type:'DISCONNECT'});
  assert.equal(state.ready,false);
  authorizedTab=42;await chrome.tabs.update(42,{active:true});
  await actionListener(tabList[1]);
  assert.equal(state.ready,true);assert.equal(state.active,false);
  assert.equal(badge.at(-1).text,'OK');
  // Switching away doesn't kill DSP or ask for capture again.
  await chrome.tabs.update(41,{active:true});
  if(activatedListener)activatedListener({tabId:41,windowId:1});
  r=await command({type:'START',tabId:42,settings:local.pulseSettings});
  assert.equal(r.active,true);assert.equal(r.ready,true);
  // Spotify connection is preserved even though a different Spotify tab exists.
  let found;
  const UIctx=vm.createContext({chrome,document:{getElementById:()=>null},Pulse:{normalize:x=>x}});
  vm.runInContext(read('ui-common.js')+'\nthis.findSpotify=UI.findSpotify;',UIctx);
  found=await UIctx.findSpotify(42);
  assert.equal(found.selected.id,42);
  console.log('PASS: permissão inicial, autorização por clique, conexão preparada, sem recaptura, múltiplas abas, badge e reativação');
})().catch(e=>{console.error(e);process.exitCode=1;});
