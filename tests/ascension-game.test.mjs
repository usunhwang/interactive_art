import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
const source=stripTypeScriptTypes(readFileSync(new URL('../src/ascension-game.ts',import.meta.url),'utf8')).replaceAll('export class','class').replaceAll('export const','const').replaceAll('export function','function')
const {AscensionGame,bodyTargets}=runInNewContext(source+';({AscensionGame,bodyTargets})')
const pose=Array.from({length:33},()=>({x:.5,y:.8,visibility:1}))
pose[0]={x:.5,y:.25,visibility:1};pose[11]={x:.7,y:.45,visibility:1};pose[12]={x:.3,y:.45,visibility:1}
const hand=p=>Array.from({length:21},()=>({...p}))
const targets=bodyTargets(pose).targets
test('Requires head, chest, anatomical left shoulder, right shoulder, then upright prayer',()=>{
  const g=new AscensionGame();let now=0
  const hold=(hands,duration)=>{let done=false;for(let t=0;t<=duration;t+=50)done=g.update(pose,hands,now+t)||done;now+=duration+50;return done}
  hold([hand(targets[2])],500);assert.equal(g.step,0)
  for(let i=0;i<4;i++){hold([hand(targets[i])],400);assert.equal(g.step,i+1)}
  const a=hand(targets[1]),b=hand(targets[1]);
  hold([a,b],800);assert.equal(g.step,4)
  a[0].y+=.12;b[0].y+=.12
  assert.equal(hold([a,b],700),true);assert.equal(g.step,5)
  assert.equal(hold([a,b],700),false)
  g.reset();assert.equal(g.step,0)
})
test('Brief touches, missing body and long frame gaps cannot complete a hold',()=>{
  const g=new AscensionGame(),h=[hand(targets[0])]
  g.update(pose,h,0);g.update(pose,h,150);assert.equal(g.step,0)
  g.update([],h,200);g.update(pose,h,300);g.update(pose,h,500);assert.equal(g.step,0)
  g.update(pose,h,1000);assert.equal(g.step,0)
  const hidden=pose.map(p=>({...p,visibility:.1}));assert.equal(bodyTargets(hidden),undefined)
})
