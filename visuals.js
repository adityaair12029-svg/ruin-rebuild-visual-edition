/* Screen-space rendering for the original 2D game. No external assets required. */
(() => {
  'use strict';
  const worldCanvas = document.getElementById('world');
  const skyCanvas = document.getElementById('sky');
  const canvas = document.createElement('canvas');
  canvas.id = 'visual-output';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;image-rendering:auto';
  document.body.insertBefore(canvas, document.getElementById('top'));
  for (const id of ['top','fps','legend','tag','toast','rep','tip','dock']) {
    const el = document.getElementById(id);
    if (el) el.style.zIndex = '2';
  }
  const settings = { enabled: true, quality: 'high', rain: false, fog: true, focus: true, reflections: true, surface: true, particles: true, grade: true, strength: .75 };
  let gl, program, textures, uniforms, envLoaded = false, rainAmount = 0, wetness = 0, previousTime = 0, lost = false;
  const vertex = `#version 300 es
    in vec2 position;
    out vec2 uv;
    void main() { uv = vec2(position.x * .5 + .5, .5 - position.y * .5); gl_Position = vec4(position, 0., 1.); }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    out vec4 frag;
    uniform sampler2D skyTex, worldTex, materialTex, envTex;
    uniform vec2 size, camera;
    uniform float zoom, ground, clock, rain, wet, night, strength, quality;
    uniform bool surfaceOn, reflectionOn, fogOn, focusOn, gradeOn, particleOn, customEnv;
    const float PI = 3.14159265;
    vec3 scene(vec2 p) {
      p = clamp(p, vec2(.001), vec2(.999));
      vec4 w = texture(worldTex, p);
      return w.rgb + texture(skyTex, p).rgb * (1. - w.a);
    }
    vec3 environment(vec3 d) {
      d = normalize(d);
      vec2 e = vec2(atan(d.z, d.x) / (2. * PI) + .5, acos(clamp(d.y, -1., 1.)) / PI);
      vec4 c = texture(envTex, e);
      return c.rgb * c.a * 16.;
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float mist(vec2 p) {
      return .5 + .23*sin(p.x*1.7 + sin(p.y*1.2)) + .17*sin(p.x*3.2-p.y*2.1) + .1*sin(p.x*6.1+p.y*4.);
    }
    float drops(vec2 p, float scale, float speed, float seed) {
      vec2 q = vec2(p.x + p.y*.22, p.y - clock*speed) / scale;
      vec2 cell = floor(q); vec2 f = fract(q);
      float r = hash(cell + seed);
      float x = abs(f.x - (.15 + .7*r));
      float y = abs(f.y - (.2 + .6*hash(cell+seed+9.)));
      return (1.-smoothstep(.008,.026,x)) * (1.-smoothstep(.09,.32,y)) * step(.38,r);
    }
    void main() {
      vec2 px = uv * size;
      vec2 wp = (px - size*.5) / zoom + camera;
      vec2 tile = wp / 96.;
      vec2 texel = 1. / size;
      vec4 w = texture(worldTex, uv);
      vec3 color = scene(uv);
      vec4 m = texture(materialTex, tile);
      vec2 gradient = vec2(texture(materialTex, tile+vec2(.004,0)).r - texture(materialTex, tile-vec2(.004,0)).r,
                           texture(materialTex, tile+vec2(0,.004)).r - texture(materialTex, tile-vec2(0,.004)).r);
      if (surfaceOn && w.a > .02) {
        vec2 offset = clamp(gradient * strength * 1.5, vec2(-.7), vec2(.7)) * texel;
        vec4 shifted = texture(worldTex, uv + offset);
        color = mix(color, shifted.rgb + texture(skyTex, uv+offset).rgb*(1.-shifted.a), w.a*.55);
        float occ = 0.;
        for (int i=0; i<4; i++) {
          vec2 dir = i==0 ? vec2(1,0) : i==1 ? vec2(-1,0) : i==2 ? vec2(0,1) : vec2(0,-1);
          vec4 neighbor = texture(worldTex, uv + dir * texel * 2.);
          occ += max(0., neighbor.a - w.a) * .10;
        }
        color *= 1. - strength * ((1.-m.b)*.12 + occ);
        float cool = max(0., color.b - color.r);
        float rough = clamp(m.g - wet*.35 - cool*.45, .08, 1.);
        vec3 normal = normalize(vec3(-gradient*5., 1.));
        vec3 halfV = normalize(vec3(-.45,-.65,1.));
        float spec = pow(max(dot(normal, halfV),0.), mix(12.,100.,1.-rough));
        vec3 env = environment(reflect(vec3(0.,0.,-1.), normal));
        env = env / (1.+env);
        float coat = (.035 + wet*.12) * (1.-rough) * strength;
        color += w.a * (env*coat + vec3(1.,.88,.69)*spec*(.08+wet*.17)*strength);
      }
      if (customEnv && w.a < .999) {
        vec3 e = environment(normalize(vec3((uv.x-.5)*1.5, .5-uv.y, 1.)));
        color = mix(color, e/(1.+e), (1.-w.a)*.85);
      }
      if (reflectionOn && px.y > ground && w.a > .01) {
        float depth = px.y-ground;
        float ripple = sin(wp.x*.17 + clock*2. + depth*.3) * (1.+wet*2.5);
        vec2 mirror = vec2(uv.x + ripple/size.x, (ground-depth*.72)/size.y);
        if (mirror.y > 0.) {
          vec3 reflected = scene(mirror);
          if (quality > .5) reflected = (reflected*2. + scene(mirror+vec2(2./size.x,0.)) + scene(mirror-vec2(2./size.x,0.))) * .25;
          float amount = (1.-smoothstep(0.,65.*zoom,depth)) * (.09+wet*.26) * strength;
          color = mix(color, reflected, amount);
        }
      }
      if (focusOn && quality > .5) {
        float blur = clamp(abs(uv.y-.55)*2.-.35,0.,1.) * 1.5;
        vec2 b = texel*blur;
        color = mix(color, (scene(uv+b)+scene(uv-b)+scene(uv+vec2(b.x,-b.y))+scene(uv+vec2(-b.x,b.y)))*.25, min(.65,blur*.45));
      }
      if (fogOn) {
        float farLayer = (1.-w.a)*.65 + (1.-smoothstep(.05,.72,uv.y))*.18;
        float haze = mist(vec2(wp.x*.006+clock*.018,wp.y*.008));
        float a = clamp((.035+rain*.12)*farLayer*(.5+haze)*strength,0.,.24);
        color = mix(color, mix(vec3(.73,.81,.86),vec3(.19,.23,.35),night),a);
        if (quality > .5) {
          float ray = pow(max(0.,sin((uv.x+uv.y*.35)*32.+sin(uv.x*12.))),12.);
          color += vec3(1.,.83,.58)*ray*(1.-w.a)*.014*strength*(1.-night)*(1.-rain);
        }
      }
      if (particleOn && quality > .5) {
        vec2 p = (px + vec2(clock*9.,clock*3.))/38.;
        vec2 cell=floor(p), f=fract(p);
        float r=hash(cell+7.);
        vec2 center=vec2(.15+.7*r,.15+.7*hash(cell+21.));
        float mote=(1.-smoothstep(.012,.045,length(f-center)))*step(.83,r);
        color += vec3(.8,.74,.58)*mote*.18*(1.-rain)*strength;
      }
      if (rain > .01) {
        float r = drops(px, 25., 650., 2.)*.36 + drops(px, 39., 820., 20.)*.26;
        color = mix(color, vec3(.77,.86,.96), clamp(r*rain,0.,.6));
        if (px.y > ground && px.y-ground < 12.*zoom) {
          float s = abs(fract((wp.x+floor(clock*5.)*13.)/17.)-.5);
          float splash = (1.-smoothstep(.02,.08,s)) * (1.-smoothstep(0.,12.*zoom,px.y-ground));
          color += splash * rain * .12;
        }
      }
      if (gradeOn) {
        color = max(vec3(0.), (color-.5)*(1.+.045*strength)+.5);
        float l = dot(color, vec3(.2126,.7152,.0722));
        color = mix(vec3(l),color,1.+.035*strength);
        color *= mix(vec3(1.018,1.005,.985),vec3(.98,1.,1.025),night);
        float vignette = smoothstep(.35,.78,length(uv-.5));
        color *= 1.-vignette*.085*strength;
      }
      frag = vec4(clamp(color,0.,1.),1.);
    }`;
  function shader(type, source) {
    const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function makeTexture() {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return t;
  }
  function materialData() {
    const n=256, data=new Uint8Array(n*n*4);
    const h=(x,y) => { const v=Math.sin(x*127.1+y*311.7+19.4)*43758.5453; return v-Math.floor(v); };
    const noise=(x,y,k) => {
      const X=x*k,Y=y*k, a=Math.floor(X),b=Math.floor(Y), fx=X-a,fy=Y-b;
      const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy), at=(i,j)=>h((i+k)%k,(j+k)%k);
      return (at(a,b)*(1-u)+at(a+1,b)*u)*(1-v)+(at(a,b+1)*(1-u)+at(a+1,b+1)*u)*v;
    };
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      const u=x/n,v=y/n, z=.48*noise(u,v,4)+.28*noise(u,v,12)+.16*noise(u,v,32)+.08*noise(u,v,64), i=(y*n+x)*4;
      data[i]=z*255; data[i+1]=( .35+.55*noise(u,v,16))*255; data[i+2]=(.55+.45*z)*255; data[i+3]=255;
    }
    return data;
  }
  function encodeRGBM(r,g,b) {
    const m=Math.max(1/255,Math.ceil(Math.min(1,Math.max(r,g,b)/16)*255)/255);
    return [Math.min(255,r/(m*16)*255),Math.min(255,g/(m*16)*255),Math.min(255,b/(m*16)*255),m*255];
  }
  function skyData() {
    const w=256,h=128, a=new Uint8Array(w*h*4);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const v=y/h, u=x/w, horizon=Math.exp(-Math.abs(v-.5)*9);
      const sun=Math.exp(-((u-.18)**2*1800+(v-.34)**2*2200))*12;
      const c=v<.5 ? [.18+horizon*.85+sun,.38+horizon*.72+sun*.8,.75+horizon*.43+sun*.5] : [.12+horizon*.3,.13+horizon*.28,.15+horizon*.2];
      a.set(encodeRGBM(...c),(y*w+x)*4);
    }
    return {w,h,a};
  }
  let savedEnv = null;
  function uploadData(texture,w,h,data,repeat=false) {
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
    if(repeat) { gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT); }
  }
  function init() {
    gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:false});
    if(!gl) throw Error('WebGL 2 is unavailable. The original renderer remains active.');
    program=gl.createProgram(); gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex)); gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment)); gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffer); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const loc=gl.getAttribLocation(program,'position'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    textures=[makeTexture(),makeTexture(),makeTexture(),makeTexture()];
    uniforms={}; for(const name of ['skyTex','worldTex','materialTex','envTex','size','camera','zoom','ground','clock','rain','wet','night','strength','quality','surfaceOn','reflectionOn','fogOn','focusOn','gradeOn','particleOn','customEnv']) uniforms[name]=gl.getUniformLocation(program,name);
    ['skyTex','worldTex','materialTex','envTex'].forEach((n,i)=>gl.uniform1i(uniforms[n],i));
    uploadData(textures[2],256,256,materialData(),true);
    const env=savedEnv || skyData(); uploadData(textures[3],env.w,env.h,env.a);
    lost=false;
  }
  function parseHDR(bytes) {
    let p=0; const line=()=>{const start=p; while(p<bytes.length && bytes[p]!==10)p++; const s=new TextDecoder().decode(bytes.subarray(start,p)); p++; return s;};
    if(!line().startsWith('#?')) throw Error('Expected a Radiance .hdr file.');
    let s; do { if(p>=bytes.length) throw Error('Invalid HDR header.'); s=line(); } while(s.trim());
    const match=/^-Y\s+(\d+)\s+\+X\s+(\d+)\s*$/.exec(line());
    if(!match) throw Error('Only -Y +X equirectangular HDR images are supported.');
    const h=+match[1],w=+match[2]; if(w<8||w>4096||h<1||h>2048) throw Error('HDR dimensions must be at most 4096 × 2048.');
    const a=new Uint8Array(w*h*4), row=new Uint8Array(w*4);
    for(let y=0;y<h;y++) {
      if(p+4>bytes.length || bytes[p++]!==2 || bytes[p++]!==2 || (bytes[p++]<<8 | bytes[p++])!==w) throw Error('Expected RLE RGBE scanlines.');
      for(let c=0;c<4;c++) {let x=0; while(x<w) {if(p>=bytes.length)throw Error('Truncated HDR.'); const n=bytes[p++]; if(!n)throw Error('Invalid HDR run.');
        if(n>128) {const k=n-128;if(x+k>w||p>=bytes.length)throw Error('Invalid HDR run.');const v=bytes[p++];for(let j=0;j<k;j++)row[(x++)*4+c]=v;}
        else {if(x+n>w||p+n>bytes.length)throw Error('Invalid HDR run.');for(let j=0;j<n;j++)row[(x++)*4+c]=bytes[p++];}
      }}
      for(let x=0;x<w;x++) {const i=x*4, f=row[i+3] ? Math.pow(2,row[i+3]-136) : 0; a.set(encodeRGBM(row[i]*f,row[i+1]*f,row[i+2]*f),(y*w+x)*4);}
    }
    return {w,h,a};
  }
  function draw(now) {
    const dt=Math.min(.1, Math.max(0,(now-previousTime)/1000 || 0)); previousTime=now;
    const storm=world.storm ? Math.min(1,world.storm.t/2, (world.storm.dur-world.storm.t)/2) : 0;
    const target=settings.rain ? 1 : Math.max(0,storm);
    rainAmount += (target-rainAmount)*Math.min(1,dt*1.5);
    wetness = Math.max(rainAmount, wetness-dt/24);
    if(!settings.enabled || !gl || lost) { canvas.style.display='none'; return; }
    canvas.style.display='block';
    const scale=settings.quality==='high' ? Math.min(window.devicePixelRatio||1,1.25) : .7;
    const width=Math.max(1,Math.round(view.w*scale)),height=Math.max(1,Math.round(view.h*scale));
    if(canvas.width!==width||canvas.height!==height) {canvas.width=width;canvas.height=height;}
    gl.viewport(0,0,width,height); gl.useProgram(program);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    for(const [i,source] of [[0,skyCanvas],[1,worldCanvas]]) {
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    }
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,textures[2]);
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,textures[3]);
    gl.uniform2f(uniforms.size,view.w,view.h); gl.uniform2f(uniforms.camera,cam.x,cam.y);
    for(const [k,v] of Object.entries({zoom:cam.z,ground:(GY+world.gy-cam.y)*cam.z+view.h/2,clock:now/1000,rain:rainAmount,wet:wetness,night:world.night,strength:settings.strength,quality:settings.quality==='high'?1:0})) gl.uniform1f(uniforms[k],v);
    for(const [k,v] of Object.entries({surfaceOn:settings.surface,reflectionOn:settings.reflections,fogOn:settings.fog,focusOn:settings.focus,gradeOn:settings.grade,particleOn:settings.particles,customEnv:envLoaded})) gl.uniform1i(uniforms[k],v?1:0);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  let error=''; try {init();} catch(e) {error=String(e.message||e);canvas.style.display='none';}
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;canvas.style.display='none';});
  canvas.addEventListener('webglcontextrestored',()=>{try{init();}catch(e){error=String(e.message||e);}});
  const style=document.createElement('style'); style.textContent=`
    #visual-toggle{position:fixed;left:12px;top:66px;z-index:3;background:#1d1a17;color:#fff4d9;border:2px solid #1d1a17;padding:7px 12px;font:600 15px system-ui;cursor:pointer}
    #visual-panel{position:fixed;left:12px;top:105px;z-index:4;width:min(290px,calc(100vw - 24px));max-height:calc(100vh - 125px);overflow:auto;background:#f7f0df;color:#1d1a17;border:2px solid #1d1a17;padding:12px;font:500 14px/1.4 system-ui;touch-action:pan-y}
    #visual-panel[hidden]{display:none} #visual-panel label{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
    #visual-panel select,#visual-panel button{border:1px solid #766854;background:#fffaf0;padding:4px;color:#1d1a17}
    #visual-panel input[type=checkbox],#visual-panel input[type=range]{accent-color:#b84129} #visual-panel small{display:block;overflow-wrap:anywhere;color:#625544}
    @media(max-width:760px){#visual-toggle{top:125px}#visual-panel{top:164px;max-height:calc(100vh - 180px)}}`;
  document.head.append(style);
  const toggle=document.createElement('button');toggle.id='visual-toggle';toggle.textContent='Visuals';toggle.setAttribute('aria-expanded','false');document.body.append(toggle);
  const panel=document.createElement('section');panel.id='visual-panel';panel.hidden=true;panel.setAttribute('aria-label','Visual settings');
  panel.innerHTML=`<strong>Visual settings</strong><div id="visual-controls"></div><label>Quality <select id="visual-quality"><option value="high">High</option><option value="low">Low</option></select></label><label>Effect strength <input id="visual-strength" type="range" min="0" max="1" step="0.05" value="0.75"></label><label>HDRI sky <input id="visual-hdr" type="file" accept=".hdr"></label><button id="visual-reset-env">Reset sky</button><small id="visual-status" role="status"></small>`;
  document.body.append(panel);
  const status=panel.querySelector('#visual-status'); status.textContent=error||'Procedural sky active.';
  const controls=panel.querySelector('#visual-controls');
  for(const [key,label] of [['enabled','WebGL effects'],['surface','Displacement, roughness, AO & clearcoat'],['reflections','Ground reflections'],['rain','Rain'],['fog','Volumetric-style haze'],['focus','Depth of field'],['particles','Atmospheric particles'],['grade','Colour grading']]) {
    const l=document.createElement('label'), input=document.createElement('input');input.type='checkbox';input.checked=settings[key];
    l.append(document.createTextNode(label),input);controls.append(l);input.addEventListener('change',()=>{settings[key]=input.checked;});
  }
  toggle.onclick=()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));};
  panel.querySelector('#visual-quality').onchange=e=>settings.quality=e.target.value;
  panel.querySelector('#visual-strength').oninput=e=>settings.strength=+e.target.value;
  panel.querySelector('#visual-hdr').onchange=async e=>{try{
    if(!gl||lost) throw Error('WebGL 2 is unavailable.');
    const f=e.target.files[0];if(!f)return;if(f.size>40*1024*1024)throw Error('HDR file is too large.');
    const env=parseHDR(new Uint8Array(await f.arrayBuffer()));gl.activeTexture(gl.TEXTURE3);uploadData(textures[3],env.w,env.h,env.a);
    savedEnv=env;envLoaded=true;status.textContent='HDRI sky loaded.';
  }catch(err){status.textContent=String(err.message||err);} e.target.value='';};
  panel.querySelector('#visual-reset-env').onclick=()=>{savedEnv=null;envLoaded=false;if(gl&&!lost){const env=skyData();gl.activeTexture(gl.TEXTURE3);uploadData(textures[3],env.w,env.h,env.a);}status.textContent='Procedural sky active.';};
  const originalRender=render;
  render=function(time){originalRender(time);try{draw(performance.now());}catch(e){canvas.style.display='none';settings.enabled=false;status.textContent='Renderer fallback: '+String(e.message||e);}};
})();
