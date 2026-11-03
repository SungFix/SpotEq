'use strict';
// Executado no contexto da própria página para acessar a Media Session do Spotify.
// Somente lê metadados públicos do player; não acessa cookies, tokens ou redes.
(() => {
  if (window.__pulseEqMediaBridge) return;
  window.__pulseEqMediaBridge = true;
  const valid = x => typeof x === 'string' ? x.trim().slice(0, 512) : '';
  function snapshot() {
    let meta = null;
    try {
      const m = navigator.mediaSession?.metadata;
      if (m) {
        const arts = Array.from(m.artwork || []).filter(a => a && typeof a.src === 'string');
        arts.sort((a,b) => (parseInt(b.sizes, 10) || 0) - (parseInt(a.sizes, 10) || 0));
        meta = {
          title: valid(m.title), artist: valid(m.artist), album: valid(m.album),
          cover: valid(arts[0]?.src)
        };
      }
    } catch (_) {}
    let audio = null;
    try {
      const els = Array.from(document.querySelectorAll('audio, video')).filter(e =>
        Number.isFinite(e.duration) && e.duration > 0 && e.duration < 12 * 3600);
      const el = els.find(e => !e.paused && e.readyState > 0) || els.find(e => e.readyState > 0);
      if (el) audio = { position: Math.max(0, el.currentTime), duration: el.duration, playing: !el.paused, volume: el.volume * 100 };
    } catch (_) {}
    return {meta, audio};
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.data?.pulseEq !== 'request-media') return;
    const requestId = event.data.id;
    if (!Number.isInteger(requestId) || requestId < 0) return;
    window.postMessage({ pulseEq: 'response-media', id: requestId, data: snapshot() }, (location.origin === 'null' ? '*' : location.origin));
  });
})();
