const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const frontend = path.join(root,'frontend');
const engine = require(path.join(frontend,'js','audio','arrangement.js'));

const scope = {window:{}};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(path.join(frontend,'assets','catalog.js'),'utf8'),scope);
const selected = ['rain','birds','bells'].map(id => scope.window.HOME_CATALOG.sounds.find(sound=>sound.id===id));
const recordings = new Map(selected.map(sound=>[sound.id,engine.decodeWav(fs.readFileSync(path.join(frontend,sound.url)))]));
const output = path.join(root,'examples');
fs.mkdirSync(output,{recursive:true});

function describe(segment){
  const end=segment.start+segment.length;
  return end<=engine.duration?`${segment.start.toFixed(1)}–${end.toFixed(1)}s`:`${segment.start.toFixed(1)}–30s, wraps to ${(end-engine.duration).toFixed(1)}s`;
}

for(const style of engine.styles){
  const plan=engine.plan(selected,style.id);
  const mix=engine.render(plan,recordings);
  const filename=path.join(output,`${style.id}.wav`);
  fs.writeFileSync(filename,Buffer.from(engine.encodeWav(mix)));
  console.log(`${style.name}: ${plan.map(track=>`${track.sound.name}: ${track.segments.map(describe).join(', ')}`).join(' | ')}`);
}
