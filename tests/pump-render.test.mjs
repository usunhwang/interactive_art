import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

function setup() {
  const stats={queries:0,writes:0,contextLookups:0},elements=new Map()
  function node(selector) {
    if(elements.has(selector))return elements.get(selector)
    const calls=[]
    const ctx=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,args])})
    const value={hidden:false,width:0,height:0,style:{},calls,
      addEventListener(){},setAttribute(){stats.writes++},
      classList:{add(){},remove(){},toggle(){}},
      getBoundingClientRect:()=>({left:100,top:300,width:280,height:340}),
      getContext(){stats.contextLookups++;return ctx},
      querySelector(key){stats.queries++;return node(key)},
    }
    for(const property of ['textContent','innerHTML']) {
      let content=''
      Object.defineProperty(value,property,{get:()=>content,set:v=>{stats.writes++;content=v}})
    }
    elements.set(selector,value);return value
  }
  const gameSource=stripTypeScriptTypes(readFileSync(new URL('../src/pump-game.ts',import.meta.url),'utf8')).replaceAll('export class','class').replaceAll('export function','function')
  const viewSource=stripTypeScriptTypes(readFileSync(new URL('../src/pump-view.ts',import.meta.url),'utf8')).replace(/^import .*$/gm,'').replace('export class','class').replaceAll('import.meta.env.BASE_URL', JSON.stringify('/interactive_art/'))
  const PumpView=runInNewContext(`${gameSource}\n${viewSource}; PumpView`,{innerWidth:800,innerHeight:600,devicePixelRatio:2,performance:{now:()=>1000}})
  const root=node('root'),view=new PumpView(root,()=>{},()=>{})
  return{view,root,stats,node,video:{readyState:2,videoWidth:1280,videoHeight:720,currentTime:1}}
}
test('Idle pump renders do not clear full-screen effects or repeat DOM writes and queries',()=>{
  const {view,stats,node,video}=setup()
  view.render(video,false,1000)
  const before={...stats}
  for(let i=1;i<=120;i++)view.render(video,false,1000+i*16)
  assert.deepEqual(stats,before)
  assert.equal(node('.pump-particles').calls.filter(([key])=>key==='clearRect').length,0)
})
test('An unchanged palm ring is reused and removed exactly once when it expires',()=>{
  const {view,node,video}=setup()
  view.palm={x:300,y:400};view.palmTime=1000
  for(let t=1000;t<1250;t+=16)view.render(video,false,t)
  const clears=()=>node('.pump-particles').calls.filter(([key])=>key==='clearRect').length
  assert.equal(clears(),1)
  view.render(video,false,1300);view.render(video,false,1400)
  assert.equal(clears(),2)
})
test('Hidden canvas buffers shrink and restore to the same display resolution',()=>{
  const {view,root,node}=setup()
  assert.equal(node('.pump-camera').width,1600)
  root.hidden=true;view.resize()
  assert.equal(node('.pump-camera').width,1);assert.equal(node('.pump-particles').height,1)
  root.hidden=false;view.resize()
  assert.equal(node('.pump-camera').width,1600);assert.equal(node('.pump-particles').height,1200)
})
test('Camera frame reuse preserves the new-frame-only drawing path',()=>{
  const {view,node,video}=setup()
  for(let i=0;i<100;i++)view.render(video,true,1000+i*16)
  const draws=()=>node('.pump-camera').calls.filter(([key])=>key==='drawImage').length
  assert.equal(draws(),1)
  video.currentTime=2;view.render(video,true,3000)
  assert.equal(draws(),2)
})
