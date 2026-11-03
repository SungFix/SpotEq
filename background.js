'use strict';
const OFFSCREEN = 'offscreen.html';
const AUTH_KEY = 'pulsePendingCaptureAuthorization';
const AUTH_TTL = 10 * 60 * 1000;
const FLOATING_OPEN_TAB_KEY = 'pulseFloatingOpenTabId';

// A interface é local a UMA aba; nunca deixamos um overlay antigo em outra aba.
async function closeFloatingInOtherTab(exceptTabId) {
  const saved = await chrome.storage.session.get(FLOATING_OPEN_TAB_KEY);
  const openId = saved[FLOATING_OPEN_TAB_KEY];
  if (!Number.isInteger(openId) || openId === exceptTabId) return;
  await chrome.storage.session.remove(FLOATING_OPEN_TAB_KEY);
  try {
    await chrome.tabs.sendMessage(openId,{target:'floating-control',type:'CLOSE'});
  } catch (_) { // A aba pode já ter sido fechada ou navegada.
  }
}
// A aba pode ser trocada sem clicar na extensão: fecha o overlay ao ativar outra.
chrome.tabs.onActivated?.addListener(({tabId}) => {
  void closeFloatingInOtherTab(tabId).catch(err => console.warn('Pulse EQ: troca de aba',err));
});
chrome.tabs.onRemoved?.addListener(tabId => {
  void (async () => {
    const saved = await chrome.storage.session.get(FLOATING_OPEN_TAB_KEY);
    if (saved[FLOATING_OPEN_TAB_KEY] === tabId)
      await chrome.storage.session.remove(FLOATING_OPEN_TAB_KEY);
  })().catch(() => {});
});


chrome.tabs.onUpdated?.addListener((tabId, info, tab) => {
  if (info.status !== 'complete' || !tab?.url?.startsWith('https://open.spotify.com/')) return;
  void (async () => {
    const current=await audioCommand('GET_STATUS');
    await showSpotifyBadge(tabId, current?.ready && current.tabId === tabId ? (current.active?'active':'ready') : 'permission');
  })().catch(() => {});
});

let creating;
async function hasOffscreen() {
  return (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [chrome.runtime.getURL(OFFSCREEN)] })).length > 0;
}
async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: OFFSCREEN, reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
      justification: 'O áudio deve continuar equalizado após fechar o player ou o equalizador.'
    }).finally(() => { creating = null; });
  }
  await creating;
}
async function audioCommand(type, extra = {}) {
  if (!(await hasOffscreen())) return { ok: true, active: false, tabId: null };
  return chrome.runtime.sendMessage({ target: 'audio', type, ...extra });
}
function errorText(error) { return String(error?.message || error || 'Falha ao iniciar a captura.'); }
// O indicador é informativo: a permissão não é concedida pelo badge.
async function showSpotifyBadge(tabId, state) {
  if (!Number.isInteger(tabId) || !chrome.action?.setBadgeText) return;
  const label = state === 'active' ? 'EQ' : state === 'ready' ? 'OK' : '1×';
  const color = state === 'active' ? '#528a61' : state === 'ready' ? '#536976' : '#80694b';
  try {
    await chrome.action.setBadgeBackgroundColor({tabId, color});
    await chrome.action.setBadgeText({tabId, text:label});
    await chrome.action.setTitle({tabId, title: state === 'active'
      ? 'SpotEq: equalizador ligado' : state === 'ready'
      ? 'SpotEq: Spotify conectado; efeitos desligados' : 'SpotEq: clique aqui uma vez para preparar o áudio'});
  } catch (_) { /* Badges são opcionais e não alteram o áudio. */ }
}

