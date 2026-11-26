export type FloatingPhoto = {
  x:number;y:number;width:number;height:number;vx:number;vy:number
  angle:number;spin:number;phase:number;hit:number
}
export type TouchFinger = {x:number;y:number;vx:number;vy:number}
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x))
const restitution=.78

function wall(body:FloatingPhoto,width:number,height:number){
  const c=Math.abs(Math.cos(body.angle)),s=Math.abs(Math.sin(body.angle))
  const rx=(body.width*c+body.height*s)/2,ry=(body.height*c+body.width*s)/2
  if(rx*2>=width){body.x=width/2;body.vx=0}
  else if(body.x<rx){body.x=rx;if(body.vx<0){body.vx=-body.vx*restitution;body.hit=1}}
  else if(body.x>width-rx){body.x=width-rx;if(body.vx>0){body.vx=-body.vx*restitution;body.hit=1}}
  if(ry*2>=height){body.y=height/2;body.vy=0}
  else if(body.y<ry){body.y=ry;if(body.vy<0){body.vy=-body.vy*restitution;body.hit=1}}
  else if(body.y>height-ry){body.y=height-ry;if(body.vy>0){body.vy=-body.vy*restitution;body.hit=1}}
}

function touch(body:FloatingPhoto,finger:TouchFinger,x:number,y:number){
  const radius=15,c=Math.cos(body.angle),s=Math.sin(body.angle)
  const dx=x-body.x,dy=y-body.y,lx=dx*c+dy*s,ly=-dx*s+dy*c
  const hw=body.width/2,hh=body.height/2
  const qx=clamp(lx,-hw,hw),qy=clamp(ly,-hh,hh)
  let nx=qx-lx,ny=qy-ly,distance=Math.hypot(nx,ny),depth=radius-distance
  if(distance>=radius)return
  if(distance>.0001){nx/=distance;ny/=distance}
  else {
    // A fingertip inside the picture pushes toward its center from the nearest edge.
    const edgeX=hw-Math.abs(lx),edgeY=hh-Math.abs(ly)
    if(edgeX<edgeY){nx=lx>=0?-1:1;ny=0;depth=radius+edgeX}
    else {nx=0;ny=ly>=0?-1:1;depth=radius+edgeY}
  }
  const worldX=nx*c-ny*s,worldY=nx*s+ny*c
  const correction=Math.min(depth,18)
  body.x+=worldX*correction;body.y+=worldY*correction
  const closing=(finger.vx-body.vx)*worldX+(finger.vy-body.vy)*worldY
  if(closing>0){
    const impulse=Math.min(800,closing*1.35)
    body.vx+=worldX*impulse;body.vy+=worldY*impulse
    const torque=(dx*worldY-dy*worldX)*impulse/(body.width*body.width+body.height*body.height)
    body.spin=clamp(body.spin+torque*1.7,-2.4,2.4)
  } else if(body.hit<.3){body.vx+=worldX*24;body.vy+=worldY*24}
  body.hit=1
}

function collide(a:FloatingPhoto,b:FloatingPhoto){
  const ac=Math.cos(a.angle),as=Math.sin(a.angle),bc=Math.cos(b.angle),bs=Math.sin(b.angle)
  const dx=b.x-a.x,dy=b.y-a.y
  let overlap=Infinity,nx=0,ny=0
  // Separating-axis test on the actual rotated rectangles, not a loose circle.
  for(const [x,y] of [[ac,as],[-as,ac],[bc,bs],[-bs,bc]]){
    const ra=(Math.abs(x!*ac+y!*as)*a.width+Math.abs(-x!*as+y!*ac)*a.height)/2
    const rb=(Math.abs(x!*bc+y!*bs)*b.width+Math.abs(-x!*bs+y!*bc)*b.height)/2
    const projected=dx*x!+dy*y!,penetration=ra+rb-Math.abs(projected)
    if(penetration<=0)return
    if(penetration<overlap){overlap=penetration;const sign=projected>=0?1:-1;nx=x!*sign;ny=y!*sign}
  }
  a.x-=nx*(overlap+.1)/2;a.y-=ny*(overlap+.1)/2;b.x+=nx*(overlap+.1)/2;b.y+=ny*(overlap+.1)/2
  const approach=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny
  if(approach<0){
    const impulse=-(1+restitution)*approach/2
    a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny
    const tangent=clamp(((b.vx-a.vx)*-ny+(b.vy-a.vy)*nx)*.001,-.3,.3)
    a.spin-=tangent;b.spin+=tangent;a.hit=b.hit=1
  }
}

export function stepPhotos(bodies:FloatingPhoto[],fingers:TouchFinger[],dt:number,width:number,height:number,time:number,reduced=false){
  if(width<=0||height<=0||!Number.isFinite(dt))return
  dt=clamp(dt,0,.05)
  // Small steps prevent a fast swipe from passing through a photo between frames.
  const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps
  for(let step=0;step<steps;step++){
    for(const b of bodies){
      if(!reduced){b.vx+=Math.cos(time*.35+b.phase)*9*h;b.vy+=Math.sin(time*.45+b.phase)*7*h}
      const drag=Math.exp(-h*.35);b.vx*=drag;b.vy*=drag
      b.x+=b.vx*h;b.y+=b.vy*h
      b.spin*=Math.exp(-h*2);b.angle=reduced?0:clamp(b.angle+b.spin*h,-.23,.23)
      if(Math.abs(b.angle)>=.23)b.spin*=-.6
      b.hit=Math.max(0,b.hit-h*3)
      for(const f of fingers){
        const remaining=dt-(step+1)*h
        touch(b,f,f.x-f.vx*remaining,f.y-f.vy*remaining)
      }
      const speed=Math.hypot(b.vx,b.vy)
      if(speed>850){b.vx*=850/speed;b.vy*=850/speed}
      wall(b,width,height)
    }
    for(let pass=0;pass<2;pass++){
      for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++)collide(bodies[i]!,bodies[j]!)
      for(const b of bodies)wall(b,width,height)
    }
  }
}
