(() => {
"use strict";
const ov=document.getElementById('ov'), ctx=ov.getContext('2d');
const glc=document.getElementById('gl'), frame=document.getElementById('frame');
const stage=document.getElementById('stage');
let W=0,H=0,DPR=1, bx=0,by=0,bs=300,cs=37.5;

/* ================= 音(駒花火の水滴を流用) ================= */
let soundOn=true;
try{ soundOn = localStorage.getItem('shizuku-snd')!=='off'; }catch(e){}
let AC=null, master, wet, noiseBuf;
function initAudio(){
  if(AC) return;
  AC=new (window.AudioContext||window.webkitAudioContext)();
  master=AC.createGain(); master.gain.value=.8; master.connect(AC.destination);
  const verb=AC.createConvolver(), len=AC.sampleRate*3.2, buf=AC.createBuffer(2,len,AC.sampleRate);
  for(let ch=0;ch<2;ch++){const d=buf.getChannelData(ch); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);}
  verb.buffer=buf; wet=AC.createGain(); wet.gain.value=.6; wet.connect(verb); verb.connect(master);
  const nl=AC.sampleRate*1.5; noiseBuf=AC.createBuffer(1,nl,AC.sampleRate);
  const nd=noiseBuf.getChannelData(0); for(let i=0;i<nl;i++) nd[i]=Math.random()*2-1;
}
function env(node,t0,a,t1,peak,wa){
  const g=AC.createGain(); g.gain.setValueAtTime(.0001,t0);
  g.gain.exponentialRampToValueAtTime(Math.max(.0001,peak),t0+a);
  g.gain.exponentialRampToValueAtTime(.0001,t1);
  node.connect(g); g.connect(master);
  if(wa){const w=AC.createGain(); w.gain.value=wa; g.connect(w); w.connect(wet);}
}
function noiseSrc(t0,dur){const s=AC.createBufferSource(); s.buffer=noiseBuf; s.loop=true; s.start(t0); s.stop(t0+dur+.05); return s;}
/* 一滴が水面に落ちる「ぽちゃん」 */
function soundDrop(white){
  if(!AC||!soundOn) return;
  const t=AC.currentTime, f0=(white?150:115)+Math.random()*60;
  const n=noiseSrc(t,.03), lp=AC.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=900;
  n.connect(lp); env(lp,t,.002,t+.04,.12,.3);
  const o=AC.createOscillator(); o.type='sine';
  o.frequency.setValueAtTime(f0,t+.014); o.frequency.exponentialRampToValueAtTime(f0*2.05,t+.3);
  env(o,t+.014,.018,t+.6,.45,1.0); o.start(t+.014); o.stop(t+.65);
  const o2=AC.createOscillator(); o2.type='sine';
  o2.frequency.setValueAtTime(f0*.55,t+.06); o2.frequency.exponentialRampToValueAtTime(f0*.38,t+.8);
  env(o2,t+.06,.06,t+1.1,.15,1.3); o2.start(t+.06); o2.stop(t+1.15);
  const n2=noiseSrc(t+.05,.7), lp2=AC.createBiquadFilter(); lp2.type='lowpass';
  lp2.frequency.setValueAtTime(380,t+.05); lp2.frequency.exponentialRampToValueAtTime(110,t+.85);
  n2.connect(lp2); env(lp2,t+.05,.1,t+.9,.05,1.6);
}
/* 色が裏返る:小さく高くなっていく水音 */
function soundFlip(k){
  if(!AC||!soundOn) return;
  const t=AC.currentTime, f=260*Math.pow(1.09,k)*(.97+Math.random()*.06);
  const o=AC.createOscillator(); o.type='sine';
  o.frequency.setValueAtTime(f*.8,t); o.frequency.exponentialRampToValueAtTime(f*1.6,t+.16);
  env(o,t,.01,t+.32,.16,.9); o.start(t); o.stop(t+.35);
}
/* 何もない水面に触れたとき */
function soundTouch(){
  if(!AC||!soundOn) return;
  const t=AC.currentTime, f=95+Math.random()*60;
  const o=AC.createOscillator(); o.type='sine';
  o.frequency.setValueAtTime(f,t); o.frequency.exponentialRampToValueAtTime(f*1.9,t+.25);
  env(o,t,.02,t+.5,.18,1.1); o.start(t); o.stop(t+.55);
}
/* 同じ色の液体とくっつく「とぷん」 */
function soundMerge(n){
  if(!AC||!soundOn) return;
  const t=AC.currentTime+.12, f=70+n*6;
  const o=AC.createOscillator(); o.type='sine';
  o.frequency.setValueAtTime(f*1.6,t); o.frequency.exponentialRampToValueAtTime(f,t+.28);
  env(o,t,.03,t+.55,.22,.9); o.start(t); o.stop(t+.6);
}
function soundEnd(){
  if(!AC||!soundOn) return;
  const t=AC.currentTime;
  for(const [f,d,v] of [[392,0,.07],[587.3,.18,.045]]){
    const o=AC.createOscillator(); o.type='sine'; o.frequency.value=f;
    env(o,t+d,.25,t+d+3.2,v,1.6); o.start(t+d); o.stop(t+d+3.3);
  }
}

/* ================= 水墨エンジン(駒花火の Stable Fluids を盤用に) =================
   dye の r = 墨、g = 胡粉(白)。石のあるマスは円の内側だけ、その色へ少しずつ引き戻す。
   だから水をかき混ぜても、石はにじんで揺れたあと元の形に戻る。 */
const THEMES={
  sumi:{deep:[.36,.46,.47],shallow:[.6,.67,.66],grid:[.18,.22,.22],gridA:.42,inkA:[.07,.068,.064],inkB:[.965,.958,.93],caus:.07,foam:0,
    names:['黒','白'],dA:['#6f6961','#1d1b18','#030303'],dB:['#ffffff','#efece3','#bdb9ae'],glow:'rgba(170,200,195,.35)',
    hintA:'#1c1a17',hintB:'#fbfaf6',mark:'rgba(185,55,38,.85)'},
  green:{deep:[.06,.31,.18],shallow:[.12,.46,.27],grid:[.02,.12,.06],gridA:.7,inkA:[.06,.06,.058],inkB:[.97,.965,.94],caus:.035,foam:0,
    names:['黒','白'],dA:['#6f6961','#1d1b18','#030303'],dB:['#ffffff','#efece3','#bdb9ae'],glow:'rgba(150,220,170,.3)',
    hintA:'#0c1a10',hintB:'#ffffff',mark:'rgba(235,80,55,.9)'},
  cafe:{deep:[.25,.14,.075],shallow:[.42,.255,.14],grid:[.72,.52,.32],gridA:.32,inkA:[.075,.035,.015],inkB:[.99,.97,.93],caus:0,foam:1,
    names:['コーヒー','ミルク'],dA:['#9a7454','#3a2214','#150a04'],dB:['#ffffff','#f6efe4','#cdbfae'],glow:'rgba(255,220,180,.35)',
    hintA:'#3a2214',hintB:'#fffaf2',dotA:'#f3d9b0',wave:.3,mark:'rgba(150,50,25,.85)'},
};
let thKey='sumi';
try{ thKey=localStorage.getItem('shizuku-th')||'sumi'; if(!THEMES[thKey]) thKey='sumi'; }catch(e){}
let TH=THEMES[thKey];
document.body.dataset.th=thKey;
let fluid=null, scene='title', PAPER=1, CALM=0, BRIGHT=0, LIGHT=0, SINK=0, TEXTA=0, WTIME=0, endT=-1, endKind='';
document.body.dataset.scene='title';
function initFluid(){
  const gl=glc.getContext('webgl2',{alpha:false,depth:false,stencil:false,antialias:false});
  if(!gl) throw new Error('no webgl2');
  if(!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float');
  const VERT=`precision highp float;attribute vec2 aPosition;
    varying vec2 vUv,vL,vR,vT,vB;uniform vec2 texelSize;
    void main(){vUv=aPosition*.5+.5;vL=vUv-vec2(texelSize.x,0.);vR=vUv+vec2(texelSize.x,0.);
    vT=vUv+vec2(0.,texelSize.y);vB=vUv-vec2(0.,texelSize.y);gl_Position=vec4(aPosition,0.,1.);}`;
  const H0='precision highp float;precision highp sampler2D;varying vec2 vUv,vL,vR,vT,vB;';
  const FRAG={
    splat:H0+`uniform sampler2D uTarget;uniform vec3 color;uniform vec2 point;uniform float radius;
      void main(){vec2 p=vUv-point;vec3 s=exp(-dot(p,p)/radius)*color;
      gl_FragColor=vec4(texture2D(uTarget,vUv).xyz+s,1.);}`,
    advection:H0+`uniform sampler2D uVelocity,uSource;uniform vec2 texelSize;uniform float dt,dissipation;
      void main(){vec2 c=vUv-dt*texture2D(uVelocity,vUv).xy*texelSize;
      gl_FragColor=texture2D(uSource,c)/(1.+dissipation*dt);}`,
    divergence:H0+`uniform sampler2D uVelocity;
      void main(){float L=texture2D(uVelocity,vL).x,R=texture2D(uVelocity,vR).x,T=texture2D(uVelocity,vT).y,B=texture2D(uVelocity,vB).y;
      vec2 C=texture2D(uVelocity,vUv).xy;if(vL.x<0.)L=-C.x;if(vR.x>1.)R=-C.x;if(vT.y>1.)T=-C.y;if(vB.y<0.)B=-C.y;
      gl_FragColor=vec4(.5*(R-L+T-B),0.,0.,1.);}`,
    curl:H0+`uniform sampler2D uVelocity;
      void main(){gl_FragColor=vec4(.5*(texture2D(uVelocity,vR).y-texture2D(uVelocity,vL).y-texture2D(uVelocity,vT).x+texture2D(uVelocity,vB).x),0.,0.,1.);}`,
    vorticity:H0+`uniform sampler2D uVelocity,uCurl;uniform float curl,dt;
      void main(){float L=texture2D(uCurl,vL).x,R=texture2D(uCurl,vR).x,T=texture2D(uCurl,vT).x,B=texture2D(uCurl,vB).x,C=texture2D(uCurl,vUv).x;
      vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L));f/=length(f)+.0001;f*=curl*C;f.y*=-1.;
      vec2 v=texture2D(uVelocity,vUv).xy+f*dt;gl_FragColor=vec4(clamp(v,-1000.,1000.),0.,1.);}`,
    pressure:H0+`uniform sampler2D uPressure,uDivergence;
      void main(){gl_FragColor=vec4((texture2D(uPressure,vL).x+texture2D(uPressure,vR).x+texture2D(uPressure,vB).x+texture2D(uPressure,vT).x-texture2D(uDivergence,vUv).x)*.25,0.,0.,1.);}`,
    gradient:H0+`uniform sampler2D uPressure,uVelocity;
      void main(){vec2 v=texture2D(uVelocity,vUv).xy-vec2(texture2D(uPressure,vR).x-texture2D(uPressure,vL).x,texture2D(uPressure,vT).x-texture2D(uPressure,vB).x);
      gl_FragColor=vec4(v,0.,1.);}`,
    clear:H0+`uniform sampler2D uTexture;uniform float value;void main(){gl_FragColor=value*texture2D(uTexture,vUv);}`,
    /* 石の形はメタボール:同じ色がたてよこに並ぶと、液体どうしが首でつながって一つにまとまる。
       ななめは離れたまま、ちがう色どうしは決してまざらない。ゆっくり呼吸するように揺れる */
    settle:H0+`uniform sampler2D uDye,uBoard;uniform float k,time,uMix;
      void main(){vec4 d=texture2D(uDye,vUv);vec2 g=vUv*8.;vec2 c=floor(g);
      float fb=0.,fw=0.,F=0.,S=0.;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 n=c+vec2(float(i),float(j));
        if(n.x<0.||n.y<0.||n.x>7.||n.y>7.) continue;
        vec4 b=texture2D(uBoard,(n+.5)/8.);
        if(b.b<.5) continue;
        vec2 q=g-(n+.5);float h=fract(sin(dot(n,vec2(12.9898,78.233)))*43758.5453);
        float s=.26*(1.+.06*sin(time*1.6+h*6.283));
        float f=exp(-dot(q,q)/s);fb+=f*b.r;fw+=f*b.g;F+=f;S+=f*b.r;}
      if(uMix>.5){
        float m=smoothstep(.47,.62,F);
        if(m>0.){vec2 dd=max(d.rg,0.);float tot=dd.r+dd.g,tg=S/max(F,1e-4);
          float fr=tot>.02?dd.r/tot:tg;fr=mix(fr,tg,m*k*.3);tot=mix(tot,1.5,m*k);
          d.rg=mix(d.rg,vec2(fr,1.-fr)*tot,m);}
      }else{
        float mb=smoothstep(.47,.62,fb),mw=smoothstep(.47,.62,fw),m=max(mb,mw);
        if(m>0.){d.rg=mix(d.rg,vec2(mb,mw)/m*1.5,m*k);}
      }
      d.rg=max(d.rg,vec2(-.3));gl_FragColor=d;}`,
    /* 水面:さざ波の高さ場で格子と墨を屈折させ、水底のゆらめく光(コースティクス)と
       盤の縁の影、空の映り込みを足す。墨と胡粉は厚みから法線を出して、液体のつやを光らせる */
    waveStep:H0+`uniform sampler2D uW;uniform float uDamp;
      void main(){vec2 c=texture2D(uW,vUv).rg;
      float s=texture2D(uW,vL).r+texture2D(uW,vR).r+texture2D(uW,vT).r+texture2D(uW,vB).r;
      gl_FragColor=vec4((s*.5-c.g)*uDamp,c.r,0.,1.);}`,
    display:H0+`uniform sampler2D uDye,uWave;uniform float px,time,uGridA,uCaus,uFoam,uPaper,uCalm,uBright,uLight,uSink,uTextA;uniform sampler2D uText;uniform vec2 wt,dt2;uniform vec3 uDeep,uShallow,uGrid,uInkA,uInkB;
      float ink(vec2 p){vec2 d=max(texture2D(uDye,p).rg,0.);return 2.-exp(-d.r*2.6)-exp(-d.g*2.6);}
      void main(){
      float hL=texture2D(uWave,vUv-vec2(wt.x,0.)).r,hR=texture2D(uWave,vUv+vec2(wt.x,0.)).r;
      float hB=texture2D(uWave,vUv-vec2(0.,wt.y)).r,hT=texture2D(uWave,vUv+vec2(0.,wt.y)).r;
      float hC=texture2D(uWave,vUv).r;
      vec2 sw=vec2(sin(vUv.y*9.+time*.7)+sin((vUv.x+vUv.y)*13.-time*.9),
                   cos(vUv.x*8.-time*.6)+sin((vUv.x-vUv.y)*11.+time*.8))*.0025*(1.-.7*uCalm);
      vec2 n=vec2(hR-hL,hT-hB)*.5+sw;
      vec2 ru=clamp(vUv-n*.13,0.,1.);
      vec2 e2=min(ru,1.-ru);float edge=min(e2.x,e2.y);
      vec3 water=mix(uDeep,uShallow,smoothstep(0.,.35,edge)*.75+.25);
      vec2 q=ru*21.;
      float ca=sin(q.x+sin(q.y*.7+time*.8)*1.6+time*.5)*sin(q.y+sin(q.x*.6-time*.7)*1.6-time*.4);
      water+=pow(max(ca,0.),3.)*uCaus*(1.-.6*uCalm)+clamp((hL+hR+hB+hT-4.*hC)*-3.,0.,.12);
      float fo=fract(sin(dot(floor(ru*170.),vec2(12.9898,78.233)))*43758.5453);
      water+=uFoam*((fo-.5)*.04+.035*sin(ru.x*15.+sin(ru.y*11.+time*.2)*2.)*sin(ru.y*13.-time*.15));
      vec2 g=fract(ru*8.);float e=min(min(g.x,1.-g.x),min(g.y,1.-g.y));
      water=mix(water,uGrid,(1.-smoothstep(px*.5,px*1.7,e))*uGridA);
      vec2 h=ru*8.;float hs=min(min(length(h-vec2(2.)),length(h-vec2(6.))),min(length(h-vec2(2.,6.)),length(h-vec2(6.,2.))));
      water=mix(water,uGrid,(1.-smoothstep(px*2.4,px*3.6,hs))*min(1.,uGridA+.3));
      water=mix(water,vec3(.935,.94,.93)+.012*sin(vUv.x*5.+vUv.y*3.+time*.1),uPaper);
      vec2 iu=clamp(vUv-n*.07,0.,1.);
      vec2 d=max(texture2D(uDye,iu).rg,0.);
      float tot=d.r+d.g,cov=1.-exp(-tot*2.6),fr=d.r/(tot+1e-4);
      fr=mix(fr,smoothstep(.15,.85,fr),.5);
      vec2 gi=vec2(ink(iu+vec2(dt2.x,0.))-ink(iu-vec2(dt2.x,0.)),ink(iu+vec2(0.,dt2.y))-ink(iu-vec2(0.,dt2.y)));
      vec3 N=normalize(vec3(-(n*14.+gi*.9),1.));
      vec3 Lt=normalize(vec3(-.45,.55,1.));
      float dif=dot(N,Lt);
      vec3 inkc=mix(uInkB*(.82+.2*dif),uInkA*(.85+.3*dif),fr);
      inkc=mix(inkc,uDeep*.62,.22*uSink);cov*=1.-.14*uSink;
      vec3 col=mix(water,inkc,cov);
      col+=.07*smoothstep(.35,1.1,vUv.y+n.y*6.+.06*sin(vUv.x*3.+time*.15))*(1.-cov*fr*.6);
      float sp=pow(max(dot(N,normalize(Lt+vec3(0.,0.,1.))),0.),70.);
      float mi=cov;col+=sp*(.16*(1.-mi)+.5*smoothstep(.6,.97,mi));
      col*=mix(.78+.22*smoothstep(0.,.05,min(vUv.x,1.-vUv.y)),1.,uPaper);
      col=mix(col,col*1.03+.015,uBright);
      vec2 lp=vUv-vec2(.3,.78);float lg=exp(-dot(lp,lp)*3.2);
      float ray=.5+.5*sin(atan(lp.y,lp.x)*11.+time*.05);
      col+=uLight*(lg*.11+lg*ray*.035)*vec3(1.,.97,.9)*(1.-cov*fr*.4);
      col*=1.-.09*uSink*(1.-vUv.y);
      if(uTextA>0.){
        vec2 tu=clamp(vUv-n*.05,0.,1.);float ta=texture2D(uText,vec2(tu.x,1.-tu.y)).a*uTextA;
        float lum=dot(col,vec3(.299,.587,.114));
        vec3 tc=mix(vec3(.11,.12,.12),vec3(.95,.95,.93),smoothstep(.46,.3,lum));
        col=mix(col,tc,ta*.9);
      }
      gl_FragColor=vec4(col,1.);}`,
  };
  function compile(t,s){const sh=gl.createShader(t);gl.shaderSource(sh,s);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));return sh;}
  const vs=compile(gl.VERTEX_SHADER,VERT);
  function program(src){const pr=gl.createProgram();gl.attachShader(pr,vs);gl.attachShader(pr,compile(gl.FRAGMENT_SHADER,src));
    gl.bindAttribLocation(pr,0,'aPosition');gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    const u={},n=gl.getProgramParameter(pr,gl.ACTIVE_UNIFORMS);
    for(let i=0;i<n;i++){const nm=gl.getActiveUniform(pr,i).name;u[nm]=gl.getUniformLocation(pr,nm);}
    return {u,bind(){gl.useProgram(pr);}};}
  const P={}; for(const k in FRAG) P[k]=program(FRAG[k]);
  const quad=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,quad);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0); gl.enableVertexAttribArray(0);
  function blit(t){
    if(!t){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);}
    else{gl.bindFramebuffer(gl.FRAMEBUFFER,t.fbo);gl.viewport(0,0,t.w,t.h);}
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  function fbo(w,h,ifmt,fmt,filter){
    const tex=gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,ifmt,w,h,0,fmt,gl.HALF_FLOAT,null);
    const f=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw new Error('fbo');
    gl.viewport(0,0,w,h); gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);
    return {fbo:f,w,h,tx:1/w,ty:1/h,attach(id){gl.activeTexture(gl.TEXTURE0+id);gl.bindTexture(gl.TEXTURE_2D,tex);return id;}};
  }
  function dbl(w,h,i,f,fl){let a=fbo(w,h,i,f,fl),b=fbo(w,h,i,f,fl);
    return {w,h,tx:1/w,ty:1/h,get read(){return a;},get write(){return b;},swap(){const t=a;a=b;b=t;}};}
  const SIM=96, DYE=Math.min(640,Math.max(256,glc.width));
  const vel=dbl(SIM,SIM,gl.RG16F,gl.RG,gl.LINEAR), dye=dbl(DYE,DYE,gl.RGBA16F,gl.RGBA,gl.LINEAR);
  const div=fbo(SIM,SIM,gl.R16F,gl.RED,gl.NEAREST), crl=fbo(SIM,SIM,gl.R16F,gl.RED,gl.NEAREST);
  const prs=dbl(SIM,SIM,gl.R16F,gl.RED,gl.NEAREST);
  const WR=200, wav=dbl(WR,WR,gl.RG16F,gl.RG,gl.LINEAR);
  let wAcc=0;
  // 盤の状態(8×8):r=墨 g=胡粉 b=石あり
  const boardTex=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,boardTex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const bdata=new Uint8Array(256);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,8,8,0,gl.RGBA,gl.UNSIGNED_BYTE,bdata);
  function setBoard(arr){
    for(let i=0;i<64;i++){
      const x=i%8, y=7-((i/8)|0), o=(y*8+x)*4, v=arr[i];
      const on=v>=0; bdata[o]=on?Math.round(v*255):0; bdata[o+1]=on?Math.round((1-v)*255):0; bdata[o+2]=on?255:0; bdata[o+3]=255;
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,boardTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,8,8,0,gl.RGBA,gl.UNSIGNED_BYTE,bdata);
  }
  const textTex=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,textTex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  function setText(cv){ gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,textTex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv); }
  const CURL=14, PITER=18, SETTLE=3.2; let DDISS=.12, VDISS=.55, DAMP=.984;
  function step(dt){
    gl.disable(gl.BLEND);
    P.curl.bind(); gl.uniform2f(P.curl.u.texelSize,vel.tx,vel.ty); gl.uniform1i(P.curl.u.uVelocity,vel.read.attach(0)); blit(crl);
    P.vorticity.bind(); gl.uniform2f(P.vorticity.u.texelSize,vel.tx,vel.ty);
    gl.uniform1i(P.vorticity.u.uVelocity,vel.read.attach(0)); gl.uniform1i(P.vorticity.u.uCurl,crl.attach(1));
    gl.uniform1f(P.vorticity.u.curl,CURL); gl.uniform1f(P.vorticity.u.dt,dt); blit(vel.write); vel.swap();
    P.divergence.bind(); gl.uniform2f(P.divergence.u.texelSize,vel.tx,vel.ty); gl.uniform1i(P.divergence.u.uVelocity,vel.read.attach(0)); blit(div);
    P.clear.bind(); gl.uniform1i(P.clear.u.uTexture,prs.read.attach(0)); gl.uniform1f(P.clear.u.value,.8); blit(prs.write); prs.swap();
    P.pressure.bind(); gl.uniform2f(P.pressure.u.texelSize,vel.tx,vel.ty); gl.uniform1i(P.pressure.u.uDivergence,div.attach(0));
    for(let i=0;i<PITER;i++){ gl.uniform1i(P.pressure.u.uPressure,prs.read.attach(1)); blit(prs.write); prs.swap(); }
    P.gradient.bind(); gl.uniform2f(P.gradient.u.texelSize,vel.tx,vel.ty);
    gl.uniform1i(P.gradient.u.uPressure,prs.read.attach(0)); gl.uniform1i(P.gradient.u.uVelocity,vel.read.attach(1)); blit(vel.write); vel.swap();
    P.advection.bind(); gl.uniform2f(P.advection.u.texelSize,vel.tx,vel.ty); gl.uniform1f(P.advection.u.dt,dt);
    gl.uniform1i(P.advection.u.uVelocity,vel.read.attach(0)); gl.uniform1i(P.advection.u.uSource,vel.read.attach(0));
    gl.uniform1f(P.advection.u.dissipation,VDISS); blit(vel.write); vel.swap();
    gl.uniform1i(P.advection.u.uVelocity,vel.read.attach(0)); gl.uniform1i(P.advection.u.uSource,dye.read.attach(1));
    gl.uniform1f(P.advection.u.dissipation,DDISS); blit(dye.write); dye.swap();
    P.settle.bind(); gl.uniform1i(P.settle.u.uDye,dye.read.attach(0));
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,boardTex); gl.uniform1i(P.settle.u.uBoard,1);
    gl.uniform1f(P.settle.u.k,Math.min(1,SETTLE*dt)); gl.uniform1f(P.settle.u.uMix,MIX<1?1:0); gl.uniform1f(P.settle.u.time,WTIME);
    blit(dye.write); dye.swap();
    // さざ波:120Hz の固定刻みで進める
    wAcc+=dt; P.waveStep.bind(); gl.uniform2f(P.waveStep.u.texelSize,wav.tx,wav.ty);
    gl.uniform1f(P.waveStep.u.uDamp,DAMP);
    let nW=0; while(wAcc>1/120&&nW<4){ wAcc-=1/120; nW++; gl.uniform1i(P.waveStep.u.uW,wav.read.attach(0)); blit(wav.write); wav.swap(); }
  }
  function render(t){
    P.display.bind(); gl.uniform1i(P.display.u.uDye,dye.read.attach(0)); gl.uniform1i(P.display.u.uWave,wav.read.attach(1));
    gl.uniform2f(P.display.u.wt,wav.tx*1.5,wav.ty*1.5); gl.uniform2f(P.display.u.dt2,dye.tx*3.,dye.ty*3.);
    const D_=P.display.u; gl.uniform3fv(D_.uDeep,TH.deep); gl.uniform3fv(D_.uShallow,TH.shallow); gl.uniform3fv(D_.uGrid,TH.grid);
    const TI=scene==='title'?THEMES.sumi:TH;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,textTex); gl.uniform1i(D_.uText,2); gl.uniform1f(D_.uTextA,TEXTA);
    gl.uniform1f(D_.uPaper,PAPER); gl.uniform1f(D_.uCalm,CALM); gl.uniform1f(D_.uBright,BRIGHT); gl.uniform1f(D_.uLight,LIGHT); gl.uniform1f(D_.uSink,SINK); gl.uniform3fv(D_.uInkA,TI.inkA); gl.uniform3fv(D_.uInkB,TI.inkB); gl.uniform1f(D_.uGridA,TH.gridA); gl.uniform1f(D_.uCaus,TH.caus); gl.uniform1f(D_.uFoam,TH.foam);
    gl.uniform1f(P.display.u.px,8/gl.drawingBufferWidth); gl.uniform1f(P.display.u.time,WTIME); blit(null);
  }
  function splat(target,u,v,r,g,b,rad){
    P.splat.bind(); gl.uniform1i(P.splat.u.uTarget,target.read.attach(0));
    gl.uniform2f(P.splat.u.point,u,v); gl.uniform3f(P.splat.u.color,r,g,b); gl.uniform1f(P.splat.u.radius,rad);
    blit(target.write); target.swap();
  }
  function reset(){
    P.clear.bind(); gl.uniform1f(P.clear.u.value,0);
    gl.uniform1i(P.clear.u.uTexture,dye.read.attach(0)); blit(dye.write); dye.swap();
    gl.uniform1i(P.clear.u.uTexture,vel.read.attach(0)); blit(vel.write); vel.swap();
    gl.uniform1i(P.clear.u.uTexture,wav.read.attach(0)); blit(wav.write); wav.swap();
  }
  return {step,render,reset,setBoard,setText,setDiss:v=>{DDISS=v;},setCalm:c=>{VDISS=.55+c*7; DAMP=.984-c*.06;},
    vel:(u,v,dx,dy,rad)=>splat(vel,u,v,dx,dy,0,rad),
    ink:(u,v,r,g,rad)=>splat(dye,u,v,r,g,0,rad),
    wave:(u,v,a,rad)=>splat(wav,u,v,a*(TH.wave||1),0,0,rad)};
}