function isAuthorizationError(error) {
  return /activeTab|not been invoked|not authorized|not permitted|permission|user gesture|access denied|has not been granted/i.test(errorText(error));
}
async function startCapturedAudio(tabId, settings, streamId, activate = true) {
  await ensureOffscreen();
  const result = await audioCommand('START_CAPTURE', { streamId, tabId, settings, activate });
  if (!result?.ok) throw new Error(result?.error || 'Não foi possível iniciar o processador de áudio.');
  if (!result.ready) throw new Error('A conexão do áudio não ficou pronta. Confira o Spotify e tente novamente.');
  return result;
}
async function pendingAuthorization() {
  const data = await chrome.storage.session.get(AUTH_KEY);
  const pending = data[AUTH_KEY];
  if (!pending || Date.now() - pending.createdAt > AUTH_TTL) {
    if (pending) await chrome.storage.session.remove(AUTH_KEY);
    return null;
  }
  return pending;
}
async function startRequestedCapture(msg) {
  if (!Number.isInteger(msg.tabId) || msg.tabId < 0) return { ok:false, error:'Abra o Spotify Web antes de ativar.' };
  // Enquanto a captura local estiver pronta, ligar/desligar os efeitos NÃO
  // pede outro stream ID nem outra autorização ao navegador.
  const existing = await audioCommand('GET_STATUS');
  if (existing?.ready && existing.tabId === msg.tabId) {
    const result = await audioCommand('SET_PROCESSING', {enabled:true,settings:msg.settings});
    if (result?.ok) {
      await chrome.storage.session.remove(AUTH_KEY);
      await showSpotifyBadge(msg.tabId, result.active ? 'active' : 'ready');
    }
    return result;
  }
  // Uma aba de Spotify diferente necessita de nova invocação nessa aba.
  // tabCapture exige autorização activeTab individual da aba capturada.
  let streamId;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: msg.tabId });
  } catch (err) {
    if (!isAuthorizationError(err)) return { ok:false, error:`Não foi possível capturar o Spotify: ${errorText(err)}` };
    const auth = {
      tabId: msg.tabId,
      returnTabId: Number.isInteger(msg.returnTabId) ? msg.returnTabId : null,
      createdAt: Date.now()
    };
    await chrome.storage.session.set({ [AUTH_KEY]: auth });
    await showSpotifyBadge(msg.tabId, 'permission');
    return {
      ok:false, code:'AUTH_REQUIRED', needsAuthorization:true, tabId:msg.tabId,
      error:'O Brave precisa autorizar a aba do Spotify. Abra essa aba e clique no ícone Pulse EQ na barra do Brave. A captura iniciará automaticamente.'
    };
  }
  try {
    const result = await startCapturedAudio(msg.tabId, msg.settings, streamId);
    await chrome.storage.session.remove(AUTH_KEY);
    await showSpotifyBadge(msg.tabId, result.active ? 'active' : 'ready');
    return result;
  } catch (err) { return { ok:false, error:`Falha ao iniciar áudio: ${errorText(err)}` }; }
}

