import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,join,command,snapshot,seat} from '../server/room.mjs';

const options = {color:'b',clock:'300+5',hall:'B'};
test('only two private seats, names never confer access',()=>{
  const r=createRoom('code','host',options,0);
  assert.equal(seat(r,undefined),undefined);
  assert.throws(()=>join(r,undefined,1));
  assert.equal(join(r,'guest',1),'w');
  assert.equal(join(r,'host',1),'b');
  assert.throws(()=>join(r,'third',1));
  assert.throws(()=>join(r,'host',1800000));
  for(const side of ['b','w']) command(r,side,{type:'name',name:'Merlin',round:0},1,[]);
  assert.equal(seat(r,'Merlin'),undefined);
  assert.ok(!JSON.stringify(snapshot(r,'w',['w'],1)).includes('host'));
  assert.throws(()=>command(r,'b',{type:'name',name:'<tag>',round:0},1,[]));
  command(r,'w',{type:'leave',round:0},2,[]);
  assert.equal(join(r,'third',3),'w');
});
test('invalid room parameters rejected',()=>{
  for(const bad of [{color:'x'},{clock:'1+1'},{hall:'test'}])
    assert.throws(()=>createRoom('code','host',{...options,...bad},0));
});
