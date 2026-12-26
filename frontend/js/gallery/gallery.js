(() => {
  const canvas = document.querySelector('#scene-canvas');
  const viewer = document.querySelector('#viewer');
  const photo = document.querySelector('#scene-image');
  const stage = document.querySelector('#gallery');
  const lookLeft = document.querySelector('#look-left');
  const lookRight = document.querySelector('#look-right');
  const lookUp = document.querySelector('#look-up');
  const lookDown = document.querySelector('#look-down');
  const details = document.querySelector('#scene-info');
  const infoButton = document.querySelector('#gallery-info');
  const fullscreenButton = document.querySelector('#toggle-fullscreen');
  const motionButton = document.querySelector('#toggle-motion');
  const framingButton = document.querySelector('#toggle-framing');
  const zoomIn = document.querySelector('#zoom-in');
  const zoomOut = document.querySelector('#zoom-out');
  const resetButton = document.querySelector('#reset-view');
  const depthInput = document.querySelector('#depth-strength');
  const previousButton = document.querySelector('#previous-scene');
  const nextButton = document.querySelector('#next-scene');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl', {alpha:false, antialias:true, depth:true});
  const camera = {x:0, y:0, zoom:1};
  const target = {...camera};
  const {clamp, frame: frameCamera} = window.HomeCamera;
  let ready = false, sceneAspect = 1.6, count = 0, sequence = 0, drag = null, program;
  let activeScene, colorized = false, frame = 0, previousTime = 0, fullscreenTransition = false;
  let fill = true;
  let depthReady = false;
  let clip = null;
  let playing = false;
  let motionEnabled = !reducedMotion.matches;
  let vertexBuffer, indexBuffer, texture, controls;

  function shader(type, source) {
    const result = gl.createShader(type);
    gl.shaderSource(result, source); gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
    return result;
  }

  function init() {
    if (!gl) return;
    const vertex = shader(gl.VERTEX_SHADER, `
      attribute vec2 uv;
      attribute float inverseDepth;
      uniform vec2 extent;
      uniform vec2 pan;
      uniform vec2 parallax;
      varying vec2 vUv;
      void main(){
        float z = mix(3.0, 0.92, inverseDepth);
        vec2 p = vec2(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y) * extent;
        vec2 projected = (p - pan + parallax * (1.0 - inverseDepth)) * z;
        float clipDepth = z * 1.105263 - 0.631579;
        gl_Position = vec4(projected, clipDepth, z);
        vUv = uv;
      }`);
    const fragment = shader(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D image;
      varying vec2 vUv;
      void main(){gl_FragColor = texture2D(image,vUv);}`);
    program = gl.createProgram(); gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    controls = Object.fromEntries(['extent','pan','parallax','image'].map(name => [name, gl.getUniformLocation(program,name)]));
    vertexBuffer = gl.createBuffer(); indexBuffer = gl.createBuffer(); texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST); gl.clearColor(.08,.10,.08,1);
  }

  if (gl) { try { init(); } catch (error) { console.warn(error); program = null; } }

  function loadImage(url) {
    return new Promise((resolve,reject) => {
      const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error(`Unable to load ${url}`)); img.src = url;
    });
  }

  function mesh(depth, crop = [0, 0, 1, 1]) {
    const cols = 150, rows = 110;
    const sampler = document.createElement('canvas'); sampler.width = cols + 1; sampler.height = rows + 1;
    const [left, top, right, bottom] = crop.map((factor, axis) =>
      Math.round(factor * (axis % 2 ? depth.naturalHeight : depth.naturalWidth)));
    const ctx = sampler.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(depth,left,top,right-left,bottom-top,0,0,sampler.width,sampler.height);
    const values = ctx.getImageData(0,0,sampler.width,sampler.height).data;
    const vertices = new Float32Array((cols+1)*(rows+1)*3), indices = new Uint16Array(cols*rows*6);
    let vertex = 0, index = 0;
    for (let y=0; y<=rows; y++) for (let x=0; x<=cols; x++) {
      vertices[vertex++] = x/cols; vertices[vertex++] = y/rows; vertices[vertex++] = values[(y*(cols+1)+x)*4]/255;
    }
    for (let y=0; y<rows; y++) for (let x=0; x<cols; x++) {
      const a = y*(cols+1)+x, b = a+1, c = a+cols+1, d = c+1;
      indices.set([a,c,b,b,c,d],index); index+=6;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer); gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for (const [name,size,offset] of [['uv',2,0],['inverseDepth',1,8]]) {
      const location = gl.getAttribLocation(program,name); gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location,size,gl.FLOAT,false,12,offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW); count=indices.length;
  }

  function showingMotion() {
    return ready && motionEnabled && clip && clip.readyState >= 2;
  }

  function setPlaying(value) {
    playing = value;
    if (!clip) return;
    if (!playing || !motionEnabled) {
      clip.pause();
      window.HomeMixer.syncCar(null);
    } else if (clip.paused) {
      const current = clip;
      current.play().catch(error => {
        if (clip === current && error.name !== 'AbortError') motionFailed();
      });
    }
  }

  function releaseClip() {
    if (!clip) return;
    clip.onplaying = clip.onpause = clip.onwaiting = clip.ontimeupdate = null;
    window.HomeMixer.syncCar(null);
    clip.onloadeddata = clip.onerror = null;
    clip.pause();
    clip.removeAttribute('src');
    clip.load();
    clip.remove();
    clip = null;
  }

  function motionFailed() {
    releaseClip();
    setViewMode();
    draw();
    document.querySelector('#view-mode').textContent = 'Motion unavailable · Showing photograph';
  }

  function prepareClip(url) {
    releaseClip();
    clip = document.createElement('video');
    clip.muted = clip.loop = clip.playsInline = true;
    clip.hidden = true;
    clip.setAttribute('aria-hidden', 'true');
    clip.onloadeddata = () => {
      setViewMode();
      draw();
    };
    clip.onerror = motionFailed;
    if (activeScene.motion.carPassAt != null) {
      const sync = () => {
        if (!clip.paused && clip.readyState >= 3) window.HomeMixer.syncCar(clip, activeScene.motion.carPassAt);
      };
      clip.onplaying = clip.ontimeupdate = sync;
      clip.onpause = clip.onwaiting = () => window.HomeMixer.syncCar(null);
    }
    viewer.append(clip);
    clip.src = url;
    setPlaying(playing);
  }

  function draw() {
    if (!ready || !viewer.clientWidth || !viewer.clientHeight) return;
    // Moving subjects cross different depths in the original photograph.
    // Keep their geometry intact while sharing the still camera's framing.
    if (!depthReady || showingMotion()) {
      const {extent, pan} = frameCamera(sceneAspect, viewer.clientWidth / viewer.clientHeight, {fill, ...camera, strength: 0});
      const media = showingMotion() ? clip : photo;
      media.style.transform = 'translate(' + (-50 * pan[0]) + '%, ' + (50 * pan[1]) + '%) scale(' + extent.join(',') + ')';
      return;
    }
    const width = Math.max(1, Math.round(viewer.clientWidth * Math.min(2,window.devicePixelRatio || 1)));
    const height = Math.max(1, Math.round(viewer.clientHeight * Math.min(2,window.devicePixelRatio || 1)));
    if (canvas.width !== width || canvas.height !== height) { canvas.width=width;canvas.height=height; }
    gl.viewport(0,0,width,height); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const strength = reducedMotion.matches ? 0 : Number(depthInput.value) / 100 * (activeScene?.reconstruction?.depthScale ?? 1);
    const {clip: bounds, extent, pan, parallax} = frameCamera(sceneAspect,width/height,{fill,...camera,strength});
    gl.uniform2f(controls.extent,...extent);
    gl.uniform2f(controls.pan,...pan);
    gl.uniform2f(controls.parallax,...parallax);
    gl.uniform1i(controls.image,0);
    if (!fill) {
      const insetX = Math.ceil(width * (1 - bounds[0]) / 2);
      const insetY = Math.ceil(height * (1 - bounds[1]) / 2);
      gl.scissor(insetX,insetY,Math.max(0,width-2*insetX),Math.max(0,height-2*insetY));
      gl.enable(gl.SCISSOR_TEST);
    }
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
    if (!fill) gl.disable(gl.SCISSOR_TEST);
  }

  function animate(time) {
    frame = 0;
    const elapsed = previousTime ? Math.min(time - previousTime, 50) : 16;
    previousTime = time;
    for (const key of ['x', 'y', 'zoom']) {
      const delta = target[key] - camera[key];
      camera[key] = Math.abs(delta) < .0005 ? target[key] : camera[key] + delta * (1 - Math.exp(-elapsed / 55));
    }
    draw();
    if (camera.x !== target.x || camera.y !== target.y || camera.zoom !== target.zoom) {
      frame = requestAnimationFrame(animate);
    } else {
      previousTime = 0;
    }
  }

  function updatePose(immediate = false) {
    if (immediate || reducedMotion.matches) {
      if (frame) cancelAnimationFrame(frame);
      frame = previousTime = 0;
      Object.assign(camera,target);
      draw();
    } else if (!frame) {
      frame = requestAnimationFrame(animate);
    }
  }

  function setViewMode(loading = false) {
    const flat = !ready;
    const moving = showingMotion();
    if (clip) clip.hidden = !moving;
    motionButton.hidden = !clip || flat;
    motionButton.textContent = motionEnabled ? 'Show still' : 'Show motion';
    canvas.hidden = flat || !depthReady || Boolean(moving);
    photo.hidden = Boolean(moving) || !canvas.hidden;
    photo.classList.toggle('pan-photo', !flat && !depthReady);
    if (flat || depthReady) photo.style.transform = '';
    if (flat) photo.src = activeScene.image;
    else if (!depthReady) photo.src = colorized ? activeScene.reconstruction.image : activeScene.image;
    document.querySelector('#view-mode').textContent = flat
      ? loading ? 'Preparing the interactive view…' : 'Archival photograph'
      : moving ? 'Vidu Q4 Preview · ' + activeScene.motion.description
      : colorized ? 'Estimated colors · Interactive view' : 'Interactive view';
    const nextHint = 'Enter: ' + nextButton.textContent + (previousButton.disabled ? '' : ' · Shift+Enter: previous');
    document.querySelector('#view-hint').textContent = flat
      ? nextHint
      : ['Arrows or drag: look', '+/−: zoom', 'Home: reset', 'Tab or Down at the lower edge: controls', nextHint].join(' · ');
    document.querySelector('#view-instructions').textContent = document.querySelector('#view-hint').textContent;
    framingButton.disabled = zoomIn.disabled = zoomOut.disabled = resetButton.disabled = flat;
    lookUp.disabled = lookDown.disabled = flat;
    depthInput.disabled = flat || !depthReady || Boolean(moving) || reducedMotion.matches;
    framingButton.textContent = fill ? 'Fit scene' : 'Fill view';
    lookLeft.hidden = lookRight.hidden = flat;
    viewer.classList.toggle('flat-view',flat);
  }

  async function select(scene) {
    const request = ++sequence;
    releaseClip();
    activeScene = scene;
    ready = colorized = depthReady = false;
    drag = null;
    reset();
    // The full scene description is associated with the focusable viewer.
    photo.alt = `Archival photograph: ${scene.title}`;
    const canRender = Boolean(gl && program && scene.depth);
    setViewMode(true);
    try {
      const reconstruction = scene.reconstruction;
      const viewedImage = reconstruction
        ? loadImage(reconstruction.image).then(image => ({image,crop:reconstruction.crop})).catch(error => {
          console.warn(error);
          return loadImage(scene.image).then(image => ({image}));
        })
        : loadImage(scene.image).then(image => ({image}));
      const depthImage = canRender ? loadImage(scene.depth).catch(error => {
        console.warn(error);
        return null;
      }) : null;
      const [{image, crop}, depth] = await Promise.all([viewedImage, depthImage]);
      if (request !== sequence) return false;
      if (depth) {
        try {
          mesh(depth, crop);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
          depthReady = true;
        } catch (error) {
          console.warn(error);
        }
      }
      sceneAspect = image.naturalWidth / image.naturalHeight;
      colorized = Boolean(crop);
      ready = true;
      if (scene.motion) prepareClip(scene.motion.url);
      setViewMode();
      draw();
      return true;
    } catch(error) { console.warn(error); if (request===sequence) setViewMode(); return false; }
  }

  function move(x,y) {
    if (!ready) return;
    target.x = clamp(x, -1, 1);
    target.y = clamp(y, -1, 1);
    updatePanControls();
    updatePose();
  }
  function updatePanControls() {
    if (target.x <= -1 && document.activeElement === lookLeft) focus();
    lookLeft.disabled = target.x <= -1;
    if (target.x >= 1 && document.activeElement === lookRight) focus();
    lookRight.disabled = target.x >= 1;
  }
  function zoom(delta) {
    if (!ready) return;
    target.zoom=clamp(target.zoom+delta,1,1.65);updatePose();
  }
  function reset() {
    Object.assign(target,{x:0,y:activeScene?.motion?.startY ?? activeScene?.reconstruction?.startY ?? 0,zoom:1});
    updatePanControls();
    updatePose(true);
  }
  function toggleFraming() {
    fill = !fill;
    framingButton.textContent = fill ? 'Fit scene' : 'Fill view';
    draw();
  }

  function focus() {
    viewer.focus({preventScroll: true});
  }

  function setDetails(open) {
    if (open) {
      details.showModal();
      details.scrollTop = 0;
    } else if (details.open) details.close();
  }

  function isFullscreen() {
    return document.fullscreenElement === stage;
  }

  function syncFullscreen() {
    fullscreenButton.textContent = isFullscreen() ? 'Exit fullscreen' : 'Fullscreen';
    draw();
  }

  async function toggleFullscreen() {
    if (fullscreenTransition) return;
    fullscreenTransition = true;
    try {
      if (isFullscreen()) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await stage.requestFullscreen();
      // The stage already fills the window if native fullscreen is unavailable.
      if (stage.hidden && isFullscreen()) await document.exitFullscreen();
    } catch (error) {
      console.warn('Fullscreen transition unavailable', error);
    } finally {
      fullscreenTransition = false;
      syncFullscreen();
    }
  }

  function enter() {
    focus();
    draw();
    if (!isFullscreen()) toggleFullscreen();
  }

  function leave() {
    setPlaying(false);
    setDetails(false);
    if (isFullscreen()) return toggleFullscreen();
  }

  infoButton.addEventListener('click', () => setDetails(true));
  document.querySelector('#close-details').addEventListener('click', () => setDetails(false));
  details.addEventListener('click', event => {
    if (event.target !== details) return;
    const rect = details.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) setDetails(false);
  });
  lookLeft.addEventListener('click', () => move(target.x - .33, target.y));
  lookRight.addEventListener('click', () => move(target.x + .33, target.y));
  lookUp.addEventListener('click', () => move(target.x, target.y + .33));
  lookDown.addEventListener('click', () => move(target.x, target.y - .33));
  viewer.addEventListener('pointerdown', event => {
    if (!ready || event.button !== 0 || !event.isPrimary) return;
    viewer.setPointerCapture(event.pointerId);drag={id:event.pointerId,x:event.clientX,y:event.clientY,ox:target.x,oy:target.y};
  });
  viewer.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    move(drag.ox-(event.clientX-drag.x)/viewer.clientWidth*2.6,drag.oy+(event.clientY-drag.y)/viewer.clientHeight*2.6);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) viewer.addEventListener(name,event=>{if (drag?.id === event.pointerId) drag=null;});
  viewer.addEventListener('wheel',event=>{
    if (ready && stage.scrollHeight <= stage.clientHeight && !event.ctrlKey && event.deltaY) {
      event.preventDefault();
      zoom(event.deltaY < 0 ? .045 : -.045);
    }
  },{passive:false});
  stage.addEventListener('keydown',event=>{
    if (details.open) return;
    if (event.key === 'Escape') {
      if (isFullscreen()) {
        event.preventDefault();
        if (!event.repeat) toggleFullscreen();
      }
      return;
    }
    if (event.target !== viewer) return;
    const changes = {ArrowLeft:[-.25,0], ArrowRight:[.25,0], ArrowUp:[0,.14], ArrowDown:[0,-.14]};
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if(event.key==='Enter' && event.target === viewer && !nextButton.disabled){
      event.preventDefault();
      if(!event.repeat) (event.shiftKey ? previousButton : nextButton).click();
      return;
    }
    if (event.key === 'ArrowDown' && (!ready || target.y <= -1)) {
      event.preventDefault();
      if (!event.repeat) nextButton.focus();
      return;
    }
    if (!ready) return;
    if(Object.hasOwn(changes,event.key)){event.preventDefault();const [x,y]=changes[event.key];move(target.x+x,target.y+y);}
    else if(event.key==='+'||event.key==='='){event.preventDefault();zoom(.08);}
    else if(event.key==='-'){event.preventDefault();zoom(-.08);}
    else if(event.key==='Home'){event.preventDefault();reset();}
  });
  new ResizeObserver(draw).observe(viewer);
  function setMotion(enabled) {
    motionEnabled = enabled;
    if (!clip) return;
    setPlaying(playing);
    setViewMode();
    draw();
  }
  motionButton.addEventListener('click', () => setMotion(!motionEnabled));
  reducedMotion.addEventListener('change', event => {
    setMotion(!event.matches);
    if (ready) { setViewMode(); updatePose(true); }
  });
  framingButton.addEventListener('click',toggleFraming);
  zoomIn.addEventListener('click',()=>zoom(.12));
  zoomOut.addEventListener('click',()=>zoom(-.12));
  resetButton.addEventListener('click',reset);
  depthInput.addEventListener('input',draw);
  fullscreenButton.hidden = !document.fullscreenEnabled;
  fullscreenButton.addEventListener('click',toggleFullscreen);
  document.addEventListener('fullscreenchange',syncFullscreen);
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    ++sequence;
    depthReady = false;
    program = null;
    if (activeScene) select(activeScene);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    try { init(); } catch (error) { console.warn(error); program = null; }
    if (activeScene) select(activeScene);
  });
  window.HomeGallery = {select, focus, isFullscreen, enter, leave, setPlaying};
})();
