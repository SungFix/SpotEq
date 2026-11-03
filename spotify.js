'use strict';
// Integração com Spotify Web. DOM + Media Session em vez de depender de um único seletor.
(() => {
  if (globalThis.__pulseEqSpotifyConnected) return;
  globalThis.__pulseEqSpotifyConnected = true;

  const pick = (...selectors) => {
    for (const s of selectors) {
      const el = document.querySelector(s);
      if (el) return el;
    }
    return null;
  };
  const text = el => (el?.textContent || el?.getAttribute?.('aria-label') || '').trim();
  const clamp01 = x => Math.max(0, Math.min(1, x));
  function timeToSeconds(str) {
    if (typeof str !== 'string' || !/^\s*\d+(?::\d{1,2}){1,2}\s*$/.test(str)) return null;
    return str.trim().split(':').map(Number).reduce((v, n) => v * 60 + n, 0);
  }

  let reqId = 0;
  const pending = new Map();
  window.addEventListener('message', event => {
    if (event.source !== window || event.data?.pulseEq !== 'response-media') return;
    const entry = pending.get(event.data.id);
    if (!entry) return;
    pending.delete(event.data.id);
    entry(event.data.data || {});
  });
  function readMedia() {
    return new Promise(resolve => {
      const id = ++reqId;
      pending.set(id, resolve);
      window.postMessage({pulseEq:'request-media',id}, (location.origin === 'null' ? '*' : location.origin));
      setTimeout(() => {
        const fn = pending.get(id);
        if (fn) {pending.delete(id);fn({});}
      }, 180);
    });
  }

  const now = () => pick('[data-testid="now-playing-widget"]', '.main-nowPlayingWidget-nowPlaying', '.main-trackInfo-container');
  const progress = () => pick(
    '[data-testid="playback-progressbar"] input[type="range"]',
    '[data-testid="playback-progressbar"] [role="slider"]',
    '[data-testid="playback-progressbar"] input',
    '[data-testid="playback-progressbar"]',
    '.playback-bar input', '.playback-bar [role="slider"]'
  );
  const spotifyVolume = () => pick(
    '[data-testid="volume-bar"] input[type="range"]',
    '[data-testid="volume-bar"] [role="slider"]',
    '[data-testid="volume-bar"] input',
    '[aria-label="Volume"] [role="slider"]',
    'input[aria-label="Volume"]', 'input[aria-label="Volume control"]',
    'input[aria-label="Controle de volume"]'
  );

  const queueButton = () => pick(
    '[data-testid="control-button-queue"]',
    'button[aria-label="Queue"]', 'button[aria-label="Fila"]',
    'button[title="Queue"]', 'button[title="Fila"]',
    '[data-testid="now-playing-bar"] button[aria-label*="Queue"]',
    '[data-testid="now-playing-bar"] button[aria-label*="Fila"]'
  );

  const button = which => {
    const selectors = {
      previous: ['[data-testid="control-button-skip-back"]', '[data-testid="control-button-previous"]','button[aria-label="Previous"]','button[aria-label="Anterior"]'],
      play: ['[data-testid="control-button-playpause"]', 'button[aria-label="Pause"]','button[aria-label="Pausar"]','button[aria-label="Play"]','button[aria-label="Reproduzir"]'],
      next: ['[data-testid="control-button-skip-forward"]','[data-testid="control-button-next"]','button[aria-label="Next"]','button[aria-label="Próxima"]','button[aria-label="Próximo"]']
    };
    return selectors[which] ? pick(...selectors[which]) : null;
  };
  function playbackButtonState() {
    const el = button('play');
    if (!el) return null;
    const a = `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''}`.toLowerCase();
    if (/pause|pausar/.test(a)) return true;
    if (/play|reproduz|retomar|continuar/.test(a)) return false;
    const inner = el.querySelector('[aria-label]')?.getAttribute('aria-label')?.toLowerCase() || '';
    if (/pause|pausar/.test(inner)) return true;
    if (/play|reproduz/.test(inner)) return false;
    return null;
  }
  function rangeData(el) {
    if (!el) return {};
    const get = attr => el.getAttribute(`aria-value${attr}`);
    const value = Number(get('now') ?? el.value);
    const max = Number(get('max') ?? el.max);
    const time = timeToSeconds(get('text') || '');
    return {value: Number.isFinite(value) ? value : null, max: Number.isFinite(max) && max > 0 ? max : null, time};
  }
  async function getInfo() {
    const media = await readMedia();
    const meta = media.meta || {};
    const audio = media.audio || {};
    const container = now();
    const titleEl = pick(
      '[data-testid="context-item-info-title"]',
      '[data-testid="now-playing-widget"] [data-testid="track-name"]',
      '[data-testid="now-playing-widget"] a[href*="/track/"]',
      '.main-trackInfo-name a', '.main-trackInfo-name',
      'footer a[href*="/track/"]'
    );
    const artistEl = pick(
      '[data-testid="context-item-info-artist"]',
      '[data-testid="now-playing-widget"] a[href*="/artist/"]',
      '.main-trackInfo-artists a', '.main-trackInfo-artists',
      'footer a[href*="/artist/"]'
    );
    const img = container?.querySelector('img') || pick(
      '[data-testid="cover-art-image"] img',
      'footer [data-testid="cover-art-image"] img',
      '.main-trackInfo-container img',
      '[data-testid="now-playing-view"] img'
    );
    const coverRaw = img?.currentSrc || img?.src || meta.cover || '';
    const cover = /^https:\/\//i.test(coverRaw) ? coverRaw : null;
    const title = text(titleEl) || meta.title || '';
    const artist = text(artistEl) || meta.artist || '';

    const p = progress();
    const pd = rangeData(p);
    const posText = text(pick('[data-testid="playback-position"]', '.playback-bar__progress-time:first-child', '.playback-bar > div:first-child'));
    const durationText = text(pick('[data-testid="playback-duration"]', '.playback-bar__progress-time:last-child', '.playback-bar > div:last-child'));
    let duration = timeToSeconds(durationText);
    let position = timeToSeconds(posText);
    if (duration === null && Number.isFinite(audio.duration) && audio.duration > 0) duration = audio.duration;
    // A barra pode ir de 0–100 (%), não necessariamente ter duração em segundos.
    if (duration === null && pd.max !== null && pd.max > 120 && pd.max < 12 * 3600) duration = pd.max;
    if (duration === null) duration = 0;
    if (position === null && pd.value !== null && pd.value >= 0) {
      position = pd.max && duration > 0 ? pd.value / pd.max * duration : pd.time;
    }
    if (position === null && Number.isFinite(audio.position)) position = audio.position;
    if (!Number.isFinite(position)) position = 0;
    position = Math.max(0, duration ? Math.min(position,duration) : position);

    const v = spotifyVolume();
    const vd = rangeData(v);
    const volume = v && vd.value !== null
      ? Math.round(clamp01(vd.value / (vd.max || 1)) * 100)
      : Number.isFinite(audio.volume) ? Math.round(Math.max(0, Math.min(100, audio.volume))) : null;
    const playingDom = playbackButtonState();
    const playing = playingDom !== null ? playingDom : !!audio.playing;
    return {
      ok: true, title, artist, cover, position, duration, volume, playing,
      hasTrack: !!title, url: titleEl?.closest('a')?.href || null, canSeek: !!p,
      canVolume: !!v, canTransport: !!button('play'), canQueue: !!queueButton()
    };
  }


  // Acesso conservador: apenas elementos VISÍVEIS do Spotify Web já aberto.
  // Não usa tokens privados, endpoints internos nem promete biblioteca completa.
  const SPOTIFY_ITEM = /^https:\/\/open\.spotify\.com\/(playlist|album|track|artist)\/([A-Za-z0-9]+)/;
  function normalizeLink(href) {
    try {
      const url = new URL(href, 'https://open.spotify.com');
      if (url.origin !== 'https://open.spotify.com') return null;
      const match = url.href.match(SPOTIFY_ITEM);
      if (!match) return null;
      return {type:match[1],url:`https://open.spotify.com/${match[1]}/${match[2]}`};
    } catch (_) {return null;}
  }
  const typeText = {playlist:'Playlist',album:'Álbum',track:'Música',artist:'Artista'};
  function scrapeItems(containers, limit=55) {
    const result=[];
    const seen=new Set();
    for(const container of containers.filter(Boolean)) {
      for(const link of container.querySelectorAll('a[href]')) {
        const normalized = normalizeLink(link.getAttribute('href'));
        if (!normalized || seen.has(normalized.url)) continue;
        // Usa o cartão próximo à âncora para extrair arte e subtítulo.
        const card = link.closest('[data-testid="tracklist-row"], [data-testid="card-wrapper"], [role="row"], [role="listitem"], li') || link.parentElement;
        const name = (link.getAttribute('title') || link.querySelector('[data-testid="internal-track-link"]')?.textContent ||
          link.querySelector('[title]')?.getAttribute('title') || link.getAttribute('aria-label') ||
          link.textContent || card?.querySelector('img[alt]')?.alt || '').trim().replace(/\s+/g,' ').slice(0,95);
        if (!name || /^play|reproduzir|spotify$/i.test(name)) continue;
        const img = (card?.querySelector('img') || link.querySelector('img'));
        const cover = img?.currentSrc || img?.src || null;
        const safeCover = cover && /^https:\/\//.test(cover) ? cover : null;
        const supplementary = card?.querySelector('[data-testid="card-subtitle"], p, small, [class*="subtitle"]')?.textContent?.trim() || '';
        seen.add(normalized.url);
        result.push({type:normalized.type,title:name,subtitle:supplementary.slice(0,100) || typeText[normalized.type],url:normalized.url,cover:safeCover});
        if (result.length>=limit) return result;
      }
    }
    return result;
  }
  function libraryView() {
    const containers = [
      ...document.querySelectorAll('[data-testid="your-library"], [data-testid="library-container"], [data-testid="rootlist"], .main-yourLibraryX-library, .main-yourLibraryX-libraryRootlist, aside[aria-label], nav[aria-label*="Library"], nav[aria-label*="Biblioteca"]')
    ];
    // Nunca usar a página inteira como biblioteca: evita misturar músicas da busca.
    return {ok:true,items:scrapeItems(containers),source:'Biblioteca atualmente renderizada no Spotify Web',partial:true};
  }
  function recentView() {
    const main=document.querySelector('main, [role="main"]');
    if (!main) return {ok:true,items:[],source:'Página inicial do Spotify',partial:true};
    const containers=[];
    const headings=main.querySelectorAll('h2,h3,[role="heading"]');
    for(const heading of headings) {
      if (!/recent|tocad[oa]s|ouvid[oa]s|reproduzid[oa]s|jump back|voltar a ouvir/i.test(heading.textContent || '')) continue;
      let section=heading.closest('section,[data-testid="shelf"], [data-testid="home-page"]') || heading.parentElement?.parentElement;
      if(section) containers.push(section);
    }
    return {ok:true,items:scrapeItems(containers),source:'Seções recentes visíveis na página do Spotify',partial:true};
  }
  const searchKinds = {track:'tracks',album:'albums',playlist:'playlists'};
  function searchView(kind, query) {
    const selected=kind in searchKinds ? kind : null;
    if (!/^\/search(\/|$)/.test(location.pathname))
      return {ok:true,items:[],loading:true,source:'Aguardando a pesquisa do Spotify'};
    // Não mostrar resultados antigos de outra categoria durante a navegação.
    const segments=location.pathname.split('/').filter(Boolean);
    const requested=String(query||'').trim();
    let pageQuery='';
    try {pageQuery=decodeURIComponent(segments[1]||'');} catch (_) {}
    if (requested && pageQuery.toLocaleLowerCase()!==requested.toLocaleLowerCase())
      return {ok:true,items:[],loading:true,source:'Aguardando a pesquisa solicitada'};
    if (selected && segments[2] && segments[2]!==searchKinds[selected])
      return {ok:true,items:[],loading:true,source:'Aguardando a categoria solicitada'};
    const main=document.querySelector('main,[role="main"]');
    const items=scrapeItems([main],75).filter(item=>!selected || item.type===selected);
    return {ok:true,items,loading:items.length===0,
      source:'Resultados visíveis de '+(selected?searchKinds[selected]:'pesquisa')+' no Spotify Web',partial:true};
  }
  function searchNavigate(q, kind) {
    const query=String(q || '').trim().slice(0,120);
    if (!query) return {ok:false,error:'Digite o que deseja pesquisar.'};
    const category=searchKinds[kind] || 'tracks';
    // Navega apenas a aba Spotify existente; o painel sobre a outra aba permanece aberto.
    const target='https://open.spotify.com/search/'+encodeURIComponent(query)+'/'+category;
    if (location.href !== target) location.assign(target);
    return {ok:true,navigating:true,kind:kind in searchKinds?kind:'track'};
  }
  const PLAYABLE = /^(?:https:\/\/open\.spotify\.com)\/(track|album|playlist)\/([A-Za-z0-9]+)$/;
  function playbackTarget(url) {
    const match=typeof url==='string' && url.match(PLAYABLE);
    return match ? {type:match[1],id:match[2],url:match[0]} : null;
  }
  function matchingLink(url) {
    const main=document.querySelector('main,[role="main"]');
    if (!main) return null;
    return [...main.querySelectorAll('a[href]')].find(a=>normalizeLink(a.getAttribute('href'))?.url===url) || null;
  }
  const PLAY_LABEL=/^(?:play|reproduzir|tocar|escutar|retomar)(?:\b|\s|$)/i;
  const PAUSE_LABEL=/^(?:pause|pausar)(?:\b|\s|$)/i;
  function eligiblePlayButton(container) {
    if (!container) return null;
    const candidates=[...container.querySelectorAll('button')];
    return candidates.find(b=>{
      const identifier=b.getAttribute('data-testid')||'';
      const label=b.getAttribute('aria-label')||b.getAttribute('title')||'';
      return identifier==='play-button' || identifier==='card-play-button' ||
        identifier==='tracklist-row-play-button' || PLAY_LABEL.test(label);
    }) || null;
  }
  function playVisibleItem(url) {
    const target=playbackTarget(url);
    if (!target) return {ok:false,error:'Endereço de música ou álbum inválido.'};
    const link=matchingLink(target.url);
    if (!link) return {ok:false,needsNavigation:true};
    const row=link.closest('[data-testid="tracklist-row"],[data-testid="card-wrapper"],[role="row"],[role="listitem"],li') || link.parentElement;
    const play=eligiblePlayButton(row);
    if (play) {
      const label=play.getAttribute('aria-label')||play.getAttribute('title')||'';
      if (PAUSE_LABEL.test(label)) return {ok:true,alreadyPlaying:true,clicked:false,method:'already-playing'};
      play.click();return {ok:true,clicked:true,method:'item-button'};
    }
    if (target.type==='track' && row) {
      row.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true,view:window}));
      return {ok:true,clicked:true,method:'track-row-doubleclick'};
    }
    return {ok:false,needsNavigation:true};
  }
  function playOpenedPage(url) {
    const target=playbackTarget(url);
    if (!target) return {ok:false,error:'Endereço de reprodução inválido.'};
    if (!location.pathname.startsWith(`/${target.type}/${target.id}`))
      return {ok:false,pending:true,error:'Aguardando página da música ou álbum.'};
    const main=document.querySelector('main,[role="main"]');
    if (!main) return {ok:false,pending:true,error:'Aguardando os controles de reprodução.'};
    const pageButton=eligiblePlayButton(main);
    if (pageButton) {
      const label=pageButton.getAttribute('aria-label')||pageButton.getAttribute('title')||'';
      if (PAUSE_LABEL.test(label)) return {ok:true,clicked:false,alreadyPlaying:true};
      pageButton.click();return {ok:true,clicked:true,method:'page-play'};
    }
    return {ok:false,pending:true,error:'O Spotify ainda não disponibilizou o botão Play desta página.'};
  }

  function updateRange(el, fraction) {
    if (!el) return false;
    const ratio = clamp01(Number(fraction));
    if (!Number.isFinite(ratio)) return false;
    const min = Number(el.min ?? el.getAttribute('aria-valuemin') ?? 0);
    const max = Number(el.max ?? el.getAttribute('aria-valuemax') ?? 100);
    if (el instanceof HTMLInputElement && (el.type === 'range' || el.getAttribute('role') === 'slider')) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      if (!setter) return false;
      setter.call(el, String(min + ratio * (max - min)));
      el.dispatchEvent(new Event('input', {bubbles:true}));
      el.dispatchEvent(new Event('change', {bubbles:true}));
      return true;
    }
    const box = el.getBoundingClientRect();
    if (!box.width) return false;
    const x = box.left + box.width * ratio;
    const y = box.top + box.height / 2;
    for (const [event, cls] of [['pointerdown', PointerEvent],['mousedown', MouseEvent],['pointerup', PointerEvent],['mouseup', MouseEvent],['click', MouseEvent]]) {
      el.dispatchEvent(new cls(event, {bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:1,pointerType:'mouse',isPrimary:true,button:0}));
    }
    return true;
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.target !== 'spotify') return false;
    if (['LIBRARY','RECENT','SEARCH_RESULTS'].includes(message.type)) {
      try { respond(({LIBRARY:libraryView,RECENT:recentView,SEARCH_RESULTS:()=>searchView(message.kind,message.query)})[message.type]()); }
      catch (err) { respond({ok:false,error:String(err?.message || err)}); }
      return false;
    }
    if (message.type === 'SEARCH') {
      try { respond(searchNavigate(message.query,message.kind)); }
      catch (err) { respond({ok:false,error:String(err?.message || err)}); }
      return false;
    }
    if (message.type === 'PLAY_ITEM' || message.type === 'PLAY_OPEN') {
      try { respond(message.type==='PLAY_ITEM'?playVisibleItem(message.url):playOpenedPage(message.url)); }
      catch (err) {respond({ok:false,error:String(err?.message || err)});}
      return false;
    }
    if (message.type === 'STATUS') {
      getInfo().then(respond, err => respond({ok:false,error:`Não foi possível ler o Spotify: ${err.message}`}));
      return true;
    }
    try {
      if (['PREVIOUS','NEXT','TOGGLE'].includes(message.type)) {
        const el = button({PREVIOUS:'previous',NEXT:'next',TOGGLE:'play'}[message.type]);
        if (!el) throw new Error('O botão não foi encontrado no Spotify.');
        el.click();
      } else if (message.type === 'SEEK') {
        if (!updateRange(progress(), message.fraction)) throw new Error('Barra de progresso indisponível.');
      } else if (message.type === 'VOLUME') {
        if (!updateRange(spotifyVolume(), message.fraction)) throw new Error('Controle de volume indisponível.');
      } else if (message.type === 'QUEUE') {
        const el = queueButton();
        if (!el) throw new Error('Botão da fila não foi encontrado no Spotify.');
        el.click();
      } else throw new Error('Comando desconhecido.');
      respond({ok:true});
    } catch (err) {respond({ok:false,error:err.message});}
    return false;
  });
})();
