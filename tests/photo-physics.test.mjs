import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
const code=stripTypeScriptTypes(readFileSync(new URL('../src/photo-physics.ts',import.meta.url),'utf8')).replaceAll('export function','function')
const {stepPhotos}=runInNewContext(code+'; ({stepPhotos})')
const body=(props={})=>({x:400,y:300,width:100,height:80,vx:0,vy:0,angle:0,spin:0,phase:0,hit:0,...props})
test('Photos float without fingers and a fingertip transfers swipe momentum',()=>{
  const drift=body();for(let i=0;i<120;i++)stepPhotos([drift],[],1/60,1000,800,i/60)
  assert.ok(drift.x>405)
  const b=body();stepPhotos([b],[{x:350,y:300,vx:500,vy:0}],1/60,1000,800,0)
  assert.ok(b.vx>300);assert.ok(b.x>400);assert.ok(b.hit>.9)
  const x=b.x;stepPhotos([b],[],1/60,1000,800,.02);assert.ok(b.x>x)
})
test('A touch near a corner produces spin; a distant fingertip does not',()=>{
  const a=body(),b=body();stepPhotos([a],[{x:350,y:270,vx:450,vy:0}],1/60,1000,800,0)
  stepPhotos([b],[{x:100,y:100,vx:450,vy:0}],1/60,1000,800,0)
  assert.ok(Math.abs(a.spin)>.01);assert.equal(b.spin,0);assert.equal(b.hit,0)
})
test('Rotated photo rebounds inside the screen edges',()=>{
  const b=body({x:970,vx:400,angle:.2});stepPhotos([b],[],1/60,1000,800,0)
  const radius=(b.width*Math.abs(Math.cos(b.angle))+b.height*Math.abs(Math.sin(b.angle)))/2
  assert.ok(b.vx<0);assert.ok(b.x+radius<=1000+.001)
})
test('Two moving frames separate and exchange bounce momentum',()=>{
  const a=body({x:400,vx:150}),b=body({x:490,vx:-150})
  stepPhotos([a,b],[],1/60,1000,800,0)
  assert.ok(a.vx<0);assert.ok(b.vx>0);assert.ok(b.x-a.x>=99.9)
})
test('Long sessions, large time gaps and repeated pushes keep finite bounded motion',()=>{
  const a=body({x:55,y:45,vx:-600,vy:-400}),b=body({x:160,y:80,angle:.15})
  for(let i=0;i<3600;i++)stepPhotos([a,b],i<30?[{x:90,y:90,vx:1200,vy:900}]:[],i===100?30:1/60,800,600,i/60)
  for(const p of [a,b]){assert.ok(Object.values(p).every(Number.isFinite));assert.ok(p.x>0&&p.x<800&&p.y>0&&p.y<600);assert.ok(Math.hypot(p.vx,p.vy)<851)}
})
test('Reduced motion stops automatic drifting but keeps deliberate pushing',()=>{
  const b=body();stepPhotos([b],[],1/60,1000,800,0,true);assert.equal(b.x,400);assert.equal(b.y,300)
  stepPhotos([b],[{x:350,y:300,vx:300,vy:0}],1/60,1000,800,0,true);assert.ok(b.x>400);assert.equal(b.angle,0)
})