/* ================= 配置 ================= */
function resize(){
  // 回転中などに大きさが一瞬 0 で来たら、前の大きさのままにする
  const RB=document.body.getBoundingClientRect(); // 根っこ (100vh) の大きさ。iOS のホーム画面では innerHeight が短く来る
  if(!(RB.width>=1&&RB.height>=1)) return;
  DPR=Math.min(window.devicePixelRatio||1,2);
  W=RB.width; H=RB.height;
  ov.width=W*DPR; ov.height=H*DPR; ctx.setTransform(DPR,0,0,DPR,0,0);
  const r=stage.getBoundingClientRect();
  const cup=thKey==='cafe', title=scene==='title';
  const gbs=Math.floor(Math.min(r.width-24, r.height-8, 720)/8)*8;
  if(title){
    const tc=document.getElementById('tCard').getBoundingClientRect();
    bs=Math.round(tc.width-28); bx=Math.round(tc.left+14); by=Math.round(tc.top+14);
  }else{ bs=gbs; bx=Math.round(r.left+(r.width-bs)/2); by=Math.round(r.top+(r.height-bs)/2); }
  cs=bs/8;
  const sc=document.getElementById('saucer');
  for(const [el,pad] of [[glc,0],[frame,title?14:cup?13:10],[sc,Math.round(bs*.2)]]){
    el.style.left=(bx-pad)+'px'; el.style.top=(by-pad)+'px';
    el.style.width=(bs+pad*2)+'px'; el.style.height=(bs+pad*2)+'px';
  }
  if(document.getElementById('result')) placeEnd();
  const g=Math.min(window.devicePixelRatio||1,1.5);
  const want=Math.floor(gbs*g); if(glc.width!==want) glc.width=glc.height=want;
}
resize();
try{ fluid=initFluid(); }catch(e){ fluid=null; console.warn('fluid off',e); }
addEventListener('resize',()=>{ resize(); });

