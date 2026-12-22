// The final picture: studio lighting, floor and bicycle.
// The studio itself stays empty
export const vert = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
export const frag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBike,tMirror,tWord;
uniform vec4 uWord;                      // the big word: x,y,w,h in css px
uniform vec2 uFlip;                       // is the word turned: before and after the paint wipe
uniform float uWipe,uFold,uIn;                  // fold progress 0..1, entrance 0..1
uniform vec2 uRes;
uniform float uReveal, uGlint;
uniform float uEdges[6];
uniform float uFloor,uK;
uniform vec4 uC[2];                       // contact shadows: x,y,half width,strength

vec3 studio(vec2 p){
  float hz=uFloor-46.*uK,f=smoothstep(hz-70.*uK,hz+50.*uK,p.y);
  vec3 wall=mix(vec3(.935,.941,.944),vec3(.960,.968,.968),smoothstep(0.,1.,p.y/hz));
  wall=mix(wall,vec3(.985,.99,.988),.7*exp(-pow(length((p-vec2(uRes.x*.60,uRes.y*.42))/vec2(uRes.x*.46,uRes.y*.55)),2.)));
  return mix(wall,mix(vec3(.925,.935,.937),vec3(.865,.882,.888),smoothstep(hz,uRes.y,p.y)),f);
}
// three sheets of light folded across the studio: x shades the wall, y says whether a letter is turned
// (every sheet turns it once more, so two sheets on top of each other give the acid back), z is the shade on it
vec2 sheet(vec2 q,vec2 c,float r,float w){float d=r-length(q-c),e=.75/uRes.x;return vec2(smoothstep(-e,e,d),exp(-max(d,0.)/w));}
vec3 sheets(vec2 p){
  vec2 q=vec2(p.x-uRes.x*.5,p.y-uWord.y)/uRes.x;q.y+=.073;
  float a=(1.-uIn)*.4,f=uFold;
  vec2 A=sheet(q,vec2(-1.17-a+f*.52,.98-f*.10),1.24,.30);
  vec2 B=sheet(q,vec2(1.10+a*1.4-f*.56,1.02),1.16,.34);
  vec2 C=sheet(q,vec2(.34-a-f*.42,-1.02),1.16,.16);
  float t=A.x+B.x-2.*A.x*B.x;t=t+C.x-2.*t*C.x;
  float n=mix(uFlip.x,uFlip.y,smoothstep(-.02,.02,uWipe*1.1-p.x/uRes.x));t=mix(t,1.-t,n);
  return vec3(A.x*A.y*.75+B.x*B.y*.85+C.x*C.y*.55,t,max(max(A.x*A.y,B.x*B.y),C.x*C.y));
}
float word(vec2 p){vec2 n=(p-uWord.xy)/uWord.zw;if(n.x<0.||n.x>1.||n.y<0.||n.y>1.)return 0.;return texture2D(tWord,vec2(n.x,1.-n.y)).r;}
vec4 bikeAt(vec2 p,float lod){return texture2D(tBike,vec2(p.x/uRes.x,1.-p.y/uRes.y),lod-.5);}

vec3 world(vec2 p,float lod){
  vec3 col=studio(p);
  vec3 sh=sheets(p);
  float up=1.-smoothstep(uFloor-150.*uK,uFloor-20.*uK,p.y);
  col*=1.-vec3(.072,.064,.061)*sh.x*up;
  // Each glyph rises behind the same baseline, starting at the central F.
  float w=0.;
  if(p.y>=uWord.y && p.y<=uWord.y+uWord.w){
    float index=0.;
    for(int i=0;i<6;i++) index+=step(uEdges[i],p.x);
    float phase=clamp((uIn-.105*abs(index-3.))/.685,0.,1.);
    float lift=pow(1.-phase,3.);
    w=word(p-vec2(0.,lift*uWord.w))*smoothstep(0.,.28,phase);
  }
  if(w>.001){
    float depth=clamp((p.y-uWord.y)/uWord.w,0.,1.);
    vec3 ink=mix(vec3(.065,.075,.08),vec3(.33,.36,.375),depth*depth);
    ink+=.085*sh.y*sh.z;
    col=mix(col,ink,w);
  }
  float d=(p.y-uFloor)/uK;
  if(d>-60.){
    vec2 uv=vec2(p.x/uRes.x,1.-p.y/uRes.y);
    vec4 r=vec4(0.);float b=max(d,0.)*.05+.6;
    for(int i=-2;i<=2;i++)r+=texture2D(tMirror,uv+vec2(float(i)*b*.8,float(i)*b*1.6)/uRes,min(d*.012,2.));
    r/=5.;float fade=uReveal*.34*exp(-max(d,0.)/95.);
    col=col*(1.-r.a*fade)+r.rgb*fade;
  }
  for(int i=0;i<2;i++){
    vec2 q=(p-uC[i].xy)/uK;
    col*=1.-uReveal*uC[i].w*(exp(-pow(q.x/uC[i].z,2.)-pow(q.y/7.,2.))*.62+exp(-pow(q.x/(uC[i].z*2.4),2.)-pow(q.y/20.,2.))*.2);
  }
  vec4 k=bikeAt(p,lod)*uReveal;
  if(uGlint>0. && uGlint<1.){
    float stripe=(p.x+.20*(p.y-uFloor))/uRes.x;
    float beam=1.-smoothstep(0.,.16,abs(stripe-mix(-.3,1.25,uGlint)));
    k.rgb+=k.a*beam*.23*vec3(.93,.98,1.);
  }
  return col*(1.-k.a)+k.rgb;
}

void main(){
  vec2 p=vec2(vUv.x,1.-vUv.y)*uRes;
  vec3 col=world(p,0.);
  gl_FragColor=vec4(col+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.);
}`;
