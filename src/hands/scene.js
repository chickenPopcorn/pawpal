import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { surface, rig } from "./sculpture";
import { demonstration, instrument, prepare } from "./plan";
const colors = ["#5ed5bd", "#af90ff"];
const angle = 0.21,
  cos = Math.cos(angle),
  sin = Math.sin(angle);
const rail = 5.35;
// The piano is fitted to the available height, but the rig is measured in
// white-key widths. Give the hands their own vertical camera bounds so a
// shallow keyboard doesn't also squash the fingers. Keep the same x axis.
export function handProjection(whiteWidth, { keyHeight, apron, fall }) {
  const units = rail / keyHeight;
  // Allow a little foreshortening. Beyond 2x the farthest pads would
  // approach the back rail on very wide screens.
  const scale = Math.max(1, Math.min(2, 0.9 * whiteWidth * units));
  // Anchor near the front white-key contact area, in piano world units.
  const anchor = 0.72;
  const top = anchor + (rail + fall * units - anchor) / scale;
  const bottom = anchor + (-apron * units - anchor) / scale;
  return {
    top,
    bottom,
    // The shadow texture uses the piano camera's vertical units.
    shadowY: (y) => (top - y * cos) * scale,
  };
}
const colorVec = (i) => new T.Color(colors[i]).convertLinearToSRGB();
const keyVertex = `
varying vec3 world;
varying vec3 N;
void main(){
  world=(modelMatrix*vec4(position,1.)).xyz;
  N=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const keyFragment = `
