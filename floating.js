/* Pulse EQ v13.2 — player + EQ na camada superior nativa para vencer overlays de sites. */
'use strict';
(() => {
  const KEY = '__pulseEqFloatingPlayerV10'; // mantido para alternância via ícone da extensão
  if (globalThis[KEY]?.close) { globalThis[KEY].close(); return; }
  // Uma atualização da extensão pode destruir a referência no JS sem retirar o nó.
  // Nunca acumular aparelhos antigos na mesma aba.
  document.querySelectorAll('[data-pulse-eq-player]').forEach(node => node.remove());

  const root = document.createElement('div');
  root.setAttribute('data-pulse-eq-player', '');
  // A camada superior (top layer) vence z-index arbitrário de botões de sites
  // como TikTok. O popover manual não fecha ao clicar fora nem bloqueia o site.
  root.setAttribute('popover', 'manual');
  root.style.cssText = [
    'all:initial!important',
    'display:block!important',
    'position:fixed!important',
    'inset:0!important',
    'width:100vw!important',
    'height:100vh!important',
    'max-width:none!important',
    'max-height:none!important',
    'padding:0!important',
    'margin:0!important',
    'border:0!important',
    'background:transparent!important',
    'box-shadow:none!important',
    'overflow:visible!important',
    'z-index:2147483647!important',
    'pointer-events:none!important'
  ].join(';');
  const shadow = root.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = `
    :host {all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;}
    *,*::before,*::after {box-sizing:border-box;}
    .stack {position:fixed;top:12px;right:14px;width:min(376px,calc(100vw - 20px));
      height:calc(100vh - 24px);z-index:2147483647;display:flex;flex-direction:column;
      align-items:flex-end;gap:0;pointer-events:none;color:#f2f4f3;}
    .player-shell {position:relative;width:min(290px,100%);height:426px;min-height:426px;flex:none;
      overflow:hidden;border-radius:24px;isolation:isolate;background:#202326;
      box-shadow:0 17px 32px rgba(0,0,0,.48);pointer-events:auto;}
    .player-shell iframe {display:block;width:100%;height:100%;border:0;margin:0;background:transparent;border-radius:24px;}
    .library-shell {position:relative;width:100%;height:min(510px,calc(100vh - 478px));min-height:0;
      max-height:0;flex:none;overflow:hidden;opacity:0;transform:translateY(-9px) scale(.985);
      transform-origin:top right;border-radius:20px;background:#202326;border:0 solid #3c444a;
      box-shadow:0 17px 34px rgba(0,0,0,.43);pointer-events:none;visibility:hidden;
      transition:max-height .28s ease,opacity .2s ease,transform .28s ease,margin-top .28s ease,visibility 0s linear .28s;}
    .stack.library-open .library-shell {max-height:min(510px,calc(100vh - 478px));opacity:1;transform:none;
      pointer-events:auto;visibility:visible;border-width:1px;margin-top:10px;
      transition:max-height .28s ease,opacity .2s ease,transform .28s ease,margin-top .28s ease,visibility 0s;}
    .library-titlebar {height:37px;display:flex;align-items:center;gap:8px;
      padding:0 10px 0 14px;background:#202326;border-bottom:1px solid #343b41;
      font:700 10px ui-sans-serif,system-ui,Arial;letter-spacing:1.25px;}
    .library-titlebar span {flex:1;}
    .library-shell iframe {display:block;width:100%;height:calc(100% - 37px);border:0;background:transparent;}
    .eq-shell {position:relative;width:100%;height:min(645px,calc(100vh - 478px));min-height:0;
      max-height:0;flex:none;overflow:hidden;opacity:0;transform:translateY(-9px) scale(.985);
      transform-origin:top right;border-radius:20px;background:#202326;border:0 solid #3c444a;
      box-shadow:0 17px 34px rgba(0,0,0,.43);pointer-events:none;
      visibility:hidden;transition:max-height .28s cubic-bezier(.22,.78,.2,1),opacity .2s ease,
        transform .28s cubic-bezier(.22,.78,.2,1),margin-top .28s ease,visibility 0s linear .28s;}
    .stack.expanded .eq-shell {max-height:min(645px,calc(100vh - 478px));opacity:1;
      transform:translateY(0) scale(1);pointer-events:auto;visibility:visible;
      border-width:1px;margin-top:10px;transition:max-height .28s cubic-bezier(.22,.78,.2,1),
        opacity .22s ease,transform .28s cubic-bezier(.22,.78,.2,1),margin-top .28s ease,visibility 0s;}
    .eq-titlebar {height:37px;display:flex;align-items:center;gap:8px;
      padding:0 10px 0 14px;background:#202326;border-bottom:1px solid #343b41;
      font:700 10px ui-sans-serif,system-ui,Arial;letter-spacing:1.25px;}
    .eq-titlebar span {flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .collapse {flex:none;width:27px;height:27px;border:1px solid #3c444a;border-radius:9px;
      background:#292e32;color:#f2f4f3;display:grid;place-items:center;cursor:pointer;
      transition:background .14s,transform .14s;}
    .collapse:hover {background:#3b4247;}
    .collapse:active {transform:scale(.92);}
    .collapse:focus-visible {outline:2px solid #e6edf4;outline-offset:2px;}
    .collapse svg {width:15px;height:15px;fill:none;stroke:currentColor;
      stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round;}
    .eq-shell iframe {height:calc(100% - 37px);width:100%;border:0;display:block;background:transparent;}
    @media (max-height:650px) {
      .stack {overflow-y:auto;overflow-x:hidden;scrollbar-width:none;-ms-overflow-style:none;}
      .stack::-webkit-scrollbar {display:none;width:0;height:0;}
    .stack.expanded .eq-shell {height:340px;max-height:340px;min-height:340px;}
      .stack.library-open .library-shell {height:340px;max-height:340px;min-height:340px;}
      .stack.expanded .player-shell {flex:none;}
    }
    @media (max-width:420px) {.stack {right:9px;top:9px;height:calc(100vh - 18px);}}
    @media (prefers-reduced-motion:reduce) {.eq-shell,.stack.expanded .eq-shell,.collapse{transition:none;}}
  `;
  shadow.append(style);
  const stack = document.createElement('section');
  stack.className = 'stack';
  stack.setAttribute('role','dialog');
  stack.setAttribute('aria-label','Pulse EQ — player e equalizador');

  const playerShell = document.createElement('div');
  playerShell.className = 'player-shell';
  const playerFrame = document.createElement('iframe');
  playerFrame.title = 'Pulse EQ — player do Spotify';
  playerFrame.setAttribute('allow','autoplay');
  playerFrame.src = chrome.runtime.getURL('popup.html?floating=1');
  playerShell.append(playerFrame);

  const eqShell = document.createElement('section');
  eqShell.className = 'eq-shell';
  eqShell.setAttribute('aria-label','Equalizador avançado');
  eqShell.setAttribute('aria-hidden','true');
  const eqTitlebar = document.createElement('div');
  eqTitlebar.className = 'eq-titlebar';
  const eqLabel = document.createElement('span');
  eqLabel.textContent = 'PULSE EQ  /  EQUALIZADOR';
  const collapse = document.createElement('button');
  collapse.className = 'collapse';
  collapse.type='button';
  collapse.title='Recolher equalizador';
  collapse.setAttribute('aria-label','Recolher equalizador');
  collapse.innerHTML='<svg viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></svg>';
  eqTitlebar.append(eqLabel,collapse);
  const eqFrame = document.createElement('iframe');
  eqFrame.title='Pulse EQ — equalizador avançado';
  eqFrame.setAttribute('allow','autoplay');
  eqShell.append(eqTitlebar,eqFrame);
  const libraryShell = document.createElement('section');
  libraryShell.className = 'library-shell';
  libraryShell.setAttribute('aria-label','Biblioteca e pesquisa do Spotify');
  libraryShell.setAttribute('aria-hidden','true');
  const libraryTitlebar = document.createElement('div');
  libraryTitlebar.className = 'library-titlebar';
  const libraryLabel = document.createElement('span');
  libraryLabel.textContent = 'PULSE EQ  /  BIBLIOTECA';
  const collapseLibrary = collapse.cloneNode(true);
  collapseLibrary.title = 'Recolher biblioteca';
  collapseLibrary.setAttribute('aria-label','Recolher biblioteca');
  libraryTitlebar.append(libraryLabel,collapseLibrary);
  const libraryFrame = document.createElement('iframe');
  libraryFrame.title = 'Pulse EQ — biblioteca e pesquisa do Spotify';
  libraryShell.append(libraryTitlebar,libraryFrame);
  stack.append(playerShell,eqShell,libraryShell);
  shadow.append(stack);
  (document.documentElement || document.body).append(root);
  // Popover é um recurso nativo (Chromium 114+) e faz a extensão aparecer
  // acima dos elementos comuns do site, independentemente do z-index.
  // Se não estiver disponível, mantém o funcionamento anterior como fallback.
  try {
    if (typeof root.showPopover === 'function') root.showPopover();
  } catch (error) {
    console.warn('Pulse EQ: top layer indisponível, usando z-index', error);
  }

  let expanded = false;
  let libraryOpen = false;
  let libraryLoaded = false;
  let eqLoaded = false;
  function setExpanded(next) {
    if (!root.isConnected) return;
    expanded = Boolean(next);
    if (expanded) setLibraryOpen(false);
    if (expanded && !eqLoaded) {
      eqLoaded=true;
      eqFrame.src=chrome.runtime.getURL('sidepanel.html?floating=1');
    }
    stack.classList.toggle('expanded',expanded);
    eqShell.setAttribute('aria-hidden',String(!expanded));
    try { playerFrame.contentWindow?.postMessage({pulseEq:'equalizer-state',open:expanded},'*'); } catch (_) {}
  }
  function setLibraryOpen(next) {
    if (!root.isConnected) return;
    libraryOpen = Boolean(next);
    if (libraryOpen) {
      if (expanded) setExpanded(false);
      if (!libraryLoaded) {
        libraryLoaded = true;
        libraryFrame.src=chrome.runtime.getURL('library.html?floating=1');
      }
    }
    stack.classList.toggle('library-open',libraryOpen);
    libraryShell.setAttribute('aria-hidden',String(!libraryOpen));
    try { playerFrame.contentWindow?.postMessage({pulseEq:'library-state',open:libraryOpen},'*'); } catch (_) {}
  }
  const onMessage = (event) => {
    if (event.source!==playerFrame.contentWindow) return;
    if (event.data?.pulseEq==='toggle-floating-eq' || event.data?.pulseEq==='open-floating-eq') {
      setExpanded(!expanded);
    } else if (event.data?.pulseEq==='toggle-floating-library') {
      setLibraryOpen(!libraryOpen);
    } else if (event.data?.pulseEq==='close-floating') close();
  };
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    chrome.runtime.onMessage?.removeListener?.(onFloatingMessage);
    window.removeEventListener('message',onMessage);
    collapse.removeEventListener('click',onCollapse);
    collapseLibrary.removeEventListener('click',onCollapseLibrary);
    try { if (root.matches(':popover-open')) root.hidePopover(); } catch (_) {}
    root.remove();
    if (globalThis[KEY]?.close===close) delete globalThis[KEY];
  };
  // Não acompanha a pessoa para outras abas: ao sair da aba, some o player
  // E o equalizador, mas o áudio continua no documento offscreen.
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') close();
  };
  const onPageHide = () => close();
  const onFloatingMessage = (message, _sender, respond) => {
    if (message?.target !== 'floating-control') return false;
    if (message.type === 'STATUS') respond({ok:true,open:!closed && root.isConnected});
    else if (message.type === 'CLOSE') { close(); respond({ok:true,open:false}); }
    else return false;
    return false;
  };
  const onCollapse = () => setExpanded(false);
  const onCollapseLibrary = () => setLibraryOpen(false);
  collapseLibrary.addEventListener('click',onCollapseLibrary);
  collapse.addEventListener('click',onCollapse);
  document.addEventListener('visibilitychange',onVisibilityChange);
  window.addEventListener('pagehide',onPageHide);
  chrome.runtime.onMessage?.addListener?.(onFloatingMessage);
  window.addEventListener('message',onMessage);
  globalThis[KEY]={close,setExpanded,setLibraryOpen,get expanded(){return expanded;},get libraryOpen(){return libraryOpen;}};
  // A troca de aba pode ter ocorrido durante a injeção.
  if (document.visibilityState === 'hidden') close();
})();
