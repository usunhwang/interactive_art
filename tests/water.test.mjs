import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

test('Camera frames are reused, and stopping releases storage safely before restart',()=>{
  const calls=[]
  const gl=new Proxy({}, {get:(_,name)=>{
    if(name==='getShaderParameter'||name==='getProgramParameter')return()=>true
    if(/^[A-Z_0-9]+$/.test(name))return name
    return (...args)=>{calls.push([name,args]);return {}}
  }})
  const code=stripTypeScriptTypes(readFileSync(new URL('../src/water.ts',import.meta.url),'utf8')).replace('export class Water','class Water')
  const Water=runInNewContext(`${code}; Water`,{innerWidth:800,innerHeight:600,devicePixelRatio:1})
  const w=new Water({getContext:()=>gl})
  const video={readyState:2,videoWidth:1280,videoHeight:720,currentTime:1}
  const uploads=()=>calls.filter(([name,args])=>name==='texImage2D'&&args.at(-1)===video).length
  w.render(video,true,0)
  for(let i=0;i<100;i++)w.render(video,true,i)
  assert.equal(uploads(),1)
  w.releaseVideo()
  const allocation=calls.at(-1)
  assert.equal(allocation[0],'texImage2D')
  assert.equal(allocation[1][3],1);assert.equal(allocation[1][4],1)
  w.render(video,true,200)
  assert.equal(uploads(),2)
  video.currentTime=2;w.render(video,true,300)
  assert.equal(uploads(),2)
  assert.equal(calls.filter(([name,args])=>name==='texSubImage2D'&&args.at(-1)===video).length,1)
})
