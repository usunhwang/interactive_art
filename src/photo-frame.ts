// Procedural pen-and-watercolor border. Generated once per photo, then cached.
export function createPhotoFrame(width:number,height:number,random= Math.random){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
  const c=canvas.getContext('2d')!, b=Math.min(width,height)*.105
  const palettes=[['#fff18d','#7262bd','#ec957c'],['#9ed8e7','#fff19a','#9b97d4'],['#f2c3d3','#8773b1','#ffe8a1'],['#b9dac8','#fff0a1','#9b91ca']]
  const [paper,star,accent]=palettes[Math.floor(random()*palettes.length)]!
  c.fillStyle=paper!;c.fillRect(0,0,width,height)
  for(let i=0;i<2500;i++){
    const x=random()*width,y=random()*height
    if(x>b&&x<width-b&&y>b&&y<height-b)continue
    c.fillStyle=random()>.5?'#fff9':'#806b6b12';c.globalAlpha=random()*.18
    c.beginPath();c.ellipse(x,y,random()*b*.3+1,random()*b*.2+1,random()*6,0,Math.PI*2);c.fill()
  }
  c.globalAlpha=1;c.strokeStyle='#514b65';c.lineWidth=Math.max(1.2,b*.035);c.lineJoin='round';c.lineCap='round'
  const drawStar=(x:number,y:number,r:number)=>{
    c.beginPath();for(let j=0;j<10;j++){const a=j*Math.PI/5-Math.PI/2,rr=r*(j%2?.43:1)*( .9+random()*.2);const px=x+Math.cos(a)*rr,py=y+Math.sin(a)*rr;j?c.lineTo(px,py):c.moveTo(px,py)}c.closePath();c.fillStyle=star!;c.fill();c.stroke()
  }
  const drawMoon=(x:number,y:number,r:number)=>{
    c.beginPath();c.moveTo(x+r*.5,y-r);c.bezierCurveTo(x-r*1.3,y-r,x-r*1.3,y+r,x+r*.5,y+r);c.bezierCurveTo(x-r*.35,y+r*.4,x-r*.35,y-r*.4,x+r*.5,y-r);c.fillStyle=accent!;c.fill();c.stroke()
  }
  const count=Math.ceil((width+height)/b*1.5)
  for(let i=0;i<count;i++){
    const side=i%4,t=random(),x=side<2?b*.45+t*(width-b*.9):side===2?b*.45:width-b*.45,y=side>=2?b*.45+t*(height-b*.9):side===0?b*.45:height-b*.45
    if(i%7===0)drawMoon(x,y,b*.26)
    else if(i%3===0){c.beginPath();c.arc(x,y,b*(.04+random()*.035),0,Math.PI*2);c.fillStyle=accent!;c.fill();c.stroke()}
    else drawStar(x,y,b*(.1+random()*.09))
  }
  // Wavy double ink edge; the center stays genuinely transparent for live video.
  c.beginPath()
  for(let side=0;side<4;side++)for(let j=0;j<=60;j++){
    const t=j/60,wave=Math.sin(t*Math.PI*14+side)*b*.045
    const x=side===0?b+t*(width-2*b):side===1?width-b+wave:side===2?width-b-t*(width-2*b):b-wave
    const y=side===0?b+wave:side===1?b+t*(height-2*b):side===2?height-b-wave:height-b-t*(height-2*b)
    side===0&&j===0?c.moveTo(x,y):c.lineTo(x,y)
  }
  c.closePath();c.save();c.globalCompositeOperation='destination-out';c.fill();c.restore();c.stroke()
  for(const [x,y] of [[b*.65,b*.65],[width-b*.65,b*.65],[b*.65,height-b*.65],[width-b*.65,height-b*.65]]){
    c.beginPath();for(let j=0;j<70;j++){const a=j/69*Math.PI*4,r=b*.33*j/69;const px=x!+Math.cos(a)*r,py=y!+Math.sin(a)*r;j?c.lineTo(px,py):c.moveTo(px,py)}c.stroke()
  }
  return canvas
}
