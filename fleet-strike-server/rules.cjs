const classes = ['Carrier','Battleship','Cruiser','Submarine','Patrol boat'];
const lengthById = [5,4,3,3,2];
const sprites = ['24 0 1206 306','20 311 1218 290','104 605 1053 211','108 818 1006 205','318 1026 619 214'];
const letters = 'ABCDEFGHIJ';
const row = i => Math.floor(i/10);
const col = i => i%10;
const ref = i => letters[row(i)] + (col(i)+1);
const random = array => array[Math.floor(Math.random()*array.length)];
const indexes = Array.from({length:100},(_,i)=>i);
function area(i, radius=1) {
 return indexes.filter(v=>Math.abs(row(i)-row(v))<=radius && Math.abs(col(i)-col(v))<=radius);
}
function makeFleet(preset=false) {
 const fleet = {ships:[],shots:new Set(),map:Array(100).fill(-1),hits:0};
 const clear = new Set(indexes);
 const start = [[11,1],[18,10],[44,1],[51,10],[76,1]];
 for (const [id,length] of lengthById.entries()) {
  const choices=[];
  for(const i of clear) {
   for(const step of [1,10]){
    if(preset && (start[id][0]!==i || start[id][1]!==step)) continue;
    if((step===1?col(i):row(i))+length>10) continue;
    const cells=Array.from({length},(_,k)=>i+k*step);
    if(cells.every(c=>clear.has(c))) choices.push({cells,id,vertical:step===10,damage:0,dead:false});
   }
  }
  if(!choices.length) return makeFleet();
  const ship=random(choices);
  for(const c of ship.cells) {
   fleet.map[c]=id;
   for(const k of area(c)) clear.delete(k);
  }
  fleet.ships.push(ship);
 }
 return fleet;
}
function strike(fleet,i) {
 if(fleet.shots.has(i) || !indexes.includes(i)) return null;
 fleet.shots.add(i);
 const ship=fleet.ships[fleet.map[i]];
 if(ship) {
  fleet.hits++;
  ship.damage++;
  ship.dead=ship.damage===ship.cells.length;
 }
 return {i,ship,hit:!!ship,sunk:!!ship?.dead,won:fleet.ships.every(s=>s.dead)};
}
// Targeting takes only reported hit positions and fired coordinates as inputs.
function computerAim(shots,wounds) {
 const available=indexes.filter(i=>!shots.has(i));
 const near=new Set(), ends=new Set();
 for(const i of wounds){
  for(const j of available){
   if(Math.abs(col(i)-col(j))+Math.abs(row(i)-row(j))!==1) continue;
   near.add(j);
   const prev=i+(i-j);
   if(wounds.has(prev) && Math.abs(col(prev)-col(i))+Math.abs(row(prev)-row(i))===1) ends.add(j);
  }
 }
 if(near.size && Math.random()<.88) return random(Array.from(ends.size?ends:near));
 return random(available);
}
function sweep(fleet,i){
 const cells=area(i);
 return {cells,count:cells.filter(c=>!fleet.shots.has(c) && fleet.map[c]!==-1).length};
}
module.exports={makeFleet, strike, sweep};