const cx=i=>bx+(i%8+.5)*cs, cy=i=>by+(((i/8)|0)+.5)*cs;
const U=x=>(x-bx)/bs, V=y=>1-(y-by)/bs;

/* ================= オセロのルール (core.js) ================= */
const C=window.ShizukuCore;
let MIX=1, rule='normal';
const own=C.own, shareOf=C.shareOf, flipLines=C.flipLines, moves=C.moves, count=C.count;
const apply=(b,p,i)=>C.apply(b,p,i,MIX);
/* コンピュータの強さ (やさしい / ふつう / つよい)。みずうらない と 毎日の一問の相手は いつも「ふつう」以上 */
let lv='normal';
try{ const v=localStorage.getItem('shizuku-lv'); if(C.LEVELS[v]) lv=v; }catch(e){}
const cpuMove=(b,p,l)=>C.cpuMove(b,p,l||lv,MIX);

/* 記録と段位 (コンピュータと対局したときだけ)。点は へらない */
function loadRec(){ let r=null; try{ r=JSON.parse(localStorage.getItem('shizuku-rec')||'null'); }catch(e){}
  r=r&&typeof r==='object'?r:{}; r.pts=r.pts||0; for(const k in C.LEVELS) r[k]=Object.assign({w:0,l:0,d:0},r[k]||{}); return r; }
