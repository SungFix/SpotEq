/* Configurações em um único lugar para ambos os painéis e DSP. */
const Pulse = (() => {
  'use strict';
  const bands = [
    ['hz32', 32, '32'], ['hz64', 64, '64'], ['hz125', 125, '125'],
    ['hz250', 250, '250'], ['hz500', 500, '500'], ['hz1k', 1000, '1k'],
    ['hz2k', 2000, '2k'], ['hz4k', 4000, '4k'], ['hz8k', 8000, '8k'],
    ['hz16k', 16000, '16k']
  ];
  const flat = () => Object.fromEntries(bands.map(([key]) => [key, 0]));
  const defaults = { volume: 100, bass: 0, treble: 0, preamp: 0, balance: 0, enabled: true, limiter: true, eq: flat() };
  const presets = {
    flat: { title: 'Padrão', eq: [0,0,0,0,0,0,0,0,0,0], bass: 0, treble: 0 },
    bass: { title: 'Graves fortes', eq: [6,6,5,3,0,-2,-1,0,1,2], bass: 5, treble: 0 },
    deep: { title: 'Grave profundo', eq: [7,6,4,2,-2,-3,-1,0,1,2], bass: 8, treble: 0 },
    hiphop: { title: 'Hip-hop', eq: [5,6,5,3,0,-1,1,2,2,2], bass: 4, treble: 0 },
    electronic: { title: 'Eletrônica', eq: [5,5,3,0,-2,-1,2,4,5,4], bass: 3, treble: 2 },
    rock: { title: 'Rock', eq: [3,4,3,1,-1,0,2,3,3,2], bass: 2, treble: 2 },
    pop: { title: 'Pop', eq: [1,3,3,1,-1,1,3,3,2,1], bass: 1, treble: 1 },
    vocals: { title: 'Voz nítida', eq: [-3,-2,-2,-1,1,3,4,4,2,1], bass: 0, treble: 2 },
    classical: { title: 'Clássica', eq: [1,1,0,0,0,1,1,2,2,2], bass: 0, treble: 1 },
    night: { title: 'Noturno', eq: [-2,-1,0,1,2,2,1,0,-1,-2], bass: 0, treble: 0 }
  };
  function clamp(value, min, max, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max, n))) : fallback;
  }
  function normalize(value) {
    const v = value && typeof value === 'object' ? value : {};
    const eq = v.eq && typeof v.eq === 'object' ? v.eq : {};
    return {
      volume: clamp(v.volume, 0, 300, 100),
      bass: clamp(v.bass, 0, 18), treble: clamp(v.treble, 0, 12),
      preamp: clamp(v.preamp, -12, 6), balance: clamp(v.balance, -100, 100),
      enabled: v.enabled !== false, limiter: v.limiter !== false,
      eq: Object.fromEntries(bands.map(([key]) => [key, clamp(eq[key], -12, 12)]))
    };
  }
  function presetSettings(name, current) {
    const p = presets[name];
    if (!p) return normalize(current);
    return normalize({ ...current, bass: p.bass, treble: p.treble,
      eq: Object.fromEntries(bands.map(([key], i) => [key, p.eq[i]])) });
  }
  function equal(a, b) {
    return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
  }
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const t = Math.floor(sec);
    return `${Math.floor(t/60)}:${String(t%60).padStart(2, '0')}`;
  }
  return { bands, defaults, presets, normalize, presetSettings, equal, formatTime };
})();
