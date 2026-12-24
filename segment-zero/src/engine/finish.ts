// Last pass over every picture: soft background blur, grade, ink lines, halftone, paper grain.
import * as THREE from 'three';

const FINISH = /* glsl */ `
uniform sampler2D tColor, tDepth; uniform vec2 uRes; uniform float uNear, uFar, uExposure, uFocus; varying vec2 vUv;
float z(vec2 u){ float d = texture2D(tDepth,u).r*2.-1.; return 2.*uNear*uFar/(uFar+uNear-d*(uFar-uNear)); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  float px = uRes.y/1920.; vec2 e = 1.6*px/uRes;                 // everything scales with the output size
  vec3 c = texture2D(tColor,vUv).rgb;
  float d = z(vUv), blur = smoothstep(1.12,2.6,d/uFocus);         // sharp actors, soft background
  if (blur > .02) { float n = 1.; for (int i = 0; i < 12; i++) { float a = float(i)*2.39996, q = sqrt((float(i)+.5)/12.)*7.*blur; vec2 u = vUv+vec2(cos(a),sin(a))*q*px/uRes; float w = step(d*.93,z(u)); c += texture2D(tColor,u).rgb*w; n += w; } c /= n; }
  c *= uExposure;
  float dd = abs(z(vUv+vec2(e.x,0))+z(vUv-vec2(e.x,0))-2.*d)+abs(z(vUv+vec2(0,e.y))+z(vUv-vec2(0,e.y))-2.*d);
  float ink = smoothstep(.012,.05,dd/d)*smoothstep(60.,14.,d)*(1.-.55*blur); // ink line where depth folds
  c = aces(c); float l = dot(c,vec3(.2126,.7152,.0722));
  c *= mix(vec3(.93,.97,1.08),vec3(1.05,1.,.93),smoothstep(.02,.45,l)); // cool shadows, warm highlights
  c = mix(c,vec3(.0137,.0098,.0110),ink*.82);
  c = mix(12.92*c,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c)); // linear -> sRGB
  vec2 h = mat2(.7071,-.7071,.7071,.7071)*(vUv*uRes/px)/7.*3.14159; // 7 px dots at 1080p, 45 degrees
  float ls = dot(c,vec3(.3,.59,.11)); c *= 1.+(.075*sin(h.x)*sin(h.y))*(1.-ls);
  c *= .975+.05*hash(floor(vUv*uRes/px/1.6));                     // paper grain, fixed: it never flickers
  c *= 1.-.28*pow(distance(vUv,vec2(.5))*1.35,2.4);
  gl_FragColor = vec4(min(c,vec3(.965)),1.);
}`;

export function createFinish(gl: THREE.WebGLRenderer, w: number, h: number) {
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
  const u = { tColor: { value: target.texture }, tDepth: { value: target.depthTexture }, uRes: { value: new THREE.Vector2(w, h) }, uNear: { value: 0.25 }, uFar: { value: 260 }, uExposure: { value: 1 }, uFocus: { value: 5 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fragmentShader: FINISH, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }', uniforms: u }));
  const scene2 = new THREE.Scene(); scene2.add(quad); const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    /** focus = distance from the camera to the actor, in metres */
    draw(scene: THREE.Scene, cam: THREE.PerspectiveCamera, exposure: number, focus: number) {
      u.uNear.value = cam.near; u.uFar.value = cam.far; u.uExposure.value = exposure; u.uFocus.value = focus;
      gl.setRenderTarget(target); gl.render(scene, cam); gl.setRenderTarget(null); gl.render(scene2, flat);
    },
    dispose() { target.dispose(); },
  };
}
