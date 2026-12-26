(() => {
  const arrangement = window.HomeArrangement;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  let context, master, preview, player, mixBuffer, mixPCM;
  let background, car, passing, passStart, passOffset, passPeak;
  let volume = .55, muted = false, pausedAt = 0, startedAt = 0;
  let narrating = false;
  const outputGain = () => muted ? 0 : volume * (narrating ? .28 : 1);
  let previewSequence = 0;
  const recordings = new Map();

  async function ensureContext() {
    if (!context) {
      context = new (window.AudioContext || window.webkitAudioContext)();
      master = context.createGain();
      master.gain.value = outputGain();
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
    car = sources.get('car');
    background = null;
    if (car) {
      const other = arrangement.render(tracks.filter(track => track.sound.id !== 'car'), sources);
      background = audioBuffer(other.channels, other.sampleRate);
    }
    pausedAt = 0;
    return tracks;
  }

  // The recording's loudest passage spans roughly 5 to 6 seconds.
  // on their existing timeline and follow the video clock for this cue alone.
  function syncCar(video, peakTime) {
    if (!car || !player) return;
    const active = video && Number.isFinite(peakTime) && video.duration > 0;
    const now = context.currentTime;
    if (passing) {
      const predicted = (passOffset + now - passStart) % passing.loopEnd;
      if (active && Math.abs(predicted - video.currentTime) < .09) return;
      passing.stop();
      passing = null;
    }
    player.gain.gain.setTargetAtTime(active ? 0 : 1, now, .012);
    player.backgroundGain.gain.setTargetAtTime(active ? 1 : 0, now, .012);
    if (!active) return;
    const length = Math.round(video.duration * car.sampleRate);
    const samples = new Float32Array(length);
    const start = Math.round((peakTime - 5.8) * car.sampleRate);
    for (let i = Math.max(0, start); i < length && i - start < car.data.length; i++) {
      const fade = Math.min(1, (length - i) / (.45 * car.sampleRate));
      const distance = Math.abs(i / car.sampleRate - peakTime);
      const proximity = 1 / (1 + distance * distance * 0.8);
      samples[i] = car.data[i - start] * fade * (1.1 + proximity);
    }
    passing = context.createBufferSource();
    passing.buffer = audioBuffer([samples], car.sampleRate);
    passing.loop = true;
    passing.loopEnd = passing.buffer.duration;
    passing.connect(master);
    passOffset = video.currentTime;
    passPeak = peakTime;
    passStart = now;
    passing.start(now, passOffset % passing.loopEnd);
  }

  function stop() {
    syncCar(null);
    if (player?.background) player.background.stop();
    if (player) { player.onended = null; try { player.stop(); } catch {} player = null; }
    pausedAt = 0;
  }

  function pause() {
    if (player && context && mixBuffer) {
      syncCar(null);
      if (player.background) player.background.stop();
      pausedAt = (pausedAt + context.currentTime - startedAt) % mixBuffer.duration;
      try { player.stop(); } catch {} player = null;
    }
  }

  async function play() {
    await ensureContext(); stopPreview();
    if (!mixBuffer || player) return;
    player = context.createBufferSource(); player.buffer = mixBuffer; player.loop = true;
    player.gain = context.createGain();
    player.connect(player.gain).connect(master);
    startedAt = context.currentTime;
    if (background) {
      player.background = context.createBufferSource();
      player.background.buffer = background;
      player.background.loop = true;
      player.backgroundGain = context.createGain();
      player.backgroundGain.gain.value = 0;
      player.background.connect(player.backgroundGain).connect(master);
      player.background.start(startedAt, pausedAt % background.duration);
    }
    player.start(startedAt, pausedAt % mixBuffer.duration);
  }

  function changeVolume(value, isMuted) {
    volume = clamp(value, 0, 1); muted = isMuted;
    if (context && master) master.gain.setTargetAtTime(outputGain(), context.currentTime, .035);
  }

  function setNarrating(active) {
    narrating = active;
    if (master) master.gain.setTargetAtTime(outputGain(), context.currentTime, active ? .055 : .16);
  }

  // Use the audio clock, including passages that wrap across the loop boundary.
  function activeSounds(tracks) {
    if (!player) return [];
    const duration = mixBuffer.duration;
    const position = (pausedAt + context.currentTime - startedAt) % duration;
    return tracks.filter(track => {
      if (passing && track.sound.id === 'car') {
        const offset = (passOffset + context.currentTime - passStart) % passing.loopEnd;
        return offset >= passPeak - 5.8 && offset < passPeak - 5.8 + car.data.length / car.sampleRate;
      }
      return track.segments.some(({start, length}) => (position - start + duration) % duration < length);
    }).map(track => track.sound.name);
  }

  function wav() {
    return mixPCM ? new Blob([arrangement.encodeWav(mixPCM)],{type:'audio/wav'}) : null;
  }

  window.HomeMixer = {audition, stopPreview, create, play, pause, stop, syncCar, changeVolume, setNarrating, activeSounds, wav, isPlaying: () => Boolean(player), hasMix: () => Boolean(mixBuffer), plan:arrangement.plan};
})();
