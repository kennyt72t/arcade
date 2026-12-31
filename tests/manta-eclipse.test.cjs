const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','vice-outlaws.html'),'utf8');
function extract(a,b){const start=html.indexOf(a),end=html.indexOf(b,start);assert(start>=0&&end>start);return html.slice(start,end)}
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
test('Manta triggers cycle nine colors once per press, wrap, and preserve ground controls',()=>{
 const gp={index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:16},()=>({value:0,pressed:false}))};
 let saved=0;
 const ctx=vm.createContext({colors:[0xf52028,0xffb01a,0x16c7c3,0x265abd,0xf4ece0,0xa346bc,0x334058,0xec5186],hoverRiding:true,hover:{model:{},first:false},save:{mantaPaint:0x168e9d,cash:500},mode:'',repaintMantaModel:(m,c)=>m.paint=c,persist:()=>saved++,inform:()=>{},navigator:{getGamepads:()=>[gp]},activePad:0,prevButtons:[],padMode:true,abs:Math.abs,clamp,max:Math.max,registrationMode:()=>false,document:{hidden:false},preventHeld:false,held:()=>false,joystick:[0,0],ferrisRide:null,driving:null,cowRide:null,moved:false,clock:0,action:()=>{},navDir:0,navWait:0});
 vm.runInContext(extract('const mantaPalette=','function repaintMantaModel')+extract('const neutral=','function controllerMenuHint')+extract('function readInput(dt){','// Procedural engine'),ctx);
 const read=()=>vm.runInContext('readInput(.016)',ctx);
 const press=(i,value)=>gp.buttons[i]={value,pressed:value>.5};
 press(7,1);assert.equal(read().gas,0);assert.equal(ctx.save.mantaPaint,0xf52028);
 read();assert.equal(saved,1);
 press(7,0);read();press(6,1);assert.equal(read().brake,0);assert.equal(ctx.save.mantaPaint,0x168e9d);
 press(6,0);read();press(6,1);read();assert.equal(ctx.save.mantaPaint,0xec5186);
 press(6,0);read();press(7,1);read();assert.equal(ctx.save.mantaPaint,0x168e9d);
 assert.equal(ctx.save.cash,500);
 press(7,0);gp.axes[1]=-1;assert.equal(read().gas,1);
 gp.axes[1]=1;assert.equal(read().brake,1);assert.equal(read().ascend,0);
 press(0,1);assert.equal(read().ascend,1);press(0,0);press(2,1);assert.equal(read().descend,1);
 ctx.hoverRiding=false;ctx.driving={};gp.axes[1]=0;press(2,0);press(7,1);assert.equal(read().gas,1);assert.equal(ctx.save.mantaPaint,0x168e9d);
});
test('solar and lunar tests reach totality, preserve natural clock, stop and expire',()=>{
 let now=123456789;
 class V{constructor(x,y,z){Object.assign(this,{x,y,z})}normalize(){let n=Math.hypot(this.x,this.y,this.z);this.x/=n;this.y/=n;this.z/=n;return this}}
 const uniform=()=>({value:{copy(){},set(){}}});
 const uniforms=Object.fromEntries(['sunDirection','moonDirection','daylight','twilight','moonPhase','solarEclipse','lunarEclipse','eclipseGround','eclipseClearDaylight'].map(k=>[k,uniform()]));
 const ctx=vm.createContext({Date:{now:()=>now},clamp,floor:Math.floor,abs:Math.abs,min:Math.min,TAU:Math.PI*2,V,cos:Math.cos,sin:Math.sin,inform:()=>{},shadowTime:8,uniforms,focus:()=>({x:3,z:4})});
 vm.runInContext(extract('const DAY_MS=','const SEASON_MS=')+extract('function nextEclipse(ms){','function gameClockLabel'),ctx);
 const run=s=>vm.runInContext(s,ctx);
 run("toggleTestEclipse('solar')");assert(run('activeEclipseTest(Date.now())'));
 now+=15000;run('updateCelestial(Date.now())');assert.equal(run('celestial.solar'),1);assert.equal(run('celestial.lunar'),0);assert(run('celestial.sun.y')>.9);assert.equal(run('eclipseWarningAt(Date.now())'),null);
 run("toggleTestEclipse('lunar')");now+=15000;run('updateCelestial(Date.now())');assert.equal(run('celestial.lunar'),1);assert.equal(run('celestial.solar'),0);assert(run('celestial.moon.y')>.9);
 run("toggleTestEclipse('lunar')");assert.equal(run('testEclipse'),null);
 run("toggleTestEclipse('solar')");now+=60001;run('updateCelestial(Date.now())');assert.equal(run('testEclipse'),null);assert.equal(run('celestial.day'),run('celestialAt(Date.now()).day'));
 assert.match(html,/Test Solar Eclipse · 60s/);assert.match(html,/Test Lunar Eclipse · 60s/);
});
test('mouse vertical drag inverts all camera modes, touch and horizontal drag unchanged',()=>{
 const ctx=vm.createContext({view:{setPointerCapture(){}},mode:'',ferrisRide:null,hoverRiding:true,hover:{viewPitch:0,first:true},driving:null,camA:0,pitch:0,orbit:0,orbitTime:0,wrap:x=>x,clamp});
 vm.runInContext(extract('let dragId=null,dragX,dragY;','let stick='),ctx);
 function drag(type){ctx.view.onpointerdown({pointerId:1,clientX:0,clientY:0});ctx.view.onpointermove({pointerId:1,clientX:10,clientY:10,pointerType:type})}
 drag('mouse');assert.equal(ctx.hover.viewPitch,.03);assert.equal(ctx.camA,.07);
 ctx.hover.viewPitch=0;drag('touch');assert.equal(ctx.hover.viewPitch,-.03);
 ctx.hoverRiding=false;ctx.pitch=0;drag('mouse');assert.equal(ctx.pitch,-.03);
 ctx.ferrisRide={kind:'ferris',firstPerson:true};ctx.pitch=0;drag('mouse');assert.equal(ctx.pitch,.03);
});
