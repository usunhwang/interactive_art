export class Water {
  private canvas: HTMLCanvasElement
  private gl: WebGLRenderingContext
  private program: WebGLProgram
  private camera: WebGLTexture
  private surface: WebGLTexture
  private width = 192
  private height = 108
  private current = new Float32Array(0)
  private previous = new Float32Array(0)
  private next = new Float32Array(0)
  private pixels = new Uint8Array(0)
  private surfaceDirty = true
  private videoTime = -1
  private videoWidth = 0
  private videoHeight = 0
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private kernel = Array.from({ length: 49 }, (_, index) => {
    const x = index % 7 - 3, y = Math.floor(index / 7) - 3
    return Math.exp(-(x*x+y*y)/3)
  })
  damping = 0.985
  strength = 1

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false })
    if (!gl) throw new Error('이 브라우저에서는 WebGL을 사용할 수 없습니다.')
    this.gl = gl
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source); gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || '셰이더 오류')
      return shader
    }
    this.program = gl.createProgram()!
    gl.attachShader(this.program, compile(gl.VERTEX_SHADER, `
      attribute vec2 position; varying vec2 uv;
      void main(){ uv=position*vec2(.5,-.5)+.5; gl_Position=vec4(position,0.,1.); }
    `))
    gl.attachShader(this.program, compile(gl.FRAGMENT_SHADER, `
      precision highp float;
      varying vec2 uv; uniform sampler2D camera; uniform sampler2D surface;
      uniform vec2 texel; uniform vec2 crop; uniform float live; uniform float time;
      float h(vec2 p){return (texture2D(surface,clamp(p,0.,1.)).r-.5)*5.;}
      void main(){
        vec2 slope=vec2(h(uv+vec2(texel.x,0.))-h(uv-vec2(texel.x,0.)),
                        h(uv+vec2(0.,texel.y))-h(uv-vec2(0.,texel.y)));
        vec2 refracted=clamp(uv+slope*.045,0.001,.999);
        vec2 cameraUV=(refracted-.5)*crop+.5; cameraUV.x=1.-cameraUV.x;
        vec3 color;
        if(live > .5){ color=texture2D(camera,cameraUV).rgb; }
        else {
        float glow=exp(-length((refracted-vec2(.56,.43))*vec2(1.,1.4))*3.);
        float caustic=sin(refracted.x*25.+sin(refracted.y*17.+time*.17))*
                      sin(refracted.y*28.-time*.13)*.012;
        vec3 idle=mix(vec3(.012,.05,.065),vec3(.08,.26,.29),glow)+caustic;
        color=idle;
        }
        float light=dot(slope,vec2(-.65,-.5));
        color+=light*.28+pow(max(0.,light),2.)*vec3(.35,.65,.7);
        gl_FragColor=vec4(color,1.);
      }
    `))
    gl.linkProgram(this.program)
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error('물 표면 렌더러를 초기화할 수 없습니다.')
    gl.useProgram(this.program)
    for (const name of ['crop', 'texel', 'live', 'time']) this.uniforms[name] = gl.getUniformLocation(this.program, name)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW)
    const attribute = gl.getAttribLocation(this.program, 'position')
    gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0)
    const texture = (unit: number) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      const value = gl.createTexture()!
      gl.bindTexture(gl.TEXTURE_2D, value)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      return value
    }
    this.camera = texture(0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]))
    this.surface = texture(1)
    gl.uniform1i(gl.getUniformLocation(this.program, 'camera'), 0)
    gl.uniform1i(gl.getUniformLocation(this.program, 'surface'), 1)
    this.resize()
  }

  resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = Math.round(innerWidth * ratio)
    this.canvas.height = Math.round(innerHeight * ratio)
    this.height = Math.max(48, Math.round(this.width * innerHeight / innerWidth))
    this.height = Math.min(this.height, 384)
    this.current = new Float32Array(this.width * this.height)
    this.previous = new Float32Array(this.current.length)
    this.next = new Float32Array(this.current.length)
    this.pixels = new Uint8Array(this.current.length)
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.surface)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, this.width, this.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, null)
    gl.uniform2f(this.uniforms.texel!, 1/this.width, 1/this.height)
    this.surfaceDirty = true
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height)
  }

  clear() { this.current.fill(0); this.previous.fill(0); this.next.fill(0); this.surfaceDirty = true }

  releaseVideo() {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.camera)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]))
    this.videoTime = -1; this.videoWidth = 0; this.videoHeight = 0
  }

  touch(x: number, y: number, amount: number) {
    if (x < 0 || x > 1 || y < 0 || y > 1) return
    const cx = Math.round(x * (this.width - 1)), cy = Math.round(y * (this.height - 1))
    this.surfaceDirty = true
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const px = cx + i, py = cy + j
      if (px < 1 || py < 1 || px >= this.width - 1 || py >= this.height - 1) continue
      const index = py * this.width + px
      this.current[index] = Math.max(-2, Math.min(2, this.current[index]! + this.kernel[(j+3)*7+i+3]! * amount * this.strength))
    }
  }

  step() {
    this.surfaceDirty = true
    const w = this.width
    const current = this.current, previous = this.previous, next = this.next, damping = this.damping
    for (let y = 1; y < this.height - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y*w+x
      next[i] = ((current[i-1]!+current[i+1]!+current[i-w]!+current[i+w]!) * .5 - previous[i]!) * damping
    }
    const old = this.previous; this.previous = this.current; this.current = this.next; this.next = old
  }

  render(video: HTMLVideoElement, live: boolean, time: number) {
    const gl = this.gl
    gl.useProgram(this.program)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.camera)
    if (!live) this.videoTime = -1
    if (live && video.readyState >= 2 && (video.currentTime !== this.videoTime || video.videoWidth !== this.videoWidth || video.videoHeight !== this.videoHeight)) {
      if (video.videoWidth !== this.videoWidth || video.videoHeight !== this.videoHeight) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        this.videoWidth = video.videoWidth; this.videoHeight = video.videoHeight
      } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video)
      this.videoTime = video.currentTime
    }
    if (this.surfaceDirty) {
      for (let i = 0; i < this.current.length; i++) this.pixels[i] = Math.round(Math.max(0, Math.min(255, (this.current[i]! * .2 + .5) * 255)))
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.surface)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.width, this.height, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.pixels)
      this.surfaceDirty = false
    }
    const aspect = this.canvas.width / this.canvas.height
    const source = video.videoWidth / video.videoHeight || aspect
    gl.uniform2f(this.uniforms.crop!, Math.min(1, aspect/source), Math.min(1, source/aspect))
    gl.uniform1f(this.uniforms.live!, live ? 1 : 0)
    gl.uniform1f(this.uniforms.time!, time/1000)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }
}
