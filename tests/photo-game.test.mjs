import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
const code=stripTypeScriptTypes(readFileSync(new URL('../src/photo-game.ts',import.meta.url),'utf8')).replaceAll('export class','class').replaceAll('export function','function')
const {PhotoGame,photoHand}=runInNewContext(code+'; ({PhotoGame,photoHand})')
const hand=(x,y,pinch=false,victory=false)=>({thumb:{x,y:y+80},index:{x:x+60,y},pinch,victory,scale:100})
const gather=[hand(450,400,true),hand(470,400,true)]
const spread=[hand(200,200),hand(650,550)]
function ready(){const g=new PhotoGame();g.input(gather,0,1000,800);g.input(gather,200,1000,800);g.input(spread,240,1000,800);return g}
test('Four fingertips must gather before a frame can be spread',()=>{const g=new PhotoGame();g.input(spread,0,1000,800);assert.equal(g.state,'WAITING');g.input(gather.slice(0,1),50,1000,800);assert.equal(g.state,'WAITING');g.input(gather,100,1000,800);g.input(gather,300,1000,800);assert.equal(g.state,'SIZING');g.input(spread,340,1000,800);assert.equal(g.state,'READY');assert.equal(g.rect.width,.51);assert.equal(g.rect.height,.5375)})
test('A V pose needs stability, freezes the rectangle, and captures once after three seconds',()=>{const g=ready();const r=JSON.stringify(g.rect);g.input([hand(100,100,false,true)],300,1000,800);g.input([hand(110,100,false,true)],500,1000,800);assert.equal(g.state,'READY');g.input([hand(100,100,false,true)],560,1000,800);assert.equal(g.state,'COUNTDOWN');g.input(spread,600,1000,800);assert.equal(JSON.stringify(g.rect),r);assert.equal(g.tick(3559,.016),false);assert.equal(g.tick(3560,.016),true);assert.equal(g.tick(4000,.016),false);assert.equal(g.state,'CAPTURED')})
test('Lost tracking cannot bridge a V hold; hidden-tab cancellation prevents surprise shots',()=>{const g=ready();g.input([hand(100,100,false,true)],300,1000,800);g.input([hand(100,100,false,true)],700,1000,800);assert.equal(g.state,'READY');g.input([hand(100,100,false,true)],900,1000,800);g.input([hand(100,100,false,true)],980,1000,800);assert.equal(g.state,'COUNTDOWN');g.cancelCountdown();assert.equal(g.tick(8000,.016),false);assert.equal(g.state,'READY')})
test('Completed photo requires another gathering gesture; resize bounds remain normalized',()=>{const g=ready();g.state='CAPTURED';g.input(spread,1000,1000,800);assert.equal(g.state,'CAPTURED');g.input(gather,1100,1000,800);g.input(gather,1300,1000,800);g.input([hand(-50,-20),hand(1100,850)],1340,1000,800);assert.equal(g.state,'READY');assert.equal(g.rect.x,0);assert.equal(g.rect.width,1);assert.equal(g.rect.height,1)})
test('V classifier rejects open palm and a fist',()=>{const p=Array.from({length:21},()=>({x:100,y:300}));for(const [base,x] of [[5,65],[9,95],[13,125],[17,150]]){p[base]={x,y:220};p[base+1]={x,y:180};p[base+3]={x,y:110}}p[4]={x:40,y:210};assert.equal(photoHand(p).victory,false);p[16].y=240;p[20].y=240;p[8].x=40;p[12].x=110;assert.equal(photoHand(p).victory,true);p[8].y=240;p[12].y=240;assert.equal(photoHand(p).victory,false);assert.equal(photoHand([]),undefined)})
