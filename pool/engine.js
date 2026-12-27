'use strict';
const W=1000,H=500,R=13,POCKET=28,DT=1/180,colors=['#f2f0dc','#f4ca2f','#2659db','#d73130','#823ca4','#e68127','#20864e','#94262d','#161c22','#f4ca2f','#2659db','#d73130','#823ca4','#e68127','#20864e','#94262d'];
const pockets=[[0,0],[W/2,-2],[W,0],[0,H],[W/2,H+2],[W,H]].map(([x,y])=>({x,y}));

function createGame(playerNames=['Player 1','Player 2']){
let balls=[],turn=0,groups=[null,null],openBreak=true,moving=false,placement=false,over=false,shot=null,status='',winner=null,events=[];
const names=()=>playerNames,groupOf=n=>n>=1&&n<=7?'solid':n>=9?'stripe':null,other=g=>g==='solid'?'stripe':'solid',cue=()=>balls[0],remaining=g=>balls.filter(b=>!b.sunk&&groupOf(b.n)===g).length;
function poolSound(kind,strength=1){if(events.length<32)events.push([kind,Math.max(.12,Math.min(1,strength))]);}
function rack(){balls=[{n:0,x:245,y:250,vx:0,vy:0,sunk:false}];const order=[1,11,4,12,8,2,5,9,7,14,3,10,6,13,15];let k=0;for(let row=0;row<5;row++)for(let col=0;col<=row;col++)balls.push({n:order[k++],x:745+row*(R*1.76),y:250+(col-row/2)*(R*2+.4),vx:0,vy:0,sunk:false});turn=0;groups=[null,null];openBreak=true;moving=placement=over=false;shot=null;status='Aim at the rack and shoot to break.';winner=null;events=[];}

function shoot(a,p){if(over||moving||placement||!Number.isFinite(a)||!Number.isFinite(p)||p<8||p>100)return false;let b=cue();if(b.sunk)return false;shot={first:null,potted:[],rail:false,break:openBreak,eligible:groups[turn]!==null&&remaining(groups[turn])===0};let v=190+10.7*p;poolSound('cue',.4+p/150);b.vx=Math.cos(a)*v;b.vy=Math.sin(a)*v;moving=true;status=names()[turn]+' shoots…';return true;}
function sink(b){if(b.sunk)return;poolSound('pocket',Math.min(1,.35+Math.hypot(b.vx,b.vy)/700));b.sunk=true;b.vx=b.vy=0;shot?.potted.push(b.n)}
function isMouth(x,y){return Math.abs(x-W/2)<POCKET*1.07||x<POCKET*.94||x>W-POCKET*.94}
function simulate(dt){for(let b of balls){if(b.sunk)continue;b.x+=b.vx*dt;b.y+=b.vy*dt;let drag=Math.max(0,1-1.0*dt);b.vx*=drag;b.vy*=drag;if(Math.hypot(b.vx,b.vy)<5)b.vx=b.vy=0;
 if(pockets.some(p=>Math.hypot(b.x-p.x,b.y-p.y)<POCKET*.84)){sink(b);continue;}
 let hit=false;if(b.x<R){if(b.y<POCKET*.94||b.y>H-POCKET*.94){sink(b);continue}b.x=R;b.vx=Math.abs(b.vx)*.78;hit=true}if(b.x>W-R){if(b.y<POCKET*.94||b.y>H-POCKET*.94){sink(b);continue}b.x=W-R;b.vx=-Math.abs(b.vx)*.78;hit=true}if(b.y<R){if(isMouth(b.x,b.y)){sink(b);continue}b.y=R;b.vy=Math.abs(b.vy)*.78;hit=true}if(b.y>H-R){if(isMouth(b.x,b.y)){sink(b);continue}b.y=H-R;b.vy=-Math.abs(b.vy)*.78;hit=true}if(hit){poolSound('rail',Math.min(1,Math.hypot(b.vx,b.vy)/400));if(shot&&shot.first!==null)shot.rail=true;}}
 for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){let a=balls[i],b=balls[j];if(a.sunk||b.sunk)continue;let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d>R*2||d<.000001)continue;let nx=dx/d,ny=dy/d,overlap=2*R-d; a.x-=nx*overlap*.5;a.y-=ny*overlap*.5;b.x+=nx*overlap*.5;b.y+=ny*overlap*.5;let v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(v<=0)continue;if(v>10)poolSound('ball',Math.min(1,v/650));if(shot&&shot.first===null&&(a.n===0||b.n===0))shot.first=a.n===0?b.n:a.n;let impulse=v*.97;a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny;}
 if(moving&&balls.every(b=>b.sunk||Math.hypot(b.vx,b.vy)<5)){for(let b of balls)b.vx=b.vy=0;endShot();}}
