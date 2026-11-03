from pathlib import Path
from html import escape
import asyncio
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parents[1]
JS='''
(() => {
 const r=window.top;
 if(!r.__mock) r.__mock={settings:{volume:80,bass:0,treble:0,preamp:0,balance:0,enabled:true,limiter:true,eq:Object.fromEntries(['hz32','hz64','hz125','hz250','hz500','hz1k','hz2k','hz4k','hz8k','hz16k'].map(k=>[k,0]))},spotifyVolume:80,active:false,settingsListeners:[],workerUpdates:[],commands:[]};
 const s=r.__mock;
 window.chrome={
  runtime:{sendMessage:async msg=>{
     if(msg.target!=='worker') return {ok:true};
     if(msg.type==='STATUS') return {ok:true,active:s.active,ready:true,tabId:42};
     if(msg.type==='UPDATE') {s.workerUpdates.push(msg.settings.volume);return {ok:true,active:s.active,ready:true,tabId:42};}
     if(msg.type==='AUTH_STATUS') return {ok:true,pending:null};
     if(msg.type==='SPECTRUM') return {ok:true,values:[15,30,58,24,60,40,23,20,12,9,15,30,48,25,65,45,31,15]};
     if(msg.type==='START') {s.active=true;return {ok:true,active:true,ready:true,tabId:42};}
     if(msg.type==='STOP') {s.active=false;return {ok:true,active:false,ready:true,tabId:42};}
     return {ok:true,active:s.active,ready:true,tabId:42};
   },getURL:path=>path},
  windows:{getCurrent:async()=>({id:1})},
  scripting:{executeScript:async()=>({})},
  tabs:{query:async q=>q.url?[{id:42,windowId:1,audible:true,lastAccessed:100}]:[{id:1,windowId:1,audible:false,lastAccessed:200}],
        sendMessage:async(_id,msg)=>{
           s.commands.push(msg.type);
           if(msg.type==='STATUS')return {ok:true,title:'In Love With Myself',artist:'Petite Meller, Kalmar Chodkiewitz, Eli Shiffman',playing:true,duration:173,position:64,cover:null,volume:s.spotifyVolume,canSeek:true,canVolume:true,canTransport:true};
           if(msg.type==='VOLUME'){s.spotifyVolume=Math.round(msg.fraction*100);return {ok:true};}
           return {ok:true};
        },get:async()=>({windowId:1}),update:async()=>({})},
  storage:{local:{get:async(k)=>{
    if(Array.isArray(k))return {pulseSettings:JSON.parse(JSON.stringify(s.settings)),pulseCustomPresets:{}};
    if(k==='pulseSettings') return {pulseSettings:JSON.parse(JSON.stringify(s.settings))};
    return {pulseSettings:JSON.parse(JSON.stringify(s.settings))};},
    set:async(o)=>{if(o.pulseSettings){const prev=s.settings;s.settings=JSON.parse(JSON.stringify(o.pulseSettings));for(const fn of s.settingsListeners)fn({pulseSettings:{oldValue:prev,newValue:s.settings}},'local');}return {};}
  },session:{get:async()=>({})},onChanged:{addListener(fn){s.settingsListeners.push(fn)}}}
 };
})()
'''
def inline_html(filename):
 s=(ROOT/filename).read_text()
 csslist={'popup.html':['player.css'], 'sidepanel.html':['style.css']}[filename]
 for css in csslist:
  s=s.replace(f'<link rel="stylesheet" href="{css}">',f'<style>{(ROOT/css).read_text()}</style>')
 for js in ['shared.js','ui-common.js', 'popup.js' if filename=='popup.html' else 'sidepanel.js']:
  s=s.replace(f'<script src="{js}"></script>',f'<script>{(ROOT/js).read_text()}</script>')
 s=s.replace('</head>',f'<script>{JS}</script></head>')
 return s
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
  page=await browser.new_page(viewport={'width':920,'height':940},device_scale_factor=1)
  errors=[]
  page.on('pageerror',lambda err:errors.append(str(err)))
  html='''<!doctype html><html><head><style>html,body{margin:0;background:#16181b;color:#ddd;font-family:system-ui}.cols{display:flex;gap:28px;align-items:flex-start;padding:20px}.col{display:flex;flex-direction:column;gap:9px}.caption{font-size:11px;letter-spacing:1px;color:#acb2b3;font-weight:650}iframe{border:0;display:block;background:transparent;border-radius:24px;overflow:hidden}#popup{width:290px;height:426px}#panel{width:380px;height:760px;border-radius:22px}</style></head><body><div class="cols"><div class="col"><div class="caption">PLAYER MP3 • VOLUME COMPARTILHADO</div><iframe id="popup"></iframe></div><div class="col"><div class="caption">EQUALIZADOR • GRAFITE</div><iframe id="panel"></iframe></div></div></body></html>'''
  await page.set_content(html)
  await page.evaluate('''([a,b])=>{document.querySelector('#popup').srcdoc=a;document.querySelector('#panel').srcdoc=b}''',[inline_html('popup.html'),inline_html('sidepanel.html')])
  await page.wait_for_timeout(500)
  popup=page.frame_locator('#popup')
  panel=page.frame_locator('#panel')
  await popup.locator('#spotify-volume-label').wait_for()
  await panel.locator('#volume-val').wait_for()
  assert await popup.locator('#spotify-volume-label').inner_text()=='80%',await popup.locator('#spotify-volume-label').inner_text()
  assert await panel.locator('#volume-val').inner_text()=='80%'
  # visualizer idle has no meaningless flat bars
  inactive=await panel.locator('#visualizer').evaluate('(el)=>({idle:el.classList.contains("is-idle"),after:getComputedStyle(el,"::after").content,hiddenBars:getComputedStyle(el.querySelector("i")).display})')
  assert inactive['idle'] and inactive['hiddenBars']=='none' and 'VISUALIZADOR' in inactive['after'],inactive
  # EQ 104 -> popup full + RED + actual label, underlying Spotify 100
  await panel.locator('#volume').evaluate('(el)=>{el.value="104";el.dispatchEvent(new Event("input",{bubbles:true}))}')
  await page.wait_for_timeout(400)
  await panel.locator('body').evaluate('(el)=>el.classList.add("floating-mp3-theme")')
  assert await panel.locator('#volume-val').inner_text()=='104%'
  assert await popup.locator('#spotify-volume-label').inner_text()=='104%',await popup.locator('#spotify-volume-label').inner_text()
  assert await popup.locator('#spotify-volume').input_value()=='100'
  assert await popup.locator('.mp3-bottom').evaluate('(el)=>el.classList.contains("volume-over-limit")')
  state=await page.evaluate('window.__mock')
  assert state['spotifyVolume']==100,state
  await panel.locator('#volume').evaluate('(el)=>el.scrollIntoView({block: "center"})')
  await page.wait_for_timeout(200)
  await page.screenshot(path=str(ROOT/'preview-volume-104-v13.8.png'))
  # Player can only decrease from 104; EQ must follow to 80
  await popup.locator('#spotify-volume').evaluate('(el)=>{el.value="80";el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))}')
  await page.wait_for_timeout(420)
  assert await popup.locator('#spotify-volume-label').inner_text()=='80%'
  assert await panel.locator('#volume-val').inner_text()=='80%',await panel.locator('#volume-val').inner_text()
  assert not await popup.locator('.mp3-bottom').evaluate('(el)=>el.classList.contains("volume-over-limit")')
  state=await page.evaluate('window.__mock')
  assert state['spotifyVolume']==80,state
  assert state['workerUpdates'][-1]==80,state
  await page.screenshot(path=str(ROOT/'preview-volume-80-v13.8.png'))
  if errors: raise AssertionError(errors)
  print('PASS: 80% sincroniza; >100% red + slider max100; reduzir no player sincroniza EQ; volume Spotify correto; espectro inativo sem traços; sem erros JS')
  await browser.close()
asyncio.run(main())
