(() => {
  const catalog = window.HOME_CATALOG;
  const mixer = window.HomeMixer, gallery = window.HomeGallery;
  const $ = selector => document.querySelector(selector);
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, label, handler) => {
    const node = element('button',className,label); node.type='button'; node.addEventListener('click',handler); return node;
  };
  const library = window.buildLibrary(catalog.scenes);
  const cities = [...library.keys()];
  const campusCities = [
    ['Rochester', 'New York, USA', 'rochester-rit-eastman-quad'],
    ['Prishtina', 'Kosovo', 'prishtina-back-at-the-clock-tower'],
    ['Dubai', 'United Arab Emirates', 'dubai-promenade'],
    ['Zagreb', 'Croatia', 'zagreb-tram-at-jelacic-square'],
    ['Dubrovnik', 'Croatia', 'dubrovnik-awning'],
  ];
  const eras = () => [...library.get(cities[cityIndex]).keys()];
  const selectedTour = () => library.get(cities[cityIndex]).get(eras()[eraIndex]);
  const soundNames = new Map(catalog.sounds.map(sound => [sound.id, sound.name]));
  const comparisons = new Map();
  let compareOnReturn = false;
  let matches = [];
  let fullTour = false;
  let tour = [];
  let tourIndex = 0;
  const playbackControls = ['#play-mix', '#gallery-stage-play', '#sound-play', '#places-play'];
  const selected = [];
  const cards = new Map();
  const styles = window.HomeArrangement.styles;
  const takes = new Map(styles.map(style => [style.id, 0]));
  let page = 'home', candidate = null, activePreview = null, previewToken = 0;
  let rendering = false, arrangement = [], styleId = 'layered', mute = false, resumeAfterPreview = false;
  let cityIndex = 0, eraIndex = 0, city, scene;
  const voiceOption = $('#voice-option');
  const voiceButton = $('#voiceover');
  const voiceStatus = $('#voice-status');
  let pendingDescription = false;
  const narrator = window.createNarrator(mixer, () => {
    setVoice(false);
    voiceStatus.textContent = 'Voice unavailable. Read the description in Details or try again.';
  });

  function describeScene() {
    pendingDescription = false;
    if (page !== 'gallery' || !voiceOption.checked) return;
    narrator.describe(scene, $('#scene-description').textContent);
  }

  function setVoice(enabled) {
    narrator.stop();
    pendingDescription = false;
    voiceStatus.textContent = '';
    voiceOption.checked = enabled;
    voiceButton.setAttribute('aria-pressed', String(enabled));
    $('#replay-description').hidden = !enabled;
    // Avoid having a screen reader and the voice read the same paragraph.
    $('#viewer').setAttribute('aria-describedby', enabled ? 'view-hint' : 'scene-description view-hint');
    if (enabled) describeScene();
  }

  if (!narrator.supported) {
    voiceOption.disabled = true;
    $('#voice-note').textContent = 'Speech is unavailable here. Each scene has a text description in Details.';
    voiceButton.setAttribute('aria-disabled', 'true');
    $('#voice-hint').textContent = $('#voice-note').textContent;
  }
  voiceButton.addEventListener('click', () => {
    if (narrator.supported) setVoice(!voiceOption.checked);
    else voiceStatus.textContent = $('#voice-hint').textContent;
  });
  voiceOption.addEventListener('change', () => setVoice(voiceOption.checked));
  $('#replay-description').addEventListener('click', () => {
    $('#scene-info').close();
    describeScene();
  });
  window.addEventListener('pagehide', narrator.stop);
  const captions = $('#captions');
  const captionLines = document.querySelectorAll('.sound-captions');
  let captionTimer;

  // Keep the visual transcript out of live regions to avoid interrupting speech.
  function updateCaptions() {
    const names = captions.checked && mixer.isPlaying() ? mixer.activeSounds(arrangement) : [];
    const label = names.join(' · ') || 'Quiet';
    for (const line of captionLines) {
      line.hidden = !captions.checked || !mixer.isPlaying();
      if (line.textContent !== label) line.textContent = label;
    }
  }

  function syncCaptions() {
    clearInterval(captionTimer);
    updateCaptions();
    if (captions.checked && mixer.isPlaying()) captionTimer = setInterval(updateCaptions, 150);
  }
  captions.addEventListener('change', syncCaptions);

  function refreshPlayback() {
    const playing = mixer.isPlaying();
    gallery.setPlaying(playing && page === 'gallery');
    syncCaptions();
    for (const selector of playbackControls) {
      const control = $(selector);
      if (selector === '#gallery-stage-play') {
        control.textContent = playing ? 'Pause' : 'Play';
        control.classList.toggle('playing', playing);
      } else {
        control.textContent = playing ? (selector === '#sound-play' ? 'Pause' : 'Pause postcard') : 'Play postcard';
      }
      control.disabled = !arrangement.length || rendering;
    }
  }

  function stopPreview() {
    previewToken++;
    activePreview = null;
    mixer.stopPreview();
    updateCards();
  }

  async function previewSound(sound) {
    if (rendering) return;
    candidate = sound;
    const previous = activePreview;
    stopPreview();
    if (previous === sound.id) { renderSelection(); return; }
    if (mixer.isPlaying()) {
      resumeAfterPreview = true;
      mixer.pause();
    }
    const token = ++previewToken;
    activePreview = sound.id;
    updateCards();
    refreshPlayback();
    $('#mix-status').textContent = sound.name + ' — ' + sound.description;
    try {
      await mixer.audition(sound, () => {
        if (token === previewToken) {
          activePreview = null;
          renderSelection();
        }
      });
    } catch (error) {
      if (token === previewToken) {
        activePreview = null;
        renderSelection();
        $('#mix-status').textContent = `Couldn't play ${sound.name}. Try again.`;
      }
      console.warn(error);
    }
  }

  function toggleSound() {
    if (rendering || !candidate) return;
    const tile = cards.get(candidate.id).control;
    const index = selected.findIndex(item => item.id === candidate.id);
    if (index >= 0) selected.splice(index, 1);
    else if (selected.length < 3) selected.push(candidate);
    else return;
    stopPreview();
    arrangement = [];
    mixer.stop();
    resumeAfterPreview = false;
    styleId = 'layered';
    for (const style of styles) takes.set(style.id, 0);
    candidate = null;
    renderSelection();
    tile.focus();
    if (selected.length === 3) {
      if ($('#extra-sounds-dialog').open) $('#extra-sounds-dialog').close();
      createMix();
    }
  }

  function makeCard(sound, label, parent) {
    const control = button('sound-tile', label, () => previewSound(sound));
    if (sound) {
      control.title = sound.description + '. Enter to preview. Shift + Enter to select or remove.';
      control.setAttribute('aria-description', control.title);
      control.setAttribute('aria-keyshortcuts', 'Shift+Enter');
      control.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || !event.shiftKey || rendering) return;
        event.preventDefault();
        if (event.repeat) return;
        candidate = sound;
        if (selected.length === 3 && !selected.includes(sound)) {
          stopPreview();
          renderSelection();
        } else toggleSound();
      });
      cards.set(sound.id, {control, label});
    } else {
      control.disabled = true;
      control.classList.add('unavailable');
      control.append(element('span', 'tile-unavailable', 'Coming soon'));
    }
    parent.append(control);
  }

  function makeCards() {
    const primary = catalog.sounds.slice(0, 20);
    const extras = catalog.sounds.slice(20);
    for (const sound of primary) makeCard(sound, sound.name, $('#sound-grid'));
    for (const sound of extras) makeCard(sound, sound.name, $('#extra-sound-grid'));
    $('#more-sounds').hidden = !extras.length;
  }

  function updateCards() {
    for (const [id, {control, label}] of cards) {
      const chosen = selected.some(sound => sound.id === id);
      control.classList.toggle('selected', chosen);
      control.classList.toggle('previewing', candidate?.id === id);
      control.setAttribute('aria-pressed', String(chosen));
      control.setAttribute('aria-label', `${label}${chosen ? ', selected' : ''}${activePreview === id ? ', playing preview' : ''}`);
      control.setAttribute('aria-disabled', String(rendering));
    }
    const chosen = selected.some(sound => sound.id === candidate?.id);
    for (const selector of ['#select-sound', '#extra-select']) {
      const control = $(selector);
      control.textContent = chosen ? 'Remove' : 'Select';
      control.setAttribute('aria-label', [control.textContent, candidate?.name].filter(Boolean).join(' '));
      control.disabled = rendering || !candidate || (!chosen && selected.length === 3);
    }
  }

  function renderSelection() {
    updateCards();
    const count = `${selected.length} of 3`;
    if ($('#selection-count').textContent !== count) $('#selection-count').textContent = count;
    $('#rearrange').disabled = selected.length !== 3 || rendering;
    $('#continue-city').disabled = selected.length !== 3 || rendering;
    $('#sound-play').hidden = !arrangement.length;
    $('#mix-details').hidden = !arrangement.length;
    if (!rendering) {
      $('#sound-instructions').textContent = selected.length === 3 ? 'Preview a selected sound to remove it.' : 'Preview a sound, then choose Select.';
      $('#mix-status').textContent = candidate ? candidate.name + ' — ' + candidate.description : (arrangement.length ? 'Your sound postcard is ready.' : '');
    }
    $('#gallery-sounds').replaceChildren(...selected.map(sound => element('span', 'sound-chip', sound.name)));
    if (!selected.length) $('#gallery-sounds').append(element('span', 'muted', 'Create a postcard to listen as you explore.'));
    refreshPlayback();
  }

  async function createMix(nextStyle = styleId, remix = false) {
    if (selected.length !== 3 || rendering) return;
    const origin = document.activeElement;
    styleId = nextStyle;
    if (remix) takes.set(styleId, (takes.get(styleId) || 0) + 1);
    candidate = null;
    stopPreview();
    resumeAfterPreview = false;
    rendering = true;
    arrangement = [];
    renderSelection();
    $('#mix-status').textContent = 'Arranging your sounds…';
    try {
      arrangement = await mixer.create([...selected], styleId, takes.get(styleId) || 0);
      showArrangement();
      await mixer.play();
    } catch (error) {
      console.warn(error);
      arrangement = [];
      mixer.stop();
    } finally {
      rendering = false;
      renderSelection();
      if (!arrangement.length) $('#mix-status').textContent = 'Audio unavailable. Rearrange to retry or continue with a silent tour.';
      if ($('#mix-dialog').open && origin.classList.contains('variant-button')) {
        $('#mix-variants [aria-pressed=true]')?.focus();
      } else if (document.activeElement === document.body || document.activeElement === origin) {
        (remix || !arrangement.length ? $('#rearrange') : $('#continue-city')).focus();
      }
    }
  }

  function showArrangement(){
    $('#mix-result').hidden=false;
    $('#mix-mode').textContent=`${catalog.audioModel} analysis · adaptive arrangement`;
    const variants=$('#mix-variants');variants.replaceChildren();
    for(const style of styles){
      const control=button('variant-button',style.name,()=>{if(styleId!==style.id)createMix(style.id);});
      control.setAttribute('aria-pressed',String(style.id===styleId));control.title=style.description;variants.append(control);
    }
    $('#variant-description').textContent=styles.find(style=>style.id===styleId).description;
    const timeline=$('#timeline');timeline.replaceChildren();
    for(const track of arrangement){
      const row=element('div','timeline-row');row.append(element('span','',track.sound.name));
      const strip=element('div','track');
      strip.setAttribute('role','img');strip.setAttribute('aria-label',`${track.sound.name}, ${track.segments.length} fading passages beginning at ${track.segments.map(segment=>segment.start).sort((a,b)=>a-b).map(start=>`${Math.round(start)} seconds`).join(', ')}`);
      strip.title=track.sound.labels.slice(0,2).map(label=>`${label.label} (${Math.round(label.score*100)}%)`).join(' · ');
      for(const segment of track.segments){
        const pieces=[{start:segment.start,length:Math.min(segment.length,30-segment.start)}];
        if(segment.start+segment.length>30)pieces.push({start:0,length:segment.start+segment.length-30});
        for(const piece of pieces){const block=element('span','track-block');block.style.left=`${100*piece.start/30}%`;block.style.width=`${100*piece.length/30}%`;strip.append(block);}
      }
      row.append(strip);timeline.append(row);
    }
  }

  async function togglePlayback(){
    if(!arrangement.length)return;
    stopPreview();
    resumeAfterPreview = false;
    try {
      if (mixer.isPlaying()) {
        pendingDescription = narrator.speaking();
        narrator.stop();
        mixer.pause();
      } else {
        await mixer.play();
        if (pendingDescription) describeScene();
      }
    } catch(error) { console.warn(error); }
    refreshPlayback();
  }

  const headings = {home: '#home-title', sounds: '#sounds-title', places: '#places-title', gallery: '#viewer', 'reflection-page': '#reflection-title'};

  function showPage(value) {
    if (rendering) return;
    stopPreview();
    candidate = null;
    if (page === 'gallery' && value !== 'gallery') {
      narrator.stop();
      pendingDescription = false;
      voiceStatus.textContent = '';
      gallery.leave();
    }
    page = value;
    for (const screen of Object.keys(headings)) $(`#${screen}`).hidden = screen !== value;
    if (value === 'home') {
      mixer.pause();
      resumeAfterPreview = false;
    } else if (value === 'places' && resumeAfterPreview && arrangement.length) {
      resumeAfterPreview = false;
      mixer.play().then(refreshPlayback).catch(console.warn);
    }
    if (value === 'places') renderPlace();
    if (value === 'home') {
      comparisons.clear();
      compareOnReturn = false;
    }
    renderSelection();
    window.scrollTo(0, 0);
    $(`#${value}`).scrollTop = 0;
    if (value !== 'gallery') $(headings[value]).focus({preventScroll: true});
  }

  // Some browsers release focus as fullscreen closes, after exitFullscreen resolves.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && page !== 'gallery' && document.activeElement === document.body) {
      $(headings[page]).focus({preventScroll: true});
    }
  });

  function renderPlace() {
    const name = cities[cityIndex];
    $('#chosen-city').textContent = name;
    $('#chosen-city').classList.toggle('compact', name.length > 9);
    $('#chosen-era').textContent = eras()[eraIndex];
    $('#chosen-era').classList.toggle('all-eras', eraIndex === 0);
    const photos = selectedTour();
    matches = window.matchScenes(photos, selected);
    const count = photos.length + (photos.length === 1 ? ' scene' : ' scenes');
    $('#era-availability').textContent = matches.length
      ? matches.length + ' of ' + count + ' selected'
      : 'No close match · Showing ' + count;
  }

  function rememberPicks() {
    // Each city and era has a stable array in the library. Keep comparisons local to this visit.
    const photos = selectedTour();
    const key = selected.map(sound => sound.id).sort().join('|');
    const last = comparisons.get(photos);
    if (last?.current.key === key) return last;
    const current = {key, sounds: selected.map(sound => sound.name), matches};
    const comparison = {current, previous: last?.current};
    comparisons.set(photos, comparison);
    return comparison;
  }

  function matchLabel(entry) {
    return entry.reasons.map(id => soundNames.get(id)).join(' · ');
  }

  function previewColumn(title, picks) {
    const column = element('section', 'preview-column');
    column.append(element('h3', '', title), element('p', '', picks.sounds.join(' · ')));
    if (!picks.matches.length) {
      column.append(element('p', '', 'No close match. The full tour is available for this period.'));
    }
    const list = element('ol', 'preview-list');
    for (const entry of picks.matches) {
      const row = element('li');
      const img = element('img');
      img.alt = '';
      img.src = entry.photo.reconstruction?.image || entry.photo.image;
      const label = element('div');
      const date = entry.photo.date + (entry.photo.motion ? ' · Motion' : '');
      label.append(element('strong', '', entry.photo.title), element('small', '', date),
        element('span', '', matchLabel(entry)));
      row.append(img, label);
      list.append(row);
    }
    column.append(list);
    return column;
  }

  function previewTour() {
    const {current, previous} = rememberPicks();
    $('#preview-title').textContent = cities[cityIndex] + ' · ' + eras()[eraIndex];
    const columns = $('#preview-columns');
    columns.replaceChildren(previewColumn('Your postcard', current));
    if (previous) columns.append(previewColumn('Previous postcard', previous));
    $('#preview-all').hidden = !matches.length;
    $('#preview-start').textContent = matches.length ? 'Start tour' : 'See all scenes';
    $('#tour-preview').showModal();
    $('#tour-preview').scrollTop = 0;
  }

  function changeCity(step) {
    const era = eras()[eraIndex];
    cityIndex = (cityIndex + step + cities.length) % cities.length;
    eraIndex = Math.max(0, eras().indexOf(era));
    renderPlace();
  }

  function browseCampusCities() {
    const dialog = $('#campus-cities-dialog');
    const grid = $('#campus-cities');
    grid.replaceChildren();
    for (const [name, region, coverId] of campusCities) {
      const index = cities.indexOf(name);
      if (index < 0) continue;
      const photos = library.get(name).get('All eras');
      const cover = photos.find(photo => photo.id === coverId) || photos[0];
      const card = button('campus-card', undefined, () => {
        cityIndex = index;
        eraIndex = 0;
        renderPlace();
        dialog.close();
      });
      if (index === cityIndex) card.setAttribute('aria-current', 'true');
      const image = element('img', 'campus-cover');
      image.alt = '';
      image.decoding = 'async';
      image.src = cover.reconstruction?.image || cover.image;
      const label = element('span', 'campus-label');
      label.append(element('strong', '', name), ' ', element('span', 'campus-region', region));
      card.append(image, label);
      const item = element('li');
      item.append(card);
      grid.append(item);
    }
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function changeEra(step) {
    const count = eras().length;
    eraIndex = (eraIndex + step + count) % count;
    renderPlace();
  }

  function setTour(showAll) {
    fullTour = showAll || !matches.length;
    tour = fullTour ? selectedTour() : matches.map(entry => entry.photo);
    $('#toggle-tour').hidden = !matches.length;
    $('#toggle-tour').textContent = fullTour ? 'Postcard picks' : 'All scenes in this era';
  }

  function continueGallery(showAll = false) {
    rememberPicks();
    setTour(showAll);
    showPage('gallery');
    selectScene(0);
    gallery.enter();
  }

  function browseCity(name) {
    if (name === cities[cityIndex]) return;
    cityIndex = cities.indexOf(name);
    eraIndex = 0;
    renderPlace();
    rememberPicks();
    setTour(false);
    selectScene(0);
  }

  function selectScene(index) {
    if (!tour[index]) return;
    tourIndex = index;
    scene = tour[index];
    city = scene.city;
    $('#scene-city').textContent = city;
    $('#scene-title').textContent = scene.title;
    $('#scene-date').textContent = scene.date;
    if ($('#scene-info').open) $('#scene-info').close();
    $('#scene-description').textContent = scene.description + (scene.motion ? ' In the motion version, ' + scene.motion.description[0].toLowerCase() + scene.motion.description.slice(1) : '');
    const pick = matches.find(entry => entry.photo === scene);
    $('#scene-match').textContent = pick
      ? 'Pairs with ' + matchLabel(pick)
      : matches.length ? 'Full tour' : 'No close sound match. Showing the full tour.';
    $('#tour-progress').textContent = (index + 1) + ' / ' + tour.length;
    $('#previous-scene').disabled = index === 0;
    $('#next-scene').textContent = index === tour.length - 1 ? 'Finish' : 'Next';
    const source = element('a', '', scene.credit);
    source.href = scene.source;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    const note = scene.reconstruction ? ' Interpretive colors.' : ' Original tones.';
    $('#scene-credit').replaceChildren(source, document.createTextNode(' · Resized for display. Depth estimated with ' + catalog.depthModel + '.' + note));
    if (scene.motion) $('#scene-credit').append(' Animated with Vidu Q4 Preview.' + (scene.licenseUrl ? ' Adaptation under CC BY-SA 4.0.' : ''));
    if (scene.licenseUrl) {
      const license = element('a', '', 'License');
      license.href = scene.licenseUrl;
      license.target = '_blank';
      license.rel = 'noopener noreferrer';
      $('#scene-credit').append(' ', license);
    }
    gallery.select(scene);
    gallery.focus();
    renderCities();
    describeScene();
  }

  function renderCities() {
    const cityList = $('#city-list');
    const sceneList = $('#scene-list');
    cityList.replaceChildren();
    sceneList.replaceChildren();
    for (const name of cities) {
      const control = button('city-button', name, () => browseCity(name));
      control.setAttribute('aria-pressed', String(name === city));
      cityList.append(control);
    }
    for (const [index, item] of tour.entries()) {
      const control = button('scene-button', '', () => selectScene(index));
      const img = element('img');
      img.loading = 'lazy';
      img.src = item.reconstruction?.image || item.image;
      img.alt = '';
      const label = element('div');
      label.append(element('span', '', item.title), element('small', '', item.date));
      control.append(img, label);
      control.setAttribute('aria-pressed', String(item === scene));
      sceneList.append(control);
    }
  }

  let resumeOnReturn = false;

  function nextScene() {
    if (tourIndex + 1 < tour.length) {
      selectScene(tourIndex + 1);
      return;
    }
    resumeOnReturn = mixer.isPlaying();
    mixer.pause();
    showPage('reflection-page');
  }

  function returnToGallery() {
    showPage('gallery');
    gallery.enter();
    if (resumeOnReturn) togglePlayback();
    describeScene();
  }

  function finishVisit(sent) {
    window.HomeReflections.reset();
    setVoice(false);
    mixer.stop();
    arrangement = [];
    selected.length = 0;
    cityIndex = eraIndex = 0;
    renderPlace();
    $('#reflection-form').reset();
    $('#reflection-status').textContent = '';
    $('#save-reflection').disabled = true;
    $('#home-status').textContent = sent ? 'Thank you. Your reflection was sent.' : '';
    showPage('home');
  }

  let saving = false;
  const consent = $('#reflection-consent');
  if (!window.HomeReflections.available) {
    $('#reflection-privacy').textContent = 'Sharing is available only on the live demo. Skip to finish without saving.';
    $('#consent-label').hidden = $('#save-reflection').hidden = true;
  }
  function updateReflection() {
    $('#save-reflection').disabled = saving || !consent.checked || !$('#reflection').value.trim();
    $('#reflection-status').textContent = '';
  }
  async function saveReflection(event) {
    event.preventDefault();
    const value = $('#reflection').value.trim();
    if (!window.HomeReflections.available || !value || !consent.checked || saving) return;
    saving = true;
    $('#reflection').readOnly = true;
    $('#reflection-status').textContent = 'Sending…';
    const actions = [$('#return-gallery'), $('#save-reflection'), $('#skip-reflection'), consent];
    for (const action of actions) action.disabled = true;
    try {
      await window.HomeReflections.save(value, consent.checked);
    } catch {
      $('#reflection-status').textContent = 'We couldn’t confirm delivery. Try again or skip.';
      $('#reflection').focus();
      return;
    } finally {
      saving = false;
      $('#reflection').readOnly = false;
      for (const action of actions) action.disabled = false;
    }
    finishVisit(true);
  }

  function creditItem(label, url){const item=element('li'),link=element('a','',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);return item;}
  function fillCredits(){
    const content=$('#credits-content');
    content.append(element('p','','The gallery uses archive photographs with model-estimated relative depth. Photographs are resized for display. Four scenes also have interpretive color studies. Adaptations retain the license shown on each source. Looking around reveals areas of the same photograph, not newly generated scenery. Motion scenes use Vidu-generated video. Your sound postcard follows you as you move between scenes. Optional voiceover uses your browser’s speech service for public scene descriptions. Sharing a reflection sends only the note, a random submission code, and consent information to the project database.'));
    const models=element('ul');models.append(creditItem('YAMNet — audio event classification','https://www.tensorflow.org/hub/tutorials/yamnet'),creditItem('Depth Anything V2 Small — monocular depth','https://github.com/DepthAnything/Depth-Anything-V2'));
    content.append(element('h3','','Models'),models,element('h3','','Field recordings'));
    content.append(element('p','','Clips are excerpted and level adjusted. Soft birdsong also has a gentle treble reduction.'));
    const clips=element('ul');for(const sound of catalog.sounds)clips.append(creditItem(`${sound.name} — ${sound.credit} (trimmed and normalized)`,sound.source));
    clips.append(creditItem('ESC-50 — Karol J. Piczak, 2015. Dataset attribution and individual clip licenses.','https://github.com/karolpiczak/ESC-50/blob/master/LICENSE'));
    content.append(clips,element('p','','ESC-50 is used here for a noncommercial educational prototype. CC BY-NC material should be replaced or cleared if the exhibit will be used commercially.'));
    const images=element('ul');for(const item of catalog.scenes)images.append(creditItem(`${item.city} · ${item.title} — ${item.credit}`,item.source));content.append(element('h3','','Archive photographs'),images);
  }

  $('#begin').addEventListener('click', () => {
    $('#home-status').textContent = '';
    showPage('sounds');
  });
  $('#sounds-back').addEventListener('click', () => showPage('home'));
  $('#select-sound').addEventListener('click', toggleSound);
  $('#extra-select').addEventListener('click', toggleSound);
  $('#rearrange').addEventListener('click', () => createMix(styleId, true));
  for (const selector of playbackControls) $(selector).addEventListener('click', togglePlayback);
  $('#continue-city').addEventListener('click', () => {
    showPage('places');
    if (compareOnReturn) previewTour();
    compareOnReturn = false;
  });
  $('#places-back').addEventListener('click', () => showPage('sounds'));
  $('#browse-campus-cities').addEventListener('click', browseCampusCities);
  $('#close-campus-cities').addEventListener('click', () => $('#campus-cities-dialog').close());
  $('#previous-city').addEventListener('click', () => changeCity(-1));
  $('#next-city').addEventListener('click', () => changeCity(1));
  $('#previous-era').addEventListener('click', () => changeEra(-1));
  $('#next-era').addEventListener('click', () => changeEra(1));
  $('#continue-gallery').addEventListener('click', () => continueGallery());
  $('#preview-tour').addEventListener('click', previewTour);
  $('#close-preview').addEventListener('click', () => $('#tour-preview').close());
  $('#compare-sounds').addEventListener('click', () => {
    $('#tour-preview').close();
    compareOnReturn = true;
    showPage('sounds');
  });
  for (const id of ['#preview-all', '#preview-start']) {
    $(id).addEventListener('click', () => {
      $('#tour-preview').close();
      continueGallery(id === '#preview-all');
    });
  }
  $('#toggle-tour').addEventListener('click', () => {
    setTour(!fullTour);
    selectScene(0);
  });
  $('#next-scene').addEventListener('click', nextScene);
  $('#previous-scene').addEventListener('click', () => selectScene(tourIndex - 1));
  $('#back-places').addEventListener('click', () => showPage('places'));
  $('#back-sounds').addEventListener('click', () => {
    compareOnReturn = true;
    showPage('sounds');
  });
  $('#return-gallery').addEventListener('click', returnToGallery);
  $('#reflection').addEventListener('input', updateReflection);
  consent.addEventListener('change', updateReflection);
  $('#reflection-form').addEventListener('submit', saveReflection);
  $('#skip-reflection').addEventListener('click', () => finishVisit(false));
  for (const [selector, dialog] of [['#mix-details', '#mix-dialog'], ['#audio-settings', '#audio-dialog'], ['#gallery-audio-settings', '#audio-dialog'], ['#credits-button', '#credits-dialog']]) {
    $(selector).addEventListener('click', () => $(dialog).showModal());
  }
  $('#more-sounds').addEventListener('click', () => {
    stopPreview();
    candidate = null;
    renderSelection();
    $('#extra-sounds-dialog').showModal();
  });
  for (const [selector, dialog] of [['#close-mix', '#mix-dialog'], ['#close-audio', '#audio-dialog'], ['#close-extra-sounds', '#extra-sounds-dialog'], ['#close-credits', '#credits-dialog']]) {
    $(selector).addEventListener('click', () => $(dialog).close());
  }
  $('#extra-sounds-dialog').addEventListener('close', () => { stopPreview(); candidate = null; renderSelection(); });
  $('#sound-credits').addEventListener('click', () => $('#credits-dialog').showModal());
  // Directional navigation for remotes and keyboards. Use actual geometry so
  // the same keys work when a row wraps or the number of columns changes.
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const direction = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-1, ArrowDown:1}[event.key];
    if (!direction || event.target.matches('textarea, input[type=range], #viewer')) return;
    const root = event.target.closest('dialog[open]') || $(`#${page}`);
    const controls = [...root.querySelectorAll('button:enabled, a[href], textarea, input:enabled')]
      .filter(node => node.getClientRects().length);
    if (!controls.includes(event.target)) {
      if (controls.length) { event.preventDefault(); controls[0].focus(); }
      return;
    }
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    const rect = event.target.getBoundingClientRect();
    let closest, best = Infinity;
    for (const control of controls) {
      const other = control.getBoundingClientRect();
      const dx = (other.left + other.right - rect.left - rect.right) / 2;
      const dy = (other.top + other.bottom - rect.top - rect.bottom) / 2;
      const distance = direction * (vertical ? dy : dx);
      if (distance <= 1) continue;
      const score = distance + 3 * Math.abs(vertical ? dx : dy);
      if (score < best) { closest = control; best = score; }
    }
    if (closest) {
      event.preventDefault();
      closest.focus();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || gallery.isFullscreen() || document.querySelector('dialog[open]')) return;
    if (page === 'reflection-page' && !saving) returnToGallery();
    else if (page === 'sounds') showPage('home');
    else if (page === 'places') showPage('sounds');
    else if (page === 'gallery') showPage('places');
  });
  $('#volume').addEventListener('input',event=>mixer.changeVolume(Number(event.target.value)/100,mute));
  $('#mute').addEventListener('click',()=>{mute=!mute;$('#mute').setAttribute('aria-pressed',String(mute));mixer.changeVolume(Number($('#volume').value)/100,mute);});
  $('#download-mix').addEventListener('click',()=>{const blob=mixer.wav();if(blob){const url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='my-sound-postcard.wav';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}});
  makeCards();
  // Descriptions can change the height available to the scrollable library.
  const grid = $('#sound-grid');
  new ResizeObserver(() => {
    if (grid.contains(document.activeElement) && document.activeElement.matches(':focus-visible')) {
      document.activeElement.scrollIntoView({block:'nearest'});
    }
  }).observe(grid);
  renderSelection();
  renderPlace();
  fillCredits();
})();
