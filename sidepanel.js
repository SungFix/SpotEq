'use strict';
(() => {
  const $ = UI.$;
  const worker = (type, extra = {}) => chrome.runtime.sendMessage({ target: 'worker', type, ...extra });
  let settings = Pulse.normalize();
  let custom = {};
  let spotifyId = null;
  let activeSpotify = false;
  let capture = { active: false, ready: false, tabId: null };
  let changing = false;
  let writingTimer;
  let namedPreset = 'flat';
  let captureBusy = false;
  let originalTabId = null;
  let activationRequired = false;
  let spotifyVolumeTimer = null;
  const floatingMode = new URLSearchParams(location.search).get('floating') === '1';
  if (floatingMode) document.body.classList.add('floating-mp3-theme');
  const notice = (msg, bad = false) => { $('side-notice').textContent = msg; $('side-notice').classList.toggle('error', bad); };
  function buildBands() {
    for (const [key, frequency, label] of Pulse.bands) {
      const band = document.createElement('div'); band.className = 'eq-band';
      const slot = document.createElement('div'); slot.className = 'eq-vertical';
      const input = document.createElement('input');
      input.type = 'range'; input.min = '-12'; input.max = '12'; input.step = '1'; input.id = key;
      input.setAttribute('aria-label', `Frequência ${frequency} Hz, decibéis`);
      const output = document.createElement('output'); output.id = `${key}-val`; output.textContent = '0';
      const lbl = document.createElement('label'); lbl.htmlFor = key; lbl.textContent = label;
      slot.append(input); band.append(slot, output, lbl); $('eq-bands').append(band);
      input.addEventListener('input', () => {
        settings.eq[key] = Number(input.value);
        namedPreset = 'manual';
        onSettingsChange();
      });
    }
    for (let i=0; i<18; i++) { const node = document.createElement('i'); node.setAttribute('aria-hidden','true'); $('visualizer').append(node); }
  }
  function fillPresets() {
    const select = $('preset'); select.replaceChildren();
    for (const [id, p] of Object.entries(Pulse.presets)) {
      select.add(new Option(p.title, id));
    }
    for (const name of Object.keys(custom).sort((a,b) => a.localeCompare(b, 'pt-BR'))) {
      select.add(new Option(`★ ${name}`, `custom:${name}`));
    }
    select.add(new Option('Personalizado', 'manual'));
    select.value = namedPreset;
    $('delete-preset').disabled = !namedPreset.startsWith('custom:');
  }
  function paint() {
    for (const [key] of Pulse.bands) {
      $(key).value = String(settings.eq[key]);
      const v = settings.eq[key];
      $(`${key}-val`).textContent = v > 0 ? `+${v}` : String(v);
    }
    for (const key of ['volume','bass','treble','preamp','balance']) {
      $(key).value = String(settings[key]);
      UI.setRangeBackground($(key));
    }
    $('volume-val').textContent = `${settings.volume}%`;
    $('bass-val').textContent = `+${settings.bass} dB`;
    $('treble-val').textContent = `+${settings.treble} dB`;
    $('preamp-val').textContent = `${settings.preamp > 0 ? '+' : ''}${settings.preamp} dB`;
    $('balance-val').textContent = settings.balance === 0 ? 'Centro' : (settings.balance < 0 ? `E ${Math.abs(settings.balance)}%` : `D ${settings.balance}%`);
    $('enabled').checked = settings.enabled;
    $('limiter').checked = settings.limiter;
    const preset = Object.keys(Pulse.presets).find(k => {
      const p = Pulse.presetSettings(k, settings);
      return Pulse.bands.every(([key]) => p.eq[key] === settings.eq[key]) && p.bass === settings.bass && p.treble === settings.treble;
    });
    if (namedPreset !== 'manual' && !namedPreset.startsWith('custom:') && namedPreset !== preset) namedPreset = 'manual';
    fillPresets();
  }
  // Alinha o volume real do Spotify ao ajuste da extensão (0–100%).
  // O excedente acima de 100% é aplicado exclusivamente pelo Web Audio.
  function syncSpotifyVolume() {
    clearTimeout(spotifyVolumeTimer);
    spotifyVolumeTimer = setTimeout(async () => {
      if (!spotifyId) return;
      const res = await UI.command(spotifyId, 'VOLUME', { fraction: Math.min(settings.volume, 100) / 100 });
      if (!res?.ok) notice('O Spotify não confirmou o volume. Abra uma música e tente novamente.', true);
    }, 70);
  }
  function onSettingsChange({volumeChanged=false}={}) {

    settings = Pulse.normalize(settings);
    changing = true;
    paint();
    if (volumeChanged) syncSpotifyVolume();
    void worker('UPDATE', { settings }).catch(() => {}); // mudanças em tempo real no DSP
    clearTimeout(writingTimer);
    writingTimer = setTimeout(() => { void chrome.storage.local.set({ pulseSettings: settings }); changing = false; }, 130);
  }
  for (const key of ['volume','bass','treble','preamp','balance']) {
    $(key).addEventListener('input', () => { settings[key] = Number($(key).value); onSettingsChange({volumeChanged:key==='volume'}); });
  }
  for (const key of ['enabled','limiter']) {
    $(key).addEventListener('change', () => { settings[key] = $(key).checked; onSettingsChange(); });
  }
  $('preset').addEventListener('change', () => {
    namedPreset = $('preset').value;
    if (namedPreset in Pulse.presets) settings = Pulse.presetSettings(namedPreset, settings);
    else if (namedPreset.startsWith('custom:')) settings = Pulse.normalize(custom[namedPreset.slice(7)]);
    onSettingsChange({volumeChanged:true});
  });
  $('reset-all').addEventListener('click', () => { namedPreset = 'flat'; settings = Pulse.normalize(); onSettingsChange({volumeChanged:true}); notice('Controles redefinidos para o padrão.'); });
  $('save-preset').addEventListener('click', async () => {
    const name = window.prompt('Nome do novo perfil (máximo 32 caracteres):');
    if (name === null) return;
    const safe = name.trim().slice(0, 32);
    if (!safe || /[<>]/.test(safe)) { notice('Nome inválido.', true); return; }
    if (Object.keys(custom).length >= 25 && !custom[safe]) { notice('Limite de 25 perfis personalizados.', true); return; }
    if (custom[safe] && !window.confirm('Substituir o perfil existente?')) return;
    custom[safe] = Pulse.normalize(settings);
    await chrome.storage.local.set({ pulseCustomPresets: custom });
    namedPreset = `custom:${safe}`; fillPresets();
    notice(`Perfil “${safe}” salvo neste navegador.`);
  });
  $('delete-preset').addEventListener('click', async () => {
    if (!namedPreset.startsWith('custom:')) return;
    const name = namedPreset.slice(7);
    if (!window.confirm(`Excluir o perfil “${name}”?`)) return;
    delete custom[name]; namedPreset = 'manual';
    await chrome.storage.local.set({ pulseCustomPresets: custom });
    fillPresets(); notice('Perfil personalizado excluído.');
  });
  function showCaptureHelp(visible, extra = '') {
    activationRequired = !!visible;
    $('capture-help').hidden = !visible;
    if (visible) $('capture-help-text').textContent = extra ||
      'Uma única vez, abra o Spotify e clique no ícone Pulse EQ. A conexão ficará pronta para ligar ou desligar os efeitos sem mudar de aba.';
    drawCapture();
  }
  $('capture-go-spotify').addEventListener('click', async () => {
    if (!spotifyId) return notice('Abra uma aba do Spotify Web.', true);
    try {
      const tab = await chrome.tabs.get(spotifyId);
      await chrome.tabs.update(spotifyId, {active:true});
      if (tab.windowId) await chrome.windows.update(tab.windowId,{focused:true});
    } catch (e) { notice(`Não foi possível abrir a aba do Spotify: ${e.message}`, true); }
  });
  function drawCapture() {
    $('visualizer').classList.toggle('is-idle', !capture.active);
    $('side-led').classList.toggle('on', !!capture.active);
    $('side-state').textContent = capture.active ? 'EQUALIZADOR ATIVO' :
      capture.ready ? 'CONEXÃO PRONTA · SEM EFEITOS' :
      activationRequired ? 'CONEXÃO INICIAL NECESSÁRIA' : 'AGUARDANDO SPOTIFY';
    $('side-toggle').textContent = capture.active ? 'DESATIVAR' : 'ATIVAR';
    $('side-toggle').disabled = captureBusy || (!capture.ready && !activeSpotify);
    $('side-disconnect').hidden = !capture.ready;
    $('side-disconnect').disabled = captureBusy;
  }
  async function refreshAudio() {
    const result = await worker('STATUS');
    if (result.ok) { capture = result; if (capture.ready && activationRequired) showCaptureHelp(false); drawCapture(); }
  }
  async function refreshSpotify() {
    const tabs = await UI.findSpotify(capture.ready ? capture.tabId : null);
    spotifyId = tabs.selected?.id ?? null;
    activeSpotify = !!spotifyId; // A interface funciona em outra aba; a captura requer autorização na aba do Spotify.
    originalTabId = tabs.active?.id ?? null;
    const data = await UI.command(spotifyId, 'STATUS');
    if (data.ok) {
      $('side-title').textContent = data.title || 'Spotify Web';
      $('side-artist').textContent = data.artist || 'Nenhuma música detectada';
      UI.safeArtwork($('side-art'), data.cover);
      $('side-placeholder').hidden = !!data.cover;
      $('side-play').disabled = !spotifyId;
      $('side-play').innerHTML = data.playing ? '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 5v14l12-7Z"/></svg>';
    } else {
      $('side-title').textContent = 'Spotify Web';
      $('side-artist').textContent = 'Abra uma aba com o Spotify';
      UI.safeArtwork($('side-art'), null);
      $('side-placeholder').hidden = false;
      $('side-play').disabled = true;
    }
    // Reconhece a aba automaticamente, mas só o gesto do usuário nela autoriza o áudio.
    // Não reabre ajuda se a conexão já está pronta nem esconde mensagens de erro atuais.
    if (!capture.ready && spotifyId && !activationRequired) {
      showCaptureHelp(true, 'Spotify detectado. Na primeira vez, clique uma vez no ícone SpotEq enquanto estiver na aba do Spotify. Depois, só use Ativar/Desativar aqui, de qualquer aba.');
    }
    if (!spotifyId && activationRequired && !capture.ready) {
      showCaptureHelp(false);
    }
    drawCapture();
  }
  $('side-disconnect').addEventListener('click', async () => {
    if (captureBusy) return;
    captureBusy = true;
    drawCapture();
    try {
      const res = await worker('DISCONNECT');
      if (!res?.ok) throw new Error(res?.error || 'Não foi possível desconectar.');
      capture = res;
      showCaptureHelp(false);
      notice('Captura encerrada. Para reconectar, abra o Spotify e clique uma vez no ícone Pulse EQ.');
    } catch (error) { notice(`Falha ao desconectar: ${error.message}`, true); }
    finally { captureBusy = false; drawCapture(); }
  });
  $('side-play').addEventListener('click', async () => {
    const res = await UI.command(spotifyId, 'TOGGLE');
    if (!res.ok) notice(res.error, true);
    void refreshSpotify();
  });
  $('side-toggle').addEventListener('click', async () => {
    if (captureBusy) return;
    captureBusy = true; drawCapture();
    try {
      const res = capture.active ? await worker('STOP') : await worker('START', {tabId:spotifyId, returnTabId:originalTabId, settings});
      if (!res?.ok) {
        if (res?.code === 'AUTH_REQUIRED') {
          showCaptureHelp(true);
          notice('Conexão inicial: clique uma vez no ícone Pulse EQ na aba do Spotify. Depois, Ativar/Desativar funcionará aqui.', true);
          return;
        }
        throw new Error(res?.error || 'A captura não iniciou.');
      }
      capture = res;
      showCaptureHelp(false);
      notice(capture.active ? 'Efeitos ativados. Funcionam também com o painel fechado.' : 'Efeitos desativados. Áudio original mantido e conexão pronta para reativar.');
    } catch (e) { notice(`Erro ao iniciar: ${e.message}`, true); showCaptureHelp(true, `Falha ao ativar: ${e.message}. Confira se o Spotify está reproduzindo música e tente novamente.`); }
    finally { captureBusy = false; drawCapture(); }
  });
  async function updateBars() {
    if (!capture.active) return;
    const result = await worker('SPECTRUM');
    if (!result.ok || !result.values) return;
    const nodes = $('visualizer').children;
    result.values.forEach((val, i) => { if (nodes[i]) nodes[i].style.height = `${Math.max(3, Math.min(23, val/100*23))}px`; });
  }
  async function init() {
    buildBands();
    $('visualizer').classList.add('is-idle');
    try {
      const store = await chrome.storage.local.get(['pulseSettings','pulseCustomPresets']);
      settings = Pulse.normalize(store.pulseSettings);
      const raw = store.pulseCustomPresets;
      custom = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      paint();
      await refreshAudio(); await refreshSpotify();
      // Na primeira instalação sem preferências, adote o volume real do Spotify.
      // Com preferências salvas, a interface já usa o valor persistido.
      if (!store.pulseSettings || store.pulseSettings.volume == null) {
        const status = await UI.command(spotifyId,'STATUS');
        if (status?.ok && Number.isFinite(status.volume)) {
          settings.volume = Math.max(0,Math.min(100,Math.round(status.volume)));
          paint();
          await chrome.storage.local.set({pulseSettings:settings});
        }
      }
      if (!capture.ready) {
        const auth = await worker('AUTH_STATUS');
        if (auth?.ok && auth.pending?.tabId === spotifyId) {
          showCaptureHelp(true, auth.pending.lastError
            ? `A autorização anterior falhou: ${auth.pending.lastError}. Clique no ícone Pulse EQ novamente na aba do Spotify.`
            : 'Abra o Spotify uma única vez e clique no ícone Pulse EQ para preparar a conexão.');
        }
      }
      setInterval(() => { void refreshSpotify().catch(() => {}); }, 1700);
      setInterval(() => { void refreshAudio().catch(() => {}); }, 2800);
      setInterval(() => { void updateBars().catch(() => {}); }, 260);
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.pulseSettings && !changing) { settings = Pulse.normalize(changes.pulseSettings.newValue); paint(); }
        if (changes.pulseCustomPresets) { custom = changes.pulseCustomPresets.newValue || {}; fillPresets(); }
      });
    } catch (e) { notice(`Falha na inicialização: ${e.message}`, true); }
  }
  void init();
})();
