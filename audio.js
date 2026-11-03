'use strict';
/* Nenhuma gravação ou transmissão: o stream é conectado diretamente à saída local. */
let session = null;
let transitioning = Promise.resolve();
function smooth(param, value, ctx) { param.setTargetAtTime(value, ctx.currentTime, 0.025); }
function setSettings(s, input) {
  const v = Pulse.normalize(input);
  const effectsOn = !!s.processing && v.enabled;
  const gain = (param, value) => {
    if (s.settings === null) param.value = value;
    else smooth(param, value, s.ctx);
  };
  // Até 100% o volume é controlado pelo Spotify. Aqui entra apenas o excedente.
  // Evita multiplicar duas vezes um ajuste de 80% (que causaria 64%).
  gain(s.volume.gain, Math.max(1, v.volume / 100));
  gain(s.preamp.gain, 10 ** (v.preamp / 20));
  gain(s.bass.gain, effectsOn ? v.bass : 0);
  gain(s.treble.gain, effectsOn ? v.treble : 0);
  gain(s.panner.pan, effectsOn ? v.balance / 100 : 0);
  s.filters.forEach((filter, i) => gain(filter.gain, effectsOn ? v.eq[Pulse.bands[i][0]] : 0));
  gain(s.dry.gain, effectsOn ? 0 : 1);
  gain(s.wet.gain, effectsOn ? 1 : 0);
  gain(s.limitGain.gain, v.limiter ? 1 : 0);
  gain(s.directGain.gain, v.limiter ? 0 : 1);
  s.settings = v;
}
function status() {
  const ready = !!(session && session.stream.getAudioTracks().some(t => t.readyState === 'live'));
  return { ok: true, ready, active: ready && !!session.processing, tabId: ready ? session.tabId : null };
}
async function release() {
  const old = session;
  session = null;
  if (!old) return status();
  old.stream.getTracks().forEach(t => t.stop());
  try { await old.ctx.close(); } catch (_) {}
  return status();
}
async function start(msg) {
  if (!Number.isInteger(msg.tabId) || !msg.streamId) throw new Error('Solicitação de áudio inválida.');
  await release();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: msg.streamId } }, video: false
  });
  let ctx;
  try {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const source = ctx.createMediaStreamSource(stream);
    const bass = ctx.createBiquadFilter(); bass.type = 'lowshelf'; bass.frequency.value = 105;
    const filters = Pulse.bands.map(([, freq], i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
      f.frequency.value = freq; f.Q.value = 1.05;
      return f;
    });
    const treble = ctx.createBiquadFilter(); treble.type = 'highshelf'; treble.frequency.value = 6500;
    const panner = ctx.createStereoPanner();
    const preamp = ctx.createGain(); const volume = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -3; compressor.knee.value = 4; compressor.ratio.value = 14;
    compressor.attack.value = 0.003; compressor.release.value = 0.19;
    const limitGain = ctx.createGain(); const directGain = ctx.createGain();
    const wet = ctx.createGain(); const dry = ctx.createGain();
    const analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.82;
    source.connect(dry); dry.connect(analyser);
    let chain = source;
    for (const node of [bass, ...filters, treble, panner, preamp, volume]) { chain.connect(node); chain = node; }
    volume.connect(compressor); compressor.connect(limitGain); limitGain.connect(wet);
    volume.connect(directGain); directGain.connect(wet);
    wet.connect(analyser); analyser.connect(ctx.destination);
    const s = { stream, tabId: msg.tabId, ctx, bass, filters, treble, panner, preamp, volume,
      compressor, limitGain, directGain, dry, wet, analyser, processing: msg.activate !== false, settings: null };
    setSettings(s, msg.settings);
    session = s;
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => { if (session === s) void release(); }, { once: true });
    await ctx.resume();
    return status();
  } catch (e) {
    if (session?.stream === stream) session = null;
    stream.getTracks().forEach(t => t.stop());
    if (ctx) try { await ctx.close(); } catch (_) {}
    throw e;
  }
}
function setProcessing(enabled, input) {
  if (!session || !session.stream.getAudioTracks().some(t => t.readyState === 'live'))
    return { ok:false, code:'NOT_CONNECTED', error:'Conecte o Spotify uma vez antes de ativar os efeitos.' };
  session.processing = !!enabled;
  setSettings(session, input || session.settings);
  return status();
}
function spectrum() {
  if (!session) return { ...status(), values: [] };
  const samples = new Uint8Array(session.analyser.frequencyBinCount);
  session.analyser.getByteFrequencyData(samples);
  const values = Array.from({ length: 18 }, (_, i) => {
    const low = Math.floor((i / 18) ** 1.9 * samples.length);
    const high = Math.max(low + 1, Math.ceil(((i + 1) / 18) ** 1.9 * samples.length));
    let sum = 0;
    for (let j = low; j < high; j++) sum += samples[j];
    return Math.round(sum / (high - low) / 255 * 100);
  });
  return { ...status(), values };
}
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.target !== 'audio') return false;
  const run = async () => {
    switch (msg.type) {
      case 'START_CAPTURE': return start(msg);
      case 'STOP_CAPTURE': return release();
      case 'SET_PROCESSING': return setProcessing(msg.enabled, msg.settings);
      case 'UPDATE_SETTINGS': if (session) setSettings(session, msg.settings); return status();
      case 'GET_SPECTRUM': return spectrum();
      case 'GET_STATUS': return status();
      default: return { ok: false, error: 'Comando de áudio desconhecido.' };
    }
  };
  // Serialize starting/stopping/update commands to avoid overlapping graph replacements.
  transitioning = transitioning.catch(() => {}).then(run);
  transitioning.then(respond, e => respond({ ok: false, error: String(e.message || e) }));
  return true;
});
