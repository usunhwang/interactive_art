import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const source = stripTypeScriptTypes(readFileSync(new URL('../src/rubber-game.ts',import.meta.url),'utf8')).replace(/export /g,'')
const { RubberGame, rubberRadius, rubberWeight } = runInNewContext(`${source}; ({RubberGame,rubberRadius,rubberWeight})`)
const face = [{x:100,y:100},{x:300,y:100},{x:300,y:400},{x:100,y:400}]
const hand = (x,y,ratio=.15,id='Left') => ({id,point:{x,y},ratio})

test('A fresh pinch must begin on the face; a held outside pinch cannot slide into a grab',()=>{
  const g = new RubberGame()
  g.input([hand(50,250)],face,0)
  g.input([hand(150,250)],face,16)
  assert.equal(g.heldBy,undefined)
  g.input([hand(150,250,.6)],face,32)
  g.input([hand(150,250)],face,48)
  assert.equal(g.heldBy,'Left')
  assert.equal(g.anchor.x,150)
})

test('The captured point follows a pull outside the face, with pinch hysteresis and hand ownership',()=>{
  const g = new RubberGame()
  g.input([hand(150,250)],face,0)
  for(let t=16;t<600;t+=16){g.input([hand(650,80,.36),hand(250,250,.15,'Right')],face,t);g.step(t,.016)}
  assert.equal(g.heldBy,'Left')
  assert.ok(Math.abs(g.offset.x-500)<2)
  assert.ok(Math.abs(g.offset.y+170)<2)
  g.input([hand(650,80,.55)],face,608)
  assert.equal(g.heldBy,undefined)
})

test('Release produces elastic overshoot and settles back without residual displacement',()=>{
  const g = new RubberGame()
  g.input([hand(150,250)],face,0)
  for(let t=16;t<500;t+=16){g.input([hand(400,250)],face,t);g.step(t,.016)}
  g.input([hand(400,250,.8)],face,500)
  let minimum=Infinity
  for(let t=516;t<3500;t+=16){g.step(t,.016);minimum=Math.min(minimum,g.offset.x)}
  assert.ok(minimum < -5,'Spring should bounce past its rest position')
  assert.equal(g.deforming,false)
  assert.equal(g.offset.x,0)
})

test('Lost or stale tracking releases; another hand cannot steal the spring during return',()=>{
  const g = new RubberGame()
  g.input([hand(150,250)],face,0)
  g.input([hand(350,250)],face,16);g.step(16,.016)
  g.input([hand(220,200,.15,'Right')],face,32)
  assert.equal(g.heldBy,undefined)
  g.reset();g.input([hand(150,250)],face,40);g.input([hand(350,250)],face,56)
  g.step(400,10)
  assert.equal(g.heldBy,undefined)
  assert.ok(Number.isFinite(g.offset.x+g.velocity.x))
  g.reset();assert.equal(g.deforming,false)
})

test('Gaussian deformation is smooth, hits the anchor exactly, and remains unfolded for long pulls',()=>{
  const anchor={x:0,y:0}
  for(const pull of [50,250,1000]) {
    const radius=rubberRadius(200,pull,0)
    assert.equal(rubberWeight(anchor,anchor,radius),1)
    let previous=-2000
    for(let x=-1500;x<=2000;x+=2) {
      const displaced=x+pull*rubberWeight({x,y:0},anchor,radius)
      assert.ok(displaced>previous,'The mapping must not turn back and fold')
      previous=displaced
    }
    const left=rubberWeight({x:-.001,y:0},anchor,radius)
    const right=rubberWeight({x:.001,y:0},anchor,radius)
    assert.ok(Math.abs(left-right)<1e-10)
    assert.ok(rubberWeight({x:radius,y:0},anchor,radius)>0)
  }
})
