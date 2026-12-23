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
  const soundSlots = [
    ['rain', 'Rain on the roof'], ['kettle', 'Kettle boiling'], ['bells', 'Church bells'], ['rooster', 'Rooster at dawn'],
    ['steps', 'Footsteps on gravel'], ['tram', 'Tram passing'], ['door', 'Door creaking'], ['radio', 'Old radio'],
    ['kids', 'Kids playing'], ['wind', 'Wind in trees'], ['frying', 'Frying pan'], ['birds', 'Birdsong'],
    ['dog', 'Dog barking'], ['thunder', 'Distant thunder'], ['clock', 'Clock ticking'], ['market', 'Market voices'],
    ['train', 'Train far away'], ['cicadas', 'Cicadas'], ['mower', 'Lawn mower'], ['washing', 'Washing machine']
  ];
  const cities = [...new Set(['Rochester', 'Prishtina', 'New York', 'Chicago', 'Gjakova', 'Mitrovica', ...catalog.scenes.map(item => item.city)])];
  const eras = Array.from({length: 13}, (_, index) => `${1900 + index * 10}s`);
  const tour = [...catalog.scenes].sort((a,b) => Number(Boolean(b.reconstruction?.featured)) - Number(Boolean(a.reconstruction?.featured)));
  const playbackControls = ['#play-mix', '#gallery-play', '#gallery-stage-play', '#sound-play', '#places-play', '#pending-play'];
  const yearsIn = item => (item.date.match(/\d{4}/g) || []).map(Number);
  const inDecade = (item, decade) => {
    const years = yearsIn(item);
    return years.length > 0 && Math.min(...years) < decade + 10 && Math.max(...years) >= decade;
  };
  const availableEras = name => eras.filter(era =>
    tour.some(item => item.city === name && inDecade(item,parseInt(era,10))));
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
      control.textContent = playing ? (selector === '#sound-play' ? 'Pause' : 'Pause postcard') : 'Play postcard';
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
    for (const [id, label] of soundSlots) {
      const recording = catalog.sounds.find(item => item.id === id);
      makeCard(recording && {...recording, name: label}, label, $('#sound-grid'));
    }
    const extras = catalog.sounds.filter(sound => !soundSlots.some(([id]) => id === sound.id));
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

  const headings = {home: '#home-title', sounds: '#sounds-title', places: '#places-title', pending: '#pending-title', gallery: '#gallery-heading'};

  function showPage(value) {
    if (rendering) return;
    stopPreview();
    candidate = null;
    page = value;
    for (const screen of Object.keys(headings)) $(`#${screen}`).hidden = screen !== value;
    $('#gallery-footer').hidden = value !== 'gallery';
    if (value === 'home') {
      mixer.pause();
      resumeAfterPreview = false;
    } else if (value === 'places' && resumeAfterPreview && arrangement.length) {
      resumeAfterPreview = false;
      mixer.play().then(refreshPlayback).catch(console.warn);
    }
    if (value === 'gallery') gallery.draw();
    renderSelection();
    window.scrollTo(0, 0);
    $(headings[value]).focus({preventScroll: true});
  }

  function renderPlace() {
    const name = cities[cityIndex];
    $('#chosen-city').textContent = name;
    $('#chosen-city').classList.toggle('compact', name.length > 9);
    $('#chosen-era').textContent = eras[eraIndex];
    const available = availableEras(name);
    $('#era-availability').textContent = available.length ? `Archive scenes: ${available.join(', ')}` : 'No archive scenes here yet';
  }

  function changeCity(step) {
    cityIndex = (cityIndex + step + cities.length) % cities.length;
    const available = availableEras(cities[cityIndex]);
    if (available.length && !available.includes(eras[eraIndex])) eraIndex = eras.indexOf(available[0]);
    renderPlace();
  }

  function changeEra(step) {
    eraIndex = (eraIndex + step + eras.length) % eras.length;
    renderPlace();
  }

  function continueGallery() {
    const name = cities[cityIndex];
    const decade = parseInt(eras[eraIndex], 10);
    const match = tour.find(item => item.city === name && inDecade(item,decade));
    if (match) {
      showPage('gallery');
      selectScene(match);
      gallery.focus();
    } else {
      $('#pending-title').textContent = name;
      $('#pending-era').textContent = eras[eraIndex];
      $('#sample-gallery').hidden = !tour.length;
      showPage('pending');
    }
  }

  function chooseCity(value){
    selectScene(tour.find(item => item.city === value) || tour[0], true);
    gallery.focus();
  }

  function adjacentScene(step){
    if (!scene || tour.length < 2) return;
    const index = tour.findIndex(item => item.id === scene.id);
    return tour[(index + step + tour.length) % tour.length];
  }

  function moveTour(step){
    selectScene(adjacentScene(step), true);
    gallery.focus();
  }

  function selectScene(value, syncPlace = false){
    if(!value)return;
    scene=value;city=scene.city;
    if (syncPlace) {
      cityIndex = cities.indexOf(city);
      if (!inDecade(scene,parseInt(eras[eraIndex],10))) {
        eraIndex = Math.max(0,eras.findIndex(era => inDecade(scene,parseInt(era,10))));
      }
      renderPlace();
    }
    $('#scene-city').textContent=scene.city;$('#scene-title').textContent=scene.title;$('#scene-date').textContent=scene.date;
    $('#scene-description').textContent=scene.description;
    $('#tour-progress').textContent = `Scene ${tour.findIndex(item => item.id === scene.id) + 1} of ${tour.length}`;
    const source=element('a','',scene.credit);source.href=scene.source;source.target='_blank';source.rel='noopener noreferrer';
    const colors = scene.reconstruction ? ' Interactive colors are estimates, not historical records.' : '';
    $('#scene-credit').replaceChildren(source,document.createTextNode(' · Depth estimated with '+catalog.depthModel+'.'+colors));
    for (const [step,label] of [[-1,'Previous'],[1,'Next']]) {
      const control = $(`#${label.toLowerCase()}-scene`);
      const neighbor = adjacentScene(step);
      control.disabled = !neighbor;
      control.textContent = neighbor && neighbor.city !== city ? `${label}: ${neighbor.city}` : `${label} scene`;
      control.title = neighbor?.title ?? '';
    }
    gallery.select(scene);
    renderCities();
  }

  function renderCities(){
    const cityList=$('#city-list'),sceneList=$('#scene-list');cityList.replaceChildren();sceneList.replaceChildren();
    for(const name of new Set(catalog.scenes.map(x=>x.city))){const control=button(`city-button${name===city?' selected':''}`,name,()=>chooseCity(name));control.setAttribute('aria-pressed',String(name===city));cityList.append(control);}
    for(const item of tour.filter(x=>x.city===city)){
      const control=button(`scene-button${item.id===scene?.id?' selected':''}`,'',()=>{selectScene(item,true);gallery.focus();});
      const img=element('img');img.src=item.reconstruction?.image || item.image;img.alt=''; const label=element('div');label.append(element('span','',item.title),element('small','',item.date));control.append(img,label);control.setAttribute('aria-pressed',String(item.id===scene?.id));sceneList.append(control);
    }
  }

  function creditItem(label, url){const item=element('li'),link=element('a','',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);return item;}
  function fillCredits(){
    const content=$('#credits-content');
    content.append(element('p','','The gallery uses archive photographs with model-estimated relative depth. The palette is hand-guided; the colors are not historical records. Looking around reveals areas of the same photograph, not newly generated scenery. Each original is available in the viewer. Your sound postcard follows you as you move between scenes. No personal information or recordings are sent to a service.'));
    const models=element('ul');models.append(creditItem('YAMNet — audio event classification','https://www.tensorflow.org/hub/tutorials/yamnet'),creditItem('Depth Anything V2 Small — monocular depth','https://github.com/DepthAnything/Depth-Anything-V2'));
    content.append(element('h3','','Models'),models,element('h3','','Field recordings'));
    const clips=element('ul');for(const sound of catalog.sounds)clips.append(creditItem(`${sound.name} — ${sound.credit} (trimmed and normalized)`,sound.source));
    clips.append(creditItem('ESC-50 — Karol J. Piczak, 2015. Dataset attribution and individual clip licenses.','https://github.com/karolpiczak/ESC-50/blob/master/LICENSE'));
    content.append(clips,element('p','','ESC-50 is used here for a noncommercial educational prototype. CC BY-NC material should be replaced or cleared if the exhibit will be used commercially.'));
    const images=element('ul');for(const item of catalog.scenes)images.append(creditItem(`${item.title} — ${item.credit}`,item.source));content.append(element('h3','','Archive photographs'),images);
  }

  $('#begin').addEventListener('click', () => showPage('sounds'));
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
  $('#pending-back').addEventListener('click', () => showPage('places'));
  $('#sample-gallery').addEventListener('click', () => { showPage('gallery'); chooseCity(cities[cityIndex]); });
  $('#next-scene').addEventListener('click', () => moveTour(1));
  $('#previous-scene').addEventListener('click', () => moveTour(-1));
  $('#gallery-reflect').addEventListener('click', async () => {
    await gallery.leaveFullscreen();
    $('#reflection').focus();
  });
  $('#back-places').addEventListener('click', () => showPage('places'));
  for (const selector of ['#back-sounds', '#gallery-edit']) $(selector).addEventListener('click', () => showPage('sounds'));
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
    if (page === 'sounds') showPage('home');
    else if (page === 'places') showPage('sounds');
    else if (page === 'pending' || page === 'gallery') showPage('places');
  });
  $('#volume').addEventListener('input',event=>mixer.changeVolume(Number(event.target.value)/100,mute));
  $('#mute').addEventListener('click',()=>{mute=!mute;$('#mute').textContent=mute?'Unmute':'Mute';$('#mute').setAttribute('aria-pressed',String(mute));mixer.changeVolume(Number($('#volume').value)/100,mute);});
  $('#download-mix').addEventListener('click',()=>{const blob=mixer.wav();if(blob){const url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='my-sound-postcard.wav';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}});
  $('#save-reflection').addEventListener('click',()=>{const value=$('#reflection').value.trim();if(!value){$('#reflection-status').textContent='Write a reflection if you wish.';return;}try{localStorage.setItem('home-reflection',value);$('#reflection-status').textContent='Saved on this device.';}catch{$('#reflection-status').textContent='Unable to save on this device.';}});
  try{$('#reflection').value=localStorage.getItem('home-reflection')||'';}catch{}
  makeCards(); renderSelection(); renderPlace(); fillCredits(); renderCities();
})();
