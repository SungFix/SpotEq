'use strict';
const UI = (() => {
  const $ = id => document.getElementById(id);
  const STORAGE_KEY = 'pulseSettings';
  async function load() {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    return Pulse.normalize(data[STORAGE_KEY]);
  }
  async function save(settings) {
    const v = Pulse.normalize(settings);
    await chrome.storage.local.set({ [STORAGE_KEY]: v });
    return chrome.runtime.sendMessage({ target: 'worker', type: 'UPDATE', settings: v });
  }
  async function findSpotify(preferredTabId = null) {
    const all = await chrome.tabs.query({url: 'https://open.spotify.com/*'});
    const active = await chrome.tabs.query({active:true,currentWindow:true});
    const current = active[0];
    const selected = all.find(t => t.id === preferredTabId) ||
      all.find(t => t.id === current?.id) ||
      all.find(t => t.windowId === current?.windowId && t.audible) ||
      all.find(t => t.audible) ||
      all.sort((a,b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
    return {selected, active:current, activeSpotify:!!(selected && selected.id === current?.id)};
  }
  const isDisconnected = err => /receiving end does not exist|could not establish connection|message port closed|no tab with id/i.test(err?.message || '');
  async function command(tabId, type, extra = {}) {
    if (!tabId) return {ok:false,error:'Abra o Spotify Web em uma aba.'};
    const msg = {target:'spotify',type,...extra};
    try { return await chrome.tabs.sendMessage(tabId, msg); }
    catch (err) {
      // O Spotify pode já estar aberto no momento da instalação/atualização:
      // conecte sem obrigar a pessoa a recarregar a aba.
      if (!isDisconnected(err)) return {ok:false,error:err.message || 'Não foi possível acessar o Spotify.'};
      try {
        // O bridge é opcional. Mesmo que o MAIN world seja bloqueado, o DOM continua funcional.
        try { await chrome.scripting.executeScript({target:{tabId},files:['media-bridge.js'],world:'MAIN'}); } catch (_) {}
        await chrome.scripting.executeScript({target:{tabId},files:['spotify.js'],world:'ISOLATED'});
        return await chrome.tabs.sendMessage(tabId,msg);
      } catch (e) {
        return {ok:false,error:`Conexão com Spotify indisponível: ${e.message || e}. Recarregue o Spotify se o problema continuar.`};
      }
    }
  }
  function safeArtwork(image, url) {
    const fallback = image.parentElement?.querySelector('#cover-placeholder, #side-placeholder');
    image.onerror = () => { image.hidden = true; if (fallback) fallback.hidden = false; };
    if (url && /^https:\/\//.test(url)) {
      if (image.getAttribute('src') !== url) image.src = url;
      image.hidden = false;
      if (fallback) fallback.hidden = true;
    } else { image.removeAttribute('src'); image.hidden = true; if (fallback) fallback.hidden = false; }
  }
  function setRangeBackground(el) {
    const value = (Number(el.value)-Number(el.min)) / (Number(el.max)-Number(el.min)) * 100;
    el.style.setProperty('--fill', `${Number.isFinite(value) ? Math.max(0,Math.min(100,value)) : 0}%`);
  }
  return { $, load, save, findSpotify, command, safeArtwork, setRangeBackground };
})();
