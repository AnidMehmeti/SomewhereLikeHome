(() => {
  const arrangement = window.HomeArrangement;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  let context, master, preview, player, mixBuffer, mixPCM;
  let volume = .55, muted = false, pausedAt = 0, startedAt = 0;
  let previewSequence = 0;
  const recordings = new Map();

  async function ensureContext() {
    if (!context) {
      context = new (window.AudioContext || window.webkitAudioContext)();
      master = context.createGain();
      master.gain.value = muted ? 0 : volume;
      master.connect(context.destination);
    }
    if (context.state === 'suspended') await context.resume();
    return context;
  }

  async function load(sound) {
    if (!recordings.has(sound.id)) {
      recordings.set(sound.id, (async () => {
        const response = await fetch(sound.url);
        if (!response.ok) throw new Error(`Cannot load ${sound.name}`);
        return arrangement.decodeWav(await response.arrayBuffer());
      })().catch(error => { recordings.delete(sound.id); throw error; }));
    }
    return recordings.get(sound.id);
  }

  function audioBuffer(channels, sampleRate) {
    const result = context.createBuffer(channels.length, channels[0].length, sampleRate);
    channels.forEach((samples, index) => result.copyToChannel(samples, index));
    return result;
  }

  function stopPreview() {
    previewSequence++;
    if (preview) { preview.onended = null; try { preview.stop(); } catch {} preview = null; }
  }

  async function audition(sound, done) {
    stopPreview();
    const request = previewSequence;
    await ensureContext();
    const recording = await load(sound);
    if (request !== previewSequence) return;
    const buffer = audioBuffer([recording.data], recording.sampleRate);
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    const targetGain = (sound.level ?? 1) * Math.min(1, .11 / Math.max(.02, sound.rms));
    source.connect(gain).connect(master);
    const duration = Math.min(buffer.duration, 8);
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(targetGain, now + .04);
    gain.gain.setValueAtTime(targetGain, now + duration - .06);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    preview = source;
    source.onended = () => { if (preview === source) { preview = null; done(); } };
    source.start(now, 0, duration);
  }

  async function create(sounds, styleId='layered', take=0) {
    await ensureContext();
    stopPreview(); stop();
    const tracks = arrangement.plan(sounds,styleId,take);
    const audio = await Promise.all(tracks.map(track => load(track.sound)));
    const sources = new Map(tracks.map((track,index)=>[track.sound.id,audio[index]]));
    mixPCM = arrangement.render(tracks,sources);
    mixBuffer = audioBuffer(mixPCM.channels,mixPCM.sampleRate);
    pausedAt = 0;
    return tracks;
  }

  function stop() {
    if (player) { player.onended = null; try { player.stop(); } catch {} player = null; }
    pausedAt = 0;
  }

  function pause() {
    if (player && context && mixBuffer) {
      pausedAt = (pausedAt + context.currentTime - startedAt) % mixBuffer.duration;
      try { player.stop(); } catch {} player = null;
    }
  }

  async function play() {
    await ensureContext(); stopPreview();
    if (!mixBuffer || player) return;
    player = context.createBufferSource(); player.buffer = mixBuffer; player.loop = true;
    player.connect(master); startedAt = context.currentTime;
    player.start(startedAt, pausedAt % mixBuffer.duration);
  }

  function changeVolume(value, isMuted) {
    volume = clamp(value, 0, 1); muted = isMuted;
    if (context && master) master.gain.setTargetAtTime(muted ? 0 : volume, context.currentTime, .035);
  }

  function wav() {
    return mixPCM ? new Blob([arrangement.encodeWav(mixPCM)],{type:'audio/wav'}) : null;
  }

  window.HomeMixer = {audition, stopPreview, create, play, pause, stop, changeVolume, wav, isPlaying: () => Boolean(player), hasMix: () => Boolean(mixBuffer), plan:arrangement.plan};
})();