let REC=loadRec();
function saveRec(){ try{ localStorage.setItem('shizuku-rec',JSON.stringify(REC)); }catch(e){} }
/* 毎日の一問。記録は 解いた日の一覧と れんぞく日数 */
function loadDaily(){ let d=null; try{ d=JSON.parse(localStorage.getItem('shizuku-daily')||'null'); }catch(e){}
  d=d&&typeof d==='object'?d:{}; d.done=d.done||{}; return d; }
let DAILY=loadDaily(), PUZ=null;
function saveDaily(){ try{ localStorage.setItem('shizuku-daily',JSON.stringify(DAILY)); }catch(e){} }
function dailyStreak(){ let n=0; const d=new Date(); if(!DAILY.done[C.dateKey(d)]) d.setDate(d.getDate()-1);
  while(DAILY.done[C.dateKey(d)]){ n++; d.setDate(d.getDate()-1); } return n; }
/* 問題づくりは 読み切りを なんども するので 1〜2 秒 かかることがある。画面を止めないよう 裏の糸 (Worker) で作り、
   その日の ぶんは 覚えておく。タイトルを 開いたときに 先に 作りはじめる */
let puzWait=null;
function cachedPuzzle(k){ try{ const c=JSON.parse(localStorage.getItem('shizuku-puz')||'null'); if(c&&c.date===k&&Array.isArray(c.board)&&c.board.length===64) return c; }catch(e){} return null; }
function getPuzzle(){
  const k=C.dateKey(); if(PUZ&&PUZ.date===k) return Promise.resolve(PUZ);
  const c=cachedPuzzle(k); if(c){ PUZ=c; return Promise.resolve(PUZ); }
  if(puzWait&&puzWait.k===k) return puzWait.p;
  const keep=P=>{ PUZ=P; try{ localStorage.setItem('shizuku-puz',JSON.stringify({date:P.date,board:P.board,answer:P.answer})); }catch(e){} return P; };
  const p=new Promise(res=>{
    let w=null; try{ w=new Worker('./core.js'); }catch(e){}
    if(!w){ setTimeout(()=>res(keep(C.makePuzzle(k))),30); return; }
    w.onmessage=e=>{ w.terminate(); res(keep(e.data||C.makePuzzle(k))); };
    w.onerror=()=>{ w.terminate(); res(keep(C.makePuzzle(k))); };
    w.postMessage(k);
  });
  puzWait={k,p}; return p;
}
function updateTitleRec(){
  const r=C.rankOf(REC.pts), tot=Object.keys(C.LEVELS).reduce((a,k)=>a+REC[k].w,0);
  $('tRank').textContent='段位 '+r.n+(tot?'　'+tot+'勝':'');
  const done=!!DAILY.done[C.dateKey()], st=dailyStreak();
  $('tDaily').textContent=(done?'今日の一問 ✓':'今日の一問')+(st>1?'　'+st+'日つづけて':'');
}

