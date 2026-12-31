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

test('pause game actions and settings are separate left and right side rails with responsive controls guide',()=>{
 assert.match(html,/grid-template-areas:"left controls right"/);
 assert.match(html,/grid-template-areas:"left right" "controls controls"/);
 const menu=extract('}else if(mode===\'pause\'){','}else if(mode===\'map\'){');
 assert.match(menu,/pause-left[\s\S]*gameActionButtons\(\)/);
 assert.match(menu,/pause-right[\s\S]*settingsActionButtons\(\)/);
 const left=extract('function gameActionButtons','function settingsActionButtons');
 const right=extract('function settingsActionButtons','let testControlsVisible');
 for(const label of ['Resume','Back to main screen','Back to Arcade','Multiplayer','City map','Call Car','Call Aero Manta','Auto Ride Manta','Recover car','Ride Vomit Comet'])assert(left.includes(label),label);
 for(const label of ['Edit character','Edit plate','Weather:','Graphics:','Test Tornado','Test Solar Eclipse','Test Lunar Eclipse','Mute','Fullscreen','Save offline copy'])assert(right.includes(label),label);
});

test('live rails share pause actions, update only on changes, and can be hidden without pausing',()=>{
 const els={},calls=[],writes={};
 const by=id=>els[id]??=( {hidden:false, classList:{toggle:(...a)=>calls.push(a)},setAttribute:(...a)=>calls.push(a),set innerHTML(v){writes[id]=(writes[id]||0)+1;this.html=v}} );
 const ctx=vm.createContext({by,mode:'',button:(t,a,p,d)=>'<button '+(d?'disabled ':'')+'data-do="'+a+'">'+t+'</button>',actions:(...a)=>a.join(''),vehicleCallBlocked:()=>ctx.blocked,blocked:false,hoverAuto:false,hoverRiding:false,job:null,heat:0,ferrisRide:null,weatherLabels:{clear:'Clear',rain:'Rain'},weatherMode:'clear',graphicsLabels:{ultra:'Ultra'},graphicsMode:'ultra',testTornado:null,activeEclipseTest:()=>ctx.eclipse,eclipse:null,save:{mute:false},location:{protocol:'https:'},menuAction:a=>calls.push(a)});
 vm.runInContext(extract('function gameActionButtons','let selection=0;'),ctx);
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
