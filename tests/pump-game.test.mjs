import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
const code=stripTypeScriptTypes(readFileSync(new URL('../src/pump-game.ts',import.meta.url),'utf8')).replaceAll('export class','class').replaceAll('export function','function')
const {PumpGame,isOpenPalm}=runInNewContext(`${code}; ({PumpGame,isOpenPalm})`)
const target={x:200,y:400,width:180,travel:100}
const hand=(y,open=true,id='Left',x=200)=>({id,palm:{x,y},open})
function stroke(game,now=100) {
  game.hands([hand(400)],target,now)
  game.hands([hand(445)],target,now+40)
  game.hands([hand(495)],target,now+80)
  game.hands([hand(400)],target,now+120)
}
test('Only an open palm near the pump can start a stroke',()=>{
  const g=new PumpGame();g.start()
  g.hands([hand(400,false)],target,0);g.hands([hand(500,false)],target,50)
  assert.equal(g.air,0);assert.equal(g.count,0)
  g.hands([hand(400,true,'Left',700)],target,100);g.hands([hand(500,true,'Left',700)],target,150)
  assert.equal(g.air,0)
})
test('Belly inflates continuously with downward movement and holding cannot count twice',()=>{
  const g=new PumpGame(()=>1);g.start()
  g.hands([hand(400)],target,0);g.hands([hand(450)],target,40)
  assert.equal(g.pressure,.5);assert.equal(g.air,.5/8);assert.equal(g.count,0)
  g.hands([hand(500)],target,80)
  for(let t=100;t<1000;t+=30)g.hands([hand(500)],target,t)
  assert.equal(g.count,1);assert.equal(g.air,1/8)
})
test('Completed strokes burst on exactly seven or eight pumps',()=>{
  for(const targetCount of [7,8]) {
    const g=new PumpGame(()=>targetCount===7?0:1);g.start()
    for(let i=0;i<targetCount;i++){
      stroke(g,200*i)
      assert.equal(g.count,i+1);assert.equal(g.popped,i+1===targetCount)
    }
    assert.equal(g.air,1)
    stroke(g,2000);assert.equal(g.count,targetCount)
  }
})
test('Partial pumping retains inflation but cannot bypass required full strokes',()=>{
  const g=new PumpGame(()=>0);g.start()
  for(let i=0;i<20;i++){
    g.hands([hand(400)],target,i*100)
    g.hands([hand(450)],target,i*100+40)
    g.hands([hand(400)],target,i*100+80)
  }
  assert.equal(g.count,0);assert.equal(g.popped,false);assert.equal(g.air,.5/7)
})
test('Losing a hand returns the handle without creating extra air or counts',()=>{
  const g=new PumpGame();g.start()
  g.hands([hand(400)],target,0);g.hands([hand(450)],target,30)
  const air=g.air
  g.tick(40);g.tick(400);g.tick(500)
  assert.ok(g.pressure<.1);assert.equal(g.air,air);assert.equal(g.count,0)
})
test('A second hand cannot take over a held stroke',()=>{
  const g=new PumpGame();g.start()
  g.hands([hand(400)],target,0)
  g.hands([hand(400),hand(500,true,'Right')],target,40)
  assert.equal(g.pressure,0);assert.equal(g.air,0)
})
test('Restart clears the burst and all accumulated air',()=>{
  const g=new PumpGame(()=>0);g.start()
  for(let i=0;i<7;i++)stroke(g,i*200)
  g.start();assert.equal(g.popped,false);assert.equal(g.count,0);assert.equal(g.air,0);assert.equal(g.pressure,0)
})
test('Palm classifier distinguishes extended fingers from a fist without depending on screen rotation',()=>{
  const palm=Array.from({length:21},()=>({x:0,y:0}))
  for(const [mcp,pip,tip,x] of [[5,6,8,-.3],[9,10,12,-.1],[13,14,16,.1],[17,18,20,.3]]){
    palm[mcp]={x,y:-.3};palm[pip]={x,y:-.5};palm[tip]={x,y:-1}
  }
  palm[2]={x:-.25,y:-.1};palm[4]={x:-.8,y:-.3}
  assert.equal(isOpenPalm(palm),true)
  assert.equal(isOpenPalm(palm.map(p=>({x:-p.y,y:p.x}))),true)
  const fist=palm.map(p=>({...p}))
  for(const tip of [8,12,16,20])fist[tip]={x:0,y:-.2}
  fist[4]={x:0,y:-.1}
  assert.equal(isOpenPalm(fist),false)
})
