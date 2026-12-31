const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','vice-outlaws.html'),'utf8');
const section=html.slice(html.indexOf('const cowMooClips='),html.indexOf('function updateCattle(dt,event)'));
const asset=fs.readFileSync(path.join(__dirname,'..','assets','cow-moo.mp3'));
function fixture(){
 const starts=[],gains=[],player={x:0,z:0,y:0},cow={x:1,z:0,group:{position:{y:0}}};
 const ac={
  currentTime:0,
  decodeAudioData:async b=>{assert.equal(b.byteLength,asset.length);return {duration:19.38}},
  createBufferSource(){return {connect(){},disconnect(){},start(...args){starts.push(args)},stop(){this.onended?.()}}},
  createGain(){const gain={gain:{value:0,setTargetAtTime(v){this.value=v}},connect(){},disconnect(){}};gains.push(gain);return gain}
 };
 const ctx=vm.createContext({ac,bus:{},save:{mute:false},mode:'',document:{hidden:false},focus:()=>player,ground:()=>0,dist:(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),hypot:Math.hypot,clamp:(v,a,b)=>Math.max(a,Math.min(v,b)),console,performance,clock:0,cowRide:null,cow,player,fetch:async url=>{assert.match(url,/assets\/cow-moo\.mp3/);return {ok:true,arrayBuffer:async()=>asset.buffer.slice(asset.byteOffset,asset.byteOffset+asset.byteLength)}}});
 vm.runInContext(section,ctx);
 const run=s=>vm.runInContext(s,ctx);
 return {ctx,run,starts,gains,player,cow};
}
test('original asset decodes through the shared preload, two calls alternate',async()=>{
 const {run,starts}=fixture();await run('preloadCowMoo()');
 run("cowMoo(cow,'pet');cowMoo(cow,'ride');");
 assert.equal(starts.length,2);assert.notEqual(starts[0][1],starts[1][1]);
 assert.deepEqual(starts.map(a=>a[1]).sort((a,b)=>a-b),[2.38,6.43]);
});
test('distance falloff updates active voice and mutes beyond range',async()=>{
 const {run,player,gains,starts}=fixture();await run('preloadCowMoo()');
 run("cowMoo(cow,'pet')");let close=gains[0].gain.value;
 player.x=80;run('updateCowMooAudio()');assert(gains[0].gain.value>0&&gains[0].gain.value<close);
 player.x=200;run('updateCowMooAudio()');assert.equal(gains[0].gain.value,0);
 run("cowMoo(cow,'tornado')");assert.equal(starts.length,1);
});
test('random and mounted scheduling, tornado trigger and mute',async()=>{
 const {run,ctx,starts,cow}=fixture();await run('preloadCowMoo()');
 run('scheduleCowMoo(cow)');assert(cow.nextMoo>=4);
 ctx.clock=cow.nextMoo;run('scheduleCowMoo(cow)');assert.equal(starts.length,1);
 run('stopCowMoo(cow);cowRide={cow};cow.nextMoo=clock;scheduleCowMoo(cow)');assert.equal(starts.length,2);
 assert(cow.nextMoo-ctx.clock>=7&&cow.nextMoo-ctx.clock<=15);
 run("cowMoo(cow,'tornado')");assert.equal(starts.length,3);
 run("stopCowMoo(cow);save.mute=true;cowMoo(cow,'pet')");assert.equal(starts.length,3);
});
test('all gameplay entry points wired to sample playback',()=>{
 assert.match(html,/function petCow\(c\)[\s\S]{0,300}cowMoo\(c,'pet'\)/);
 assert.match(html,/inform\('Mounting cow',1\)[^\n]*cowMoo\(c,'ride'\)/);
 assert.match(html,/function updateCattle\(dt,event\)[\s\S]{0,1500}cowMoo\(cow,'tornado'\)/);
 assert.match(html,/function updateCattle\(dt,event\)[\s\S]{0,250}scheduleCowMoo\(cow\)/);
 assert.match(html,/cowMoo\(cowRide.cow,'pet'\)/);
});