function emptySpot(x,y,ignore=0){return x>R+2&&x<W-R-2&&y>R+2&&y<H-R-2&&!pockets.some(p=>Math.hypot(p.x-x,p.y-y)<POCKET+R)&&!balls.some(b=>!b.sunk&&b.n!==ignore&&Math.hypot(x-b.x,y-b.y)<R*2+1)}
function spot(x,y,ignore=0){for(let radius=0;radius<470;radius+=18)for(let a=0;a<Math.PI*2;a+=Math.PI/8){let px=x+radius*Math.cos(a),py=y+radius*Math.sin(a);if(emptySpot(px,py,ignore))return [px,py]}return [200,250]}
function win(player,reason){poolSound('win',1);over=true;moving=false;placement=false;status=names()[player]+' wins!';winner={player,reason};}
function endShot(){moving=false;let s=shot;shot=null;if(!s)return;let scratch=s.potted.includes(0),potted=s.potted.filter(n=>n!==0),first=s.first,gr=groups[turn],firstLegal=first!==null&&(s.break||gr?(s.break|| (s.eligible?first===8:groupOf(first)===gr)):first!==8);let foul=scratch||!firstLegal||(!potted.length&&!s.rail);if(potted.includes(8)){if(s.break){let b=balls.find(b=>b.n===8);[b.x,b.y]=spot(745,250,8);b.sunk=false;potted=potted.filter(n=>n!==8)}else{win(s.eligible&&!foul?turn:1-turn,s.eligible&&!foul?'The 8-ball is in!':'The 8-ball was pocketed too early or on a foul.');return}}
 if(!s.break&&!foul&&!gr){let chosen=potted.find(n=>groupOf(n));if(chosen){groups[turn]=groupOf(chosen);groups[1-turn]=other(groups[turn]);gr=groups[turn]}}
 let stay=!foul&&(s.break?potted.length>0:(gr?potted.some(n=>groupOf(n)===gr):potted.some(n=>groupOf(n))));openBreak=false;if(!stay)turn=1-turn;
 if(foul){placement=true;let b=cue();[b.x,b.y]=spot(245,250);b.sunk=false;status=(scratch?'Scratch!':'Foul!')+' '+names()[turn]+' has ball in hand.'}
 else status=names()[turn]+(stay?' continues.':' to shoot.')+(groups[turn]&&remaining(groups[turn])===0?' Sink the 8-ball.':'');
 }
function place(x,y){if(!placement||!Number.isFinite(x)||!Number.isFinite(y)||!emptySpot(x,y))return false;Object.assign(cue(),{x,y,sunk:false,vx:0,vy:0});placement=false;status=names()[turn]+' to shoot.';return true;}

function tick(steps=6){for(let i=0;i<steps&&moving;i++)simulate(DT);}
function snapshot(){let sounds=events;events=[];return {balls:balls.map(({n,x,y,vx,vy,sunk})=>({n,x:+x.toFixed(3),y:+y.toFixed(3),vx:+vx.toFixed(3),vy:+vy.toFixed(3),sunk})),turn,groups:[...groups],openBreak,moving,placement,over,status,winner,sounds};}
rack();
return {rack,shoot,place,tick,snapshot,get turn(){return turn},get moving(){return moving},get over(){return over},get placement(){return placement}};
}
module.exports={createGame,DT};
