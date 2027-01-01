import assert from 'node:assert/strict';import fs from 'fs';
const W=new URL('..', import.meta.url).pathname;const U=await import('file://'+W+'js/util.js'),M=await import('file://'+W+'js/model.js'),A=await import('file://'+W+'js/api.js');
const j=f=>JSON.parse(fs.readFileSync(W+'data/'+f));M.setReference(j('airports.json'),j('airlines.json'));
const iso=t=>new Date(t).toISOString();
assert.equal(iso(U.localToUtc('2027-07-01','09:30','Europe/London')),'2027-07-01T08:30:00.000Z');
assert.equal(iso(U.localToUtc('2027-01-01','09:30','Asia/Taipei')),'2027-01-01T01:30:00.000Z');
assert.equal(iso(U.localToUtc('2027-03-28','03:30','Europe/London')),'2027-03-28T02:30:00.000Z');
assert.equal(iso(U.localToUtc('2027-03-14','23:00','America/New_York')),'2027-03-15T03:00:00.000Z');
assert.ok(Math.abs(M.km(M.ap('LHR'),M.ap('JFK'))-5540)<20);
assert.equal(M.parseNo('ba 0117').no,'BA117');assert.equal(M.parseNo('BAW117').no,'BA117');assert.equal(M.parseNo('U28001').cs,'EZY8001');assert.equal(M.parseNo('6E 23').al,'6E');assert.equal(M.parseNo('hello'),null);
assert.equal(U.spanMin('00:12:30'),12);assert.equal(U.spanMin('-00:03:00'),-3);assert.equal(U.unb64(U.b64('日本 é')),'日本 é');
const now=Date.now(),mk=(no,a,b,s,m,o={})=>({...M.clean({no,dep:{iata:a,sched:now+s*6e4},arr:{iata:b,sched:now+(s+m)*6e4}}),...o});
assert.equal(M.phase(mk('BA1','LHR','JFK',600,400)),'scheduled');assert.equal(M.phase(mk('BA1','LHR','JFK',-100,400)),'air');assert.equal(M.phase(mk('BA1','LHR','JFK',-600,400)),'landed');
assert.equal(M.phase(mk('BA1','LHR','JFK',-30,400,{source:'api',status:'Boarding',updated:now})),'boarding');
const a=mk('BA1','LHR','AMS',0,80),b=mk('KL2','AMS','JFK',140,480);let c=M.connection(a,b);assert.equal(c.gap,60);assert.equal(c.c,'warn');assert.equal(M.connection(b,a),null);
// A schedule record in the provider's documented shape
const t=(u)=>({utc:u,local:u}),rec={number:'BA 117',callSign:'BAW117',status:'Expected',codeshareStatus:'IsOperator',departure:{airport:{iata:'LHR',icao:'EGLL'},scheduledTime:t('2027-01-02 08:25Z'),revisedTime:t('2027-01-02 08:55Z'),terminal:'5',gate:'B36'},arrival:{airport:{icao:'KJFK'},scheduledTime:t('2027-01-02 16:20Z'),terminal:'8',baggageBelt:'4'},aircraft:{reg:'G-AAAA',modeS:'400000',model:'Boeing 777'},airline:{iata:'BA'}};
const f=A.fromAdb(rec);assert.equal(f.arr.iata,'JFK');assert.equal(M.delay(f.dep),30);assert.equal(iso(f.dep.sched),'2027-01-02T08:25:00.000Z');
const g=structuredClone(f);g.dep.gate='C61';g.status='Canceled';assert.deepEqual(M.diff(f,g).map(x=>x.t),['BA117 is cancelled','BA117 departure gate changed from B36 to C61']);
f.seat='1A';f.pnr='SECRET';f.notes='private';assert.ok(!/SECRET|private|1A/.test(JSON.stringify(M.shareable(f))));
const r=M.fromCsv(M.toCsv([f]));assert.equal(r.flights[0].dep.sched,f.dep.sched);assert.equal(r.flights[0].arr.sched,f.arr.sched);assert.equal(r.flights[0].dep.rev,f.dep.rev);
const q=M.fromCsv('Date,Airline,Flight,From,To\n2025-03-01,BAW,117,LHR,JFK\nbad,row,x,y,z\n');assert.equal(q.flights[0].no,'BA117');assert.deepEqual(q.bad,[3]);
const ic=M.fromIcs(M.toIcs([f]));assert.equal(ic.flights[0].dep.sched,M.depT(f));assert.equal(ic.flights[0].arr.iata,'JFK');
assert.equal(M.clean({no:'BA1',dep:{iata:'<b>'},arr:{}}),null);assert.equal(M.clean({...f,ac:{img:'javascript:alert(1)'}}).ac.img,undefined);
const L=M.logbook([mk('BA1','LHR','JFK',-9000,400,{}),mk('BA2','JFK','LHR',-5000,400)]);assert.equal(L.n,2);assert.equal(L.routes[0][1],2);assert.equal(L.countries.length,2);
const o=M.outlook({...mk('BA1','LHR','JFK',60,400),inbound:{no:'BA9',from:'MAD',arr:{at:now+50*6e4}}});assert.equal(o.head,'Delay likely');
// Requests, against a stubbed provider
let calls=[];globalThis.fetch=async(u,i)=>{calls.push([u,i.headers]);return{ok:true,status:200,json:async()=>[rec]}};A.cfg.key='k';
assert.equal((await A.byNumber('BA117','2027-01-02'))[0].no,'BA117');assert.match(calls[0][0],/flights\/number\/BA117\/2027-01-02\?/);assert.ok(!calls[0][0].includes('key'));
// Account merge
const {merge:mg,stable,hash}=await import('file://'+W+'js/sync.js');
const J=(o)=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,stable(v)])),B=o=>Object.fromEntries(Object.entries(J(o)).map(([k,v])=>[k,hash(v)]));
let m=mg(J({'f:a':{x:1},'f:b':{x:1}}),{}, {});assert.equal(Object.keys(m.push).length,2);
m=mg(J({'f:a':{x:1}}),B({'f:a':{x:1},'f:b':{x:2}}),J({'f:a':{x:1},'f:b':{x:2}}));assert.equal(m.push['f:b'],null);assert.ok(!('f:b' in m.out)); // deleted here
m=mg(J({'f:a':{x:1},'f:b':{x:2}}),B({'f:a':{x:1},'f:b':{x:2}}),J({'f:a':{x:1}}));assert.deepEqual(m.push,{});assert.ok(!('f:b' in m.out)); // deleted elsewhere
m=mg(J({'f:a':{x:1,updated:5}}),B({'f:a':{x:0}}),J({'f:a':{x:2,updated:9}}));assert.equal(JSON.parse(m.out['f:a']).x,2); // newer reading wins
m=mg(J({'s:key':'','s:unit':'km'}),{},J({'s:key':'K','s:unit':'mi'}));assert.equal(m.out['s:key'],'"K"');assert.equal(m.out['s:unit'],'"mi"');
m=mg(J({'s:key':'K'}),{},J({'s:key':''}));assert.equal(m.push['s:key'],'"K"');
m=mg(J({stars:['LHR']}),{},J({stars:['TPE']}));assert.deepEqual(JSON.parse(m.out.stars),['TPE','LHR']);
console.log('unit ok');