/* ================= 状態 ================= */
let board=new Array(64).fill(-1);   // ルール上の盤(すぐ確定)
let shown=new Array(64).fill(-1);   // 見えている盤(しずくが落ちてから変わる)
let turn=1, mode='cpu', busy=true, over=false, lastMove=-1;
const HUMAN=1, CPU=2;
/* みずうらない:自分の番に盤をしっかりかき混ぜると、水がうずを巻いて「いい手」のマスを教えてくれる。1局3回まで */
let urn={1:3,2:3}, stirAcc=0, divined=false, vortex=null, hintCell=-1, showAns=false;
function soundDivine(){
  if(!AC||!soundOn) return;
  const t=AC.currentTime;
  const n=noiseSrc(t,1.6), bp=AC.createBiquadFilter(); bp.type='bandpass'; bp.Q.value=3;
  bp.frequency.setValueAtTime(300,t); bp.frequency.exponentialRampToValueAtTime(1400,t+.8); bp.frequency.exponentialRampToValueAtTime(260,t+1.6);
  n.connect(bp); env(bp,t,.3,t+1.6,.2,1.2);
  [523.3,784,1046.5].forEach((f,i)=>{ const o=AC.createOscillator(); o.type='sine'; o.frequency.value=f;
    env(o,t+.5+i*.14,.02,t+1.9+i*.14,.07,1.4); o.start(t+.5+i*.14); o.stop(t+2+i*.14); });
}
function checkDivine(){
  const human=mode==='pvp'||turn===HUMAN;
  if(busy||over||!human||divined||mode==='daily'||stirAcc<bs*1.6) return;
  stirAcc=0; divined=true;
  if(urn[turn]<=0){ setSub('みずうらない は つかいきった'); return; }
  urn[turn]--;
  const m=cpuMove(board,turn,lv==='easy'?'normal':lv);
  vortex={i:m,t:0,a:0,w:0}; hintCell=m;
  setSub('水が うずを まいて おしえている…(のこり'+urn[turn]+')');
  soundDivine();
}
function stepVortex(dt){
  stirAcc*=Math.exp(-dt*.0006);
  if(!vortex||!fluid) return;
  vortex.t+=dt; vortex.a+=dt; vortex.w+=dt;
  const x=cx(vortex.i), y=cy(vortex.i);
  if(vortex.a>70){ vortex.a=0;
    for(let k=0;k<6;k++){
      const a=k*Math.PI/3+vortex.t*.004, r=cs*.42, px=x+Math.cos(a)*r, py=y+Math.sin(a)*r;
      const vx=(-Math.sin(a)-.35*Math.cos(a))*170, vy=(Math.cos(a)-.35*Math.sin(a))*170;
      fluid.vel(U(px),V(py),vx,-vy,.0011);
    }
  }
  if(vortex.w>380){ vortex.w=0; fluid.wave(U(x),V(y),-.35,.00022); }
  if(vortex.t>2200) vortex=null;
}
try{ mode=localStorage.getItem('shizuku-mode')||'cpu'; }catch(e){}
const drops=[], ripples=[], queue=[];
const $=id=>document.getElementById(id);
/* 波紋:水面(WebGL)が使えるときは本物のさざ波を立てる */
function ripple(x,y,big){
  if(fluid) fluid.wave(U(x),V(y), big?-.9:-.35, big?.0005:.0003);
  else ripples.push({x,y,t:0,big});
}
function later(ms,fn){ queue.push({at:performance.now()+ms,fn}); }
function syncShown(){ if(fluid) fluid.setBoard(shown); updateScore(); }
function updateScore(){
  const [k,w]=count(shown); $('nB').textContent=Math.round(k); $('nW').textContent=Math.round(w);
  const pa=k+w>0?k/(k+w)*100:50;
  $('rA').style.width=pa+'%'; $('rLa').textContent=Math.round(pa); $('rLb').textContent=100-Math.round(pa);
  $('pB').classList.toggle('on',turn===1&&!over); $('pW').classList.toggle('on',turn===2&&!over);
}
function setMsg(t){ $('msg').textContent=t; }
function setSub(t){ $('sub').textContent=t; }
function turnMsg(){
  if(mode==='daily'){ setMsg(turn===HUMAN?'今日の一問　黒で 勝ちきろう':'かんがえ中…'); setSub(turn===HUMAN&&!over?'のこり'+board.filter(v=>v<0).length+'マス。はじめに 勝てる手は ひとつだけ':''); return; }
  if(mode==='cpu') setMsg(turn===HUMAN?'あなたの番('+TH.names[0]+')':'かんがえ中…');
  else setMsg(TH.names[turn-1]+'の番');
  const human=mode==='pvp'||turn===HUMAN;
  setSub(human&&!over ? (urn[turn]>0?'かきまぜると 水が いい手を おしえてくれる(のこり'+urn[turn]+')':'みずうらない は つかいきった') : '');
}

/* 天から一滴 */
function dropAt(i,p,onLand){
  drops.push({i,p,t:0,dur:520,onLand});
}
function land(d){
  if(d.title) return titleLand(d);
  const x=cx(d.i), y=cy(d.i), u=U(x), v=V(y), white=d.p===2;
  if(fluid){
    fluid.ink(u,v, white?0:3.2, white?3.2:0, .0011);
    fluid.ink(u,v, white?0:.7, white?.7:0, .0045);
    const a0=Math.random()*Math.PI;
    for(let k=0;k<6;k++){
      const a=a0+k*Math.PI/3, r=cs*.22;
      fluid.vel(U(x+Math.cos(a)*r),V(y+Math.sin(a)*r), Math.cos(a)*95, -Math.sin(a)*95, .0012);
    }
  }
  ripple(x,y,1);
  shown[d.i]=d.p===1?1:0; syncShown();
  soundDrop(white);
  spawnSplash(x,y,d.p);
  const xi=d.i%8, yi=(d.i/8)|0;
  const nb=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>{const x=xi+a,y=yi+b;return x>=0&&x<8&&y>=0&&y<8&&own(shown[y*8+x])===d.p;}).length;
  if(nb) soundMerge(nb);
  if(d.onLand) d.onLand();
}
function flipCell(j,p,dx,dy,k,nv){
  const x=cx(j), y=cy(j), u=U(x), v=V(y), toW=p===2, dl=Math.abs(nv-shown[j]);
  if(fluid){
    fluid.ink(u,v, toW?-1.6*dl:2.4*dl, toW?2.4*dl:-1.6*dl, .0010);
    fluid.vel(U(x-dx*cs*.25),V(y-dy*cs*.25), dx*120, -dy*120, .0016);
  }
  ripple(x,y,0);
  shown[j]=nv; syncShown();
  if(k<9) soundFlip(k);
}
function play(i,p){
  const L=flipLines(board,p,i); if(!L) return;
  busy=true; lastMove=-1; hintCell=-1; vortex=null; setSub('');
  // まぜまぜ は「はさむ」と「にじむ」を 分けて 見せる (C.apply は その 2 つを つづけて やる)
  board= MIX<1 ? C.flip(board,p,i,MIX) : apply(board,p,i);
  dropAt(i,p,()=>{
    lastMove=i;
    let maxLen=0, k=0;
    for(const l of L){
      maxLen=Math.max(maxLen,l.line.length);
      l.line.forEach((j,n)=>{ const kk=k++, nv=board[j]; later(120+n*120,()=>flipCell(j,p,l.dx,l.dy,kk,nv)); });
    }
    later(120+maxLen*120+260,()=>{ if(MIX<1) seepStep(()=>nextTurn(p)); else nextTurn(p); });
  });
}
/* にじみ: となりあう 石どうしが 色を わけあう。持ち主が かわった マスには 水の輪を 出す */
let seepMarks=[];
function seepStep(done){
  const nb=C.seep(board), changed=[];
  for(let i=0;i<64;i++){ if(board[i]<0) continue;
    if(own(nb[i])!==own(board[i])) changed.push(i);
    shown[i]=nb[i]; }
  board=nb;
  changed.forEach((j,k)=>{ const x=cx(j), y=cy(j), toW=own(nb[j])===2;
    if(fluid) fluid.ink(U(x),V(y), toW?-.5:.8, toW?.8:-.5, .0010);
    ripple(x,y,0); if(k<4) later(k*70,()=>soundFlip(k)); });
  seepMarks=changed.map(i=>({i,t:performance.now()}));
  syncShown();
  if(changed.length) setSub('にじんで '+changed.length+'マスの 色が かわった');
  later(changed.length?650:120,done);
}
function nextTurn(p){
  const o=3-p;
  if(moves(board,o).length){ turn=o; }
  else if(moves(board,p).length){
    turn=p; updateScore();
    setMsg((mode!=='pvp'?(o===HUMAN?'あなた':'コンピュータ'):TH.names[o-1])+'は パス');
    later(1200,()=>{ busy=false; afterTurn(); });
    return;
  }else{ return finish(); }
  busy=false; afterTurn();
}
function afterTurn(){
  divined=false; stirAcc=0; hintCell=-1;
  updateScore(); turnMsg();
  if(mode!=='pvp'&&turn===CPU){
    busy=true;
    later(450,()=>{ const m=cpuMove(board,CPU,mode==='daily'?'hard':lv); play(m,CPU); });
  }
}
/* 終局:墨のにじみがゆっくり止まり(0.8秒)、水面が静まり(1.0秒)、盤が少し明るくなって
   中央に勝敗が浮かぶ(0.8秒)→0.5秒おいてスコア→最後にボタン。盤はそのまま残す */
