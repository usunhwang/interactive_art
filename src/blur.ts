// Gaussian fallback for browsers without CanvasRenderingContext2D.filter.
const radius = 15
const weights = Array.from({ length: radius*2+1 }, (_, i) => Math.exp(-((i-radius)**2)/50))
const sum = weights.reduce((a,b)=>a+b,0)
for(let i=0;i<weights.length;i++) weights[i]! /= sum
let scratch = new Float32Array(0)
export function blurFallback(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const image = ctx.getImageData(0,0,width,height), data = image.data
  if(scratch.length !== data.length) scratch = new Float32Array(data.length)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const out=(y*width+x)*4
    for(let channel=0;channel<4;channel++) {
      let value=0
      for(let k=-radius;k<=radius;k++) value += data[(y*width+Math.min(width-1,Math.max(0,x+k)))*4+channel]! * weights[k+radius]!
      scratch[out+channel]=value
    }
  }
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const out=(y*width+x)*4
    for(let channel=0;channel<4;channel++) {
      let value=0
      for(let k=-radius;k<=radius;k++) value += scratch[(Math.min(height-1,Math.max(0,y+k))*width+x)*4+channel]! * weights[k+radius]!
      data[out+channel]=value
    }
  }
  ctx.putImageData(image,0,0)
}
