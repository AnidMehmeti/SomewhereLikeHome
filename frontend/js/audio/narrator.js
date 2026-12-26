// Speak only public scene text. Never pass a visitor's reflection to a voice.
window.createNarrator = function createNarrator(mixer, onFailure) {
  const speech = window.speechSynthesis;
  const supported = Boolean(speech && window.SpeechSynthesisUtterance);
  let active = null, timeout;

  function stop() {
    if (!active) return;
    // Canceled utterances may report their end after the next scene starts.
    active = null;
    clearTimeout(timeout);
    mixer.setNarrating(false);
    speech.cancel();
  }

  function describe(scene, description) {
    stop();
    if (!supported) { onFailure(); return; }
    const date = scene.date.replace(/^c\.\s*/, 'circa ').replace('–', ' to ');
    const line = new SpeechSynthesisUtterance(
      scene.city + ', ' + date + '. ' + scene.title + '. ' + description
    );
    active = line;
    line.lang = 'en-US';
    line.rate = .95;
    const failed = () => {
      if (active !== line) return;
      stop();
      onFailure();
    };
    line.onstart = () => {
      if (active !== line) return;
      mixer.setNarrating(true);
      clearTimeout(timeout);
      timeout = setTimeout(failed, 60000);
    };
    line.onend = () => {
      if (active !== line) return;
      clearTimeout(timeout);
      active = null;
      mixer.setNarrating(false);
    };
    line.onerror = failed;
    try {
      const english = speech.getVoices().filter(voice => /^en(-|$)/i.test(voice.lang));
      const local = english.find(voice => voice.localService && voice.default)
        || english.find(voice => voice.localService);
      if (local) line.voice = local;
      timeout = setTimeout(failed, 10000);
      speech.speak(line);
    } catch { failed(); }
  }

  return {supported, describe, stop, speaking: () => Boolean(active)};
};
