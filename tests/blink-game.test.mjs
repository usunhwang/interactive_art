import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const source=stripTypeScriptTypes(readFileSync(new URL('../src/blink-game.ts',import.meta.url),'utf8')).replace('export class BlinkGame','class BlinkGame')
const BlinkGame=runInNewContext(`${source}; BlinkGame`)
function setup(random=()=>.5) {
  const game=new BlinkGame(random)
  game.start()
  game.updateEyes(.9,.9,0)
  game.updateEyes(.9,.9,50)
  assert.equal(game.phase,'playing')
  return game
}
function eyes(game,value,at) { game.updateEyes(value,value,at);game.updateEyes(value,value,at+50) }

test('Start waits for a confirmed closure; an initially open face gives no points',()=>{
  const g=new BlinkGame();g.start()
  eyes(g,.1,0)
  assert.equal(g.phase,'armed');assert.equal(g.score,0)
  eyes(g,.9,100)
  assert.equal(g.phase,'playing');assert.equal(g.score,0)
})
test('Each closed-to-open transition adds one point, holding eyes open adds none',()=>{
  const g=setup()
  eyes(g,.1,100);eyes(g,.1,200)
  assert.equal(g.score,1);assert.equal(g.phase,'playing')
  eyes(g,.9,300);eyes(g,.1,400)
  assert.equal(g.score,2)
})
test('Both eyes open ends the round and includes the final opening in the score',()=>{
  const g=setup(()=>0)
  for(let t=150;t<=800;t+=50)g.updateEyes(.9,.9,t)
  g.tick(850)
  assert.equal(g.characterOpen,true)
  eyes(g,.1,900)
  assert.equal(g.phase,'over');assert.equal(g.score,1)
  eyes(g,.9,1000);eyes(g,.1,1100)
  assert.equal(g.score,1)
})
test('Character opening while the player is already open also ends the round',()=>{
  const g=setup(()=>0)
  eyes(g,.1,100)
  for(let t=250;t<=900;t+=50)g.updateEyes(.1,.1,t)
  assert.equal(g.phase,'over');assert.equal(g.score,1)
})
test('Every switch draws a fresh duration within the requested range',()=>{
  const samples=[0,.999999,.25,.75,0,.9]
  let calls=0
  const g=setup(()=>samples[(calls++)%samples.length])
  assert.equal(g.deadline-50,800)
  for(let cycle=0;cycle<20;cycle++) {
    const previousDeadline=g.deadline
    for(let t=g.seenAt+100;t<previousDeadline;t+=100)g.updateEyes(.9,.9,t)
    g.updateEyes(.9,.9,previousDeadline)
    const duration=g.deadline-previousDeadline
    assert.ok(duration>=(g.characterOpen?400:800))
    assert.ok(duration<=(g.characterOpen?1500:2500))
  }
  assert.equal(calls,21)
})
test('Face loss pauses timing and requires closed eyes to resume without a free point',()=>{
  const g=setup(),deadline=g.deadline
  g.updateEyes(undefined,undefined,200)
  assert.equal(g.paused,true)
  g.tick(5000)
  assert.equal(g.deadline,deadline)
  eyes(g,.1,5050)
  assert.equal(g.paused,true);assert.equal(g.score,0)
  eyes(g,.9,5200)
  assert.equal(g.paused,false);assert.equal(g.score,0)
  assert.equal(g.deadline,deadline+5250-200)
})
test('A stalled camera pauses and uncertain eyelid values do not add points',()=>{
  const g=setup()
  eyes(g,.45,100)
  assert.equal(g.score,0);assert.equal(g.eye,'closed')
  g.tick(900)
  assert.equal(g.paused,true)
})
test('Judgement uses character state at capture time, even if the result arrives later',()=>{
  const g=setup(()=>0)
  for(let t=150;t<850;t+=50)g.updateEyes(.9,.9,t)
  g.tick(850)
  assert.equal(g.characterOpen,true)
  eyes(g,.1,770)
  assert.equal(g.phase,'playing');assert.equal(g.score,1)
})
test('Restart clears final score, character state, and eye history',()=>{
  const g=setup();eyes(g,.1,100)
  g.start()
  assert.equal(g.phase,'armed');assert.equal(g.score,0)
  assert.equal(g.characterOpen,false);assert.equal(g.eye,'unknown')
  g.reset();assert.equal(g.phase,'idle')
})
