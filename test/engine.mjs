import fs from 'fs'; import assert from 'assert'; import vm from 'vm';
vm.runInThisContext(fs.readFileSync(new URL('../engine.js',import.meta.url),'utf8')); const E=globalThis.Engine;
assert.equal(E.ORDER.length,30); assert.equal(new Set(E.ORDER).size,30); E.ORDER.forEach(i=>assert(E.BY_ID[i]));
assert.equal(E.midi(14),60); assert.equal(E.letter(18),'G'); assert.equal(E.letter(10),'F'); assert.equal(E.midi(28),84);
for(const id of E.ORDER) if(!['t14','b10','b14'].includes(id)||1){const s=E.start(E.fresh()); const r=E.relation(id,s); if(!r&&id[0]=='t') assert(0,id)}
let seed=7; const rng=()=>(seed=(seed*16807)%2147483647)/2147483647;
// learner: rt falls with exposure; forgets a bit overnight; error prob with weak memory
function sim(name,base,learn,days,pre){
  let s=E.start(E.fresh()), now=new Date(2027,2,10,19).getTime(), k={}; E.ORDER.forEach(i=>k[i]=pre?pre(i):0);
  const out=[]; let repeats=0,total=0,maxgap=0;
  if(pre){const res=[];for(const i of E.ORDER){const st=k[i];const right=rng()<.1+.9*st;res.push({id:i,right,ms:base+3500*(1-st)*(.6+rng()*.8)})}E.applyCheck(s,res,now);out.push('check:'+E.active(s).length)}
  for(let d=0;d<days;d++){ const ses=E.Session(s,rng); let t=0,last=null,cnt=0,seen={},news=0,times=[],miss=0;
    while(t<120000){ const q=ses.next(now); assert(E.BY_ID[q.id]); if(q.id===last)repeats++; last=q.id; total++;cnt++; seen[q.id]=1+(seen[q.id]||0);
      if(q.isNew){news++;t+=3000;k[q.id]=Math.max(k[q.id],.35);ses.introduced(q.id);continue}
      const st=k[q.id], right=rng()<.45+.55*Math.min(1,st*1.3), ms=base+3500*(1-st)*(.6+rng()*.8);
      ses.answer(q.id,right,ms,now+t); k[q.id]=Math.min(1,st+learn*(1-st)); t+=ms+300+(right?0:2500); right?times.push(ms):miss++; }
    E.logDay(s,times,miss,now); for(const i in k)k[i]*=.96; now=E.addDays(now,1)+19*36e5;
    if([0,1,2,4,9,19,29].includes(d)) out.push(`d${d+1}: ${cnt}q ${Object.keys(seen).length}uniq max${Math.max(...Object.values(seen))} new${news} active${E.active(s).length} fast${E.NOTES.filter(n=>E.speed(s.items[n.id])=='fast').length} miss${miss} med${Math.round(E.median(times))}`);
  }
  assert.equal(repeats,0,'back-to-back repeat'); console.log('\n'+name); out.forEach(x=>console.log(' ',x));
  const code=E.pack(s), u=E.unpack(code); assert.deepEqual(E.active(u),E.active(s)); assert.equal(E.pack(u),code); console.log('  code length',code.length); return s;
}
sim('beginner',900,.12,30); sim('slow learner',1300,.05,30); sim('knows the middle, uses rhymes',900,.12,30,i=>{const s=E.BY_ID[i].step;return s>4&&s<24?.55:.15});
for(const bad of ['','abc',btoa('[1]'),btoa('[1,[1,2],[],0]'),btoa('{"a":1}')]) assert.throws(()=>E.unpack(bad));
// scheduling
let s=E.start(E.fresh()),t=new Date(2027,2,10,9).getTime(); const D=864e5,gap=[];
for(let i=0;i<7;i++){E.record(s,'t14',true,1000,t); gap.push(Math.round((s.items.t14.due-E.dayStart(t))/D)); t=s.items.t14.due+9*36e5}
console.log('\ngaps when always fast',gap.join()); E.record(s,'t14',false,1000,t); console.log('after a miss: back in',Math.round((s.items.t14.due-E.dayStart(t))/D),'day, level',s.items.t14.level); const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'); assert.equal(/VERSION = (\d+)/.exec(read('app.js'))[1],/first-sight-(\d+)'/.exec(read('sw.js'))[1],'app.js and sw.js must carry the same version'); console.log('all assertions passed');