function finish(){
  over=true; busy=true; updateScore(); setMsg('おしまい'); setSub(''); hintCell=-1; vortex=null;
  document.body.classList.add('ended');
  const [k,w]=count(board), tie=Math.abs(k-w)<1e-6, bw=k>w;
  let who='', big;
  if(tie){ big='引き分け'; endKind='tie'; }
  else if(mode==='daily'){ big= bw?'正解':'ざんねん'; endKind= bw?'win':'lose'; }
  else if(mode==='cpu'){ big= bw?'勝利':'敗北'; endKind= bw?'win':'lose'; }
  else { who=TH.names[bw?0:1]; big='勝利'; endKind='win'; }
  $('result').textContent=(who?who+'の':'')+big;
  let note='';
  if(mode==='cpu'){
    const r0=C.rankOf(REC.pts), L=C.LEVELS[lv];
    REC[lv][tie?'d':bw?'w':'l']++; if(bw&&!tie) REC.pts+=L.pt; saveRec();
    const r1=C.rankOf(REC.pts), R=REC[lv];
    note=L.name+'　'+R.w+'勝 '+R.l+'敗'+(R.d?' '+R.d+'分':'')+'　・　'+(r1.i>r0.i?'段位が あがった ── '+r1.n:'段位 '+r1.n+(r1.next?'(つぎまで '+r1.next+')':''));
  }else if(mode==='daily'){
    if(bw&&!tie&&!DAILY.done[C.dateKey()]){ DAILY.done[C.dateKey()]=1; saveDaily(); }
    const st=dailyStreak();
    note= bw&&!tie ? '今日の一問 クリア'+(st>1?'　'+st+'日つづけて':'') : '「答えを みる」か、「もう一局」で もういちど';
  }
  $('endRec').textContent=note;
  $('bAns').hidden= mode!=='daily';
  if(fluid){
    const c=document.createElement('canvas'); c.width=c.height=512; const g=c.getContext('2d');
    g.fillStyle='#fff'; g.textAlign='center'; g.textBaseline='middle';
    const spaced=(t,y,size,sp)=>{ g.font='600 '+size+"px 'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP',serif";
      const ws=[...t].map(ch=>g.measureText(ch).width), tw=ws.reduce((a,b)=>a+b,0)+sp*(ws.length-1);
      let x=256-tw/2; [...t].forEach((ch,i)=>{ g.fillText(ch,x+ws[i]/2,y); x+=ws[i]+sp; }); };
    if(who) spaced(who,150,40,18);
    spaced(big,262,big.length>2?118:160,big.length>2?14:30);
    fluid.setText(c);
  }
  endT=0; placeEnd();
  later(1800,soundEnd);
  later(2900,()=>$('endBtns').classList.add('on'));
}
function clearEnd(){
  endT=-1; endKind=''; document.body.classList.remove('ended');
  $('endBtns').classList.remove('on');
}
function placeEnd(){
  const G=id=>document.getElementById(id);
  G('endBtns').style.top=(by+bs+22)+'px';
}
const ease01=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
function stepEnd(dt){
  if(endT>=0){
    endT+=dt;
    CALM=ease01(endT/1800); BRIGHT=ease01((endT-1000)/1000);
    const l=ease01((endT-1800)/1600);
    LIGHT= endKind==='win'?l:0; SINK= endKind==='lose'?l:0; TEXTA=ease01((endT-1800)/800);
  }else{
    const f=Math.min(1,dt*.004); TEXTA-=TEXTA*Math.min(1,dt*.01); CALM-=CALM*f; BRIGHT-=BRIGHT*f; LIGHT-=LIGHT*f; SINK-=SINK*f;
  }
  if(fluid) fluid.setCalm(CALM);
  WTIME+=dt*.001*(1-CALM*.94);
}
let gameTok=0;
function newGame(){
  gameTok++; showAns=false;
  queue.length=0; drops.length=0; splash.length=0; ripples.length=0; seepMarks=[];
  board=new Array(64).fill(-1); shown=new Array(64).fill(-1);
  over=false; busy=true; turn=1; lastMove=-1; urn={1:3,2:3}; hintCell=-1; vortex=null; setSub('');
  clearEnd();
  if(fluid){ fluid.setBoard(shown); fluid.setDiss(4); later(650,()=>fluid.setDiss(.45)); }
  updateScore(); setMsg('');
  if(mode==='daily'){
    MIX=1; urn={1:0,2:0}; const tok=++gameTok;
    setMsg('今日の一問を 水に うかべています…');
    getPuzzle().then(P=>{ if(tok!==gameTok||mode!=='daily'||scene!=='game') return;
      board=P.board.slice(); shown=P.board.slice(); syncShown();
      later(600,()=>{ busy=false; afterTurn(); }); });
    return;
  }
  MIX= rule==='mix'?.6:1;
  const init=[[27,2],[28,1],[35,1],[36,2]];
  for(const [i,p] of init) board[i]=p===1?1:0;
  if(MIX<1) setMsg('はさむと 色が まざる。多い色が そのマスの もちぬし');
  init.forEach(([i,p],n)=>later(750+n*260,()=>dropAt(i,p)));
  later(750+4*260+700,()=>{ busy=false; afterTurn(); });
}

/* ================= 入力 ================= */
let down=false, lx=0, ly=0, moved=false;
const inBoard=(x,y)=>x>=bx&&x<bx+bs&&y>=by&&y<by+bs;
ov.addEventListener('pointerdown',e=>{
  initAudio(); if(AC&&AC.state==='suspended') AC.resume();
  const x=e.clientX, y=e.clientY; down=true; lx=x; ly=y; moved=false;
  if(!inBoard(x,y)) return;
  if(scene==='title'){ ripple(x,y,0); soundTouch(); return; }
  if(over){ down=false; return; }
  const i=((y-by)/cs|0)*8+((x-bx)/cs|0);
  const human = mode==='pvp' || turn===HUMAN;
  if(!busy&&!over&&human&&flipLines(board,turn,i)){ play(i,turn); return; }
  // 打てないところ:水面が揺れるだけ
  ripple(x,y,0);
  if(fluid){
    const a=Math.random()*Math.PI*2;
    for(let k=0;k<4;k++){ const t=a+k*Math.PI/2;
      fluid.vel(U(x+Math.cos(t)*cs*.2),V(y+Math.sin(t)*cs*.2),-Math.sin(t)*70,-Math.cos(t)*70,.0016); }
  }
  soundTouch();
});
ov.addEventListener('pointermove',e=>{
  if(!down||!fluid) return;
  const x=e.clientX, y=e.clientY;
  if(Math.hypot(x-lx,y-ly)<3) return;
  if(inBoard(x,y)){ moved=true; fluid.vel(U(x),V(y),(x-lx)/bs*2600,-(y-ly)/bs*2600,.0016); fluid.wave(U(x),V(y),-.18,.00025);
    stirAcc+=Math.hypot(x-lx,y-ly); checkDivine(); }
  lx=x; ly=y;
});
addEventListener('pointerup',()=>down=false);
addEventListener('pointercancel',()=>down=false);

$('bNew').addEventListener('click',newGame);
function setRule(r){
  rule=r; MIX= r==='mix'?.6:1; document.body.dataset.rule=r;
  try{localStorage.setItem('shizuku-rule',r);}catch(e){}
  document.querySelectorAll('#segRule button').forEach(x=>x.classList.toggle('on',x.dataset.v===r));
  requestAnimationFrame(resize);
}
try{ setRule(localStorage.getItem('shizuku-rule')==='mix'?'mix':'normal'); }catch(e){ setRule('normal'); }
document.querySelectorAll('#segRule button').forEach(b=>b.addEventListener('click',()=>{ setRule(b.dataset.v); if(scene==='game') newGame(); }));
function setLv(v){ lv=v; try{localStorage.setItem('shizuku-lv',v);}catch(e){}
  document.querySelectorAll('#segLv button').forEach(x=>x.classList.toggle('on',x.dataset.v===v)); }
setLv(lv);
document.querySelectorAll('#segLv button').forEach(b=>b.addEventListener('click',()=>{ const ch=b.dataset.v!==lv; setLv(b.dataset.v); if(ch&&scene==='game'&&mode==='cpu') newGame(); }));
function setTheme(k){
  thKey=k; TH=THEMES[k]; document.body.dataset.th=k;
  try{localStorage.setItem('shizuku-th',k);}catch(e){}
  document.querySelectorAll('#segTheme button').forEach(x=>x.classList.toggle('on',x.dataset.v===k));
  resize(); updateScore(); if(!over) turnMsg();
}
document.querySelectorAll('#segTheme button').forEach(b=>b.addEventListener('click',()=>setTheme(b.dataset.v)));
setTheme(thKey);
$('bAgain').addEventListener('click',newGame);
/* 今日の一問の 答え合わせ: 問題の 盤に もどし、はじめに 勝てる 1 手を みずうらない と 同じ 水の渦と 光の輪で しめす */
function showAnswer(){
  if(mode!=='daily'||!PUZ) return;
  clearEnd(); queue.length=0; drops.length=0;
  board=PUZ.board.slice(); shown=PUZ.board.slice(); syncShown();
  turn=1; over=true; busy=true; lastMove=-1; showAns=true;
  hintCell=PUZ.answer; vortex={i:PUZ.answer,t:0,a:0,w:0};
  setMsg('はじめに 勝てる手は ここ'); setSub('「もう一局」で ためしてみよう');
  if(AC) soundDivine();
  $('bAns').hidden=true; $('endRec').textContent='';
  later(1400,()=>$('endBtns').classList.add('on'));
}
$('bAns').addEventListener('click',showAnswer);
$('bToT').addEventListener('click',toTitle);
document.querySelectorAll('#segSnd button').forEach(b=>{
  b.classList.toggle('on',(b.dataset.v==='on')===soundOn);
  b.addEventListener('click',()=>{ soundOn=b.dataset.v==='on';
    document.querySelectorAll('#segSnd button').forEach(x=>x.classList.toggle('on',x===b));
    try{localStorage.setItem('shizuku-snd',soundOn?'on':'off');}catch(e){} });
});

