/* The browser and the example exporter use the same planner and PCM renderer. */
(() => {
  const seconds = 30;
  const sampleRate = 32000;
  const duration = seconds;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const wrap = time => ((time % duration) + duration) % duration;
  const between = (random, low, high) => low + (high - low) * random();
  const cosineFade = amount => .5 - .5 * Math.cos(Math.PI * clamp(amount, 0, 1));

  const styles = [
    {id:'quiet', name:'Quiet', description:'Gentle layers, longer pauses and a more distant foreground.', bedCoverage:[.58,.76], eventCount:[2,3], overlap:.20, silence:.13, bedLevel:.052, eventLevel:.090, motion:.11},
    {id:'layered', name:'Layered', description:'Richer overlap and moments when several sounds coexist.', bedCoverage:[.72,.88], eventCount:[3,4], overlap:.46, silence:.035, bedLevel:.070, eventLevel:.100, motion:.17},
    {id:'changing', name:'Changing', description:'Uneven bursts, changing prominence and more movement between sounds.', bedCoverage:[.54,.80], eventCount:[2,4], overlap:.29, silence:.09, bedLevel:.061, eventLevel:.110, motion:.25},
  ];

  function randomFor(text) {
    let state = 2166136261;
    for (const character of text) {state ^= character.charCodeAt(0);state = Math.imul(state,16777619);}
    return () => {
      state += 0x6D2B79F5;
      let value = state;
      value = Math.imul(value ^ value >>> 15, value | 1);
      value ^= value + Math.imul(value ^ value >>> 7, value | 61);
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
  }

  // Select event excerpts using the actual YAMNet confidence timeline together
  // with the recording's energy. Randomness favors several strong alternatives.
  function chooseExcerpt(sound, length, random, usedOffsets) {
    const scores=[];
    const points=sound.envelope;
    const interval=sound.duration/points.length;
    const labels=new Set(sound.labels.slice(0,2).map(item=>item.label));
    const limit=Math.max(0,sound.duration-length-.04);
    for (let offset=0;offset<=limit+.001;offset+=Math.max(.20,interval)) {
      const samples=points.filter((_,index)=>index*interval>=offset && index*interval<offset+length);
      const energy=Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/Math.max(1,samples.length));
      const frames=sound.frames.filter(frame=>frame.time>=offset-.30 && frame.time<offset+length);
      const confidence=frames.reduce((sum,frame)=>sum+frame.labels.filter(label=>labels.has(label.label)).reduce((total,label)=>total+label.score,0),0)/Math.max(1,frames.length);
      const novelty=usedOffsets.length ? Math.min(1,Math.min(...usedOffsets.map(previous=>Math.abs(offset-previous)))/.85) : 1;
      scores.push({offset,energy,score:energy/Math.max(.001,sound.rms)*.55+confidence*.65+novelty*.24});
    }
    scores.sort((a,b)=>b.score-a.score);
    const choices=scores.filter(option=>option.score>=scores[0].score*.70).slice(0,5);
    const choice=choices[Math.floor(random()*choices.length)];
    return {offset:Math.min(limit,choice.offset),energy:Math.max(.65*sound.rms,choice.energy)};
  }

  function levelAndPosition(sound, style, random, pan, energy, bed) {
    const prominence=between(random,style.id==='changing'?.55:.75,1.22);
    const target=(bed?style.bedLevel:style.eventLevel)*prominence;
    const gain=(sound.level ?? 1)*Math.min(5,target/Math.max(.009,energy));
    const p=clamp(pan+between(random,-style.motion,style.motion),-.52,.52);
    return {gain, pan:p, endPan:clamp(p+between(random,-style.motion,style.motion),-.65,.65), swell:between(random,.06,.28), phase:random()*Math.PI*2};
  }

  function distribute(total, count, random, minimum) {
    const weights=Array.from({length:count},()=>between(random,.5,1.5));
    const sum=weights.reduce((a,b)=>a+b,0);
    return weights.map(weight=>minimum+(total-count*minimum)*weight/sum);
  }

  function bedSegments(sound,style,random,pan) {
    const count=random()<.64?2:3;
    const coverage=duration*between(random,...style.bedCoverage);
    const lengths=distribute(coverage,count,random,3.5);
    const gaps=distribute(duration-coverage,count,random,.8);
    let cursor=between(random,0,duration);
    return lengths.map((length,index)=>{
      const start=wrap(cursor);cursor+=length+gaps[index];
      const fadeIn=Math.min(length*.38,between(random,1.1,2.25));
      const fadeOut=Math.min(length*.38,between(random,1.25,2.6));
      return {start,length,offset:between(random,0,sound.duration*.85),fadeIn,fadeOut,rate:between(random,.97,1.03),...levelAndPosition(sound,style,random,pan,sound.rms,true)};
    });
  }

  function eventSegments(sound,style,random,pan) {
    const count=style.eventCount[0]+Math.floor(random()*(style.eventCount[1]-style.eventCount[0]+1));
    const limits=sound.id==='bells'?[2.4,4.75]:sound.id==='steps'?[2.0,4.5]:sound.id==='car'?[4.5,6]:sound.id==='bike'?[1.9,2]:[1.3,3.45];
    const usedOffsets=[],segments=[];
    for(let i=0;i<count;i++){
      const length=Math.min(sound.duration-.05,between(random,...limits));
      const excerpt=chooseExcerpt(sound,length,random,usedOffsets);
      usedOffsets.push(excerpt.offset);
      let start=null;
      for(let attempt=0;attempt<32;attempt++){
        const candidate=between(random,.25,duration-length-.18);
        if(segments.every(other=>candidate>=other.start+other.length+.60 || candidate+length+.60<=other.start)){start=candidate;break;}
      }
      if(start===null){
        // A deterministic scan keeps crowded event tracks from losing a sound.
        for(let candidate=.25;candidate+length<duration-.18;candidate+=.25)if(segments.every(other=>candidate>=other.start+other.length+.35 || candidate+length+.35<=other.start)){start=candidate;break;}
      }
      if(start===null)continue;
      const fadeIn=Math.min(length*.28,between(random,.18,.55));
      const fadeOut=Math.min(length*.43,between(random,sound.id==='bells'?.50:.28,sound.id==='bells'?1.30:.90));
      segments.push({start,length,offset:excerpt.offset,fadeIn,fadeOut,rate:1,...levelAndPosition(sound,style,random,pan,excerpt.energy,false)});
    }
    return segments.sort((a,b)=>a.start-b.start);
  }

  function envelope(segment,time){
    if(time<0||time>=segment.length)return 0;
    return cosineFade(time/segment.fadeIn)*cosineFade((segment.length-time)/segment.fadeOut);
  }

  function spectralSimilarity(a,b){
    return a.bands.reduce((score,value,index)=>score+Math.sqrt(value*b.bands[index]),0);
  }

  function scorePlan(tracks,style){
    const steps=120, activeCounts=Array(tracks.length).fill(0), soloCounts=Array(tracks.length).fill(0);
    const masks=tracks.map(a=>tracks.map(b=>spectralSimilarity(a.sound,b.sound)));
    let silence=0,overlap=0,masking=0,full=0,gap=0,largestGap=0;
    for(let step=0;step<steps;step++){
      const time=step*duration/steps;
      const strengths=tracks.map(track=>Math.max(0,...track.segments.map(segment=>envelope(segment,wrap(time-segment.start))*segment.gain*track.sound.rms)));
      const active=strengths.map((strength,index)=>strength>.012?index:-1).filter(index=>index>=0);
      if(!active.length){silence++;gap++;largestGap=Math.max(largestGap,gap);}else gap=0;
      if(active.length>1)overlap++;
      if(active.length===3)full++;
      for(const i of active){activeCounts[i]++;if(strengths[i]>=Math.max(...strengths)*.75)soloCounts[i]++;}
      for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
        const a=active[i],b=active[j];
        if(tracks[a].mode==='event'&&tracks[b].mode==='event')masking+=masks[a][b]*Math.min(strengths[a],strengths[b])/.10;
      }
    }
    let cost=24*(silence/steps-style.silence)**2+18*(overlap/steps-style.overlap)**2+1.4*masking/steps+.35*full/steps;
    cost+=Math.max(0,largestGap/4-3.3)*.35;
    cost+=soloCounts.reduce((sum,count,index)=>sum+Math.max(0,Math.min(7,activeCounts[index]*.28)-count)*.28,0);
    for(const track of tracks){
      if(track.mode!=='event')continue;
      const starts=track.segments.map(segment=>segment.start).sort((a,b)=>a-b);
      if(starts.length>2){
        const gaps=starts.slice(1).map((start,index)=>start-starts[index]);
        const difference=Math.max(...gaps)-Math.min(...gaps);
        cost+=Math.max(0,2.2-difference)*.4;
      }
    }
    return cost;
  }

  function plan(sounds,styleId='layered',take=0){
    if(sounds.length!==3||new Set(sounds.map(sound=>sound.id)).size!==3)throw new Error('Choose exactly three different sounds.');
    const style=styles.find(item=>item.id===styleId)||styles[1];
    const seed=sounds.map(sound=>sound.id).join('|')+'|'+style.id+'|'+take;
    let best=null,bestCost=Infinity;
    for(let candidate=0;candidate<42;candidate++){
      const random=randomFor(seed+'|'+candidate);
      const sides=[-.24,.05,.24];
      const tracks=sounds.map((sound,index)=>{
        const pan=sides[index]+between(random,-.09,.09);
        const segments=sound.mode==='bed'?bedSegments(sound,style,random,pan):eventSegments(sound,style,random,pan);
        return {sound,mode:sound.mode,segments};
      });
      const cost=scorePlan(tracks,style)+random()*.025;
      if(cost<bestCost){bestCost=cost;best=tracks;}
    }
    return best;
  }

  function decodeWav(input){
    const view=new DataView(input instanceof ArrayBuffer?input:input.buffer,input.byteOffset||0,input.byteLength);
    const text=(offset,length)=>String.fromCharCode(...Array.from({length},(_,i)=>view.getUint8(offset+i)));
    if(text(0,4)!=='RIFF'||text(8,4)!=='WAVE')throw new Error('Expected a WAV recording.');
    let format,channels,rate,bits,dataOffset,dataSize;
    for(let offset=12;offset+8<=view.byteLength;){
      const name=text(offset,4),size=view.getUint32(offset+4,true),start=offset+8;
      if(name==='fmt '){format=view.getUint16(start,true);channels=view.getUint16(start+2,true);rate=view.getUint32(start+4,true);bits=view.getUint16(start+14,true);}
      if(name==='data'){dataOffset=start;dataSize=Math.min(size,view.byteLength-start);}
      offset=start+size+(size%2);
    }
    if(format!==1||bits!==16||!channels||dataOffset===undefined)throw new Error('The sound library uses 16-bit PCM WAV recordings.');
    const length=Math.floor(dataSize/(2*channels)),data=new Float32Array(length);
    for(let i=0;i<length;i++){
      let sum=0;for(let channel=0;channel<channels;channel++)sum+=view.getInt16(dataOffset+(i*channels+channel)*2,true)/32768;
      data[i]=sum/channels;
    }
    return {sampleRate:rate,data};
  }

  function loopBuffer(source){
    const fade=Math.min(Math.round(source.sampleRate*.45),Math.floor(source.data.length/5));
    const data=source.data.slice(0,source.data.length-fade);
    for(let i=0;i<fade;i++){
      const alpha=cosineFade(i/Math.max(1,fade-1));
      data[i]=source.data[data.length+i]*(1-alpha)+source.data[i]*alpha;
    }
    return {sampleRate:source.sampleRate,data};
  }

  function render(tracks,sources){
    const length=sampleRate*duration,left=new Float32Array(length),right=new Float32Array(length);
    for(const track of tracks){
      const original=sources.get(track.sound.id);
      if(!original)throw new Error(`Missing recording: ${track.sound.name}`);
      const source=track.mode==='bed'?loopBuffer(original):original;
      const data=source.data;
      for(const segment of track.segments){
        const first=Math.round(segment.start*sampleRate),count=Math.round(segment.length*sampleRate);
        const offset=segment.offset*source.sampleRate,step=source.sampleRate/sampleRate*segment.rate;
        for(let i=0;i<count;i++){
          const time=i/sampleRate,progress=i/Math.max(1,count-1);
          let position=offset+i*step;
          if(track.mode==='bed')position%=data.length;
          if(position>=data.length-1&&track.mode!=='bed')break;
          const index=Math.floor(position),fraction=position-index;
          const following=track.mode==='bed'?(index+1)%data.length:Math.min(index+1,data.length-1);
          const signal=data[index]*(1-fraction)+data[following]*fraction;
          const swell=1+segment.swell*Math.sin(segment.phase+progress*Math.PI*1.3);
          const gain=segment.gain*envelope(segment,time)*swell;
          const pan=segment.pan+(segment.endPan-segment.pan)*cosineFade(progress);
          const angle=(pan+1)*Math.PI/4;
          const outputIndex=(first+i)%length;
          left[outputIndex]+=signal*gain*Math.cos(angle);
          right[outputIndex]+=signal*gain*Math.sin(angle);
        }
      }
    }
    // Match overall energy so the styles can be compared at the same volume.
    let power=0,peak=0;
    for(let i=0;i<length;i++){power+=left[i]*left[i]+right[i]*right[i];peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));}
    const rms=Math.sqrt(power/(length*2));
    const gain=Math.min(2.1,.075/Math.max(.001,rms),.87/Math.max(.001,peak));
    for(let i=0;i<length;i++){left[i]*=gain;right[i]*=gain;}
    return {sampleRate,channels:[left,right]};
  }

  function encodeWav(mix){
    const channels=mix.channels.length,length=mix.channels[0].length;
    const buffer=new ArrayBuffer(44+length*channels*2),view=new DataView(buffer);
    const text=(offset,value)=>[...value].forEach((character,index)=>view.setUint8(offset+index,character.charCodeAt(0)));
    text(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
    view.setUint32(24,mix.sampleRate,true);view.setUint32(28,mix.sampleRate*channels*2,true);view.setUint16(32,channels*2,true);view.setUint16(34,16,true);
    text(36,'data');view.setUint32(40,length*channels*2,true);
    for(let i=0;i<length;i++)for(let channel=0;channel<channels;channel++)view.setInt16(44+(i*channels+channel)*2,Math.round(clamp(mix.channels[channel][i],-1,1)*32767),true);
    return buffer;
  }

  const api={styles,plan,decodeWav,render,encodeWav,duration};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else window.HomeArrangement=api;
})();