varying vec3 world;
varying vec3 N;
uniform float black;
uniform float light;
uniform vec3 tint;
uniform sampler2D shadows;
uniform vec2 size;
void main(){
  vec3 n=normalize(N);
  vec3 V=vec3(0.,-.209,.978);
  vec3 R=reflect(-V,n);
  float edge=1.-clamp(n.z,0.,1.);
  float front=1.-smoothstep(.01,.075,abs(n.y+1.));
  float y=world.y;
  float x=world.x;
  vec3 pearl=mix(vec3(.94,.946,.987),vec3(.60,.65,.765),smoothstep(.0,5.75,y)*.80);
  pearl*=.65+.35*max(0.,n.z);
  pearl*=1.-.22*pow(smoothstep(4.,5.7,y),2.);
  pearl*=1.-.25*front;
  vec3 ebony=mix(vec3(.078,.090,.127),vec3(.018,.023,.045),smoothstep(2.,5.72,y));
  ebony+=vec3(.048,.055,.078)*(.42+.58*sin(3.*y+.3*x));
  ebony*=1.-.69*edge;
  ebony+=vec3(.12,.14,.185)*pow(abs(n.x),8.)*.7;
  float bevel=smoothstep(.03,.23,edge)*(1.-smoothstep(.26,.93,edge));
  vec3 col=mix(pearl,ebony,black);
  col+=vec3(.42,.46,.54)*bevel*(.8+.2*n.x);
  col+=vec3(.18,.21,.24)*pow(max(0.,dot(R,normalize(vec3(-.23,-.85,.48)))),18.);
  vec2 shade=texture2D(shadows,gl_FragCoord.xy/size).rg;
  col*=1.-.47*shade.r*(1.-black)-.37*shade.g;
  float shine=exp(-pow(abs(y-2.13)*26.,2.))*.49+exp(-pow(abs(y-2.20)*18.,2.))*.10;
  col+=vec3(.75,.83,1.)*shine*black;
  col+=vec3(.72,.75,.85)*smoothstep(.92,1.,-n.y)*black*.15;
  col=mix(col,tint*(.68+.35*max(n.z,0.))+vec3(.08),light*.80);
  col+=tint*vec3(.81)*light*pow(clamp(y/5.55,0.,1.),9.);
  col=col/(1.+max(vec3(0.),col-.89)*.74);
  gl_FragColor=vec4(col,1.);
}`;
const handFragment = `
varying vec3 world;
varying vec3 N;
uniform sampler2D piano;
uniform vec2 size;
uniform vec3 tint;
uniform vec3 tips[5];
uniform float strikes[5];
float band(float u,float center,float w){
  return 1.-smoothstep(.0,w,abs(u-center));
}
void main(){
  vec3 n=normalize(N);
  vec3 V=vec3(0.,-.209,.978);
  float nv=clamp(dot(n,V),0.,1.);
  float rim=1.-nv;
  vec3 R=reflect(-V,n);
  vec2 uv=gl_FragCoord.xy/size;
  vec2 d=vec2(n.x,n.y*.98+n.z*.21);
  vec2 offset=d*vec2(.006,.023)*(.56+rim*.9);
  vec2 q=clamp(uv-offset,vec2(.001),vec2(.999));
  vec3 through=vec3(texture2D(piano,q-offset*.075).r,texture2D(piano,q).g,texture2D(piano,q+offset*.075).b);
  vec3 env=mix(vec3(.055,.089,.162),vec3(.37,.51,.73),.5+R.y*.5);
  env=mix(env,tint,.17);
  vec3 col=mix(through,env,.32+rim*.30);
  col*=.68+.21*nv;
  col+=vec3(.012,.021,.049);
  float b=R.x+.26*R.y;
  float l=R.y+.20*R.x;
  vec3 white=vec3(.93,.965,1.);
  vec3 cool=vec3(.46,.74,1.);
  col+=mix(tint,white,.58)*band(b,-.78,.061)*.71;
  col+=white*band(b,-.674,.021)*.45;
  col+=mix(tint,cool,.42)*band(b,.87,.125)*.76;
  col+=mix(tint,white,.5)*band(l,.79,.064)*.45;
  col+=white*band(l,.67,.022)*.30;
  col+=white*pow(max(dot(R,normalize(vec3(.19,.87,.51))),0.),19.)*.48;
  col+=cool*pow(max(dot(R,normalize(vec3(.48,-.42,.79))),0.),30.)*.38;
  col+=tint*band(R.z,-.61,.073)*.22;
  col+=mix(tint,cool,.34)*band(R.x-.34*R.y,.55,.34)*.18;
  col+=tint*band(R.x-.34*R.y,.55,.018)*.50;
  col+=white*pow(max(dot(R,normalize(vec3(-.68,.20,.67))),0.),33.)*.32;
  col+=mix(white,tint,.28)*(pow(rim,3.)*.87+.11*rim);
  for(int i=0;i<5;i++){
    vec3 p=world-tips[i];
    float ds=dot(p,p);
    col+=strikes[i]*tint*(.31*exp(-ds*4.5)+.10*exp(-ds*1.1));
  }
  col=col/(1.+max(vec3(0.),col-.89)*.74);
  gl_FragColor=vec4(col,1.);
}`;
/** Retain one renderer and GL context until the waterfall itself unmounts. */
export function scene(canvas) {
  const gl = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  gl.outputColorSpace = T.LinearSRGBColorSpace;
  let current, instrumentScene;
  return {
    draw(song, ...args) {
      if (song !== current) {
        instrumentScene?.dispose();
        instrumentScene = buildKeyboard(gl, canvas, song);
        current = song;
      }
      return instrumentScene.draw(...args);
    },
    dispose() {
      instrumentScene?.dispose();
      gl.dispose();
    },
    release: () => gl.forceContextLoss(),
  };
}
function buildKeyboard(gl, canvas, song) {
  const { width: W, keys } = instrument(song);
  let plans, plannedSource;
  let bottom = -2;
  let H = 13,
    top = H + bottom;
  const screenX = (x) => x,
    screenY = (y, z) => top - y * cos - z * sin;

  const camera = new T.OrthographicCamera(-W / 2, W / 2, top, bottom, 0.1, 120);
  camera.position.set(W / 2, -sin * 30, cos * 30);
  camera.up.set(0, cos, sin);
  camera.lookAt(W / 2, 0, 0);
  const handCamera = camera.clone();
  let projection;
  const bg = new T.Scene(),
    fg = new T.Scene();
  const target = new T.WebGLRenderTarget(1, 1);
  const screen = new T.Scene(),
    flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  flat.position.z = 1;
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map: target.texture, depthWrite: false }),
  );
  screen.add(quad);
  const make = (w, h) =>
    Object.assign(document.createElement("canvas"), { width: w, height: h });
  const shadow = make(880, 394),
    S = shadow.getContext("2d"),
    shadowTex = new T.CanvasTexture(shadow);
  shadowTex.generateMipmaps = false;
  shadowTex.minFilter = T.LinearFilter;
  const size = new T.Vector2(1, 1);
  const boxes = new Map();

  bg.background = new T.Color(0.029, 0.047, 0.096);
  const instruments = [];
  for (const k of keys) {
    const mat = new T.ShaderMaterial({
      vertexShader: keyVertex,
      fragmentShader: keyFragment,
      uniforms: {
        black: { value: +k.black },
        light: { value: 0 },
        tint: { value: colorVec(0) },
        shadows: { value: shadowTex },
        size: { value: size },
      },
    });
    const id = +k.black;
    if (!boxes.has(id))
      boxes.set(
        id,
        new RoundedBoxGeometry(
          k.w - (id ? 0.004 : 0.024),
          id ? 3.31 : 5.34,
          id ? 0.495 : 0.55,
          2,
          id ? 0.055 : 0.042,
        ),
      );
    const key = new T.Mesh(boxes.get(id), mat);
    key.position.set(k.cx, id ? 3.745 : 2.7, id ? 0.1425 : -0.275);
    instruments.push({ k, key, mat, z: key.position.z });
    bg.add(key);
  }
  const hands = [];
  function createHand(s) {
    const surf = surface();
    const mat = new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: keyVertex,
      fragmentShader: handFragment,
      uniforms: {
        piano: { value: target.texture },
        size: { value: size },
        tint: { value: colorVec(s) },
        tips: { value: Array.from({ length: 5 }, () => new T.Vector3()) },
        strikes: { value: Array(5).fill(0) },
      },
    });
    const mesh = new T.Mesh(surf.geometry, mat);
    mesh.frustumCulled = false;
    fg.add(mesh);
    return { ...surf, mesh, mat };
  }
  gl.autoClear = false;
  let lastWidth, lastGeometry;
  function resize(geometry) {
    const { keyHeight, apron, fall } = geometry;
    const width = canvas.clientWidth;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(Math.min(2304, width * dpr)));
    const h = Math.max(
      1,
      Math.round((canvas.clientHeight * w) / Math.max(width, 1)),
    );
    // The WebGL buffer is capped. Its size can stay the same when the
    // CSS layout changes, so check the logical dimensions as well.
    if (
      w === size.x &&
      h === size.y &&
      lastWidth === width &&
      lastGeometry.keyHeight === keyHeight &&
      lastGeometry.apron === apron &&
      lastGeometry.fall === fall
    )
      return false;
    lastWidth = width;
    lastGeometry = geometry;
    size.set(w, h);
    // Project the rail and front of the keybed onto the exact same
    // boundaries used by the always-mounted input and notation canvas.
    const units = rail / keyHeight;
    bottom = -apron * units;
    top = rail + fall * units;
    H = top - bottom;
    camera.bottom = bottom;
    camera.top = top;
    camera.updateProjectionMatrix();
    projection = handProjection(width / W, geometry);
    handCamera.top = projection.top;
    handCamera.bottom = projection.bottom;
    handCamera.updateProjectionMatrix();
    gl.setSize(w, h, false);
    target.setSize(w, h);
    S.setTransform(1, 0, 0, (shadow.height * W) / (H * shadow.width), 0, 0);
    return true;
  }
  let previous;
  function draw({ geometry, lights }, t, source, listen, down) {
    const resized = resize(geometry);
    // Without hands, the keybed only changes at a press, release or resize.
    if (
      !resized &&
      !source &&
      previous &&
      previous.size === lights.size &&
      [...lights].every(
        ([pitch, light]) =>
          previous.get(pitch)?.color === light.color &&
          previous.get(pitch)?.pressed === light.pressed,
      )
    )
      return;
    previous = source ? undefined : lights;
    S.fillStyle = "black";
    const ratio = shadow.width / W;
    S.fillRect(0, 0, shadow.width, H * ratio);
    for (const { k, key, mat, z } of instruments) {
      const light = lights.get(k.pitch);
      key.position.z = z - (light?.pressed ? 0.115 : 0);
      mat.uniforms.light.value = light?.pressed ? 1 : light ? 0.35 : 0;
      if (light) mat.uniforms.tint.value.set(light.color).convertLinearToSRGB();
      if (k.black) {
        S.fillStyle = "#ff0000";
        S.shadowColor = "#fa0000";
        S.shadowBlur = 9;
        S.fillRect(
          (screenX(k.cx) - 0.285) * ratio,
          screenY(5.4, 0) * ratio,
          0.58 * ratio,
          3.35 * ratio,
        );
      }
    }
    for (const hand of hands) if (hand) hand.mesh.visible = false;
    let issue = false;
    if (source) {
      try {
        if (plannedSource !== source) {
          plans = prepare(song, source);
          plannedSource = source;
        }
        const pair = demonstration(plans, t, listen, down);
        for (const [side, hand] of pair.entries()) {
          if (!hand) continue;
          try {
            const frame = rig(hand);
            const { mesh, mat, resurface } = (hands[side] ??= createHand(side));
            resurface(frame);
            mesh.position.x = hand.x;
            mesh.visible = true;
            hand.fingers.forEach(({ tip, hit }, i) => {
              mat.uniforms.tips.value[i].set(...tip);
              mat.uniforms.strikes.value[i] = hit;
            });
            S.shadowColor = "#00ca00";
            S.shadowBlur = 14;
            S.lineCap = "round";
            S.strokeStyle = "#00aa00";
            frame.digits.forEach((points) => {
              S.lineWidth = 0.63 * ratio;
              S.beginPath();
              for (const p of points)
                S.lineTo(
                  (screenX(mesh.position.x + p.x) + 0.1) * ratio,
                  (projection.shadowY(p.y) + 0.11) * ratio,
                );
              S.stroke();
            });
            S.lineWidth = 2.9 * ratio;
            S.beginPath();
            S.moveTo(
              screenX(mesh.position.x + 0.2 * frame.sign) * ratio,
              projection.shadowY(-1.02) * ratio,
            );
            S.lineTo(
              screenX(mesh.position.x + frame.wrist.x) * ratio,
              H * ratio,
            );
            S.stroke();
          } catch {
            if (hands[side]) hands[side].mesh.visible = false;
            issue = true;
          }
        }
      } catch {
        issue = true;
      }
    }
    S.shadowBlur = 0;
    shadowTex.needsUpdate = true;
    const visible = hands.some((h) => h?.mesh.visible);
    gl.setRenderTarget(visible ? target : null);
    gl.clear();
    gl.render(bg, camera);
    if (visible) {
      gl.setRenderTarget(null);
      gl.clear();
      gl.render(screen, flat);
      gl.clearDepth();
      gl.render(fg, handCamera);
    }
    return issue;
  }
  function dispose() {
    for (const item of [...instruments, ...hands]) item?.mat.dispose();
    for (const geo of boxes.values()) geo.dispose();
    for (const hand of hands) hand?.geometry.dispose();
    quad.material.dispose();
    quad.geometry.dispose();
    shadowTex.dispose();
    target.dispose();
  }
  return { draw, dispose };
}