/* ================= 画面:タイトル ⇄ 対局 =================
   タイトルのカードの水面が、そのまま盤へひろがる。タイトルの墨は溶けて消え、盤の線が浮かぶ */
let tTimer=400, tFlow=0;
function titleDrop(){
  const m=bs*.16, x=bx+m+Math.random()*(bs-2*m), y=by+m+Math.random()*(bs-2*m);
  drops.push({x,ty:y,p:Math.random()<.66?1:2,t:0,dur:620,title:true});
}
function titleLand(d){
  const u=U(d.x), v=V(d.ty), b=d.p===1;
  if(fluid){
    fluid.ink(u,v, b?2.2:0, b?0:2.4, .0007);
    fluid.ink(u,v, b?.45:0, b?0:.35, .006);
    for(let k=0;k<4;k++){ const a=Math.random()*Math.PI*2, r=bs*.03;
      fluid.vel(U(d.x+Math.cos(a)*r),V(d.ty+Math.sin(a)*r),Math.cos(a)*120,-Math.sin(a)*120,.0012); }
  }
  ripple(d.x,d.ty,1); spawnSplash(d.x,d.ty,d.p);
  if(AC) soundDrop(!b);
}
function stepTitle(dt){
  if(scene!=='title') return;
  tTimer-=dt; if(tTimer<=0){ titleDrop(); tTimer=1500+Math.random()*1900; }
  tFlow-=dt; if(tFlow<=0&&fluid){ tFlow=500;
    const x=bx+Math.random()*bs, y=by+Math.random()*bs, a=Math.random()*Math.PI*2;
    fluid.vel(U(x),V(y),Math.cos(a)*40,Math.sin(a)*40,.006); }
}
function startGame(m){
  initAudio(); if(AC&&AC.state==='suspended') AC.resume();
  mode=m; scene='game'; document.body.dataset.scene='game';
  drops.length=0; splash.length=0;
  resize(); newGame();
}
function toTitle(){
  scene='title'; document.body.dataset.scene='title';
  queue.length=0; drops.length=0; splash.length=0; busy=true; over=true; vortex=null; hintCell=-1; lastMove=-1; showAns=false;
  clearEnd();
  board=new Array(64).fill(-1); shown=new Array(64).fill(-1);
  if(fluid){ fluid.setBoard(shown); fluid.setDiss(.12); }
  tTimer=700; MIX= rule==='mix'?.6:1; updateTitleRec(); resize();
  setTimeout(()=>{ getPuzzle().catch(()=>{}); },1500);
}
function openSheet(p){ $('sheet').dataset.p=p; $('sheet').classList.remove('hide'); $('sheetBg').classList.remove('hide'); }
function closeSheet(){ $('sheet').classList.add('hide'); $('sheetBg').classList.add('hide'); }
$('tCpu').addEventListener('click',()=>startGame('cpu'));
$('tPvp').addEventListener('click',()=>startGame('pvp'));
$('tDaily').addEventListener('click',()=>startGame('daily'));
$('tHow').addEventListener('click',()=>openSheet('how'));
$('tSet').addEventListener('click',()=>openSheet('set'));
$('bMenu').addEventListener('click',()=>openSheet('set'));
$('bBack').addEventListener('click',toTitle);
$('bClose').addEventListener('click',closeSheet);
$('sheetBg').addEventListener('click',closeSheet);
$('bNew').addEventListener('click',closeSheet);