// Reproduz itens no Spotify Web sem ativar ou trocar para a aba dele.
// Usa apenas a interface do site — não coleta tokens privados do Spotify.
const PLAYABLE_SPOTIFY_URL = /^https:\/\/open\.spotify\.com\/(track|album|playlist)\/[A-Za-z0-9]+$/;
const pendingPlayJobs = new Map();
const pausePlayJob = ms => new Promise(resolve => setTimeout(resolve, ms));
async function sendToSpotify(tabId, type, extra={}) {
  const message={target:'spotify',type,...extra};
  try { return await chrome.tabs.sendMessage(tabId,message); }
  catch(err) {
    // A navegação pode recarregar uma aba que já estava aberta antes da instalação.
    try {
      await chrome.scripting.executeScript({target:{tabId},files:['spotify.js'],world:'ISOLATED'});
      return await chrome.tabs.sendMessage(tabId,message);
    } catch (_){return {ok:false,pending:true,error:String(err?.message||err)};}
  }
}
function normalizedName(value) {
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
async function isRequestedTrackPlaying(tabId,title) {
  if(!title) return false;
  const state=await sendToSpotify(tabId,'STATUS');
  return !!(state?.ok && state.playing && normalizedName(state.title)===normalizedName(title));
}
async function playSpotifyItem(msg) {
  const {tabId,item}=msg;
  if(!Number.isInteger(tabId)||tabId<0) return {ok:false,error:'Abra o Spotify Web antes de tocar uma música.'};
  const target=item?.url;
  const match=typeof target==='string' ? target.match(PLAYABLE_SPOTIFY_URL) : null;
  if(!match || item.type!==match[1]) return {ok:false,error:'Item inválido. Escolha uma música, álbum ou playlist.'};
  let tab;
  try {tab=await chrome.tabs.get(tabId);} catch (_) {return {ok:false,error:'A aba do Spotify foi fechada.'};}
  if(!tab.url?.startsWith('https://open.spotify.com/')) return {ok:false,error:'A aba selecionada não é do Spotify Web.'};
  const previous=pendingPlayJobs.get(tabId)||0;
  const token=previous+1;
  pendingPlayJobs.set(tabId,token);
  const isCurrent=()=>pendingPlayJobs.get(tabId)===token;
  try {
    const inline=await sendToSpotify(tabId,'PLAY_ITEM',{url:target});
    if(!isCurrent()) return {ok:false,error:'Substituído por uma reprodução mais recente.'};
    if(inline?.ok && (inline.clicked || inline.alreadyPlaying)){
      await pausePlayJob(600);
      if(!isCurrent()) return {ok:false,error:'Substituído por uma reprodução mais recente.'};
      if(match[1]!=='track') return {ok:true,verified:!!inline.alreadyPlaying,method:inline.method};
      if(await isRequestedTrackPlaying(tabId,item.title)) return {ok:true,verified:true,method:inline.method};
    }
    // Quando a música não está renderizada, abrir seu endereço APENAS na aba Spotify existente.
    // O usuário continua no site onde o Pulse EQ flutua, sem perder o player.
    await chrome.tabs.update(tabId,{url:target});
    let lastError='Aguardando o Spotify carregar a reprodução.';
    for(let attempt=0;attempt<18;attempt++) {
      if(!isCurrent()) return {ok:false,error:'Substituído por uma reprodução mais recente.'};
      await pausePlayJob(attempt<3?380:570);
      if(!isCurrent()) return {ok:false,error:'Substituído por uma reprodução mais recente.'};
      const played=await sendToSpotify(tabId,'PLAY_OPEN',{url:target});
      if(played?.ok){
        const verified=match[1]==='track' ? await isRequestedTrackPlaying(tabId,item.title) : false;
        return {ok:true,verified,method:played.method||'page-play'};
      }
      if(played?.error) lastError=played.error;
      if(played && !played.pending) break;
    }
    return {ok:false,error:`Não foi possível iniciar o item automaticamente. ${lastError} Você ainda pode abri-lo pelo nome na biblioteca.`};
  } catch(err) {
    return {ok:false,error:`Falha ao reproduzir no Spotify: ${errorText(err)}`};
  } finally {
    if(isCurrent()) pendingPlayJobs.delete(tabId);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.target !== 'worker') return false;
  if (msg.type === 'PLAY_ITEM') {
    playSpotifyItem(msg).then(respond,err=>respond({ok:false,error:errorText(err)}));
    return true;
  }
  if (msg.type === 'START') {
    startRequestedCapture(msg).then(respond, e => respond({ ok:false, error:errorText(e) }));
    return true;
  }
  if (msg.type === 'AUTH_STATUS') {
    pendingAuthorization().then(pending => respond({ok:true, pending}), e => respond({ok:false,error:errorText(e)}));
    return true;
  }
  if (['STATUS','STOP','DISCONNECT','UPDATE','SPECTRUM'].includes(msg.type)) {
    const action = { STATUS: 'GET_STATUS', STOP: 'SET_PROCESSING', DISCONNECT: 'STOP_CAPTURE', UPDATE: 'UPDATE_SETTINGS', SPECTRUM: 'GET_SPECTRUM' }[msg.type];
    (async () => {
      const before = msg.type === 'DISCONNECT' ? await audioCommand('GET_STATUS') : null;
      const result = await audioCommand(action, { settings: msg.settings, enabled: false });
      if (msg.type === 'DISCONNECT') await chrome.storage.session.remove(AUTH_KEY);
      const tabId = before?.tabId ?? result?.tabId;
      if (result?.ok && Number.isInteger(tabId) && msg.type !== 'SPECTRUM' && msg.type !== 'STATUS')
        await showSpotifyBadge(tabId, result.ready ? (result.active ? 'active' : 'ready') : 'permission');
      return result;
    })().then(respond, e => respond({ok:false,error:errorText(e)}));
    return true;
  }
  return false;
});
async function finishPendingCapture(tab) {
  const pending = await pendingAuthorization();
  if (!pending || pending.tabId !== tab.id) return false;
  // A ação foi invocada agora NA aba do Spotify: a permissão activeTab é válida.
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id});
    const data = await chrome.storage.local.get('pulseSettings');
    const result = await startCapturedAudio(tab.id, data.pulseSettings, streamId);
    if (!result.active) throw new Error('O processamento não iniciou.');
    await chrome.storage.session.remove(AUTH_KEY);
    await showSpotifyBadge(tab.id, 'active');
    if (Number.isInteger(pending.returnTabId) && pending.returnTabId !== tab.id) {
      try {
        const original = await chrome.tabs.get(pending.returnTabId);
        await chrome.tabs.update(original.id,{active:true});
        if (original.windowId !== tab.windowId) await chrome.windows.update(original.windowId,{focused:true});
      } catch (error) { console.warn('Pulse EQ: não foi possível retornar à aba anterior', error); }
    }
  } catch (error) {
    console.warn('Pulse EQ: autorização/captura falhou', error);
    // Não deixar o usuário preso: ao clicar no ícone mais uma vez, pode tentar de novo.
    await chrome.storage.session.set({[AUTH_KEY]: {...pending, lastError:errorText(error)}});
  }
  return true; // Clique dedicado à solicitação pendente; não abre/fecha o player.
}
// A primeira abertura do Pulse EQ diretamente sobre a aba Spotify prepara
// a captura SEM efeitos. Dessa forma Ativar/Desativar funciona mais tarde
// inclusive a partir de outras páginas, sem nova permissão por clique.
async function armSpotifyFromAction(tab) {
  const current = await audioCommand('GET_STATUS');
  if (current?.ready && current.tabId === tab.id) return current;
  const id = await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id});
  const data = await chrome.storage.local.get('pulseSettings');
  const result = await startCapturedAudio(tab.id, data.pulseSettings, id, false);
  await chrome.storage.session.remove(AUTH_KEY);
  await showSpotifyBadge(tab.id, 'ready');
  return result;
}
// O ícone abre/fecha o player na página. Uma solicitação de autorização pendente
// dá prioridade ao gesto explícito do usuário sobre a aba do Spotify.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (tab?.url?.startsWith('https://open.spotify.com/')) {
      if (await finishPendingCapture(tab)) return;
      try { await armSpotifyFromAction(tab); }
      catch (error) {
        console.warn('SpotEq: conexão de áudio não preparada na aba Spotify', error);
        await showSpotifyBadge(tab.id, 'permission');
        await chrome.storage.session.set({[AUTH_KEY]:{tabId:tab.id, returnTabId:null, createdAt:Date.now(), lastError:errorText(error)}});
      }
    }
    let target = tab;
    if (!/^https?:\/\//i.test(target?.url || '')) {
      const spotify = await chrome.tabs.query({url:'https://open.spotify.com/*'});
      if (spotify.length) {
        target = spotify[0];
        await chrome.tabs.update(target.id,{active:true});
      } else {
        await chrome.tabs.create({url:'https://open.spotify.com/'});
        return;
      }
    }
    await closeFloatingInOtherTab(target.id);
    // O script alterna o painel na mesma aba: na segunda invocação ele fecha.
    await chrome.scripting.executeScript({target:{tabId:target.id},files:['floating.js']});
    let status;
    try {status = await chrome.tabs.sendMessage(target.id,{target:'floating-control',type:'STATUS'});} catch (_) {}
    if (status?.open) {
      // Não reabrir na aba antiga caso a pessoa tenha mudado de aba durante a injeção.
      const currentlyActive = await chrome.tabs.query({active:true,windowId:target.windowId});
      if (currentlyActive.some(active=>active.id===target.id)) {
        await chrome.storage.session.set({[FLOATING_OPEN_TAB_KEY]:target.id});
      } else {
        try {await chrome.tabs.sendMessage(target.id,{target:'floating-control',type:'CLOSE'});} catch (_) {}
        await chrome.storage.session.remove(FLOATING_OPEN_TAB_KEY);
      }
    } else {
      const saved = await chrome.storage.session.get(FLOATING_OPEN_TAB_KEY);
      if (saved[FLOATING_OPEN_TAB_KEY]===target.id)
        await chrome.storage.session.remove(FLOATING_OPEN_TAB_KEY);
    }
  } catch (err) {
    console.error('Pulse EQ: não foi possível abrir player na página', err);
    try { await chrome.sidePanel.open({windowId:tab.windowId}); } catch (_) {}
  }
});
