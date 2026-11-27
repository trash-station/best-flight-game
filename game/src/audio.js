// Sound, synthesised with WebAudio — no audio files, no network. Engine drone
// follows the throttle, wind follows speed, rings chime, crashes thud.
export function createAudio() {
  const audio = {
    ctx: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    windGain: null,
    windSrc: null,
    muted: false,
    enabled: false,
  };

  audio.init = function init() {
    if (audio.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      audio.ctx = ctx;
      // Engine: two detuned saws through a lowpass, pitch follows throttle.
      audio.engineGain = ctx.createGain();
      audio.engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      audio.engineOsc = ctx.createOscillator();
      audio.engineOsc.type = 'sawtooth';
      audio.engineOsc.frequency.value = 62;
      audio.engineOsc2 = ctx.createOscillator();
      audio.engineOsc2.type = 'sawtooth';
      audio.engineOsc2.frequency.value = 93;
      audio.engineOsc.connect(filter);
      audio.engineOsc2.connect(filter);
      filter.connect(audio.engineGain);
      audio.engineGain.connect(ctx.destination);
      audio.engineOsc.start();
      audio.engineOsc2.start();
      // Wind: looped noise buffer through a bandpass.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      audio.windSrc = ctx.createBufferSource();
      audio.windSrc.buffer = buffer;
      audio.windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      audio.windGain = ctx.createGain();
      audio.windGain.gain.value = 0;
      audio.windSrc.connect(windFilter);
      windFilter.connect(audio.windGain);
      audio.windGain.connect(ctx.destination);
      audio.windSrc.start();
      audio.enabled = true;
    } catch (err) {
      audio.enabled = false;
    }
  };

  audio.update = function update(throttle, speed, airborne) {
    if (!audio.enabled || audio.muted) return;
    const ctx = audio.ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    const engineLevel = airborne ? 0.05 + throttle * 0.09 : 0.03 + throttle * 0.05;
    audio.engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    audio.engineOsc.frequency.setTargetAtTime(58 + throttle * 78, t, 0.1);
    audio.engineOsc2.frequency.setTargetAtTime(87 + throttle * 117, t, 0.1);
    const windLevel = airborne ? Math.min(0.12, (speed / 123) * 0.14) : 0;
    audio.windGain.gain.setTargetAtTime(windLevel, t, 0.2);
  };

  function tone(freq, start, dur, type, vol) {
    if (!audio.enabled || audio.muted) return;
    const ctx = audio.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + start);
    gain.gain.linearRampToValueAtTime(vol || 0.16, ctx.currentTime + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + start);
    osc.stop(ctx.currentTime + start + dur + 0.05);
  }

  audio.ring = function ring() {
    tone(880, 0, 0.35);
    tone(1318, 0.07, 0.4);
    tone(1760, 0.14, 0.5);
  };

  audio.land = function land() {
    tone(523, 0, 0.25);
    tone(784, 0.1, 0.35);
  };

  audio.crash = function crash() {
    if (!audio.enabled || audio.muted) return;
    const ctx = audio.ctx;
    const len = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    tone(110, 0, 0.6, 'sine', 0.3);
  };

  audio.click = function click() {
    tone(660, 0, 0.08, 'square', 0.06);
  };

  audio.toggleMute = function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.windGain) audio.windGain.gain.value = 0;
    return audio.muted;
  };

  return audio;
}
