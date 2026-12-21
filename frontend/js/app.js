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
  const selected = [];
  const cards = new Map();
  let arrangement = [], activePreview = null, previewToken = 0, rendering = false, page = 'sounds', city, scene;
  const styles = window.HomeArrangement.styles;
  let styleId = 'layered';
  const takes = new Map(styles.map(style=>[style.id,0]));
  let mute = false;

  function refreshPlayback() {
    const playing = mixer.isPlaying();
    for (const selector of ['#play-mix','#gallery-play']) {
      const control = $(selector);
      control.textContent = playing ? 'Pause postcard' : 'Play postcard';
      control.disabled = !arrangement.length || rendering;
    }
  }

  function stopPreview() {
    previewToken++; activePreview=null; mixer.stopPreview(); updateCards();
  }

  async function previewSound(sound) {
    const previous = activePreview; stopPreview();
    if (previous===sound.id) return;
    if (mixer.isPlaying()) mixer.pause();
    const token = ++previewToken; activePreview=sound.id; updateCards(); refreshPlayback();
    try {
      await mixer.audition(sound,()=>{if(token===previewToken){activePreview=null;updateCards();}});
    } catch(error) {
      if(token===previewToken){activePreview=null;updateCards();$('#mix-status').textContent=`Couldn't play ${sound.name}. Try again.`;}
      console.warn(error);
    }
  }

  function toggleSound(sound) {
    if (rendering) return;
    const index=selected.findIndex(item=>item.id===sound.id);
    if(index>=0) selected.splice(index,1);
    else if(selected.length<3) selected.push(sound);
    else return;
    if(arrangement.length){arrangement=[];mixer.stop();$('#mix-result').hidden=true;}
    styleId='layered'; for(const style of styles)takes.set(style.id,0);
    renderSelection();
  }

  function makeCards() {
    $('#sound-count').textContent=`${catalog.sounds.length} recordings`;
    for(const sound of catalog.sounds) {
      const card=element('article','sound-card');
      const icon=element('div','sound-icon',sound.icon);icon.setAttribute('aria-hidden','true');
      const text=element('div','sound-text'); const title=element('h3','',sound.name),desc=element('p','',sound.description);
      text.append(title,desc);
      const actions=element('div','sound-actions');
      const preview=button('icon-button preview','▶',()=>previewSound(sound)); preview.setAttribute('aria-label',`Preview ${sound.name}`);preview.title=`Preview ${sound.name}`;
      const choose=button('icon-button select','+',()=>toggleSound(sound)); choose.title=`Select ${sound.name}`;choose.setAttribute('aria-label',`Select ${sound.name}`);choose.setAttribute('aria-pressed','false');
      actions.append(preview,choose);card.append(icon,text,actions);$('#sound-grid').append(card);cards.set(sound.id,{card,preview,choose});
    }
  }

  function updateCards() {
    for (const [id,item] of cards) {
      const sound=catalog.sounds.find(x=>x.id===id), chosen=selected.some(x=>x.id===id), playing=activePreview===id;
      item.card.classList.toggle('chosen',chosen);
      item.choose.textContent=chosen?'✓':'+';
      item.choose.setAttribute('aria-pressed',String(chosen));item.choose.setAttribute('aria-label',`${chosen?'Remove':'Select'} ${sound.name}`);
      item.choose.title=`${chosen?'Remove':'Select'} ${sound.name}`;
      item.choose.disabled=rendering||(!chosen&&selected.length===3);
      item.preview.textContent=playing?'Ⅱ':'▶'; item.preview.classList.toggle('active',playing);
      item.preview.setAttribute('aria-label',`${playing?'Stop preview of':'Preview'} ${sound.name}`);item.preview.disabled=rendering;
    }
  }

  function renderSelection() {
    updateCards();
    $('#selection-count').textContent=`${selected.length} of 3 selected`;
    const slots=$('#selected-sounds');slots.replaceChildren();
    for(let i=0;i<3;i++) {
      const sound=selected[i], row=element('div',`selection-slot${sound?' filled':''}`);
      row.append(element('span','selection-number',`0${i+1}`),element('span','selection-name',sound?.name??'Choose a sound'));
      if(sound){const remove=button('','×',()=>toggleSound(sound));remove.setAttribute('aria-label',`Remove ${sound.name}`);remove.disabled=rendering;row.append(remove);}
      slots.append(row);
    }
    $('#create-mix').disabled=selected.length!==3||rendering;
    $('#create-mix').textContent=rendering?'Arranging your sounds…':arrangement.length?'Try another arrangement':'Create my postcard';
    $('#continue-gallery').disabled=!arrangement.length||rendering;
    if(!rendering) $('#mix-status').textContent=arrangement.length?'Your mix travels with you as you explore.':selected.length===3?'Ready to create your personal soundscape.':`Choose ${3-selected.length} more ${3-selected.length===1?'sound':'sounds'}.`;
    $('#gallery-sounds').replaceChildren(...selected.map(x=>element('span','sound-chip',x.name)));
    if(!selected.length)$('#gallery-sounds').append(element('span','muted','Create a postcard to listen as you explore.'));
    refreshPlayback();
  }

  async function createMix(nextStyle=styleId,remix=false) {
    if(selected.length!==3||rendering)return;
    styleId=nextStyle;
    if(remix)takes.set(styleId,(takes.get(styleId)||0)+1);
    stopPreview();rendering=true;arrangement=[];$('#mix-result').hidden=true;renderSelection();
    $('#mix-status').textContent='Using sound-event analysis to schedule and balance your selections…';
    try{
      arrangement=await mixer.create([...selected],styleId,takes.get(styleId)||0);
      showArrangement();
      await mixer.play();
    }catch(error){console.warn(error);arrangement=[];mixer.stop();$('#mix-result').hidden=true;$('#mix-status').textContent='The mix could not be created. Please try again.';}
    finally{rendering=false;renderSelection();if(!arrangement.length)$('#mix-status').textContent='The mix could not be created. Please try again.';}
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
    try{if(mixer.isPlaying())mixer.pause();else await mixer.play();}catch(error){console.warn(error);}
    refreshPlayback();
  }

  function showPage(value){
    if(rendering)return;
    stopPreview();page=value;
    $('#sounds').hidden=value!=='sounds';$('#gallery').hidden=value!=='gallery';
    for(const [id,name] of [['#sound-tab','sounds'],['#gallery-tab','gallery']]){
      const tab=$(id);tab.classList.toggle('active',name===value);if(name===value)tab.setAttribute('aria-current','step');else tab.removeAttribute('aria-current');
    }
    if(value==='gallery'){if(!scene && catalog.scenes.length)chooseCity(catalog.scenes[0].city);else gallery.draw();}
    window.scrollTo(0,0);
    refreshPlayback();
  }

  function chooseCity(value){
    city=value; selectScene(catalog.scenes.find(x=>x.city===city));
  }

  function selectScene(value){
    if(!value)return;
    scene=value;city=scene.city;
    $('#scene-city').textContent=scene.city;$('#scene-title').textContent=scene.title;$('#scene-date').textContent=scene.date;
    $('#scene-description').textContent=scene.description;
    const source=element('a','',scene.credit);source.href=scene.source;source.target='_blank';source.rel='noopener noreferrer';
    $('#scene-credit').replaceChildren(source,document.createTextNode(' · Depth estimated with '+catalog.depthModel+'.'));
    gallery.select(scene);
    renderCities();
  }

  function renderCities(){
    const cityList=$('#city-list'),sceneList=$('#scene-list');cityList.replaceChildren();sceneList.replaceChildren();
    for(const name of new Set(catalog.scenes.map(x=>x.city))){const control=button(`city-button${name===city?' selected':''}`,name,()=>chooseCity(name));control.setAttribute('aria-pressed',String(name===city));cityList.append(control);}
    for(const item of catalog.scenes.filter(x=>x.city===city)){
      const control=button(`scene-button${item.id===scene?.id?' selected':''}`,'',()=>selectScene(item));
      const img=element('img');img.src=item.image;img.alt=''; const label=element('div');label.append(element('span','',item.title),element('small','',item.date));control.append(img,label);control.setAttribute('aria-pressed',String(item.id===scene?.id));sceneList.append(control);
    }
  }

  function creditItem(label, url){const item=element('li'),link=element('a','',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);return item;}
  function fillCredits(){
    const content=$('#credits-content');
    content.append(element('p','','This prototype uses original archive photographs with model-estimated relative depth and recorded environmental sounds. The browser renders a new personalized arrangement from the selected recordings. No personal information or recordings are sent to a service.'));
    const models=element('ul');models.append(creditItem('YAMNet — audio event classification','https://www.tensorflow.org/hub/tutorials/yamnet'),creditItem('Depth Anything V2 Small — monocular depth','https://github.com/DepthAnything/Depth-Anything-V2'));
    content.append(element('h3','','Models'),models,element('h3','','Field recordings'));
    const clips=element('ul');for(const sound of catalog.sounds)clips.append(creditItem(`${sound.name} — ${sound.credit} (trimmed and normalized)`,sound.source));
    clips.append(creditItem('ESC-50 — Karol J. Piczak, 2015. Dataset attribution and individual clip licenses.','https://github.com/karolpiczak/ESC-50/blob/master/LICENSE'));
    content.append(clips,element('p','','ESC-50 is used here for a noncommercial educational prototype. CC BY-NC material should be replaced or cleared if the exhibit will be used commercially.'));
    const images=element('ul');for(const item of catalog.scenes)images.append(creditItem(`${item.title} — ${item.credit}`,item.source));content.append(element('h3','','Archive photographs'),images);
  }

  $('#sound-tab').addEventListener('click',()=>showPage('sounds'));$('#gallery-tab').addEventListener('click',()=>showPage('gallery'));
  $('.wordmark').addEventListener('click',event=>{event.preventDefault();showPage('sounds');});
  $('#create-mix').addEventListener('click',()=>createMix(styleId,arrangement.length>0));$('#play-mix').addEventListener('click',togglePlayback);$('#gallery-play').addEventListener('click',togglePlayback);
  $('#continue-gallery').addEventListener('click',()=>showPage('gallery'));$('#back-sounds').addEventListener('click',()=>showPage('sounds'));$('#gallery-edit').addEventListener('click',()=>showPage('sounds'));
  $('#volume').addEventListener('input',event=>mixer.changeVolume(Number(event.target.value)/100,mute));
  $('#mute').addEventListener('click',()=>{mute=!mute;$('#mute').textContent=mute?'Unmute':'Mute';$('#mute').setAttribute('aria-pressed',String(mute));mixer.changeVolume(Number($('#volume').value)/100,mute);});
  $('#download-mix').addEventListener('click',()=>{const blob=mixer.wav();if(blob){const url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='my-sound-postcard.wav';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}});
  $('#credits-button').addEventListener('click',()=>$('#credits-dialog').showModal());$('#close-credits').addEventListener('click',()=>$('#credits-dialog').close());
  $('#save-reflection').addEventListener('click',()=>{const value=$('#reflection').value.trim();if(!value){$('#reflection-status').textContent='Write a reflection if you wish.';return;}try{localStorage.setItem('home-reflection',value);$('#reflection-status').textContent='Saved on this device.';}catch{$('#reflection-status').textContent='Unable to save on this device.';}});
  try{$('#reflection').value=localStorage.getItem('home-reflection')||'';}catch{}
  makeCards();renderSelection();fillCredits();renderCities();
})();
