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
 const left=menu.slice(menu.indexOf('class="pause-rail pause-left"'),menu.indexOf('class="pause-controls"'));
 const right=menu.slice(menu.indexOf('class="pause-rail pause-right"'));
 for(const label of ['Resume','Back to main screen','Back to Arcade','Multiplayer','City map','Call Car','Call Aero Manta','Auto Ride Manta','Recover car','Ride Vomit Comet'])assert(left.includes(label),label);
 for(const label of ['Edit character','Edit plate','Weather:','Graphics:','Test Tornado','Test Solar Eclipse','Test Lunar Eclipse','Mute','Fullscreen','Save offline copy'])assert(right.includes(label),label);
});
