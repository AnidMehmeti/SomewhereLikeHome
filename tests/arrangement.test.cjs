const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const frontend = path.resolve(__dirname,'../frontend');
const engine = require(path.join(frontend,'js/audio/arrangement.js'));
const scope = {window:{}};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(path.join(frontend,'assets/catalog.js'),'utf8'),scope);
const library = scope.window.HOME_CATALOG.sounds;
const recordings = new Map(library.map(sound=>[sound.id,engine.decodeWav(fs.readFileSync(path.join(frontend,sound.url)))]));

test('every three-sound selection has valid passages in all three styles',()=>{
  for(let i=0;i<library.length;i++)for(let j=i+1;j<library.length;j++)for(let k=j+1;k<library.length;k++){
    const sounds=[library[i],library[j],library[k]];
    for(const style of engine.styles){
      const tracks=engine.plan(sounds,style.id);
      assert.deepEqual(tracks.map(track=>track.sound.id),sounds.map(sound=>sound.id));
      for(const track of tracks){
        assert.ok(track.segments.length>=2,`${track.sound.id} has at least two passages`);
        if(track.mode==='bed')assert.ok(track.segments.reduce((sum,segment)=>sum+segment.length,0)<engine.duration);
        for(const segment of track.segments){
          assert.ok(segment.start>=0&&segment.start<engine.duration&&segment.length>0);
          assert.ok(segment.fadeIn+segment.fadeOut<=segment.length);
          assert.ok(segment.gain>0&&Number.isFinite(segment.gain));
          if(track.mode==='event'){
            assert.ok(segment.start+segment.length<=engine.duration);
            assert.ok(segment.offset+segment.length<=track.sound.duration+.001);
          }
        }
      }
    }
  }
});

test('different styles and takes yield different, repeatable arrangements',()=>{
  const sounds=['rain','birds','bells'].map(id=>library.find(item=>item.id===id));
  const fingerprint=tracks=>JSON.stringify(tracks.map(track=>track.segments));
  const plans=engine.styles.map(style=>fingerprint(engine.plan(sounds,style.id)));
  assert.equal(new Set(plans).size,3);
  assert.equal(plans[1],fingerprint(engine.plan(sounds,'layered',0)));
  assert.notEqual(plans[1],fingerprint(engine.plan(sounds,'layered',1)));
});

test('rendered listening examples are distinct 30-second stereo WAVs with headroom',()=>{
  const sounds=['rain','birds','bells'].map(id=>library.find(item=>item.id===id));
  const hashes=[];
  for(const style of engine.styles){
    const mix=engine.render(engine.plan(sounds,style.id),recordings);
    assert.equal(mix.channels.length,2);
    for(const channel of mix.channels){
      assert.equal(channel.length,mix.sampleRate*30);
      let peak=0,squared=0;
      for(const sample of channel){assert.ok(Number.isFinite(sample));peak=Math.max(peak,Math.abs(sample));squared+=sample*sample;}
      assert.ok(peak<=.871&&peak>.02);
      assert.ok(Math.sqrt(squared/channel.length)>.005);
    }
    const wav=Buffer.from(engine.encodeWav(mix));
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt16LE(22),2);
    assert.equal(wav.readUInt32LE(24),mix.sampleRate);
    assert.equal(wav.readUInt32LE(40),30*mix.sampleRate*4);
    hashes.push(crypto.createHash('sha256').update(wav).digest('hex'));
    const filename=path.resolve(frontend,'../examples',`${style.id}.wav`);
    if(fs.existsSync(filename))assert.deepEqual(wav,fs.readFileSync(filename),`${style.name} file matches app renderer`);
  }
  assert.equal(new Set(hashes).size,3);
});
