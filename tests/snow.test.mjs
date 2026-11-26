import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

function setup() {
  const ctx = new Proxy({}, { get: (_,key) => key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {} })
  const canvas = () => ({ width: 0, height: 0, getContext: () => ctx })
  const code = stripTypeScriptTypes(readFileSync(new URL('../src/snow.ts',import.meta.url),'utf8')).replace(/import \{ blurFallback \} from '\.\/blur';?/, '').replace('export class Snow','class Snow')
  const Snow = runInNewContext(`${code}; Snow`, { blurFallback() {}, document: { createElement: canvas }, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, performance: { now: () => 1000 } })
  return new Snow(canvas())
}
test('HumanSeg coordinates mirror camera and release stale masks', () => {
  const snow = setup()
  snow.updateScene({ width: 2,height: 2,pixels: new Float32Array([1,0,1,0]), face: [] }, {videoWidth:800,videoHeight:600})
  assert.equal(snow.solid(700,300),true)
  assert.equal(snow.solid(100,300),false)
  snow.sceneTime = 0
  assert.equal(snow.solid(700,300),false)
})
test('Only index fingertips trigger clouds, with re-entry required', () => {
  const snow = setup(), cloud = snow.clouds[0]
  cloud.x=400;cloud.y=300
  snow.fingers(new Map([['Left-4',{x:.5,y:.5}]]))
  assert.equal(cloud.until,0)
  snow.fingers(new Map([['Left-8',{x:.5,y:.5}]]))
  assert.equal(cloud.until,7500)
  cloud.until=2000
  snow.fingers(new Map([['Left-8',{x:.5,y:.5}]]))
  assert.equal(cloud.until,2000)
  snow.fingers(new Map())
  snow.fingers(new Map([['Left-8',{x:.5,y:.5}]]))
  assert.equal(cloud.until,7500)
})
test('Mouth opening uses face-relative distance and clears on face loss', () => {
  const snow=setup(),face=[]
  face[13]={x:.5,y:.4};face[14]={x:.5,y:.5}
  face[78]={x:.4,y:.45};face[308]={x:.6,y:.45}
  const scene={pixels:new Float32Array(4),width:2,height:2,face}
  snow.updateScene(scene,{videoWidth:800,videoHeight:600})
  assert.equal(snow.open,true)
  snow.updateScene({...scene,face:[]},{videoWidth:800,videoHeight:600})
  assert.equal(snow.open,false)
})
test('Gravity moves snow down when support disappears', () => {
  const snow=setup()
  snow.flakes.push({x:400,y:300,vx:0,vy:0,r:2,age:0,seed:0})
  snow.render({readyState:0},false,1000)
  assert.ok(snow.flakes[0].y>300)
  assert.ok(snow.flakes[0].vy>0)
  snow.clear()
  assert.equal(snow.flakes.length,0)
  assert.equal(snow.fogLife,0)
})
test('Numeric snow cells have no collisions across negative and positive coordinates', () => {
  const snow=setup(), cells=new Set()
  for(let y=-30;y<200;y++) for(let x=-30;x<300;x++) {
    const key=snow.cell(x*4,y*4)
    assert.equal(cells.has(key),false);cells.add(key)
    assert.equal(snow.cell(x*4+3.9,y*4+3.9),key)
  }
})
test('Compact mask preserves every original collision classification', () => {
  const values=Float32Array.from({length:10001},(_,i)=>i/10000)
  const binary=Uint8Array.from(values,v=>v>.6?1:0)
  assert.equal(binary.byteLength,values.byteLength/4)
  for(let i=0;i<values.length;i++)assert.equal(binary[i]>.6,values[i]>.6)
})
test('Software Gaussian blur preserves uniform colors', () => {
  const code=stripTypeScriptTypes(readFileSync(new URL('../src/blur.ts',import.meta.url),'utf8')).replace('export function','function')
  const blur=runInNewContext(`${code}; blurFallback`)
  const data=new Uint8ClampedArray(8*8*4).fill(120)
  let output
  blur({getImageData:()=>({data}),putImageData:image=>{output=image.data}},8,8)
  assert.deepEqual(output,new Uint8ClampedArray(8*8*4).fill(120))
})
