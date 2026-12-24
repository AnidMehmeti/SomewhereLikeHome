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
  const eras = () => [...library.get(cities[cityIndex]).keys()];
  const selectedTour = () => library.get(cities[cityIndex]).get(eras()[eraIndex]);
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

  function refreshPlayback() {
    const playing = mixer.isPlaying();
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
    candidate = sound;
    const previous = activePreview;
    stopPreview();
    if (previous === sound.id) return;
    if (mixer.isPlaying()) {
      resumeAfterPreview = true;
      mixer.pause();
    }
    const token = ++previewToken;
    activePreview = sound.id;
    updateCards();
    refreshPlayback();
    $('#mix-status').textContent = sound.description;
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
    if (selected.length === 3) {
      if ($('#extra-sounds-dialog').open) $('#extra-sounds-dialog').close();
      createMix();
    }
  }

  function makeCard(sound, label, parent) {
    const control = button('sound-tile', label, () => previewSound(sound));
    if (sound) {
      control.title = `${sound.description}. Click to preview.`;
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
      control.disabled = rendering;
    }
    const chosen = selected.some(sound => sound.id === candidate?.id);
    for (const selector of ['#select-sound', '#extra-select']) {
      const control = $(selector);
      control.textContent = chosen ? 'Remove' : 'Select';
      control.disabled = rendering || !candidate || (!chosen && selected.length === 3);
    }
  }

  function renderSelection() {
    updateCards();
    $('#selection-count').textContent = `${selected.length} of 3`;
    $('#rearrange').disabled = selected.length !== 3 || rendering;
    $('#continue-city').disabled = !arrangement.length || rendering;
    $('#sound-play').hidden = !arrangement.length;
    $('#mix-details').hidden = !arrangement.length;
    if (!rendering) {
      $('#sound-instructions').textContent = selected.length === 3 ? 'Rearrange or select a sound to remove it.' : 'Listen to a sound, then select it.';
      $('#mix-status').textContent = candidate?.description || (arrangement.length ? 'Your sound postcard is ready.' : '');
    }
    $('#gallery-sounds').replaceChildren(...selected.map(sound => element('span', 'sound-chip', sound.name)));
    if (!selected.length) $('#gallery-sounds').append(element('span', 'muted', 'Create a postcard to listen as you explore.'));
    refreshPlayback();
  }

  async function createMix(nextStyle = styleId, remix = false) {
    if (selected.length !== 3 || rendering) return;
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
      if (!arrangement.length) $('#mix-status').textContent = 'The mix could not be created. Please rearrange to retry.';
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
    try{if(mixer.isPlaying())mixer.pause();else await mixer.play();}catch(error){console.warn(error);}
    refreshPlayback();
  }

  const headings = {home: '#home-title', sounds: '#sounds-title', places: '#places-title', gallery: '#viewer', 'reflection-page': '#reflection-title'};

  function showPage(value) {
    if (rendering) return;
    stopPreview();
    candidate = null;
    if (page === 'gallery' && value !== 'gallery') gallery.leave();
    page = value;
    for (const screen of Object.keys(headings)) $(`#${screen}`).hidden = screen !== value;
    if (value === 'home') {
      mixer.pause();
      resumeAfterPreview = false;
    } else if (value === 'places' && resumeAfterPreview && arrangement.length) {
      resumeAfterPreview = false;
      mixer.play().then(refreshPlayback).catch(console.warn);
    }
    if (value === 'gallery') gallery.enter();
    renderSelection();
    window.scrollTo(0, 0);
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
    const photos = selectedTour();
    const count = photos.length;
    const label = count === 1 ? photos[0].title : count + ' scenes';
    const range = eraIndex === 0 ? ' · ' + (eras().length - 1) + ' decades' : '';
    $('#era-availability').textContent = label + range;
  }

  function changeCity(step) {
    const era = eras()[eraIndex];
    cityIndex = (cityIndex + step + cities.length) % cities.length;
    eraIndex = Math.max(0, eras().indexOf(era));
    renderPlace();
  }

  function changeEra(step) {
    const count = eras().length;
    eraIndex = (eraIndex + step + count) % count;
    renderPlace();
  }

  function continueGallery() {
    tour = selectedTour();
    showPage('gallery');
    selectScene(0);
  }

  function browseCity(name, photo) {
    cityIndex = cities.indexOf(name);
    eraIndex = 0;
    tour = selectedTour();
    renderPlace();
    selectScene(photo ? tour.indexOf(photo) : 0);
  }

  function selectScene(index) {
    if (!tour[index]) return;
    tourIndex = index;
    scene = tour[index];
    city = scene.city;
    $('#scene-city').textContent = city;
    $('#scene-title').textContent = scene.title;
    $('#scene-date').textContent = scene.date;
    $('#scene-description').textContent = scene.description;
    $('#tour-progress').textContent = (index + 1) + ' / ' + tour.length;
    $('#previous-scene').disabled = index === 0;
    $('#next-scene').textContent = index === tour.length - 1 ? 'Finish' : 'Next';
    const source = element('a', '', scene.credit);
    source.href = scene.source;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    const note = scene.reconstruction ? ' Interpretive colors.' : ' Original tones.';
    $('#scene-credit').replaceChildren(source, document.createTextNode(' · Resized for display. Depth estimated with ' + catalog.depthModel + '.' + note));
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
    for (const item of library.get(city).get('All eras')) {
      const control = button('scene-button', '', () => tour.includes(item) ? selectScene(tour.indexOf(item)) : browseCity(city, item));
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
    if (resumeOnReturn) togglePlayback();
  }

  function finishVisit(saved) {
    mixer.stop();
    arrangement = [];
    selected.length = 0;
    cityIndex = eraIndex = 0;
    renderPlace();
    $('#reflection-form').reset();
    $('#reflection-status').textContent = '';
    $('#save-reflection').disabled = true;
    $('#home-status').textContent = saved ? 'Reflection saved on this device.' : '';
    showPage('home');
  }

  function saveReflection(event) {
    event.preventDefault();
    const value = $('#reflection').value.trim();
    if (!value) return;
    try {
      localStorage.setItem('home-reflection-' + Date.now(), value);
    } catch {
      $('#reflection-status').textContent = 'Unable to save on this device. Try again or skip.';
      return;
    }
    finishVisit(true);
  }

  function creditItem(label, url){const item=element('li'),link=element('a','',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);return item;}
  function fillCredits(){
    const content=$('#credits-content');
    content.append(element('p','','The gallery uses archive photographs with model-estimated relative depth. Photographs are resized for display. Four scenes also have interpretive color studies. Adaptations retain the license shown on each source. Looking around reveals areas of the same photograph, not newly generated scenery. Each original is available in the viewer. Your sound postcard follows you as you move between scenes. No personal information or recordings are sent to a service.'));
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
  $('#continue-city').addEventListener('click', () => showPage('places'));
  $('#places-back').addEventListener('click', () => showPage('sounds'));
  $('#previous-city').addEventListener('click', () => changeCity(-1));
  $('#next-city').addEventListener('click', () => changeCity(1));
  $('#previous-era').addEventListener('click', () => changeEra(-1));
  $('#next-era').addEventListener('click', () => changeEra(1));
  $('#continue-gallery').addEventListener('click', continueGallery);
  $('#next-scene').addEventListener('click', nextScene);
  $('#previous-scene').addEventListener('click', () => selectScene(tourIndex - 1));
  $('#back-places').addEventListener('click', () => showPage('places'));
  $('#back-sounds').addEventListener('click', () => showPage('sounds'));
  $('#return-gallery').addEventListener('click', returnToGallery);
  $('#reflection').addEventListener('input', event => {
    $('#save-reflection').disabled = !event.target.value.trim();
    $('#reflection-status').textContent = '';
  });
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
  $('#sound-credits').addEventListener('click', () => { $('#audio-dialog').close(); $('#credits-dialog').showModal(); });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || gallery.isFullscreen() || document.querySelector('dialog[open]')) return;
    if (page === 'reflection-page') returnToGallery();
    else if (page === 'sounds') showPage('home');
    else if (page === 'places') showPage('sounds');
    else if (page === 'gallery') showPage('places');
  });
  $('#volume').addEventListener('input',event=>mixer.changeVolume(Number(event.target.value)/100,mute));
  $('#mute').addEventListener('click',()=>{mute=!mute;$('#mute').textContent=mute?'Unmute':'Mute';$('#mute').setAttribute('aria-pressed',String(mute));mixer.changeVolume(Number($('#volume').value)/100,mute);});
  $('#download-mix').addEventListener('click',()=>{const blob=mixer.wav();if(blob){const url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='my-sound-postcard.wav';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}});
  makeCards();
  renderSelection();
  renderPlace();
  fillCredits();
})();
