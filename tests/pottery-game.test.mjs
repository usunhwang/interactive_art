import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const code=stripTypeScriptTypes(readFileSync(new URL('../src/pottery-game.ts',import.meta.url),'utf8')).replaceAll('export class','class').replaceAll('export function','function')
const {PotteryGame,isFist}=runInNewContext(`${code}; ({PotteryGame,isFist})`)
const pair=(gap=1.2,y=.8,fist=false)=>[{x:-gap/2,y,fist},{x:gap/2,y,fist}]
function step(g,hands,from,to) {for(let t=from;t<=to;t+=40){g.input(hands,t);g.tick(t,.04)}}
function finish(g,from=0){step(g,pair(),from,from+200);step(g,pair(1,.8,true),from+240,from+800)}

test('Idle wheel waits for two open hands touching the clay',()=>{
  const g=new PotteryGame()
  step(g,[],0,100);assert.equal(g.state,'IDLE');assert.equal(g.speed,0)
  step(g,pair().slice(0,1),120,240);assert.equal(g.state,'IDLE')
  step(g,pair(8),280,400);assert.equal(g.state,'IDLE')
  step(g,pair(1,.8,true),440,560);assert.equal(g.state,'IDLE')
  step(g,pair(),600,720);assert.equal(g.state,'SHAPING');assert.ok(g.speed>0 && g.speed<3.4)
})

test('Wider hands smoothly stretch clay; close hands shorten and thicken it',()=>{
  const wide=new PotteryGame(),close=new PotteryGame()
  step(wide,pair(2.4),0,4000);step(close,pair(.5),0,4000)
  assert.ok(wide.height>2.4);assert.ok(close.height<1.1)
  assert.ok(wide.radii[0]<close.radii[0]);assert.ok(wide.opening>.9)
  const g=new PotteryGame();step(g,pair(2.4),0,0)
  assert.ok(g.height>1.65 && g.height<1.8)
})

test('Hand height deforms nearby rings and retains previously shaped curves',()=>{
  const g=new PotteryGame();step(g,pair(.7,.75),0,1000)
  const mid=Math.round(g.contactY*48)
  assert.ok(g.radii[mid]<g.radii[0]-.08)
  const formed=g.radii[mid]
  step(g,[],1040,1500);assert.ok(Math.abs(g.radii[mid]-formed)<.06)
  assert.ok(g.radii.every(r=>r>=.22 && r<=1.08))
})

test('Both fists need a continuous 500ms hold; one fist or stale tracking cancels',()=>{
  const g=new PotteryGame();step(g,pair(),0,80)
  step(g,pair(1,.8,true),120,560);assert.equal(g.state,'SHAPING');assert.ok(g.fistProgress<1)
  const mixed=pair(1,.8,true);mixed[0].fist=false;step(g,mixed,600,600);assert.equal(g.fistProgress,0)
  step(g,pair(1,.8,true),640,880)
  // Resume after an outage without a tick in between: the old hold cannot count.
  step(g,pair(1,.8,true),1200,1440);assert.equal(g.state,'SHAPING')
  step(g,pair(1,.8,true),1480,1720);assert.equal(g.state,'DONE')
})

test('Tracking loss releases contact and gently decelerates the wheel',()=>{
  const g=new PotteryGame();step(g,pair(),0,1000);const speed=g.speed
  g.tick(1400,.05);assert.equal(g.contact,false);assert.equal(g.fistProgress,0);assert.ok(g.speed<speed)
})

test('Done ignores held fists and restarts with fresh clay after a deliberate open-hand return',()=>{
  const g=new PotteryGame();finish(g);assert.equal(g.state,'DONE')
  step(g,pair(1,.8,true),840,3000);assert.equal(g.state,'DONE')
  step(g,pair(),3040,3240);assert.equal(g.state,'DONE')
  step(g,pair(),3280,3320);assert.equal(g.state,'RESTART')
  const since=g.stateSince;g.tick(since+449,.04);assert.equal(g.state,'RESTART')
  g.tick(since+450,.04);assert.equal(g.state,'SHAPING');assert.equal(g.height,1.65)
  assert.ok(g.radii.every(r=>r===.64));assert.equal(g.opening,0);assert.equal(g.fistProgress,0)
})

test('Fist classifier requires four curled fingers and a tucked thumb, independent of rotation',()=>{
  const fist=Array.from({length:21},()=>({x:0,y:0,z:0}))
  for(const [mcp,x] of [[5,-.3],[9,-.1],[13,.1],[17,.3]]) {
    fist[mcp]={x,y:-.5,z:0};fist[mcp+1]={x,y:-.9,z:0};fist[mcp+2]={x,y:-.7,z:.1};fist[mcp+3]={x,y:-.45,z:.1}
  }
  fist[4]={x:0,y:-.4,z:0}
  assert.equal(isFist(fist),true)
  assert.equal(isFist(fist.map(p=>({x:-p.y,y:p.x,z:p.z}))),true)
  const open=fist.map(p=>({...p}));for(const tip of [8,12,16,20])open[tip].y=-1.4
  assert.equal(isFist(open),false)
  const pointing=fist.map(p=>({...p}));pointing[8].y=-1.4;assert.equal(isFist(pointing),false)
  const thumbsUp=fist.map(p=>({...p}));thumbsUp[4]={x:-1,y:-1,z:0};assert.equal(isFist(thumbsUp),false)
  assert.equal(isFist([]),false)
})
