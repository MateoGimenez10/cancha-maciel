import { useEffect, useRef, useState } from 'react';
import './football.css';

type Vec3 = [number,number,number];
const unit=(v:Vec3):Vec3=>{const length=Math.hypot(...v);return v.map(x=>x/length) as Vec3;};
const dot=(a:Vec3,b:Vec3)=>a.reduce((sum,x,i)=>sum+x*b[i],0);

// Las caras de un icosaedro truncado generan los 12 pentágonos y 20 hexágonos.
function footballPanels() {
  const phi=(1+Math.sqrt(5))/2;
  const vertices:Vec3[]=([
    [-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],
    [0,-1,phi],[0,1,phi],[0,-1,-phi],[0,1,-phi],
    [phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1],
  ] as Vec3[]).map(unit);
  const triangles=[
    [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
    [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
    [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
  ];
  const corner=(a:Vec3,b:Vec3)=>unit(a.map((x,i)=>2*x+b[i]) as Vec3);
  const panels=vertices.flatMap((normal,index)=>{
    const face=triangles.find(face=>face.includes(index))!;
    const neighbor=vertices[face.find(vertex=>vertex!==index)!];
    return [...normal,dot(normal,corner(normal,neighbor))];
  });
  for(const face of triangles) {
    const [a,b,c]=face.map(index=>vertices[index]);
    const normal=unit(a.map((x,i)=>x+b[i]+c[i]) as Vec3);
    panels.push(...normal,dot(normal,corner(a,b)));
  }
  return new Float32Array(panels);
}

const vertexSource=`
  attribute vec2 position;
  varying vec2 uv;
  void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}
`;
const fragmentSource=`
  precision highp float;
  varying vec2 uv;
  uniform vec2 resolution;
  uniform float time;
  uniform vec4 panels[32];

  void main(){
    vec2 screen=(uv*2.-1.)*1.08;
    vec3 origin=vec3(0.,0.,3.4);
    vec3 ray=normalize(vec3(screen,-2.8));
    float projection=dot(origin,ray);
    float hit=projection*projection-dot(origin,origin)+1.;
    if(hit<=0.){gl_FragColor=vec4(0.);return;}
    vec3 point=origin+ray*(-projection-sqrt(hit));
    vec3 normal=normalize(point);

    float turn=.48+time*.20;
    float tilt=-.28;
    float cy=cos(turn),sy=sin(turn),cx=cos(tilt),sx=sin(tilt);
    mat3 rotation=mat3(cy,0.,-sy,sy*sx,cx,cy*sx,sy*cx,-sx,cy*cx);
    vec3 local=rotation*normal;
    float best=-10.,second=-10.;
    bool dark=false;
    for(int i=0;i<32;i++){
      float plane=dot(local,panels[i].xyz)/panels[i].w;
      if(plane>best){second=best;best=plane;dark=i<12;}
      else if(plane>second){second=plane;}
    }
    float seam=1.-smoothstep(.0015,.009,best-second);
    vec3 paint=dark?vec3(.025,.032,.028):vec3(.93,.95,.92);
    paint=mix(paint,vec3(.08,.10,.085),seam*.9);
    vec3 light=normalize(vec3(-.65,.85,1.3));
    vec3 view=normalize(origin-point);
    float diffuse=max(dot(normal,light),0.);
    float gloss=pow(max(dot(normal,normalize(light+view)),0.),55.);
    float grain=fract(sin(dot(floor(local*170.),vec3(12.9898,78.233,37.719)))*43758.5453);
    vec3 color=paint*(.33+.74*diffuse)*(1.-seam*.18);
    color+=vec3(.55,.68,.49)*max(-normal.y,0.)*.09;
    color+=vec3(1.)*gloss*(dark?.22:.26)*(1.-seam);
    color+=(grain-.5)*.012;
    float edge=smoothstep(0.,8./min(resolution.x,resolution.y),hit);
    gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(.85))*edge,edge);
  }
`;

export function Football() {
  const sceneRef=useRef<HTMLDivElement>(null);
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const [ready,setReady]=useState(false);

  useEffect(()=>{
    const scene=sceneRef.current!,canvas=canvasRef.current!;
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power'});
    if(!gl)return;
    const shaders:WebGLShader[]=[];
    const program=gl.createProgram();
    const buffer=gl.createBuffer();
    if(!program||!buffer)return;
    let frame=0,disposed=false,visible=true,lastPaint=-Infinity;
    const started=performance.now();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');

    try {
      const compile=(type:number,source:string)=>{
        const shader=gl.createShader(type);
        if(!shader)throw new Error('SHADER_UNAVAILABLE');
        shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('SHADER_UNAVAILABLE');
        gl.attachShader(program,shader);
      };
      compile(gl.VERTEX_SHADER,vertexSource);
      const precision=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision;
      compile(gl.FRAGMENT_SHADER,precision?fragmentSource:fragmentSource.replace('precision highp','precision mediump'));
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('RENDERER_UNAVAILABLE');
      gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
      const position=gl.getAttribLocation(program,'position');
      gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
      gl.uniform4fv(gl.getUniformLocation(program,'panels[0]'),footballPanels());
      const sizeUniform=gl.getUniformLocation(program,'resolution');
      const timeUniform=gl.getUniformLocation(program,'time');
      const paint=(stamp:number)=>{
        if(disposed||gl.isContextLost())return;
        gl.uniform2f(sizeUniform,canvas.width,canvas.height);
        gl.uniform1f(timeUniform,reduced.matches?0:(stamp-started)/1000);
        gl.drawArrays(gl.TRIANGLES,0,6);
      };
      const tick=(stamp:number)=>{
        if(disposed||!visible||document.hidden||reduced.matches)return;
        if(stamp-lastPaint>=1000/30){paint(stamp);lastPaint=stamp;}
        frame=requestAnimationFrame(tick);
      };
      const resume=()=>{
        cancelAnimationFrame(frame);
        scene.dataset.motion=reduced.matches?'reduced':visible&&!document.hidden?'running':'paused';
        paint(performance.now());
        if(!disposed&&visible&&!document.hidden&&!reduced.matches)frame=requestAnimationFrame(tick);
      };
      const resize=()=>{
        const size=Math.max(1,Math.round(scene.getBoundingClientRect().width*Math.min(devicePixelRatio||1,1.5)));
        canvas.width=size;canvas.height=size;gl.viewport(0,0,size,size);paint(performance.now());
      };
      const lost=(event:Event)=>{event.preventDefault();disposed=true;cancelAnimationFrame(frame);scene.dataset.motion='paused';setReady(false);};
      const resized=new ResizeObserver(resize);resized.observe(scene);
      const intersected=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;resume();});
      intersected.observe(scene);
      reduced.addEventListener('change',resume);
      document.addEventListener('visibilitychange',resume);
      canvas.addEventListener('webglcontextlost',lost);
      resize();resume();setReady(true);
      return ()=>{
        disposed=true;cancelAnimationFrame(frame);resized.disconnect();intersected.disconnect();
        reduced.removeEventListener('change',resume);document.removeEventListener('visibilitychange',resume);
        canvas.removeEventListener('webglcontextlost',lost);
        shaders.forEach(shader=>gl.deleteShader(shader));gl.deleteBuffer(buffer);gl.deleteProgram(program);
      };
    } catch {
      shaders.forEach(shader=>gl.deleteShader(shader));gl.deleteBuffer(buffer);gl.deleteProgram(program);
    }
  },[]);

  return <div className="football-scene" ref={sceneRef} aria-hidden="true">
    <div className="football-shadow"/>
    <div className="football-body">
      <canvas ref={canvasRef} className={ready?'football-canvas ready':'football-canvas'} data-renderer={ready?'webgl':'fallback'}/>
      {!ready&&<div className="football-fallback"><i/><i/><i/><i/><i/><i/></div>}
    </div>
  </div>;
}
