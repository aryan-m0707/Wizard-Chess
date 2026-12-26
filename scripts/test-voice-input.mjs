import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../public/voice/input.js',import.meta.url),'utf8');
function input(rate=16000,handsFree=true) {
  let Worklet;
  const packets=[], ends=[];
  runInNewContext(source,{sampleRate:rate,Float32Array,registerProcessor:(_,c)=>Worklet=c,
    AudioWorkletProcessor:class {
      port={postMessage(m){if(m instanceof Float32Array) packets.push(m);else if(m.endpointMs) ends.push(m);}};
    }});
  const gate=new Worklet({processorOptions:{handsFree}});
  const run=(ms,value)=>{
    const frame=new Float32Array(128).fill(value);
    for(let i=0;i<ms*rate/1000;i+=128) gate.process([[frame]]);
  };
  return {run,packets,ends,gate};
}
for(const rate of [16000,44100,48000]){
  test('steady noise, silence and isolated clicks go idle at '+rate,()=>{
    const {run,packets,gate}=input(rate);
    run(500,0);run(2,.03);run(1000,0);
    assert.equal(packets.length,0);
    run(3000,.007);
    const sent=packets.length;
    run(7000,.007);
    assert.equal(packets.length,sent);
    assert.equal(gate.streaming,false);
  });
  test('pre-roll, quiet onset, natural pause and final consonant at '+rate,()=>{
    const {run,packets,ends}=input(rate);
    run(450,0);run(50,.0009);run(240,.0036);run(730,0);
    assert.equal(ends.length,0);
    run(300,.03);run(40,.0006);run(1300,0);
    assert.equal(ends.length,1);
    assert.equal(ends[0].discard,false);
    const data=packets.flatMap(x=>Array.from(x));
    for(const v of [.0009,.0036,.03,.0006]) assert.ok(data.includes(Math.fround(v)),String(v));
    assert.ok(data.lastIndexOf(Math.fround(.03))-data.lastIndexOf(Math.fround(.0036))>=16000);
  });
}
test('manual release flushes the final short block before the endpoint',()=>{
  const {gate,run,packets}=input(48000,false);
  run(175,.04);run(30,.001);
  const n=packets.length;
  gate.port.onmessage({data:'flush'});
  assert.equal(packets.length,n+1);
  assert.equal(packets.at(-1).at(-1),Math.fround(.001));
  assert.equal(gate.process([]),false);
});

test('bounded noise margins affect coverage only, while soft words and internal pauses reach the decoder', () => {
  const {run,packets,ends}=input();
  run(200,.012);run(400,.22);run(380,0);run(320,.25);run(200,.015);run(1300,0);
  assert.equal(ends.length,1);
  assert.ok(ends[0].spanMs>=1100 && ends[0].spanMs<1300);
  assert.ok(ends[0].endpointMs<600);
  const data=packets.flatMap(x=>Array.from(x));
  for (const v of [.012,.22,.25,.015]) assert.ok(data.includes(Math.fround(v)));
  assert.ok(data.length<16000*1.95);
  run(200,.003);run(1000,0);
  assert.ok(ends[1].spanMs>=180 && ends[1].endpointMs>=900);
});