/* ================= 描画(しずく・波紋・打てる場所) ================= */
/* ---- 落ちてくる一滴:速さで縦にのび、尾を引き、水面に映り、着水で王冠としぶきが跳ねる ---- */
function dropPath(r){
  ctx.beginPath(); ctx.moveTo(0,-r*2.5);
  ctx.bezierCurveTo(r*.35,-r*1.6,r*1.02,-r*.75,r,0); ctx.arc(0,0,r,0,Math.PI);
  ctx.bezierCurveTo(-r*1.02,-r*.75,-r*.35,-r*1.6,0,-r*2.5); ctx.closePath();
}
function paintBlob(r,white,round){
  const g=ctx.createRadialGradient(-r*.35,-r*.4,r*.05,0,0,r*1.25);
  const cl=white?TH.dB:TH.dA;
  g.addColorStop(0,cl[0]); g.addColorStop(white?.55:.35,cl[1]); g.addColorStop(1,cl[2]);
  ctx.fillStyle=g; ctx.fill();
  // 底の照り返し(光が中を通って下に集まる)
  const g2=ctx.createRadialGradient(r*.2,r*.5,0,r*.2,r*.5,r*.7);
  g2.addColorStop(0,white?'rgba(255,255,255,.7)':TH.glow); g2.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=g2; ctx.fill();
  ctx.lineWidth=Math.max(.8,r*.06); ctx.strokeStyle=white?'rgba(28,26,23,.28)':'rgba(255,255,255,.14)'; ctx.stroke();
  // つやの光
  ctx.fillStyle='rgba(255,255,255,.92)';
  ctx.beginPath(); ctx.ellipse(-r*.38,round?-r*.38:-r*.55,r*.17,r*.3,-.55,0,7); ctx.fill();
  ctx.beginPath(); ctx.arc(-r*.08,round?-r*.62:-r*1.05,r*.07,0,7); ctx.fill();
}
function drawDrop(d){
  const x=d.x!==undefined?d.x:cx(d.i), ty=d.ty!==undefined?d.ty:cy(d.i), y0=-60, k=Math.min(1,d.t/d.dur), y=y0+(ty-y0)*k*k;
  const r=cs*.24, white=d.p===2, vel=k;               // 速いほど縦にのびる
  const wob=Math.sin(d.t*.035)*.06*(1-k);
  const sx=1-.12*vel+wob, sy=1+.45*vel-wob;
  // 落ちてくる軌跡(細い光の尾)
  const len=Math.min(cs*3.2,k*cs*4.2);
  const tg=ctx.createLinearGradient(x,y-len,x,y-r*2);
  tg.addColorStop(0,'rgba(255,255,255,0)');
  tg.addColorStop(1,white?'rgba(255,255,255,.55)':'rgba(28,26,23,.32)');
  ctx.strokeStyle=tg; ctx.lineWidth=r*.35; ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(x,y-len); ctx.lineTo(x,y-r*2.2); ctx.stroke();
  // 水面に落ちる影と、近づくにつれて映る逆さの一滴
  ctx.save(); ctx.beginPath(); ctx.rect(bx,by,bs,bs); ctx.clip();
  ctx.globalAlpha=.1+.28*k; ctx.fillStyle='#16201f';
  const sh=r*(2.2-1.2*k);
  ctx.beginPath(); ctx.ellipse(x+r*.5*(1-k),ty+r*.3,sh,sh*.6,0,0,7); ctx.fill();
  if(k>.45){
    const gap=(ty-y);
    ctx.globalAlpha=(k-.45)*.55;
    ctx.translate(x,ty+gap*.85+r*.6); ctx.scale(sx*.95,-sy*.8);
    dropPath(r); paintBlob(r,white,false);
  }
  ctx.restore(); ctx.globalAlpha=1;
  // 本体
  ctx.save(); ctx.translate(x,y); ctx.scale(sx,sy);
  ctx.shadowColor='rgba(20,28,27,.35)'; ctx.shadowBlur=r*.8; ctx.shadowOffsetY=r*.3;
  dropPath(r);
  ctx.fillStyle='#000'; ctx.fill(); ctx.shadowColor='transparent';
  paintBlob(r,white,false);
  ctx.restore();
  // 後を追う小さな粒
  for(const [lag,rr] of [[.16,.32],[.28,.2]]){
    const k2=Math.max(0,k-lag); if(k2<=0) continue;
    const y2=y0+(ty-y0)*k2*k2;
    ctx.save(); ctx.translate(x+Math.sin(d.t*.02+lag*9)*r*.15,y2); ctx.beginPath(); ctx.arc(0,0,r*rr,0,7);
    paintBlob(r*rr,white,true); ctx.restore();
  }
}
/* 着水のしぶき:外へ散る王冠の粒と、真ん中から跳ね返る一粒(水柱) */
const splash=[];
function spawnSplash(x,y,p){
  const n=14;
  for(let k=0;k<n;k++){
    const a=k/n*Math.PI*2+Math.random()*.35, sp=cs*(1.1+Math.random()*1.5);
    splash.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp*.75,z:cs*.05,vz:cs*(2.4+Math.random()*2.2),
      r:cs*(.03+Math.random()*.035),p,jet:false});
  }
  splash.push({x,y,vx:0,vy:0,z:cs*.1,vz:cs*6.6,r:cs*.085,p,jet:true});
}
function soundPlip(big){
  if(!AC||!soundOn) return;
  const t=AC.currentTime, f=(big?520:900)+Math.random()*300;
  const o=AC.createOscillator(); o.type='sine';
  o.frequency.setValueAtTime(f,t); o.frequency.exponentialRampToValueAtTime(f*1.7,t+.07);
  env(o,t,.004,t+.14,big?.1:.035,.8); o.start(t); o.stop(t+.16);
}
function updateSplash(dt){
  const s=dt*.001, G=cs*22;
  for(let i=splash.length-1;i>=0;i--){
    const q=splash[i];
    q.vz-=G*s; q.x+=q.vx*s; q.y+=q.vy*s; q.z+=q.vz*s;
    if(q.z<=0&&q.vz<0){
      splash.splice(i,1);
      if(!inBoard(q.x,q.y)) continue;
      const white=q.p===2, a=q.jet?.9:.45;
      if(fluid){
        fluid.ink(U(q.x),V(q.y), white?0:a, white?a:0, q.jet?.0004:.00014);
        fluid.wave(U(q.x),V(q.y), q.jet?-.45:-.12, q.jet?.0003:.0001);
      }
      if(q.jet){ if(!fluid) ripples.push({x:q.x,y:q.y,t:0,big:0}); soundPlip(true); }
      else if(Math.random()<.35) soundPlip(false);
    }
  }
}
function drawSplash(){
  for(const q of splash){
    const white=q.p===2;
    ctx.globalAlpha=.18; ctx.fillStyle='#16201f';
    ctx.beginPath(); ctx.ellipse(q.x,q.y,q.r*1.2,q.r*.7,0,0,7); ctx.fill();
    ctx.globalAlpha=1;
    ctx.save(); ctx.translate(q.x,q.y-q.z);
    const st=q.jet?1+Math.min(.9,Math.abs(q.vz)/(cs*9)):1;
    ctx.scale(1/Math.sqrt(st),st);
    ctx.beginPath(); ctx.arc(0,0,q.r,0,7); paintBlob(q.r,white,true);
    ctx.restore();
  }
}
function draw(t){
  ctx.clearRect(0,0,W,H);
  if(scene==='title'){ for(const d of drops) drawDrop(d); drawSplash(); return; }
  // 打てる場所:水面の小さな気配
  const human = mode==='pvp' || turn===HUMAN;
  if(!busy&&!over&&human){
    const ms=moves(board,turn), pulse=.5+.5*Math.sin(t*.003);
    for(const i of ms){
      ctx.globalAlpha=.25+.2*pulse;
      ctx.fillStyle= turn===1?(TH.dotA||TH.hintA):TH.hintB;
      if(TH.dotA) ctx.globalAlpha=.55+.3*pulse;
      ctx.beginPath(); ctx.arc(cx(i),cy(i),cs*.08,0,7); ctx.fill();
      ctx.globalAlpha=.18*pulse; ctx.strokeStyle=ctx.fillStyle; ctx.lineWidth=1;
      ctx.beginPath(); ctx.arc(cx(i),cy(i),cs*(.15+.08*pulse),0,7); ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  // WebGL が使えないときの石
  if(!fluid){
    for(let i=0;i<64;i++) if(shown[i]>=0){
      ctx.fillStyle= own(shown[i])===1?TH.hintA:TH.hintB;
      ctx.beginPath(); ctx.arc(cx(i),cy(i),cs*.38,0,7); ctx.fill();
    }
  }
  // にじみで 持ち主が かわった マス: 1 秒ほど ひろがる 輪
  if(seepMarks.length){ const now=performance.now(); seepMarks=seepMarks.filter(m=>now-m.t<1100);
    for(const m of seepMarks){ const a=(now-m.t)/1100, o=own(board[m.i]);
      ctx.globalAlpha=(1-a)*.9; ctx.strokeStyle=o===1?TH.hintA:TH.hintB; ctx.lineWidth=2.2;
      ctx.beginPath(); ctx.arc(cx(m.i),cy(m.i),cs*(.2+.25*a),0,7); ctx.stroke(); }
    ctx.globalAlpha=1; }
  // まぜまぜ:まざったマスの真ん中に、いまの持ち主の色の小さな粒
  if(MIX<1){
    for(let i=0;i<64;i++){ const v=shown[i]; if(v<0||v<.02||v>.98) continue;
      const o=own(v), r=Math.max(3,cs*.075);
      ctx.fillStyle=o===1?TH.hintA:TH.hintB; ctx.strokeStyle=o===1?'rgba(255,255,255,.75)':'rgba(20,16,12,.55)'; ctx.lineWidth=1.2;
      ctx.beginPath(); ctx.arc(cx(i),cy(i),r,0,7); ctx.fill(); ctx.stroke(); }
  }
  // みずうらないが指すマス:水面にやわらかな光の輪
  if(hintCell>=0&&(!busy||showAns)){
    const pl=.5+.5*Math.sin(t*.005), hx=cx(hintCell), hy=cy(hintCell);
    ctx.save();
    ctx.strokeStyle='rgba(20,30,30,.35)'; ctx.lineWidth=4.5;
    ctx.beginPath(); ctx.arc(hx,hy,cs*(.36+.04*pl),0,7); ctx.stroke();
    ctx.shadowColor='rgba(255,240,190,1)'; ctx.shadowBlur=18;
    ctx.strokeStyle='rgba(255,247,215,'+(.65+.3*pl)+')'; ctx.lineWidth=2.6;
    ctx.beginPath(); ctx.arc(hx,hy,cs*(.36+.04*pl),0,7); ctx.stroke();
    // まわりをめぐる水の粒
    ctx.fillStyle='rgba(255,250,230,.95)';
    for(let k=0;k<3;k++){ const a=t*.004+k*2.094, rr=cs*(.5+.04*Math.sin(t*.006+k));
      ctx.beginPath(); ctx.arc(hx+Math.cos(a)*rr,hy+Math.sin(a)*rr,Math.max(2,cs*.045),0,7); ctx.fill(); }
    ctx.restore();
  }
  // 最後の一手に朱の点
  if(lastMove>=0){
    ctx.fillStyle=TH.mark;
    ctx.beginPath(); ctx.arc(cx(lastMove),cy(lastMove),Math.max(2.5,cs*.05),0,7); ctx.fill();
  }
  // 波紋
  ctx.save(); ctx.beginPath(); ctx.rect(bx,by,bs,bs); ctx.clip();
  for(const r of ripples){
    const pr=r.t/1.4;
    for(let j=0;j<3;j++){
      const rp=pr-j*.13; if(rp<0) continue;
      const a=Math.pow(1-rp,2)*(r.big?.45:.3)*(1-j*.3); if(a<=0) continue;
      ctx.globalAlpha=a; ctx.lineWidth=1.5-j*.35; ctx.strokeStyle='rgba(235,242,238,1)';
      ctx.beginPath(); ctx.arc(r.x,r.y,rp*cs*(r.big?2.2:1.2),0,7); ctx.stroke();
    }
  }
  ctx.restore(); ctx.globalAlpha=1;
  for(const d of drops) drawDrop(d);
  drawSplash();
}

/* ================= ループ ================= */
let last=performance.now();
function loop(t){
  const dt=Math.max(0,Math.min(50,t-last)); last=t;  // 1コマ目は負になることがある
  for(let i=queue.length-1;i>=0;i--) if(queue[i].at<=t){ const q=queue.splice(i,1)[0]; q.fn(); }
  for(let i=drops.length-1;i>=0;i--){ const d=drops[i]; d.t+=dt; if(d.t>=d.dur){ drops.splice(i,1); land(d); } }
  updateSplash(dt); stepVortex(dt); stepTitle(dt); stepEnd(dt);
  PAPER+=((scene==='title'?1:0)-PAPER)*Math.min(1,dt*.0035);
  for(let i=ripples.length-1;i>=0;i--){ ripples[i].t+=dt*.001; if(ripples[i].t>1.4) ripples.splice(i,1); }
  if(fluid){ fluid.step(Math.min(.033,dt/1000)); fluid.render(t); }
  draw(t);
  requestAnimationFrame(loop);
}
toTitle(); tTimer=150;
requestAnimationFrame(loop);

/* 自動テストから中身をのぞくための入口 */
window.__app={
  seepMarks:()=>seepMarks.length,
  state:()=>({scene,mode,rule,theme:thKey,turn,busy,over,board:board.slice(),shown:shown.slice(),fluid:!!fluid,drops:drops.length}),
  cell:i=>({x:cx(i),y:cy(i)}),
  moves:p=>moves(board,p),
  board:()=>({bx,by,bs,cs}),
  rec:()=>JSON.parse(JSON.stringify(REC)),
  daily:()=>({puz:PUZ,done:DAILY.done,streak:dailyStreak()}),
  lv:()=>lv,
  play:i=>play(i,turn),
  hint:()=>({cell:hintCell,showAns}),
  endWith:b=>{ queue.length=0; board=b.slice(); shown=b.slice(); syncShown(); finish(); }
};
})();

/* ホーム画面から開いたとき、ネットが無くても遊べるように */
if('serviceWorker' in navigator && location.protocol!=='file:'){
  addEventListener('load',()=>{ navigator.serviceWorker.register('./sw.js').catch(()=>{}); });
}
