import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

function setup() {
  const events=[]
  class Vector {set(...values){this.values=values}}
  class Renderer {domElement={};setClearColor(){}setPixelRatio(){}setSize(){}clear(){}render(){events.push('mesh')}}
  class Camera {updateProjectionMatrix(){}}
  class Material {constructor(options){Object.assign(this,options)}}
  class Mesh {constructor(geometry,material){this.geometry=geometry;this.material=material}}
  const THREE={CanvasTexture:class{},WebGLRenderer:Renderer,Scene:class{add(){}},OrthographicCamera:Camera,
    ShaderMaterial:Material,Mesh,PlaneGeometry:class{},Vector2:Vector,Vector4:Vector,DoubleSide:2,SRGBColorSpace:'srgb',LinearFilter:1}
  function canvas(name) {
    const ctx={clearRect(){events.push(name+":clear")},setTransform(){},save(){},restore(){},beginPath(){},moveTo(){},quadraticCurveTo(){},closePath(){},clip(){},translate(){},scale(){},
      drawImage(){events.push(`${name}:draw`)},fill(){events.push(`${name}:cover:${this.fillStyle}`)},
      getImageData(x,y,width,height){events.push(name+":read");return {data:new Uint8ClampedArray(width*height*4).fill(160)}}}
    let width=1,height=1
    return {get width(){return width},set width(value){width=value;events.push(name+":resize")},
      get height(){return height},set height(value){height=value;events.push(name+":resize")},getContext:()=>ctx}
  }
  const nodes={'.rubber-camera':canvas('camera'),'.rubber-stage':{append(){}},'.rubber-hint':{textContent:''},
    '.rubber-pointer':{style:{}},'.rubber-stop':{addEventListener(){}}}
  let canvasCount=0,now=0
  const game=stripTypeScriptTypes(readFileSync(new URL('../src/rubber-game.ts',import.meta.url),'utf8')).replace(/export /g,'')
  const view=stripTypeScriptTypes(readFileSync(new URL('../src/rubber-view.ts',import.meta.url),'utf8'))
    .replace(/^import .*\n/gm,'').replace('export class RubberView','class RubberView')
  const {RubberView,faceOval}=runInNewContext(`${game}\n${view};({RubberView,faceOval})`,{
    THREE,Math,innerWidth:1000,innerHeight:800,devicePixelRatio:1,performance:{now:()=>now},
    document:{createElement:()=>canvas(++canvasCount===1?'texture':'sample')},
  })
  const root={querySelector:key=>nodes[key],querySelectorAll:()=>Array.from({length:4},()=>({style:{},hidden:true}))},rubber=new RubberView(root,()=>{})
  const face=Array.from({length:478},()=>({x:.5,y:.5}))
  faceOval.forEach((id,i)=>{const angle=i/faceOval.length*Math.PI*2;face[id]={x:.5+Math.sin(angle)*.15,y:.5-Math.cos(angle)*.25}})
  const video={videoWidth:1000,videoHeight:800,readyState:4,currentTime:0}
  const input=(at,faces=face)=>{now=at;rubber.input({face:faces,landmarks:[],handedness:[],time:at},video)}
  rubber.start();events.length=0;input(0)
  return {rubber,events,video,input,nodes}
}

test('The clean face texture is captured before the opaque cheek cover and GPU face is drawn last',()=>{
  const {rubber,events,video}=setup()
  rubber.render(video,0)
  const snapshot=events.indexOf('texture:draw'),cover=events.findIndex(e=>e.startsWith('camera:cover:rgb('))
  assert.ok(snapshot>events.indexOf('camera:draw'))
  assert.ok(cover>snapshot,'The face texture must never sample its own skin-color cover')
  assert.ok(events.indexOf('mesh')>cover)
})

test('A held face keeps its captured texture while the camera and opaque backing continue updating',()=>{
  const {rubber,events,video}=setup();rubber.render(video,0)
  rubber.game.heldBy='Left';rubber.game.anchor={x:500,y:400}
  rubber.game.target={x:200,y:0}
  events.length=0;video.currentTime=.016;rubber.render(video,16)
  assert.ok(events.includes('camera:draw'))
  assert.ok(events.some(e=>e.startsWith('camera:cover:rgb(')))
  assert.ok(!events.includes('texture:draw'),'Stretch must use a stable face texture')
})

test('A short face occlusion retains the cover, and resize discards outdated capture coordinates',()=>{
  const {rubber,events,video,input}=setup();rubber.render(video,0)
  events.length=0;input(100,[]);video.currentTime=.1;rubber.render(video,100)
  assert.ok(events.some(e=>e.startsWith('camera:cover:rgb(')))
  rubber.game.heldBy='Left';rubber.resize()
  assert.equal(rubber.game.deforming,false)
  rubber.reset();assert.equal(rubber.game.heldBy,undefined)
})

test('Repeated display frames reuse the GPU image, and each new video frame reads cheek pixels once',()=>{
  const {rubber,events,video}=setup()
  rubber.render(video,0)
  assert.equal(events.filter(e=>e==='sample:read').length,1)
  events.length=0
  for(let time=1;time<16;time++)rubber.render(video,time)
  assert.equal(events.length,0,'Unchanged video and spring must produce no canvas or GPU work')
  video.currentTime=.016;rubber.render(video,16)
  assert.equal(events.filter(e=>e==='sample:read').length,1)
  assert.equal(events.filter(e=>e==='mesh').length,1)
  assert.ok(!events.includes('texture:resize'),'Stable face bounds must reuse the texture buffer')
  assert.ok(events.includes('texture:clear'),'Reused buffers must clear old face pixels')
})

test('Spring motion continues to repaint between camera frames',()=>{
  const {rubber,events,video}=setup();rubber.render(video,0)
  rubber.game.heldBy='Left';rubber.game.target={x:200,y:100}
  events.length=0
  rubber.render(video,16);rubber.render(video,32)
  assert.equal(events.filter(e=>e==='mesh').length,2)
})
