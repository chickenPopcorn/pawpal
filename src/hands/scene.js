import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { surface, rig } from "./sculpture";
import { keyDepth, pairedPose, prepare } from "./plan";
import { noteName } from "../song";
const colors = ["#5ed5bd", "#af90ff"];
// Frame the wrist below the front of the keys, leaving space for the
// falling notes even in the short studio layout.
const bottom = -4.32;
const minWaterfall = 2.6;
const angle = 0.21,
  cos = Math.cos(angle),
  sin = Math.sin(angle);
const rail = 5.35;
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
export function scene(canvas, overlay, song) {
  const { width: W, keys, notes, plans } = prepare(song);
  let H = 13,
    top = H + bottom;
  const screenX = (x) => x,
    screenY = (y, z) => top - y * cos - z * sin;

  const gl = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  gl.outputColorSpace = T.LinearSRGBColorSpace;
  const camera = new T.OrthographicCamera(-W / 2, W / 2, top, bottom, 0.1, 120);
  camera.position.set(W / 2, -sin * 30, cos * 30);
  camera.up.set(0, cos, sin);
  camera.lookAt(W / 2, 0, 0);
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

  const deck = make(1480, 900),
    deckTex = new T.CanvasTexture(deck);
  bg.background = deckTex;
  const d = deck.getContext("2d"),
    factor = deck.width / W;
  const radial = (ctx, x, y, r, color) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  function backdrop() {
    // WebGL allocates immutable texture storage. Scale the drawing on the
    // fixed canvas so orientation changes never upload a different size.
    d.setTransform(factor, 0, 0, deck.height / H, 0, 0);
    const grad = d.createLinearGradient(0, 0, 0, H);
    [
      [0, "#080c1b"],
      [0.27, "#131a30"],
      [0.34, "#080b16"],
      [0.49, "#141c2c"],
      [0.74, "#05080f"],
      [1, "#0b1123"],
    ].forEach(([p, color]) => grad.addColorStop(p, color));
    d.fillStyle = grad;
    d.fillRect(0, 0, W, H);
    radial(d, W * 0.28, top - rail, 11, "#2fb5933b");
    radial(d, W * 0.75, top - rail, 11, "#7554d745");
    for (let i = 0; i <= W; i++) {
      d.fillStyle = i % 7 ? "#aebde510" : "#bac4ff23";
      d.fillRect(i, 0, 0.012, top - rail);
    }
    for (let i = 0; i < 440; i++) {
      const a = Math.sin(i * 5789.821) * 7387,
        b = Math.sin(i * 324.23) * 4755;
      d.globalAlpha = 0.11 + 0.34 * (a - Math.floor(a));
      d.fillStyle = "#d9e6fb";
      d.fillRect(
        (a - Math.floor(a)) * W,
        (b - Math.floor(b)) * (top - rail),
        0.018,
        0.018,
      );
    }
    d.globalAlpha = 1;
    const stripe = (y, h, col) => {
      d.fillStyle = col;
      d.fillRect(0, top - y, W, h);
    };
    stripe(rail, 0.14, "#060711");
    stripe(rail, 0.021, "#7d8baa");
    stripe(rail - 0.06, 0.048, "#872a48");
    stripe(-0.135, 0.22, "#01020b");
    stripe(-0.4, 0.017, "#353f5d");
    stripe(-0.47, 0.012, "#172138");
    deckTex.needsUpdate = true;
  }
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
  const hands = [0, 1].map((s) => {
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
  });
  gl.autoClear = false;
  const o = overlay.getContext("2d");
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(Math.min(2304, canvas.clientWidth * dpr)));
    const h = Math.max(
      1,
      Math.round((canvas.clientHeight * w) / Math.max(canvas.clientWidth, 1)),
    );
    if (w === size.x && h === size.y) return;
    size.set(w, h);
    H = Math.max(rail - bottom + minWaterfall, (W * h) / w);
    top = H + bottom;
    camera.top = top;
    camera.updateProjectionMatrix();
    gl.setSize(w, h, false);
    target.setSize(w, h);
    S.setTransform(1, 0, 0, (shadow.height * W) / (H * shadow.width), 0, 0);
    overlay.width = w;
    overlay.height = h;
    o.setTransform(w / W, 0, 0, h / H, 0, 0);
    backdrop();
  }
  function keyAt(x, y) {
    const h = top - H * y;
    if (h < -0.14 || h > rail) return;
    return (
      keys.find((k) => k.black && h > 2.08 && Math.abs(k.cx - x * W) <= k.w / 2)
        ?.pitch ??
      keys.find((k) => !k.black && Math.abs(k.cx - x * W) <= k.w / 2)?.pitch
    );
  }
  function draw(t, selected, input, names) {
    resize();
    const plays = new Map(),
      enabled = [false, false];
    for (const n of notes) {
      if (!selected.has(n.note.id)) continue;
      enabled[n.s] = true;
      if (t >= n.t - 0.042 && t < n.up + 0.068) plays.set(n.key, n);
    }
    S.fillStyle = "black";
    const ratio = shadow.width / W;
    S.fillRect(0, 0, shadow.width, H * ratio);
    for (const { k, key, mat, z } of instruments) {
      const n = plays.get(k),
        amount = n ? keyDepth(n, t) : 0;
      key.position.z = z - 0.115 * amount;
      mat.uniforms.light.value = input.has(k.pitch) ? 1 : amount;
      if (n) mat.uniforms.tint.value = colorVec(n.s);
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
    const pair = pairedPose(plans, t);
    hands.forEach(({ mesh, mat, resurface }, s) => {
      const hand = enabled[s] && pair[s];
      mesh.visible = !!hand;
      if (!hand) return;
      mesh.position.x = hand.x;
      const frame = rig(hand);
      resurface(frame);
      const u = mat.uniforms;
      hand.fingers.forEach(({ tip, hit }, i) => {
        u.tips.value[i].set(...tip);
        u.strikes.value[i] = hit;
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
            (screenY(p.y, 0) + 0.11) * ratio,
          );
        S.stroke();
      });
      S.lineWidth = 2.9 * ratio;
      S.beginPath();
      S.moveTo(
        screenX(mesh.position.x + 0.2 * frame.sign) * ratio,
        screenY(-1.02, 0) * ratio,
      );
      S.lineTo(screenX(mesh.position.x + frame.wrist.x) * ratio, H * ratio);
      S.stroke();
    });
    S.shadowBlur = 0;
    shadowTex.needsUpdate = true;
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(bg, camera);
    gl.setRenderTarget(null);
    gl.clear();
    gl.render(screen, flat);
    gl.clearDepth();
    gl.render(fg, camera);
    o.clearRect(0, 0, W, H);
    const line = top - rail,
      speed = line / 3;
    o.save();
    o.beginPath();
    o.rect(0, 0, W, line);
    o.clip();
    for (const k of keys)
      if (k.pitch % 12 === 0) {
        o.fillStyle = "rgba(190,202,245,.54)";
        o.font = "500 .34px system-ui";
        o.textAlign = "center";
        o.fillText("C" + (k.pitch / 12 - 1), screenX(k.cx), line - 0.16);
      }
    for (const n of notes) {
      if (n.t > t + 3) break;
      if (n.up < t) continue;
      const start = n.t;
      const color = colors[n.s];
      const x = screenX(n.key.cx),
        w = n.key.black ? 0.54 : 0.77;
      const y = line - (start - t) * speed,
        h = Math.max(0.15, (n.up - n.t) * speed - 0.045);
      if (y < 0 || y - h > line) continue;
      o.globalAlpha = selected.has(n.note.id) ? 1 : 0.2;
      const g = o.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
      g.addColorStop(0, color + "c0");
      g.addColorStop(0.28, color);
      g.addColorStop(1, color + "c8");
      o.shadowColor = color + "ad";
      o.shadowBlur = 5;
      o.beginPath();
      o.roundRect(x - w / 2, y - h, w, h, 0.12);
      o.fillStyle = g;
      o.fill();
      o.shadowBlur = 0;
      o.strokeStyle = "#ffffff88";
      o.lineWidth = 0.014;
      o.stroke();
      const room = Math.min(y, line) - Math.max(y - h, 0);
      const pixels = Math.min(size.x / W, size.y / H);
      if (room * pixels > 9 && w * pixels > 8) {
        const label =
          names && room * pixels > 32 && w * pixels > 19
            ? noteName(n.key.pitch)
            : String(n.index + 1);
        const font = Math.min(
          13 / pixels,
          room * 0.78,
          (w * 1.3) / label.length,
        );
        o.fillStyle = "#171527";
        o.textAlign = "center";
        o.textBaseline = "middle";
        o.font = "bold " + font + "px system-ui";
        o.fillText(label, x, Math.min(y, line) - room / 2);
      }
    }
    o.globalAlpha = 1;
    const fade = o.createLinearGradient(0, 0, 0, 0.67);
    fade.addColorStop(0, "#080c1bea");
    fade.addColorStop(1, "#080c1b00");
    o.fillStyle = fade;
    o.fillRect(0, 0, W, 0.7);
    o.restore();
    for (const [k, n] of plays) {
      const x = screenX(k.cx),
        color = colors[n.s],
        a = keyDepth(n, t);
      o.globalAlpha = a;
      radial(o, x, line, 0.84, color + "a5");
      for (let i = 0; i < 2; i++) {
        o.save();
        o.translate(x, line);
        o.scale(i ? 0.28 : 1.26, i ? 0.24 : 0.058);
        radial(o, 0, 0, 1, "#fffbedfc");
        o.restore();
      }
      for (let i = 0; i < 16; i++) {
        const p = ((t - n.t) * 1.94 + i * 0.196) % 1,
          dx = 0.4 * Math.sin(i * 14.1) * p;
        if (p < 0) continue;
        o.fillStyle = i % 2 ? "#ffffff" : color;
        o.globalAlpha = (1 - p) * a;
        o.beginPath();
        o.arc(
          x + dx,
          line - p * (0.74 + 0.36 * Math.cos(2 * i)),
          0.013 + (i % 4) * 0.006,
          0,
          7,
        );
        o.fill();
      }
      o.globalAlpha = 1;
    }
  }
  function dispose() {
    for (const item of [...instruments, ...hands]) item.mat.dispose();
    for (const geo of boxes.values()) geo.dispose();
    for (const hand of hands) hand.geometry.dispose();
    quad.material.dispose();
    quad.geometry.dispose();
    deckTex.dispose();
    shadowTex.dispose();
    target.dispose();
    gl.dispose();
  }
  return { draw, dispose, keyAt };
}
