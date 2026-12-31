const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','vice-outlaws.html'),'utf8');
function extract(a,b){const start=html.indexOf(a),end=html.indexOf(b,start);assert(start>=0&&end>start);return html.slice(start,end)}
test('pause controller guide is in normal flow directly below title, with no duplicate footer',()=>{
 assert.match(html,/#menu\.pause #padGuide\{position:static;/);
 assert.match(html,/<h1>Paused<\/h1><div id="padGuide" hidden><\/div>/);
 assert.match(html,/panel\.innerHTML=html\+\(mode==='pause'\?'':'<div id="padGuide" hidden><\/div>'\)/);
});
test('resize uses one buffer update and skips unchanged dimensions',()=>{
 const updates=[],ctx=vm.createContext({max:Math.max,min:Math.min,sqrt:Math.sqrt,innerWidth:1280,innerHeight:720,devicePixelRatio:1,scale:1.1,slow:false,graphicsMode:'auto',touchDevice:false,camera:{updateProjectionMatrix(){}},renderer:{setDrawingBufferSize(...args){updates.push(args)}},post:null,resizePost(){throw Error('No post target expected')}});
 vm.runInContext(extract('let resizePending=false,renderW=0','resize();addEventListener'),ctx);
 const run=s=>vm.runInContext(s,ctx);
 run('resize();resize()');assert.equal(updates.length,1);
 ctx.scale=1.2;run('resize()');assert.equal(updates.length,1);
 ctx.innerWidth=1290;run('resize()');assert.equal(updates.length,2);
 ctx.scale=.85;run('resize()');assert.equal(updates.length,3);
});
test('automatic quality adjustments and pending viewport changes are applied before world rendering; startup reveals once',()=>{
 const frame=extract('function frame(now){','setInterval(mpTick,180)');
 const adjust=frame.indexOf('if(frameCount++>8'),resize=frame.indexOf('if(resizePending)resize()'),draw=frame.indexOf('renderWorld(focus(),clock)'),reveal=frame.indexOf("document.body.classList.remove('startup')");
 assert(adjust>=0&&adjust<resize&&resize<draw&&draw<reveal);
 assert.match(frame,/startupFrames<3&&\+\+startupFrames===3/);
 assert.match(html,/addEventListener\('resize',\(\)=>\{resizePending=true\}\)/);
 assert.match(html,/#view\{cursor:grab;transition:opacity .32s ease-out\}/);
 assert.match(html,/@media\(prefers-reduced-motion:reduce\)\{#view\{transition:none\}\}/);
});

test('pause side rails are hidden by default but can be expanded while the guide stays visible',()=>{
 assert.match(html,/grid-template-areas:"left controls right"/);
 assert.match(html,/grid-template-areas:"left right" "controls controls"/);
 const menu=extract('}else if(mode===\'pause\'){','}else if(mode===\'map\'){');
 assert.match(menu,/pause-left[\s\S]*gameActionButtons\(\)/);
 assert.match(menu,/pause-right[\s\S]*settingsActionButtons\(\)/);
 const branch=menu.slice(menu.indexOf('const mapping='));
 const ctx=vm.createContext({pauseActionsOpen:false,save:{claimed:[],jobs:[0]},button:(text,act)=>'<button data-do="'+act+'">'+text+'</button>',gameActionButtons:()=>'<button>Call Car</button>',settingsActionButtons:()=>'<button>Test Tornado</button>',html:''});
 vm.runInContext(branch,ctx);
 assert.match(ctx.html,/Show menu actions/);assert.match(ctx.html,/Controls guide/);assert.match(ctx.html,/Resume/);
 assert.doesNotMatch(ctx.html,/pause-rail|Call Car|Test Tornado/);
 const expanded=vm.createContext({...ctx,pauseActionsOpen:true});vm.runInContext(branch,expanded);ctx.html=expanded.html;
 assert.match(ctx.html,/Hide menu actions/);assert.match(ctx.html,/pause-left[\s\S]*Call Car/);assert.match(ctx.html,/pause-right[\s\S]*Test Tornado/);
 assert.match(html,/if\(view==='pause'&&mode!=='pause'\)pauseActionsOpen=false/);
 assert.match(html,/if\(a==='pauseActions'&&mode==='pause'\)\{pauseActionsOpen=!pauseActionsOpen;show\('pause'\)/);
 const left=extract('function gameActionButtons','function settingsActionButtons');
 const right=extract('function settingsActionButtons','let testControlsVisible');
 for(const label of ['Resume','Back to main screen','Back to Arcade','Multiplayer','City map','Call Car','Call Aero Manta','Auto Ride Manta','Recover car','Ride Vomit Comet'])assert(left.includes(label),label);
 for(const label of ['Edit character','Edit plate','Weather:','Graphics:','Test Tornado','Test Solar Eclipse','Test Lunar Eclipse','Mute','Fullscreen','Save offline copy'])assert(right.includes(label),label);
});

test('live rails retain menu actions, update only on changes, and can be hidden without pausing',()=>{
 const els={},calls=[],writes={};
 const by=id=>els[id]??=( {hidden:false, classList:{toggle:(...a)=>calls.push(a)},setAttribute:(...a)=>calls.push(a),set innerHTML(v){writes[id]=(writes[id]||0)+1;this.html=v}} );
 const ctx=vm.createContext({by,mode:'',button:(t,a,p,d)=>'<button '+(d?'disabled ':'')+'data-do="'+a+'">'+t+'</button>',actions:(...a)=>a.join(''),vehicleCallBlocked:()=>ctx.blocked,blocked:false,hoverAuto:false,hoverRiding:false,job:null,heat:0,ferrisRide:null,weatherLabels:{clear:'Clear',rain:'Rain'},weatherMode:'clear',graphicsLabels:{ultra:'Ultra'},graphicsMode:'ultra',testTornado:null,activeEclipseTest:()=>ctx.eclipse,eclipse:null,save:{mute:false},location:{protocol:'https:'},menuAction:a=>calls.push(a)});
 vm.runInContext(extract('function gameActionButtons','let selection=0,pauseActionsOpen=false;'),ctx);
 const run=s=>vm.runInContext(s,ctx);
 run('updateTestControls();updateTestControls()');assert.deepEqual(writes,{testLeft:1,testRight:1});
 assert.match(els.testLeft.html,/data-do="hideTest"/);assert.match(els.testRight.html,/Test Solar Eclipse/);
 ctx.blocked=true;ctx.weatherMode='rain';ctx.eclipse={kind:'lunar'};run('updateTestControls()');
 assert.match(els.testLeft.html,/disabled data-do="callCar"/);assert.match(els.testRight.html,/Weather: Rain/);assert.match(els.testRight.html,/Stop Lunar Eclipse/);
 run("liveTestAction('weather');liveTestAction('hideTest')");assert(calls.includes('weather'));assert(!calls.includes('hideTest'));assert(els.testLeft.hidden&&els.testRight.hidden);
 run('setTestControls(true)');assert(!els.testLeft.hidden&&!els.testRight.hidden);
 ctx.mode='pause';run("liveTestAction('weather')");assert.equal(calls.filter(a=>a==='weather').length,1);
 assert.match(html,/<div id="hud" class="test-controls">/);
});
test('in-place HUD setting changes do not enter pause',()=>{
 const menu=extract('function menuAction(a){','panel.onclick=');
 for(const action of ['graphics','weather','sound']){
  const line=menu.split('\n').find(l=>l.includes("if(a==='"+action+"')"));
  assert.match(line,/if\(mode==='pause'\)show\('pause'\)/);
 }
});

test('tornado debris has independent random sizes from tiny fragments to large chunks',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(extract('function tornadoDebrisSize','function makeTornadoDebris'),ctx);
 const attr={array:new Float32Array(1000),needsUpdate:false};
 let i=0;ctx.attr=attr;ctx.random=()=>(i+++.5)/1000;
 vm.runInContext('randomizeTornadoDebris(attr,random)',ctx);
 assert(attr.needsUpdate);assert(attr.array[0]>.17&&attr.array[0]<.2);
 assert(attr.array[999]>6.9&&attr.array[999]<=7);
 assert.equal(attr.array.filter(v=>v<1.1).length,700);
 assert.equal(attr.array.filter(v=>v>=1.1&&v<3.5).length,240);
 assert.equal(attr.array.filter(v=>v>=3.5).length,60);
 const make=extract('function makeTornadoDebris','const tornadoDebris=makeTornadoDebris');
 assert.match(make,/g.setAttribute\('debrisSize',sizes\)/);
 assert.match(make,/attribute float debrisSize/);
 assert.match(make,/gl_PointSize=clamp\(debrisSize\*/);
 // The screen-space size update is performed only when the storm ID changes.
 const updates=[];
 const obj={geometry:{getAttribute:()=>attr},material:{uniforms:{center:{value:{set(){}}},time:{},viewport:{},strength:{}}}};
 Object.assign(ctx,{tornadoDebris:obj,tornadoFunnel:obj,activeTornado:{id:'storm1',x:0,z:0,t:.5},renderer:{domElement:{height:720}},sin:Math.sin,PI:Math.PI,randomizeTornadoDebris:a=>updates.push(a)});
 vm.runInContext(extract('let tornadoDebrisEvent=null','// The wheel and gondolas'),ctx);
 vm.runInContext('updateTornadoVisual(1);updateTornadoVisual(2)',ctx);assert.equal(updates.length,1);
 ctx.activeTornado={id:'storm2',x:0,z:0,t:.5};vm.runInContext('updateTornadoVisual(3)',ctx);assert.equal(updates.length,2);
 ctx.activeTornado=null;vm.runInContext('updateTornadoVisual(4)',ctx);assert.equal(obj.visible,false);
});
