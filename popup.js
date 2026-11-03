'use strict';
(() => {
  const $ = UI.$;
  let spotifyId = null;
  let playing = false;
  let capture = {active:false,tabId:null};
  let draggingSeek = false;
  let draggingVolume = false;
  let currentWindowId = null;
  let trackRefreshBusy = false;
  let lastSync = null;
  let toastTimer = null;
  let lastConnectionError = "";
  let lastConnectionErrorAt = 0;
  let lastTabScan = 0;
  let optimisticPlayingUntil = 0;
  let lastStoredSong = '';
  let historyWrite = Promise.resolve();

  const worker = (type, extra = {}) => chrome.runtime.sendMessage({target:'worker',type,...extra});
  const closePlayer = () => {
    if (window.parent !== window) window.parent.postMessage({pulseEq:'close-floating'}, '*');
    else window.close();
  };
  function notice(message, error = false) {
    const node = $('notice');
    node.textContent = message;
    node.classList.toggle('error',error);
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {node.hidden = true;}, error ? 6500 : 3600);
  }
  function setPlaybackIcon() {
    $('play-icon').innerHTML = playing
      ? '<rect x="6.5" y="5.5" width="4" height="13" rx=".8"/><rect x="13.5" y="5.5" width="4" height="13" rx=".8"/>'
      : '<path d="M9 5.5 19 12 9 18.5V5.5Z"/>';
    $('play-pause').setAttribute('aria-label', playing ? 'Pausar' : 'Reproduzir');
    $('play-pause').title = playing ? 'Pausar' : 'Reproduzir';
  }
  function drawTrack(data = {}) {
    // Evita que uma consulta antiga reverta o ícone logo após o clique.
    playing = Date.now() < optimisticPlayingUntil ? playing : !!data.playing;
    $('track-title').textContent = data.title || 'Nenhuma música tocando';
    $('track-artist').textContent = data.artist || (spotifyId ? 'Aguardando reprodução' : 'Abra o Spotify Web');
    UI.safeArtwork($('artwork'),data.cover);
    if (data.title && data.artist) {
      const key = `${data.title}\u0000${data.artist}`;
      if (key !== lastStoredSong) {
        lastStoredSong = key;
        // Histórico LOCAL de músicas detectadas; não representa todo o histórico da conta.
        historyWrite = historyWrite.then(async () => {
          const stored = await chrome.storage.local.get('pulseRecentTracks');
          const prev = Array.isArray(stored.pulseRecentTracks) ? stored.pulseRecentTracks : [];
          const url = typeof data.url === 'string' && /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+/.test(data.url) ? data.url : null;
          const item = {type:'track',title:data.title,subtitle:data.artist,cover:data.cover || null,url,at:Date.now()};
          await chrome.storage.local.set({pulseRecentTracks:[item,...prev.filter(v=>v.title !== item.title || v.subtitle !== item.subtitle)].slice(0,25)});
        }).catch(() => {});
      }
    }
    const duration = Math.max(0,Number(data.duration) || 0);
    const position = Math.max(0,Math.min(duration,Number(data.position) || 0));
    lastSync = {duration,position,playing,at:Date.now()};
    drawTime();
    $('seek').disabled = !data.canSeek || !duration;
    const volume = data.volume;
    $('spotify-volume').disabled = volume === null || volume === undefined || !data.canVolume;
    if (!draggingVolume) {
      if (Number.isFinite(volume)) $('spotify-volume').value = String(volume);
      $('spotify-volume-label').textContent = Number.isFinite(volume) ? `${volume}%` : '--';
      UI.setRangeBackground($('spotify-volume'));
    }
    setPlaybackIcon();
    for (const id of ['previous','next','play-pause']) $(id).disabled = !data.canTransport;
    $('playlist').disabled = !spotifyId;
  }
  function drawTime() {
    if (!lastSync) return;
    const {duration,playing,at} = lastSync;
    const position = Math.min(duration, lastSync.position + (playing ? (Date.now() - at) / 1000 : 0));
    if (!draggingSeek) {
      $('position').textContent = Pulse.formatTime(position);
      $('seek').value = String(duration ? Math.round(position / duration * 1000) : 0);
      UI.setRangeBackground($('seek'));
    }
    $('duration').textContent = Pulse.formatTime(duration);
  }
  function drawCapture() {
    $('signal-light').classList.toggle('on', !!capture.active);
    $('signal-light').title = capture.active ? 'Equalizador ativo' : 'Equalizador desligado';
  }
  async function refreshTrack() {
    if (trackRefreshBusy || draggingSeek || draggingVolume) return;
    trackRefreshBusy = true;
    try {
      // Consultar o conteúdo da aba é rápido; localizar abas a cada 550 ms não é necessário.
      if (!spotifyId || Date.now() - lastTabScan > 3500) {
        const {selected} = await UI.findSpotify();
        spotifyId = selected?.id ?? null;
        lastTabScan = Date.now();
      }
      if (!spotifyId) {drawTrack({});return;}
      const data = await UI.command(spotifyId,'STATUS');
      if (data?.ok) {
        lastConnectionError = '';
        drawTrack(data);
      } else if (data?.error && (data.error !== lastConnectionError || Date.now() - lastConnectionErrorAt > 10000)) {
        if (/no tab|tab was closed|could not establish connection/i.test(data.error)) spotifyId = null;
        lastConnectionError = data.error;
        lastConnectionErrorAt = Date.now();
        notice(data.error,true);
      }
    } finally {trackRefreshBusy = false;}
  }
  async function refreshCapture() {
    const res = await worker('STATUS');
    if (res?.ok) {capture = res;drawCapture();}
  }
  async function clickSpotify(type,extra={}) {
    if (!spotifyId) return notice('Abra uma aba do Spotify Web.',true);
    const controlId = {TOGGLE:'play-pause',NEXT:'next',PREVIOUS:'previous'}[type];
    const button = controlId ? $(controlId) : null;
    // Feedback local imediato, sem aguardar o próximo polling nem o servidor do Spotify.
    if (type === 'TOGGLE') {
      if (lastSync) {
        const now = Date.now();
        const elapsed = lastSync.playing ? (now-lastSync.at)/1000 : 0;
        lastSync = {...lastSync,position:Math.min(lastSync.duration,lastSync.position+elapsed),playing:!playing,at:now};
      }
      playing = !playing;
      optimisticPlayingUntil = Date.now() + 420;
      setPlaybackIcon();
      drawTime();
    }
    button?.classList.add('is-sending');
    let result;
    try { result = await UI.command(spotifyId,type,extra); }
    catch (e) { result = {ok:false,error:e?.message || 'Falha no comando.'}; }
    if (!result?.ok) {
      optimisticPlayingUntil = 0;
      notice(result?.error || 'Comando indisponível.',true);
    }
    if (button) setTimeout(() => button.classList.remove('is-sending'),110);
    // Confere novamente o estado em momentos próximos, com a aba já em cache.
    for (const ms of [120,380,850]) {
      setTimeout(() => {void refreshTrack().catch(() => {});},ms);
    }
  }
  $('playlist').addEventListener('click', async () => {
    if (window.parent !== window) {
      window.parent.postMessage({pulseEq:'toggle-floating-library'},'*');
    } else if (spotifyId) {
      // fallback para quando o popup é aberto isoladamente
      try { await chrome.tabs.update(spotifyId,{active:true}); }
      catch (_) {}
      closePlayer();
    } else notice('Abra uma aba do Spotify Web.',true);
  });
  $('previous').addEventListener('click', () => void clickSpotify('PREVIOUS'));
  $('next').addEventListener('click', () => void clickSpotify('NEXT'));
  $('play-pause').addEventListener('click', () => void clickSpotify('TOGGLE'));
  $('seek').addEventListener('pointerdown', () => {draggingSeek = true;});
  $('seek').addEventListener('input', () => {
    draggingSeek = true;
    UI.setRangeBackground($('seek'));
    $('position').textContent = Pulse.formatTime((lastSync?.duration || 0) * Number($('seek').value) / 1000);
  });
  $('seek').addEventListener('change', () => {
    draggingSeek = false;
    void clickSpotify('SEEK',{fraction:Number($('seek').value)/1000});
  });
  $('spotify-volume').addEventListener('pointerdown', () => {draggingVolume = true;});
  $('spotify-volume').addEventListener('input', () => {
    draggingVolume = true;
    $('spotify-volume-label').textContent = `${$('spotify-volume').value}%`;
    UI.setRangeBackground($('spotify-volume'));
  });
  $('spotify-volume').addEventListener('change', () => {
    draggingVolume = false;
    void clickSpotify('VOLUME',{fraction:Number($('spotify-volume').value)/100});
  });
  if (window.parent !== window) {
    window.addEventListener('message', (event) => {
      if (event.data?.pulseEq === 'library-state') {
        $('playlist').classList.toggle('is-active',!!event.data.open);
        $('playlist').setAttribute('aria-expanded',String(!!event.data.open));
        return;
      }
      if (event.data?.pulseEq !== 'equalizer-state') return;
      $('open-eq').classList.toggle('is-active',!!event.data.open);
      $('open-eq').setAttribute('aria-expanded',String(!!event.data.open));
      $('open-eq').title = event.data.open ? 'Recolher equalizador' : 'Expandir equalizador';
    });
  }
  $('open-eq').addEventListener('click', async () => {
    // No modo flutuante o player permanece aberto acima do equalizador.
    if (window.parent !== window) {
      window.parent.postMessage({pulseEq:'toggle-floating-eq'}, '*');
      return;
    }
    // Compatibilidade: popup acessado diretamente mantém o painel nativo como alternativa.
    try {
      if (chrome.sidePanel?.open && Number.isInteger(currentWindowId)) {
        await chrome.sidePanel.open({windowId:currentWindowId});
      } else await chrome.tabs.create({url:chrome.runtime.getURL('sidepanel.html')});
      closePlayer();
    } catch (err) {
      notice(`Não foi possível abrir o equalizador: ${err.message || err}`,true);
    }
  });

  async function init() {
    try {
      currentWindowId = (await chrome.windows.getCurrent()).id;
      await Promise.all([refreshTrack(),refreshCapture()]);
      setInterval(() => {void refreshTrack().catch(() => {});},550);
      setInterval(drawTime,160);
      setInterval(() => {void refreshCapture().catch(() => {});},2400);
    } catch (err) {notice(`Erro ao iniciar o player: ${err.message}`,true);}
  }
  void init();
})();
