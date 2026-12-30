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
// Reflections come from a few large studio lights with soft edges.
const studio = `
float softbox(vec3 R,vec3 toward,vec3 side,vec2 size,float edge){
  float facing=dot(R,toward);
  if(facing<=.02) return 0.;
  vec3 p=R/facing-toward;
  vec2 q=abs(vec2(dot(p,side),dot(p,cross(toward,side))))-size;
  return (1.-smoothstep(-edge,edge,q.x))*(1.-smoothstep(-edge,edge,q.y));
}`;
const keyFragment = `
varying vec3 world;
varying vec3 N;
uniform float black;
uniform float light;
uniform vec3 tint;
uniform sampler2D shadows;
uniform vec2 size;
${studio}
void main(){
  vec3 n=normalize(N);
  vec3 V=vec3(0.,-.209,.978);
  vec3 R=reflect(-V,n);
  float edge=1.-clamp(n.z,0.,1.);
  float front=1.-smoothstep(.01,.075,abs(n.y+1.));
  float y=world.y;
  float x=world.x;
  float lamp=.5+.5*dot(n,normalize(vec3(-.38,.30,.87)));
  // The fallboard shades the far end of the keys.
  float shaded=smoothstep(2.6,5.5,y);
  vec3 ivory=mix(vec3(.955,.948,.945),vec3(.60,.63,.72),shaded*.86);
  ivory*=.42+.60*lamp*lamp;
  ivory*=1.-.42*pow(smoothstep(4.3,5.35,y),2.);
  ivory*=1.-.34*front;
  vec3 ebony=mix(vec3(.066,.072,.096),vec3(.017,.020,.036),smoothstep(2.1,5.6,y));
  ebony*=.55+.55*lamp;
  // A tall window reflected in the lacquer, broken by the rounded edges.
  float window=softbox(R,normalize(vec3(-.30,.22,.93)),normalize(vec3(.95,0.,.31)),vec2(.13,.55),.16);
  ebony+=vec3(.30,.34,.43)*window*(1.-.75*shaded);
  ebony+=vec3(.20,.24,.33)*pow(edge,1.5)*smoothstep(-.2,.9,-n.x)*.7;
  ebony+=vec3(.10,.12,.18)*pow(edge,2.)*smoothstep(0.,.9,n.x)*.6;
  float bevel=smoothstep(.03,.23,edge)*(1.-smoothstep(.26,.93,edge));
  vec3 col=mix(ivory,ebony,black);
  col+=vec3(.30,.31,.34)*bevel*(.55-.45*n.x+.30*n.y)*(1.-.45*shaded);
  vec2 shade=texture2D(shadows,gl_FragCoord.xy/size).rg;
  // Shadows on ivory pick up a little warmth from the light passing through.
  col*=1.-vec3(.50,.47,.42)*shade.r*(1.-black);
  col*=1.-vec3(.56,.52,.46)*min(1.,shade.g);
  float shine=exp(-pow(abs(y-2.13)*26.,2.))*.42+exp(-pow(abs(y-2.24)*9.,2.))*.12;
  col+=vec3(.75,.83,1.)*shine*black*(1.-.6*min(1.,shade.g));
  col=mix(col,(tint*(.68+.35*max(n.z,0.))+vec3(.08))*(1.-.30*min(1.,shade.g)),light*.80);
  col+=tint*vec3(.81)*light*pow(clamp(y/5.55,0.,1.),9.);
  col=col/(1.+max(vec3(0.),col-.89)*.74);
  gl_FragColor=vec4(col,1.);
}`;
// The lacquered rail in front of the keys and the felt strip behind them.
const caseFragment = `
varying vec3 world;
varying vec3 N;
uniform sampler2D shadows;
uniform vec2 size;
uniform float width;
void main(){
  vec2 shade=texture2D(shadows,gl_FragCoord.xy/size).rg;
  if(world.y>3.){
    vec3 felt=mix(vec3(.46,.075,.095),vec3(.20,.022,.04),smoothstep(5.2,5.36,world.y));
    gl_FragColor=vec4(felt,1.);
    return;
  }
  float d=-world.y;
  float across=world.x/width-.42;
  vec3 col=mix(vec3(.046,.055,.085),vec3(.016,.020,.036),smoothstep(0.,2.6,d));
  // Ivory mirrored in the polish, fading with distance.
  col+=vec3(.26,.27,.31)*exp(-d*3.4)*smoothstep(.05,.16,d);
  col+=vec3(.36,.44,.60)*exp(-pow((d-.93)*17.,2.))*(.30+.55*exp(-across*across*7.));
  col+=vec3(.05,.065,.10)*smoothstep(.93,1.02,d)*exp(-(d-.93)*1.3)*(.4+exp(-across*across*5.));
  col*=1.-.55*min(1.,shade.g);
  col*=smoothstep(-.02,.09,d);
  gl_FragColor=vec4(col,1.);
}`;
const handFragment = `
varying vec3 world;
varying vec3 N;
uniform sampler2D piano;
uniform vec2 size;
uniform vec3 tint;
uniform vec3 digits[20];
uniform float strikes[5];
uniform float preview[5];
uniform bool hasPreview;
uniform vec3 cueColor;
${studio}
void main(){
  vec3 n=normalize(N);
  vec3 V=vec3(0.,-.209,.978);
  float nv=clamp(dot(n,V),0.,1.);
  float rim=1.-nv;
  vec3 R=reflect(-V,n);
  vec2 uv=gl_FragCoord.xy/size;
  // Thick glass bends what is behind it most near its edges.
  vec2 d=vec2(n.x,n.y*.98+n.z*.21);
  vec2 offset=d*vec2(.006,.022)*(.35+rim*1.2);
  vec2 q=clamp(uv-offset,vec2(.001),vec2(.999));
  vec3 through=vec3(texture2D(piano,q-offset*.03).r,texture2D(piano,q).g,texture2D(piano,q+offset*.03).b);
  vec3 white=vec3(.95,.975,1.);
  vec3 cool=vec3(.50,.74,1.);
  // Clear in the middle, denser where the eye looks along the wall.
  float bright=dot(through,vec3(.333));
  float over=1.-smoothstep(.05,.70,bright);
  vec3 body=mix(vec3(.62,.74,.98),tint,.42);
  float dense=smoothstep(.12,.80,rim);
  vec3 col=through*mix(vec3(.80,.82,.86),body*.58,dense);
  // A faint milkiness keeps the hand readable over the dark case.
  col+=body*(.05+.07*over)*(.30+.70*n.z);
  col+=mix(body,white,.35)*.15*over*smoothstep(-.4,1.1,n.y-.75*n.x+.3*n.z);
  // The wall of the glass: a dark line where light is bent away, a bright
  // inner edge, then the brilliant outline.
  float lit=.42+.58*smoothstep(-.75,.80,-n.x+.45*n.y);
  float inner=smoothstep(.34,.52,rim)*(1.-smoothstep(.52,.72,rim));
  float dark=smoothstep(.55,.72,rim)*(1.-smoothstep(.72,.90,rim));
  float outer=smoothstep(.66,.96,rim);
  col*=1.-.30*dark;
  col+=mix(tint,white,.45)*inner*(.10+.30*lit);
  col+=mix(tint,white,.62)*outer*(.36+.54*lit);
  col+=mix(tint,cool,.5)*smoothstep(.40,.95,rim)*.26*smoothstep(0.,.9,n.x);
  // One tall lamp, an overhead panel and a cool strip on the far side.
  float lamp=softbox(R,normalize(vec3(-.62,.34,.70)),normalize(vec3(.75,0.,.66)),vec2(.11,.60),.17);
  float glint=softbox(R,normalize(vec3(-.66,.42,.62)),normalize(vec3(.75,0.,.66)),vec2(.035,.34),.045);
  float panel=softbox(R,normalize(vec3(.10,.66,.74)),vec3(1.,0.,0.),vec2(.42,.13),.24);
  float strip=softbox(R,normalize(vec3(.88,.05,.46)),normalize(vec3(.46,0.,-.88)),vec2(.13,.90),.20);
  col+=mix(tint,white,.75)*lamp*.38;
  col+=white*glint*.62;
  col+=mix(tint,white,.6)*panel*.24;
  col+=mix(tint,cool,.55)*strip*.42;
  // Each digit runs from knuckle to pad. Find the closest bone on the
  // posed hand so a curled fingertip can still be read from above.
  float cue=0., closest=1., reach=0.;
  for(int i=0;i<5;i++){
    vec3 p=world-digits[i*4+3];
    float ds=dot(p,p);
    col+=strikes[i]*tint*(.31*exp(-ds*4.5)+.10*exp(-ds*1.1));
    if(hasPreview){
      for(int j=0;j<3;j++){
        int k=i*4+j;
        vec3 r=world-digits[k], bone=digits[k+1]-digits[k];
        float u=clamp(dot(r,bone)/max(dot(bone,bone),.0001),0.,1.);
        vec3 delta=r-u*bone;
        float d=dot(delta,delta);
        if(d<closest){
          closest=d;
          cue=preview[i];
          // The thumb's first bone lies inside the palm.
          reach=float(j)+u-(i==0 ? .65 : 0.);
        }
      }
    }
  }
  float glow=cue*(1.-smoothstep(.15,.24,closest));
  float cap=glow*smoothstep(.15,.95,reach);
  vec3 litGlass=cueColor*(.76+.27*lit)+white*(.1*lamp+.3*outer+.03);
  col=mix(col,litGlass,.72*cap);
  col+=cueColor*cap*(.23*inner+.05*reach);
  col+=glow*.34*white*(1.-smoothstep(.015,.07,abs(reach-.8)));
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
  const casing = new T.ShaderMaterial({
    vertexShader: keyVertex,
    fragmentShader: caseFragment,
    uniforms: {
      shadows: { value: shadowTex },
      size: { value: size },
      width: { value: W },
    },
  });
  const boards = [
    [12, -6, -0.6],
    [0.17, 5.3, 0.5],
  ].map(([deep, y, z]) => {
    const board = new T.Mesh(new T.PlaneGeometry(W + 2, deep), casing);
    board.position.set(W / 2, y, z);
    bg.add(board);
    return board;
  });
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
        digits: { value: Array.from({ length: 20 }, () => new T.Vector3()) },
        strikes: { value: Array(5).fill(0) },
        preview: { value: Array(5).fill(0) },
        hasPreview: { value: false },
        cueColor: {
          value: s
            ? new T.Vector3(0.55, 0.27, 1)
            : new T.Vector3(0, 0.81, 0.66),
        },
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
  /**
   * The higher a part is, the further its shadow falls and the softer it gets.
   * A finger meets its own shadow only when it touches the key.
   */
  function castShadow({ digits, wrist, palm }, x, ratio) {
    const away = shadow.width * 2;
    S.save();
    S.globalCompositeOperation = "lighter";
    S.lineCap = "round";
    S.strokeStyle = "#000";
    // Only the blurred copy lands on the canvas.
    S.shadowOffsetX = away;
    const stroke = (a, b, thick, strength) => {
      const height = Math.max(0, (a.z + b.z) / 2 - 0.3);
      const at = (p) => [
        screenX(x + p.x + 0.06 + 0.24 * Math.max(0, p.z - 0.3)) * ratio - away,
        projection.shadowY(p.y - 0.05 - 0.2 * Math.max(0, p.z - 0.3)) * ratio,
      ];
      S.shadowBlur = (0.12 + 0.34 * height) * ratio;
      S.shadowColor = `rgb(0 ${Math.round(255 * strength)} 0)`;
      S.lineWidth = thick * ratio;
      S.beginPath();
      S.moveTo(...at(a));
      S.lineTo(...at(b));
      S.stroke();
    };
    for (const joints of digits)
      for (let i = 0; i < 3; i++)
        stroke(joints[i], joints[i + 1], 0.5, [0.34, 0.44, 0.62][i]);
    stroke(wrist, palm(0.2, -0.61, -0.3), 2.4, 0.6);
    S.restore();
  }
  let previous;
  function draw({ geometry, lights }, t, source, listen, down, preview) {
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
            // The highest part of a hand is 2.6 key widths above the keys.
            resurface(frame, (projection.bottom - 2.6 * sin) / cos);
            mesh.position.x = hand.x;
            mesh.visible = true;
            hand.fingers.forEach(({ hit }, i) => {
              frame.digits[i].forEach((joint, j) => {
                mat.uniforms.digits.value[i * 4 + j]
                  .copy(joint)
                  .add(mesh.position);
              });
              mat.uniforms.preview.value[i] = preview?.[side * 5 + i] ?? 0;
              mat.uniforms.strikes.value[i] = hit;
            });
            mat.uniforms.hasPreview.value =
              mat.uniforms.preview.value.some(Boolean);
            castShadow(frame, mesh.position.x, ratio);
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
    for (const board of boards) board.geometry.dispose();
    casing.dispose();
    for (const hand of hands) hand?.geometry.dispose();
    quad.material.dispose();
    quad.geometry.dispose();
    shadowTex.dispose();
    target.dispose();
  }
  return { draw, dispose };
}
