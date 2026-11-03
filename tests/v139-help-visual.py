from pathlib import Path
import asyncio
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parents[1]
MOCK=r'''(() => {
  const settings={volume:80,enabled:true,limiter:true,eq:{hz32:0,hz64:0,hz125:0,hz250:0,hz500:0,hz1k:0,hz2k:0,hz4k:0,hz8k:0,hz16k:0},bass:2,treble:0,preamp:0,balance:0};
  window.chrome={
    runtime:{sendMessage:async msg=> msg.type==='STATUS' ? {ok:true,active:false,ready:false,tabId:null} :
      msg.type==='AUTH_STATUS' ? {ok:true,pending:null} : {ok:true,active:false,ready:false,tabId:null}},
    tabs:{query:async q=>q.url?[{id:42,windowId:1,url:'https://open.spotify.com/',audible:true,lastAccessed:40}]:[{id:19,windowId:1,active:true,lastAccessed:99}],
          sendMessage:async (_id,m)=>m.type==='STATUS'?{ok:true,title:'In Love With Myself',artist:'Petite Meller',volume:80,playing:true,canTransport:true,cover:null}:{ok:true},
          get:async id=>({id,windowId:1}), update:async()=>{}},
    scripting:{executeScript:async()=>{}},windows:{update:async()=>{}},
    storage:{local:{get:async()=>({pulseSettings:settings,pulseCustomPresets:{}}),set:async()=>{}},onChanged:{addListener:()=>{}}}
  };
})()'''
async def main():
  async with async_playwright() as p:
    browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=await browser.new_page(viewport={'width':390,'height':790},device_scale_factor=1)
    html=(ROOT/'sidepanel.html').read_text()
    html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+(ROOT/'style.css').read_text()+'</style>')
    for js in ['shared.js','ui-common.js','sidepanel.js']:
      html=html.replace(f'<script src="{js}"></script>','<script>'+(ROOT/js).read_text()+'</script>')
    html=html.replace('</head>','<script>'+MOCK+'</script></head>')
    html=html.replace('<body class="sidepanel-body">','<body class="sidepanel-body floating-mp3-theme">')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    await page.set_content(html)
    await page.wait_for_function('document.getElementById("side-state").textContent === "CONEXÃO INICIAL NECESSÁRIA"',timeout=5000)
    help_=page.locator('#capture-help')
    assert await help_.is_visible()
    assert 'Spotify detectado' in await page.locator('#capture-help-text').inner_text()
    assert await page.locator('#side-toggle').is_enabled()
    await page.screenshot(path=str(ROOT/'preview-conexao-v13.9.png'))
    assert not errors,errors
    print('PASS: Spotify detectado automaticamente, instrução inicial visível, Ativar disponível sem conexão; sem erros no painel')
    await browser.close()
asyncio.run(main())
