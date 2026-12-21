(() => {
  const canvas = document.querySelector('#scene-canvas');
  const viewer = document.querySelector('#viewer');
  const photo = document.querySelector('#scene-image');
  const gl = canvas.getContext('webgl', {alpha:false, antialias:true, depth:true});
  const camera = {x:0, y:0, zoom:1, strength:.75};
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  let ready = false, original = false, sceneAspect = 1.6, count = 0, sequence = 0, drag = null, program;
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
      uniform vec2 fit;
      uniform vec2 shift;
      uniform float zoom;
      uniform float strength;
      varying vec2 vUv;
      void main(){
        float z = mix(3.0, 0.92, inverseDepth);
        vec2 p = vec2(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y) * fit;
        vec2 projected = p * z * zoom + shift * strength;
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
    controls = Object.fromEntries(['fit','shift','zoom','strength','image'].map(name => [name, gl.getUniformLocation(program,name)]));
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

  function mesh(depth) {
    const cols = 150, rows = 110;
    const sampler = document.createElement('canvas'); sampler.width = cols + 1; sampler.height = rows + 1;
    const ctx = sampler.getContext('2d',{willReadFrequently:true}); ctx.drawImage(depth,0,0,sampler.width,sampler.height);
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

  function draw() {
    if (!ready || original || !gl || !program || !viewer.clientWidth) return;
    const width = Math.max(1, Math.round(viewer.clientWidth * Math.min(2,window.devicePixelRatio || 1)));
    const height = Math.max(1, Math.round(viewer.clientHeight * Math.min(2,window.devicePixelRatio || 1)));
    if (canvas.width !== width || canvas.height !== height) { canvas.width=width;canvas.height=height; }
    gl.viewport(0,0,width,height); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const ratio = sceneAspect / (width/height);
    gl.uniform2f(controls.fit, Math.min(1,ratio), Math.min(1,1/ratio));
    gl.uniform2f(controls.shift,camera.x,camera.y);
    gl.uniform1f(controls.zoom,camera.zoom*(1 + .04*camera.strength));
    gl.uniform1f(controls.strength,camera.strength);
    gl.uniform1i(controls.image,0);
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
  }

  function setViewMode() {
    canvas.hidden = original || !ready;
    document.querySelector('#view-mode').textContent = !ready || original ? 'Archival photograph' : 'Interactive depth view';
    document.querySelector('#view-hint').textContent = !ready || original ? 'Original image' : 'Drag to look around · Scroll to zoom';
    document.querySelector('#toggle-original').textContent = original ? 'Show depth view' : 'Show original';
    document.querySelector('#toggle-original').disabled = !ready;
    document.querySelector('#depth-strength').disabled = !ready;
    viewer.classList.toggle('flat-view', original || !ready);
  }

  async function select(scene) {
    const request = ++sequence; ready=false; original=false; reset(); setViewMode();
    photo.src=scene.image; photo.alt=scene.description; sceneAspect=scene.width/scene.height;
    if (!gl || !program || !scene.depth) return false;
    try {
      const [image,depth] = await Promise.all([loadImage(scene.image),loadImage(scene.depth)]);
      if (request !== sequence) return false;
      mesh(depth); gl.bindTexture(gl.TEXTURE_2D,texture); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      ready=true; setViewMode(); draw(); return true;
    } catch(error) { console.warn(error); if (request===sequence) setViewMode(); return false; }
  }

  function move(x,y) {
    if (!ready || original) return;
    camera.x=clamp(x,-.16,.16);camera.y=clamp(y,-.12,.12); draw();
  }
  function zoom(delta) { if (ready && !original) {camera.zoom=clamp(camera.zoom+delta,1,1.5);draw();} }
  function reset() {camera.x=0;camera.y=0;camera.zoom=1;draw();}
  function toggleOriginal() { if (ready) {original=!original;setViewMode();draw();} }
  viewer.addEventListener('pointerdown', event => {
    if (!ready || original || event.button !== 0) return;
    viewer.setPointerCapture(event.pointerId);drag={x:event.clientX,y:event.clientY,ox:camera.x,oy:camera.y};
  });
  viewer.addEventListener('pointermove', event => {
    if (!drag) return;
    move(drag.ox+(event.clientX-drag.x)/viewer.clientWidth*.65,drag.oy-(event.clientY-drag.y)/viewer.clientHeight*.55);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) viewer.addEventListener(name,()=>{drag=null;});
  viewer.addEventListener('wheel',event=>{if(ready&&!original){event.preventDefault();zoom(event.deltaY<0?.035:-.035);}},{passive:false});
  viewer.addEventListener('keydown',event=>{
    const changes={ArrowLeft:[-.025,0],ArrowRight:[.025,0],ArrowUp:[0,.025],ArrowDown:[0,-.025]};
    if(event.key in changes){event.preventDefault();const [x,y]=changes[event.key];move(camera.x+x,camera.y+y);}
    else if(event.key==='+'||event.key==='='){event.preventDefault();zoom(.08);}
    else if(event.key==='-'){event.preventDefault();zoom(-.08);}
    else if(event.key==='Home'){event.preventDefault();reset();}
  });
  new ResizeObserver(draw).observe(viewer);
  document.querySelector('#toggle-original').addEventListener('click',toggleOriginal);
  document.querySelector('#reset-view').addEventListener('click',reset);
  document.querySelector('#depth-strength').addEventListener('input',event=>{camera.strength=Number(event.target.value)/100;draw();});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();ready=false;setViewMode();});
  window.HomeGallery={select,draw,reset};
})();
