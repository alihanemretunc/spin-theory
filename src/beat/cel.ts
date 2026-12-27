// The look of the anime film: two tones with coloured shadows, a rim of light, shine on the hair, thin ink lines.
// Built on three's toon material, so skinning, expressions, shadows and vertex colours keep working.

import * as THREE from 'three';

/** light of the place, shared by every cel material */
export const LIGHT = { uRim: { value: new THREE.Color('#ffffff') }, uRimDir: { value: new THREE.Vector3(-0.5, 0.5, -0.7).normalize() }, uAmb: { value: new THREE.Color('#ffffff') }, uSun: { value: new THREE.Color('#ffffff') }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color('#ffffff') } };
export interface CelOptions { shade: string; vertexColors?: boolean; map?: THREE.Texture | null; hair?: { tip: string; shine: string }; cloth?: number; rim?: number; side?: THREE.Side; edge?: number; spec?: number; seeThrough?: number; folds?: number; palette?: [string, string][]; code?: { key: string; u: Record<string, THREE.IUniform>; pars: string; body: string }; print?: { map: THREE.Texture; style: number; a: string; b: string; k: number } }

export function cel(color: string, o: CelOptions): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color, vertexColors: !!o.vertexColors, map: o.map ?? null, side: o.side ?? THREE.FrontSide });
  const own = { uShade: { value: new THREE.Color(o.shade) }, uTip: { value: new THREE.Color(o.hair?.tip ?? '#fff') }, uShine: { value: new THREE.Color(o.hair?.shine ?? '#fff') }, uRimK: { value: o.rim ?? 0.5 }, uEdge: { value: o.edge ?? 0.46 }, uDrag: { value: new THREE.Vector3() }, uSpec: { value: o.spec ?? 0 }, uPA: { value: o.palette?.map(p => new THREE.Color(p[0])) ?? [] }, uPB: { value: o.palette?.map(p => new THREE.Color(p[1])) ?? [] }, uPrint: { value: o.print?.map ?? null }, uStyle: { value: o.print?.style ?? 0 }, uCa: { value: new THREE.Color(o.print?.a ?? '#fff') }, uCb: { value: new THREE.Color(o.print?.b ?? '#fff') }, uK: { value: o.print?.k ?? 1 } }; const np = o.palette?.length ?? 0; m.userData.u = own;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, LIGHT, own, o.code?.u ?? {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n varying vec3 vObj, vON; ${o.hair ? 'attribute float aT; attribute float aLock; varying float vT; varying float vLock; uniform vec3 uDrag;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vObj = position; vON = normal; ${o.hair ? 'vT = aT; vLock = aLock; { float k = aT*aT*(.6+.8*aLock); float L = length(transformed); transformed += uDrag*k; transformed *= mix(1., L/max(.001,length(transformed)), k); }' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n ${o.seeThrough ? `gl_Position.z -= ${o.seeThrough.toFixed(4)}*gl_Position.w;` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uRim, uRimDir, uAmb, uSun, uShade, uTip, uShine, uFlashCol; uniform float uRimK, uEdge, uSpec, uFlash, uStyle, uK; varying vec3 vObj, vON; uniform sampler2D uPrint; uniform vec3 uCa, uCb; ${np ? `uniform vec3 uPA[${np}], uPB[${np}];` : ''}
      float hh(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); } float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
      ${o.hair ? 'varying float vT; varying float vLock;' : ''} float gLit = 0., gRaw = -1., gFold = 0.; ${o.code?.pars ?? ''}`)
      .replace('#include <lights_toon_fragment>', `${o.folds ? `{ vec3 q = vObj/uK; float arm = smoothstep(.17,.2,abs(q.x)); float low = smoothstep(1.32,1.02,q.y); vec3 s = vec3(q.x*(17.+6.*low)+q.y*4.*sign(q.x), q.y*5.5, q.z*17.); float f1 = vn(s), f2 = vn(vec3(q.x*30.,q.y*9.-abs(q.x)*26.,q.z*30.)+7.); gFold = ((f1-.5)*.34*(.45+.7*low) + (f2-.5)*.16)*${(o.folds).toFixed(2)}; }` : ''}\n #include <lights_toon_fragment>`)
      .replace('#include <lights_toon_pars_fragment>', `varying vec3 vViewPosition; struct ToonMaterial { vec3 diffuseColor; };
      void RE_Direct_Toon( const in IncidentLight d, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in ToonMaterial mt, inout ReflectedLight r ) { float nl = dot(n, d.direction)*.5+.5 ${o.folds ? '+ gFold' : ''}, sh = max(d.color.r, max(d.color.g, d.color.b)); gRaw = max(gRaw, nl); gLit = max(gLit, smoothstep(uEdge-.018, uEdge+.018, nl) * smoothstep(.35,.65,sh)); }
      void RE_IndirectDiffuse_Toon( const in vec3 i, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in ToonMaterial mt, inout ReflectedLight r ) {}
      #define RE_Direct RE_Direct_Toon
      #define RE_IndirectDiffuse RE_IndirectDiffuse_Toon`)
      .replace('#include <opaque_fragment>', `${np ? `{ float bd = 9.; vec3 bc = diffuseColor.rgb; vec3 vc = vColor; int bi = 0; for(int i=0;i<${np};i++){ float dd = distance(vc,uPA[i]); if(dd<bd){ bd = dd; bc = uPB[i]; bi = i; } } diffuseColor.rgb = bc;
        ${o.print ? `if(bi==0){ vec3 q = vObj/uK; float st = vON.z<-.25 ? -9. : uStyle; if(st>.5&&st<1.5){ float b = q.y-1.27-abs(q.x)*.55; if(abs(q.x)<.21){ if(b>-.0&&b<.035) diffuseColor.rgb = uCa; if(b>.045&&b<.058) diffuseColor.rgb = uCb; } } else if(st>1.5&&st<2.5){ float b = q.x+(q.y-1.2)*.55; if(b>.05&&b<.115&&abs(q.x)<.2) diffuseColor.rgb = uCa; if(b>.125&&b<.14&&abs(q.x)<.2) diffuseColor.rgb = uCb; } else if(st>2.5){ if(q.y<1.12&&abs(q.x)<.21) diffuseColor.rgb = uCa; if(q.y<1.135&&q.y>1.12&&abs(q.x)<.21) diffuseColor.rgb = uCb; } else if(st>-1.&&abs(q.y-1.24)<.03&&abs(q.x)<.21) diffuseColor.rgb = abs(q.y-1.24)<.02 ? uCa : uCb; if(vON.z<-.25){ vec4 t = texture2D(uPrint, vec2(.5-q.x/.30, (q.y-1.075)/.30)); if(abs(q.x)<.15&&q.y>1.075&&q.y<1.375) diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb, smoothstep(.4,.6,t.a)); } }` : ''} }` : ''}
      ${o.code?.body ?? ''}
      vec3 cb = diffuseColor.rgb, V = normalize(vViewPosition), Nn = normalize(normal);
      ${o.hair ? `cb = mix(cb, uTip, smoothstep(.35,1.,vT)*.85); cb *= .93+.14*vLock;` : ''}
      ${o.cloth ? `cb *= 1. + ${o.cloth.toFixed(3)}*(smoothstep(.3,.75,gRaw)-.5);` : ''}
      vec3 shade = mix(uShade, vec3(.80,.62,.50), smoothstep(.12,.5,min(cb.r,cb.g)-cb.b)*.8)*uAmb; float deep = smoothstep(.16,.13,gRaw); outgoingLight = cb*mix(shade*(1.-.16*deep), uSun, gLit);
      ${o.hair ? `{ vec3 dn = normalize((viewMatrix*vec4(0.,-1.,0.,0.)).xyz); vec3 T = normalize(dn-Nn*dot(Nn,dn)+vec3(0.,0.,.0001)); vec3 Hf = normalize(V+normalize((viewMatrix*vec4(.25,.9,.1,0.)).xyz)); float th = dot(T,Hf)+(vLock-.5)*.13; float band = smoothstep(.13,.07,abs(th+.02))*smoothstep(.0,.25,dot(Nn,V)); outgoingLight = mix(outgoingLight, uShine*mix(vec3(.75),uSun,gLit), band*.62*smoothstep(.02,.2,vT)*smoothstep(1.,.75,vT)); }` : ''}
      if(uSpec>0.) { vec3 Hf = normalize(V+normalize((viewMatrix*vec4(.4,.8,.45,0.)).xyz)); outgoingLight += uSpec*smoothstep(.965,.975,dot(Nn,Hf))*gLit; }
      { float fr = 1.-max(0.,dot(Nn,V)); float side = dot(Nn, normalize((viewMatrix*vec4(uRimDir,0.)).xyz)); outgoingLight += uRim*uRimK*smoothstep(.62,.70,fr)*smoothstep(.05,.3,side); ${o.code ? '' : 'outgoingLight += uFlashCol*uFlash*smoothstep(.35,.9,fr+.35*gRaw);'} }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => JSON.stringify([!!o.hair, o.cloth, o.seeThrough, o.folds, np, !!o.print, o.code?.key]); return m;
}

/** the ink: the same shape a little fatter, only its inside drawn; about the same width on the screen at any distance */
export function ink(color: string, px = 1.6, max = 0.006, hair = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }), u = { uDrag: { value: new THREE.Vector3() } }; m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n attribute float aInk; ${hair ? 'attribute float aT; attribute float aLock; uniform vec3 uDrag;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      ${hair ? '{ float k = aT*aT*(.6+.8*aLock); float L = length(transformed); transformed += uDrag*k; transformed *= mix(1., L/max(.001,length(transformed)), k); }' : ''}`)
      .replace('#include <project_vertex>', `#include <skinnormal_vertex_ink>\n #include <project_vertex>\n { float w = min(${max.toFixed(4)}, -mvPosition.z*${(px * 0.00105).toFixed(6)})*aInk; vec3 vn = normalize(normalMatrix*inkN); mvPosition.xyz += vn*w; gl_Position = projectionMatrix*mvPosition; }`)
      .replace('#include <skinnormal_vertex_ink>', `vec3 inkN = normal; \n#ifdef USE_SKINNING\n { mat4 sm = skinWeight.x*boneMatX + skinWeight.y*boneMatY + skinWeight.z*boneMatZ + skinWeight.w*boneMatW; inkN = (bindMatrixInverse*sm*bindMatrix*vec4(inkN,0.)).xyz; }\n#endif`);
  };
  m.customProgramCacheKey = () => `ink2${px}|${max}|${hair}`; return m;
}
