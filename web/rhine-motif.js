/* ===== rhine-motif.js（240 片固定 ID 并发路径插值 WebGL2 渲染器） ===== */
'use strict';

// 白色账本默认使用双材质；?dnaerr=new 保留旧版石墨材质对照。
const DNA_ERROR_MODE = (new URLSearchParams(location.search).get('dnaerr') === 'new') ? 1 : 0;

// RHINE-004 visual tuning (strength and opacity: 0–1; header sizes: px).
const RHINE_FEEDBACK = {
  holdDeniedStrength: 1,
  holdDeniedCurve: progress => progress,
  holdDeniedRecoveryCurve: progress => 1 - (1 - progress) ** 3,
  finPulseGreenOpacity: 0.85,
  ringPulseGreenOpacity: 0.55,
  headerControlHeightPx: 22,
  headerControlFontPx: 10,
  headerControlPaddingXPx: 8,
  headerControlGapPx: 6,
  headerGroupGapPx: 12,
  headerClockGapPx: 8,
  headerControlTrackingEm: 0.08,
};
const headerStyle = document.documentElement.style;
for (const [name, value] of Object.entries({
  'control-font': `${RHINE_FEEDBACK.headerControlFontPx}px`,
  'control-height': `${RHINE_FEEDBACK.headerControlHeightPx}px`,
  'control-padding-x': `${RHINE_FEEDBACK.headerControlPaddingXPx}px`,
  'control-gap': `${RHINE_FEEDBACK.headerControlGapPx}px`,
  'group-gap': `${RHINE_FEEDBACK.headerGroupGapPx}px`,
  'clock-gap': `${RHINE_FEEDBACK.headerClockGapPx}px`,
  'control-tracking': `${RHINE_FEEDBACK.headerControlTrackingEm}em`,
})) headerStyle.setProperty(`--rhine-header-${name}`, value);

const DEFORM = { push: 52, scaleW: 1.32, scaleH: 1.68, sigma: 3600, tangent: 10, light: 0.18 };
const DNA = { radius: 52, length: 600, sweep: 6 * Math.PI, rungCount: 30, spinRate: 0.6, tilt: 17 * Math.PI / 180 };
const DNA_AXIS = [Math.cos(DNA.tilt), Math.sin(DNA.tilt), 0];
const LIVE_MOBIUS_START = 0.56; // normalized return progress (0–1)

const DNA_STRAND_SPEED = Math.hypot(DNA.length, DNA.radius * DNA.sweep);

const mountRhineMotif = ({
  el: slot = document.getElementById('rhine-motif-slot'),
  boot = true,
  menu = true,
  interactive = true,
  linkage = false,
} = {}) => {
  if (!slot) return;

  const finCount = 240;
  const identities = Array.from({ length: finCount }, (_, id) => ({ id }));
  const halfCount = finCount / 2;
  for (let group = 0; group < halfCount / 6; group++) {
    const left = 6 * group + 3;
    Object.assign(identities[left], { role: 'bridge', slot: { group, side: 'A' } });
    Object.assign(identities[finCount - 1 - left], { role: 'bridge', slot: { group, side: 'B' } });
  }
  let slotA = 0, slotB = 0;
  for (let id = 0; id < halfCount; id++) {
    const a = identities[id], b = identities[finCount - 1 - id];
    if (!a.role) Object.assign(a, { role: 'A', slot: slotA++ });
    if (!b.role) Object.assign(b, { role: 'B', slot: slotB++ });
  }
  const outerCount = 144; // PV array & LBEILC/RhineLabUI 档案阵列：5 列 × 48 行 = 240 片（左 3 列 A 单机 144 片 + 右 2 列 B 持续运营 96 片）
  const innerCount = finCount - outerCount;
  const archiveRows = 48;
  const archiveLanes = 5;
  const archiveOuterLanes = 3;
  const forms = {
    mobius: identities.map(({ role, slot }) => ({ role, slot })),
    turbine: identities.map(({ id }) => id < outerCount
      ? { role: 'outer', slot: id }
      : { role: 'inner', slot: id - outerCount }),
    dna: identities.map(({ id }) => {
      const side = id < halfCount ? 'A' : 'B';
      const index = side === 'A' ? id : finCount - 1 - id;
      const group = Math.floor(index / 4);
      const offset = index % 4;
      return offset === 3
        ? { role: 'bridge', slot: { group, side } }
        : { role: side, slot: group * 3 + offset };
    }),
  };

  // 严格沿用 LBEILC/RhineLabUI 比例（宽 5.0 : 高 3.7 : 厚 0.31，行距 0.62，列距 5.2），按 S=19.8 映射至本引擎世界尺度
  const ARCHIVE_SCALE = 19.8;
  const TUNE = Object.assign({
    archiveWidth: 5.0 * ARCHIVE_SCALE,        // 87.5
    archiveHeight: 3.7 * ARCHIVE_SCALE,       // 64.75
    archiveThick: 0.31 * ARCHIVE_SCALE,       // 5.425（行距恰好为厚度的 2 倍）
    archiveRowSpacing: 0.62 * ARCHIVE_SCALE,  // 10.85
    archiveLaneSpacing: 5.2 * ARCHIVE_SCALE,  // 91.0（列间仅 3.5 单位锐利缝隙）
    archiveAzimuth: -54,                      // 参照 PV 31.48s 方位角 ~55° 斜俯视
    archivePitch: 2,
    turbineCamElev: 28, turbineDrop: 0, turbineRoll: 0,
    camPitch: 0,
    camElev: 28,
    camDist: 920,
    zoom: 1.0,
    shiftX: 0, shiftY: 0,
    stagger: 0.22,
    arc: 0.16,
  }, (typeof window !== 'undefined' && window.RHINE_TUNE) || {});

  const turbineRings = {
    outer: { count: outerCount, lanes: archiveOuterLanes, rows: archiveRows, length: TUNE.archiveHeight },
    inner: { count: innerCount, lanes: archiveLanes - archiveOuterLanes, rows: archiveRows, length: TUNE.archiveHeight },
  };

  function quatFromAxes(xAxis, yAxis, zAxis) {
    const m00 = xAxis[0], m01 = yAxis[0], m02 = zAxis[0];
    const m10 = xAxis[1], m11 = yAxis[1], m12 = zAxis[1];
    const m20 = xAxis[2], m21 = yAxis[2], m22 = zAxis[2];
    const tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
      const s = Math.sqrt(tr + 1) * 2;
      q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    } else if (m11 > m22) {
      const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
    } else {
      const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
    }
    const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return q.map(v => v / n);
  }

  const currentForm = () => {
    if (!frozen) return 'mobius';
    if (frozen.staticTurbine) return 'turbine';
    const r = frozen.destination;
    const p = frozen.progress;
    if (r === 'turbine' || r === 'mobius-turbine') return p > 0.5 ? 'turbine' : 'mobius';
    if (r === 'turbine-mobius') return p > 0.5 ? 'mobius' : 'turbine';
    if (r === 'dna-turbine') return p > 0.5 ? 'turbine' : 'dna';
    if (r === 'turbine-dna') return p > 0.5 ? 'dna' : 'turbine';
    if (r === 'dna-mobius') return p > 0.5 ? 'mobius' : 'dna';
    return p > 0.5 ? 'dna' : 'mobius';
  };

  const diagnosticSelection = true;
  const entryParams = slot.id === 'rhine-motif-slot' ? [0.25, 0.75] : [];
  const [firstEntryFin, secondEntryFin] = entryParams.map(param => Math.round(param * finCount));
  const radius = 285;
  const curveAspect = 0.88;
  const curveDepth = 45;
  const previewTravel = 40;
  const shadowSize = 1024;
  // Two std140 arrays indexed by physical fin ID: pose (x,y,travel,width)
  // and material (height,part,slide distance,signed feedback).
  const menuFins = new Float32Array(finCount * 8);
  const parts = menuFins.subarray(finCount * 4);
  let retrieval = null, readingViewport = false;
  const flights = new Map();
  let archiveIndex = -1;
  let activeFin = -1, activeFinMix = 0;
  let retrievalDuration = 680;
  let readingMix = 0;
  const acknowledgements = new Map();
  const finsPerEdge = 4;
  const movingMenuFins = new Set();
  let menuRect = null, menuBuffer, lastMenuDepth = 0, lastDissolve = 0;
  let dailyProjection = null;
  let lastCamera = null, lastAngles = null, lastFlow = 0, lastAspect = 1;
  const returnFrame = document.getElementById('return-frame');
  const degrees = Math.PI / 180;
  const cameraHeight = 60;
  const cameraDistance = 920;
  const cameraPitch = 16;
  const focal = 3.7320508;        // 日常 / DNA：30° 视场（基线，不动）
  const focalTurbine = 3.45;      // 时长页近景无边档案海：32.4° 电影中长焦视场
  const bootDialRadius = 0.30; // 150 / 400 of an SVG sized to 80% of the canvas height.
  // End the main sweep 80 ms early. The last contacts taper symmetrically into the seam.
  const contactLead = .08 / (3.65 - 2.02);
  function contactWeight(index,remaining) {
    const seam=Math.min(index,finCount-1-index);
    const lead=contactLead*Math.min(1,Math.floor(seam/6)/5);
    const t=Math.max(0,(remaining-lead)/(1-lead));
    return t*t*(3-2*t);
  }
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const svgFallback = interactive ? document.getElementById('mobiusSvg') : null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none';
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return;

  function makeFoldedFin(foldDepth = 0.0) {
    const vertices = [];
    const xFront = 0.5, xBack = -0.5;
    const xWingF = xFront - foldDepth, xWingB = xBack - foldDepth;
    const F_LB = [xWingF, -0.5, -0.5], F_LT = [xWingF, -0.5, 0.5];
    const F_MB = [xFront, 0.0, -0.5], F_MT = [xFront, 0.0, 0.5];
    const F_RB = [xWingF, 0.5, -0.5], F_RT = [xWingF, 0.5, 0.5];
    const B_LB = [xWingB, -0.5, -0.5], B_LT = [xWingB, -0.5, 0.5];
    const B_MB = [xBack, 0.0, -0.5], B_MT = [xBack, 0.0, 0.5];
    const B_RB = [xWingB, 0.5, -0.5], B_RT = [xWingB, 0.5, 0.5];
    function pushQuad(p0, p1, p2, p3, hint) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const dot = nx * hint[0] + ny * hint[1] + nz * hint[2];
      const quad = dot >= 0 ? [p0, p1, p2, p0, p2, p3] : [p0, p2, p1, p0, p3, p2];
      if (dot < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const q of quad) vertices.push(q[0], q[1], q[2], nx, ny, nz);
    }
    pushQuad(F_LB, F_MB, F_MT, F_LT, [1, -1, 0]);
    pushQuad(F_MB, F_RB, F_RT, F_MT, [1, 1, 0]);
    pushQuad(B_MB, B_LB, B_LT, B_MT, [-1, -1, 0]);
    pushQuad(B_RB, B_MB, B_MT, B_RT, [-1, 1, 0]);
    pushQuad(F_LT, F_MT, B_MT, B_LT, [0, 0, 1]);
    pushQuad(F_MT, F_RT, B_RT, B_MT, [0, 0, 1]);
    pushQuad(B_LB, B_MB, F_MB, F_LB, [0, 0, -1]);
    pushQuad(B_MB, B_RB, F_RB, F_MB, [0, 0, -1]);
    pushQuad(B_LB, F_LB, F_LT, B_LT, [0, -1, 0]);
    pushQuad(F_RB, B_RB, B_RT, F_RT, [0, 1, 0]);
    return new Float32Array(vertices);
  }

  const materialSource = `
float rl_materialMix(vec3 world, float errorFin) {
    float blend = uDenied;
    if (uDeniedSweep < 1.0) {
        float distanceToCenter = length(world) / 345.0;
        float front = mix(-0.09, 1.09, uDeniedSweep);
        blend *= 1.0 - smoothstep(front - 0.09, front + 0.09, distanceToCenter);
    }
    return max(blend, errorFin);
}
`;

  const vertexSource = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPoint;
layout(location=1) in vec3 aNormal;
layout(location=2) in float aSortedIndex;
uniform bool uLayered;
uniform vec2 uErrorFins;
uniform vec3 uCamera, uAngles;
uniform float uFocal;
uniform vec2 uCameraShift;
uniform float uFrameAspect;
uniform float uFlow, uSpin, uAssemble, uAlign, uDisorder, uDissolve;
uniform vec3 uBootPose;
uniform float uSelect, uSelectMix;
uniform float uDeform, uDeformMix;
uniform float uPulseT[16], uPulseO[16], uPulseGreen[16];
uniform float uStaticPulse;
layout(std140) uniform MenuFins {
    vec4 uMenuFin[${finCount}];
    vec4 uPart[${finCount}];
};
uniform vec2 uCssPixels;
uniform float uMenuDepth;
flat out vec4 vArchive;
const float uCount = ${finCount}.0, uRadius = ${radius}.0, uAspect = ${curveAspect}, uDepth = ${curveDepth}.0, uTwist = 1.5;
const float uWidth = 112.0, uHeight = 60.0, uThickness = 4.2, uLean = 0.52, uHalfTwist = 0.5;
const float uHoleR = 132.0;
const float uCorner = 0.14;
const vec3 keyDirection = vec3(-0.379, 0.788, 0.485);
uniform float uDnaBend;
uniform float uTime, uVerify, uDenied, uDeniedSweep;
uniform bool uPosePath;
uniform float uLiveMobiusMix;
uniform bool uMorphPose;
uniform float uIntercept;
layout(std140) uniform MorphFins {
    vec4 uMorphFins[720];
};
out vec4 tfCenterId, tfOrientation, tfSizeMaterial, tfClip;
${materialSource}
struct FinFrame { vec3 center; vec3 widthAxis; vec3 heightAxis; vec3 size; };
FinFrame finFrame;
uniform bool uShadowPass;
out vec3 vLocal;
out vec3 vNormal;
out vec3 vWorld;
out vec4 vLightSpace;
out float vSeed;
out float vPulse, vGreenPulse;
out float vParam, vDeform;
out float vTip;
flat out float vErrorFin, vDnaBridge, vFinId, vFinHover;

float rl_hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}
vec3 rl_rotateAxis(vec3 v, vec3 axis, float a) {
    float s = sin(a), c = cos(a);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}
vec3 rl_toLinear(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }

float aIndex;

vec3 rl_curve(float t) {
    float s = sin(t), c = cos(t);
    float lobeRound = 1.0 / (1.0 + 0.15 * s * s);
    float crossGate = exp(-(c * c) * 7.0);
    return vec3(uRadius * c * lobeRound, uRadius * uAspect * s * c * lobeRound,
                uDepth * 0.32 * s * crossGate);
}
float rl_easeOutBack(float x) {
    float c1 = 1.70158, c3 = c1 + 1.0;
    float d = x - 1.0;
    return 1.0 + c3 * d * d * d + c1 * d * d;
}

void rl_blendFrame(inout vec3 W, inout vec3 H, vec3 targetW, vec3 targetH, float weight) {
    mat3 source = mat3(W, H, cross(W, H));
    mat3 target = mat3(targetW, targetH, cross(targetW, targetH));
    mat3 r = target * transpose(source);
    vec3 skew = vec3(r[1][2] - r[2][1], r[2][0] - r[0][2], r[0][1] - r[1][0]);
    float trace = r[0][0] + r[1][1] + r[2][2];
    vec4 q;
    if (trace > 0.0) {
        q = vec4(skew, 1.0 + trace);
    } else {
        int i = r[0][0] > r[1][1] ? 0 : 1;
        if (r[2][2] > r[i][i]) i = 2;
        int j = (i + 1) % 3, k = (i + 2) % 3;
        q[i] = 1.0 + 2.0 * r[i][i] - trace;
        q[j] = r[i][j] + r[j][i];
        q[k] = r[i][k] + r[k][i];
        q.w = skew[i];
    }
    if (q.w < 0.0) q = -q;
    q = normalize(mix(vec4(0, 0, 0, 1), normalize(q), weight));
    W += 2.0 * cross(q.xyz, cross(q.xyz, W) + q.w * W);
    H += 2.0 * cross(q.xyz, cross(q.xyz, H) + q.w * H);
}

void rl_bootFin(float idx, inout vec3 centre, inout vec3 W, inout vec3 H, inout vec3 size) {
    // Start with actual edge-on fins at the calibration dial's screen radius.
    float t = 6.2831853 * (idx + uFlow) / uCount;
    float raise = uBootPose.x;
    // Match contactWeight() in the translucent fin depth sort.
    float seam = min(idx, uCount - 1.0 - idx);
    float lead = ${contactLead} * min(1.0, floor(seam / 6.0) / 5.0);
    float weight = smoothstep(lead, 1.0, uBootPose.y);
    vec3 back = normalize(uCamera);
    vec3 right = normalize(cross(vec3(0, 1, 0), back));
    vec3 up = cross(back, right);
    float tilt = 0.48 * raise;
    vec3 north = up * cos(tilt) + back * sin(tilt);
    vec3 normal = back * cos(tilt) - up * sin(tilt);
    vec3 radial = cos(t) * right + sin(t) * north;
    float r = ${2*bootDialRadius} * length(uCamera) / uFocal;
    float rise = smoothstep(0.0,1.0,raise * 1.28 - 0.28 * fract(idx / uCount + 0.25));
    vec3 ring = radial * r * (1.0 + 0.17 * raise);
    // Separate the two lobes in depth before they cross.
    centre = mix(centre, ring, weight) + back * (sin(t) * 74.0 * weight * (1.0-weight) * 4.0);
    vec3 tick = vec3(1.15, mod(idx,10.0)<0.5 ? 17.0 : 8.0, 1.4);
    size = mix(size, mix(tick,vec3(2.5,50.0,34.0),rise),weight);
    rl_blendFrame(W,H,radial,normal,weight);
}

vec3 rl_displayPose(vec3 v) {
    v = rl_rotateAxis(v, vec3(0, 0, 1), uAngles.z);
    v = rl_rotateAxis(v, vec3(1, 0, 0), uAngles.x);
    return rl_rotateAxis(v, vec3(0, 1, 0), uAngles.y);
}

void rl_finTransform(in vec3 lp, in vec3 nrm, out vec3 worldPos, out vec3 worldNrm) {
    float idx = aIndex;
    float seed = rl_hash11(idx * 1.618 + 4.7);
    float t = 6.2831853 * fract((idx + uFlow) / uCount);

    vec3 p = rl_curve(t);
    vec3 T = normalize(rl_curve(t + 0.002) - rl_curve(t - 0.002));
    vec3 ref = vec3(0.0, 0.0, 1.0);
    vec3 N0 = normalize(ref - dot(ref, T) * T);
    vec3 B0 = cross(T, N0);

    float pulse = 0.0, greenPulse = 0.0;
    for (int i = 0; i < 16; ++i) {
        float age = uTime - uPulseT[i];
        if (age >= 0.0 && age < 3.7) {
            float front = fract(uPulseO[i] + age * 0.32);
            float d = abs(fract(t / 6.2831853 - front + 0.5) - 0.5);
            float life = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(3.05, 3.45, age));
            float wave = exp(-d * d * 900.0) * life;
            pulse += wave;
            greenPulse += wave * uPulseGreen[i];
        }
    }
    pulse = min(pulse, 1.4);

    float roll = uHalfTwist * t + uSpin;
    float phi = roll + 0.14 * sin(2.0 * roll) + pulse * 1.3;
    phi = mix(phi, 1.5707963, uAlign);
    phi += (seed - 0.5) * uDisorder * 3.0 + sin(uTime * 9.0 + seed * 40.0) * uDisorder * 0.2;

    vec3 W = cos(phi) * N0 + sin(phi) * B0;
    vec3 H = cross(T, W);
    // H reverses after one circuit. Reverse lean with it so the fan passes
    // continuously through the seam instead of flattening at a fixed point.
    float lean = uLean * sin(phi);
    vec3 Tl = cos(lean) * T + sin(lean) * H;
    H = cross(Tl, W);
    T = Tl;

    float along = fract(t / 6.2831853 - 0.25);
    float window = 0.085;
    float local = clamp((uAssemble * (1.0 + window) - along) / window, 0.0, 1.0);
    float settle = 1.0 - pow(1.0 - local, 3.0);
    float grow = local > 0.0 ? rl_easeOutBack(local) : 0.0;
    float swing = (1.0 - settle) * 1.1;
    W = rl_rotateAxis(W, T, swing);
    H = rl_rotateAxis(H, T, swing);

    float peel = clamp(uDissolve * 1.9 - seed * 0.12, 0.0, 1.0);
    float peelE = peel * peel * (3.0 - 2.0 * peel);
    vec3 axis = normalize(vec3(seed - 0.5, 0.6, 0.3 + seed));
    W = rl_rotateAxis(W, axis, peelE * (2.0 + seed * 4.0));
    H = rl_rotateAxis(H, axis, peelE * (2.0 + seed * 4.0));

    float widthScale = 1.0;
    {
        float lobeX = (p.x >= 0.0 ? 1.0 : -1.0) * 0.52 * uRadius;
        float dToCenter = length(p.xy - vec2(lobeX, 0.0));
        float proj = max(0.62, abs(cos(phi)));
        float wantHalf = max(uWidth * 0.18, (dToCenter - uHoleR) / proj);
        widthScale = clamp(wantHalf / (uWidth * 0.5), 0.26, 1.32);
    }
    vec3 size = vec3(uThickness, uWidth * widthScale * (1.0 + pulse * 0.35), uHeight * (1.0 + pulse * 0.9)) * grow;
    size *= 1.0 - peelE * 0.55;

    vec3 radial = normalize(vec3(p.x, p.y * 1.4, p.z + 120.0));
    vec3 centre = p + H * (pulse * 7.0 + (1.0 - settle) * 16.0)
                + (radial * 268.0 + vec3(0.0, 0.0, 172.0)) * peelE * (0.6 + seed);

    // B0 points out of the right lobe and into the left. Project it onto
    // the leaned plate so the fin slides in its own plane without lifting.
    float slide = uPart[int(idx)].z;
    if (slide != 0.0 && !uMorphPose) {
        vec3 track = normalize(B0 - T * dot(B0, T));
        centre += track * slide;
    }

    float selDelta = abs(fract(t / 6.2831853) - uSelect);
    selDelta = min(selDelta, 1.0 - selDelta);
    float selMaskV = clamp(uSelectMix * exp(-selDelta * selDelta * 9000.0), 0.0, 1.0);
    size *= 1.0 + selMaskV * 0.10;
    vDeform = 0.0;
    if (uDeformMix > 0.0) {
        float delta = fract(t / 6.2831853 - uDeform + 0.5) - 0.5;
        float offset = delta * sqrt(${DEFORM.sigma.toFixed(1)});
        vDeform = uDeformMix * exp(-offset * offset);
        centre += vDeform * (H * ${DEFORM.push.toFixed(1)} + T * (offset * ${DEFORM.tangent.toFixed(1)}));
        size.yz *= mix(vec2(1.0), vec2(${DEFORM.scaleW}, ${DEFORM.scaleH}), vDeform);
    }
    centre = rl_displayPose(centre + H * (selMaskV * 26.0));
    W = rl_displayPose(W);
    H = rl_displayPose(H);
    if (uBootPose.y > 0.0) rl_bootFin(idx, centre, W, H, size);
    finFrame = FinFrame(centre, W, H, size);
    vec3 Tt = cross(W, H);
    worldPos = centre + Tt * lp.x * size.x + W * lp.y * size.y + H * lp.z * size.z;
    worldNrm = normalize(Tt * nrm.x + W * nrm.y + H * nrm.z);

    float dt = along - uAssemble * (1.0 + window) + window * 0.5;
    vTip = exp(-dt * dt * 2600.0) * (1.0 - smoothstep(0.9, 1.0, uAssemble));
    vLocal = lp;
    vSeed = seed;
    float staticDistance = abs(fract(t / 6.2831853 - 0.25 + 0.5) - 0.5);
    float staticGlow = uStaticPulse * exp(-staticDistance * staticDistance * 900.0);
    vPulse = max(pulse, staticGlow);
    vGreenPulse = max(min(greenPulse, 1.4), staticGlow);
    if (uBootPose.z > 0.0 && uBootPose.z < 1.18) {
        float d = fract(t / 6.2831853 - uBootPose.z / 1.18 + 0.25) - 0.5;
        float signal = exp(-d*d*465.0) * smoothstep(0.0,0.08,uBootPose.z)
            * (1.0-smoothstep(1.02,1.18,uBootPose.z));
        vGreenPulse = max(vGreenPulse,signal);
        vPulse = max(vPulse,signal);
    }
    vParam = t / 6.2831853;
}

vec4 rl_orientation(FinFrame frame) {
    vec3 y = normalize(frame.widthAxis);
    vec3 x = normalize(cross(y, frame.heightAxis));
    vec3 z = cross(x, y);
    vec4 d = vec4(1.0 + x.x - y.y - z.z, 1.0 - x.x + y.y - z.z,
        1.0 - x.x - y.y + z.z, 1.0 + x.x + y.y + z.z);
    if (d.w >= max(d.x, max(d.y, d.z))) {
        return normalize(vec4(y.z - z.y, z.x - x.z, x.y - y.x, d.w));
    }
    if (d.x >= max(d.y, d.z)) {
        return normalize(vec4(d.x, x.y + y.x, x.z + z.x, y.z - z.y));
    }
    if (d.y >= d.z) {
        return normalize(vec4(x.y + y.x, d.y, y.z + z.y, z.x - x.z));
    }
    return normalize(vec4(x.z + z.x, y.z + z.y, d.z, x.y - y.x));
}

vec3 rl_quaternionRotate(vec4 q, vec3 v) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
    aIndex = uLayered ? aSortedIndex : float(gl_InstanceID);
    vFinId = aIndex;
    vec2 errorDistance = abs(vec2(aIndex) - uErrorFins);
    vDnaBridge = 0.0;
    vErrorFin = float(min(errorDistance.x, errorDistance.y) <= 1.0);
    vec3 position, normal;
    rl_finTransform(aPoint, aNormal, position, normal);
    tfCenterId = vec4(0.0, 0.0, 0.0, aIndex);
    tfSizeMaterial = vec4(0.0);
    tfOrientation = vec4(0.0);
    if (uPosePath || uMorphPose) {
        tfCenterId.xyz = finFrame.center;
        tfSizeMaterial = vec4(finFrame.size, rl_materialMix(finFrame.center, vErrorFin));
        vFinHover = tfSizeMaterial.w;
        tfOrientation = rl_orientation(finFrame);
        if (uMorphPose) {
            int address = 3 * int(aIndex);
            tfCenterId.xyz = mix(uMorphFins[address].xyz, finFrame.center, uLiveMobiusMix);
            vDnaBridge = uMorphFins[address].w;
            vec4 morphOrientation = uMorphFins[address + 1];
            if (uLiveMobiusMix > 0.0) {
                if (dot(morphOrientation, tfOrientation) < 0.0) morphOrientation = -morphOrientation;
                morphOrientation = normalize(mix(morphOrientation, tfOrientation, uLiveMobiusMix));
            }
            tfOrientation = morphOrientation;
            vec4 morphSizeMaterial = uMorphFins[address + 2];
            // The ledger shader decodes this packed chain/focus tag while its color fades.
            vFinHover = morphSizeMaterial.w;
            tfSizeMaterial = mix(morphSizeMaterial, tfSizeMaterial, uLiveMobiusMix);
        }
        position = tfCenterId.xyz + rl_quaternionRotate(tfOrientation, aPoint * tfSizeMaterial.xyz);
        normal = normalize(rl_quaternionRotate(tfOrientation, aNormal));
        if (uDnaBend > 0.0 && vDnaBridge < 0.5) {
            // Follow the helical surface around its tilted axis.
            const vec3 axis = vec3(${DNA_AXIS[0]}, ${DNA_AXIS[1]}, 0.0);
            float t = aPoint.z * tfSizeMaterial.z / ${DNA_STRAND_SPEED};
            vec3 crossSection = tfCenterId.xyz +
                rl_quaternionRotate(tfOrientation, vec3(aPoint.xy * tfSizeMaterial.xy, 0));
            vec3 bent = rl_rotateAxis(crossSection, axis, t * ${DNA.sweep});
            bent -= axis * t * ${DNA.length.toFixed(1)};
            position = mix(position, bent, uDnaBend);
            normal = rl_rotateAxis(normal, axis, uDnaBend * t * ${DNA.sweep});
        }
    }
    vec3 back = normalize(uCamera);
    vec3 right = normalize(cross(vec3(0, 1, 0), back));
    vec3 up = cross(back, right);
    // Break synchronisation in blocks of adjacent fins, retaining their rigid geometry.
    if (uIntercept > 0.0) {
        float cell = floor(aIndex / 7.0);
        float offset = fract(sin(cell * 31.73) * 437.1) - 0.5;
        float weight = smoothstep(0.12, 0.44, abs(offset)) * uIntercept;
        position += weight * (right * offset * 168.0 + up * sin(cell * 4.8) * 13.0);
    }
    float focal = uFocal;
    vec4 menu = uMenuFin[int(aIndex)];
    vec4 part = uPart[int(aIndex)];
    vArchive = vec4(0.0);
    if (!uMorphPose) {
        vArchive = vec4(menu.z, part.yzw);
        if (menu.z > 0.0) {
            float travel = menu.z;
            float core = 1.0 - step(1.5, part.y);
            float direction = part.y < 2.5 ? -1.0 : 1.0;
            vec2 ndc = (menu.xy / uCssPixels * 2.0 - 1.0) * vec2(1.0, -1.0);
            float unit = 2.0 * uMenuDepth / (focal * uCssPixels.y);
            vec3 dock = uCamera - back * uMenuDepth
                + (right * ndc.x * uFrameAspect + up * ndc.y) * (uMenuDepth / focal);
            float arc = 4.0 * travel * (1.0 - travel);
            vec3 centre = mix(finFrame.center, dock, travel)
                + arc * (back * 60.0 + up * 32.0);
            // Interpolate orthonormal frames, not vertex positions. Thin plates must
            // retain their thickness even when their original normal faces away.
            vec3 axis = normalize(right + (1.0 - core) * direction * (up * 0.14 + back * 0.26));
            vec3 vertical = normalize(cross(cross(axis,up),axis));
            vec4 src = rl_orientation(finFrame);
            vec4 dst = rl_orientation(FinFrame(dock, axis, vertical, vec3(1.0)));
            if (dot(src,dst) < 0.0) dst = -dst;
            vec4 q = normalize(mix(src, dst, smoothstep(0.04, 0.94 - 0.32 * core, travel)));
            vec3 size = mix(finFrame.size, vec3(4.0, menu.w, part.x) * unit,
                            smoothstep(0.25 + 0.1 * core, 1.0, travel));
            position = centre + rl_quaternionRotate(q, aPoint * size);
            normal = rl_quaternionRotate(q, aNormal);
        }
    }
    vWorld = position;
    vNormal = normal;
    vec3 lightBack = normalize(keyDirection);
    vec3 lightRight = normalize(cross(vec3(0, 1, 0), lightBack));
    vec3 lightUp = cross(lightBack, lightRight);
    vLightSpace = vec4(dot(position, lightRight) / 520.0, dot(position, lightUp) / 420.0,
        -dot(position, lightBack) / 700.0, 1.0);
    if (uShadowPass) {
        gl_Position = vLightSpace;
        tfClip = gl_Position;
        return;
    }

    vec3 relative = position - uCamera;
    float depth = -dot(relative, back);
    const float near = 20.0, far = 6000.0;
    gl_Position = vec4(dot(relative, right) * focal / uFrameAspect, dot(relative, up) * focal,
        ((far + near) * depth - 2.0 * far * near) / (far - near), depth);
    gl_Position.xy += uCameraShift * depth;
    tfClip = gl_Position;
}`;

  const fragmentSource = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uCamera;
uniform float uFocal;
uniform vec2 uFramePixels, uCssPixels, uGridOrigin;
uniform bool uLayered;
uniform float uTurbineBlend;
uniform float uTurbineVignette;
uniform float uDnaShareA, uDnaShareB;   // 买断 / 抽卡 支出占比（0..1）
uniform float uDnaHold;  // Ledger selection strength, independent of the glass transition.
uniform float uReading;
uniform float uLedgerSweep;
uniform sampler2DShadow uShadow;
uniform sampler2D uHeroTex;
uniform sampler2D uArchiveBack;
uniform float uHeroTexReady;
out vec4 outColor;
const float uCorner = 0.14;
const vec3 keyDirection = vec3(-0.379, 0.788, 0.485);
uniform float uTime, uVerify, uDenied, uDeniedSweep;
${materialSource}
uniform float uFocus, uFocusMix;
uniform float uSelect, uSelectMix;
uniform vec2 uActiveFin;
uniform float uRingPulse, uGreenRingPulse;
uniform float uDnaError;
uniform bool uShadowPass;
in vec3 vLocal;
flat in vec4 vArchive;
in vec3 vNormal;
in vec3 vWorld;
in vec4 vLightSpace;
in float vSeed;
in float vPulse, vGreenPulse;
in float vParam, vDeform;
in float vTip;
flat in float vErrorFin, vDnaBridge, vFinId, vFinHover;

float rl_hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}
vec3 rl_toLinear(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }

vec3 displayColor(vec3 rgb) {
    rgb = clamp(rgb, 0.0, 1.0);
    return mix(rgb * 12.92, 1.055 * pow(rgb, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, rgb));
}

float blurredGridLine(float coordinate, float spread) {
    float distanceToLine = abs(mod(coordinate + 23.5, 48.0) - 24.0);
    float normalized = distanceToLine / spread;
    return exp(-0.5 * normalized * normalized) * (0.39894228 / spread);
}

vec3 transmittedBackdrop(vec2 point, float spread, float localDenied) {
    vec3 paper = mix(vec3(231.0, 229.0, 225.0), vec3(11.0, 11.0, 12.0), localDenied) / 255.0;
    vec3 ink = mix(vec3(17.0, 18.0, 20.0), vec3(242.0, 240.0, 235.0), localDenied) / 255.0;
    vec2 viewport = uGridOrigin + vec2(point.x, -point.y);
    float lineX = blurredGridLine(viewport.x, spread);
    float lineY = blurredGridLine(viewport.y, spread);
    return mix(paper, ink, 0.045 * (lineX + lineY - lineX * lineY));
}

vec3 neutralGrade(vec3 color) {
    const float startCompression = 0.76;
    float x = min(color.r, min(color.g, color.b));
    color -= x < 0.08 ? x - 6.25 * x * x : 0.04;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < startCompression) return color;
    float d = 1.0 - startCompression;
    float newPeak = 1.0 - d * d / (peak + d - startCompression);
    color *= newPeak / peak;
    float gray = 1.0 - 1.0 / (0.15 * (peak - newPeak) + 1.0);
    return mix(color, vec3(newPeak), gray);
}

float keyVisibility(float incidence) {
    vec3 coord = vLightSpace.xyz * 0.5 + 0.5;
    if (any(lessThan(coord, vec3(0))) || any(greaterThan(coord, vec3(1)))) return 1.0;
    float texel = 1.0 / float(textureSize(uShadow, 0).x);
    float bias = mix(0.0032, 0.0008, incidence);
    float visible = 0.0;
    for (int y = -1; y <= 1; ++y) {
        for (int x = -1; x <= 1; ++x) {
            visible += texture(uShadow, vec3(coord.xy + vec2(x, y) * texel, coord.z - bias));
        }
    }
    return mix(0.36, 1.0, visible / 9.0);
}

vec3 directional(vec3 n, vec3 v, vec3 l, vec3 light, vec3 body, float roughness) {
    float nl = max(dot(n, l), 0.0);
    float nv = max(dot(n, v), 0.001);
    vec3 h = normalize(l + v);
    float nh = max(dot(n, h), 0.0);
    float vh = max(dot(v, h), 0.0);
    float a = roughness * roughness;
    float a2 = a * a;
    float den = nh * nh * (a2 - 1.0) + 1.0;
    float distribution = a2 / (3.14159265 * den * den);
    float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
    float geometry = (nl / mix(nl, 1.0, k)) * (nv / mix(nv, 1.0, k));
    float fresnel = 0.04 + 0.96 * pow(1.0 - vh, 5.0);
    return light * nl * (body * (0.96 / 3.14159265) +
        vec3(distribution * geometry * fresnel / max(4.0 * nl * nv, 0.001)));
}

void main() {
    float corner = mix(uCorner * (1.0 - smoothstep(0.12, 0.92, vArchive.x)), 0.022, uTurbineBlend);
    vec2 rc = max(abs(vLocal.yz) - vec2(0.5 - corner), 0.0);
    if (length(rc) > corner + 1e-4) discard;
    if (uShadowPass) {
        outColor = vec4(0.0);
        return;
    }
    vec2 rq = abs(vLocal.yz) * 2.0;
    float rm = max(rq.x, rq.y);
    float onFace = step(0.49, abs(vLocal.x));
    float bevel = smoothstep(0.86, 1.0, rm);
    float rim = onFace * smoothstep(0.90, 0.94, rm) * (1.0 - smoothstep(0.97, 0.995, rm));

    vec3 smoke = rl_toLinear(vec3(0.13, 0.17, 0.18));
    vec2 grainUv = vLocal.yz * 84.0;
    vec2 cell = floor(grainUv);
    float grainWeight = 1.0 - smoothstep(0.6, 1.7, max(fwidth(grainUv.x), fwidth(grainUv.y)));
    float grain = (rl_hash11(dot(cell, vec2(0.103, 0.137)) + vSeed * 53.0) - 0.5) * grainWeight;
    float cutEdge = max(1.0 - onFace, bevel * 0.72);
    vec4 dnaOut = vec4(0.0);
    if (uDnaError > 0.0) {
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float lit = max(dot(n, normalize(keyDirection)), 0.0);
        vec3 graphite = vec3(0.075, 0.081, 0.090) +
            vec3(0.11 * lit + 0.018 * cutEdge + 0.012 * grain);
        // 上链 A = 买断（荧光绿高光），下链 B = 抽卡（信号橙高光）
        float sideB = step(0.5, vFinHover);   // flat varying 走 materialMix 通道：0=A 链，1=B 链
        float share = mix(uDnaShareA, uDnaShareB, sideB);
        vec3 accent = mix(vec3(0.18, 0.91, 0.42), vec3(1.0, 123.0 / 255.0, 0.0), max(sideB, step(4.0, vFinHover)));
        const vec3 axis = vec3(${DNA_AXIS[0]}, ${DNA_AXIS[1]}, 0.0);
        float radial = length(vWorld - axis * dot(vWorld, axis));
        float signal = step(1.5, vDnaBridge) * (1.0 - step(${DNA.radius * 0.94}, radial));
        vec3 color = mix(graphite, accent * (0.62 + 0.5 * share), signal);
        // 占比越高，该链的边缘发光沿叶片伸得越长
        float along = clamp(abs(vLocal.z) * 2.0, 0.0, 1.0);
        float reach = mix(0.12, 1.0, share);
        color += accent * 0.22 * smoothstep(1.0 - reach, 1.0, along) * (0.6 + 0.4 * cutEdge);
        float selectDelta = abs(fract(vParam - uSelect + 0.5) - 0.5);
        float focusDelta = abs(fract(vParam - uFocus + 0.5) - 0.5);
        float selectMask = uSelectMix * exp(-selectDelta * selectDelta * 9000.0);
        color += vec3(0.14 * selectMask * (1.0 - signal));
        color += vec3(0.18 * rim * (1.0 - signal)) * clamp(vPulse +
            uFocusMix * exp(-focusDelta * focusDelta * 900.0) + uRingPulse, 0.0, 1.0);
        dnaOut = vec4(color, 1.0);
        if (uDnaError >= 1.0) {
            outColor = dnaOut;
            return;
        }
    }
    float localDenied = rl_materialMix(vWorld, vErrorFin);
    vec3 body = mix(rl_toLinear(vec3(0.855, 0.795, 0.725)), smoke, localDenied)
        * (0.96 + vSeed * 0.07 + grain * 0.075);

    vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 v = normalize(uCamera - vWorld);
    vec3 key = normalize(keyDirection);
    vec3 fill = normalize(vec3(0.853, 0.174, -0.4925));
    float roughness = mix(mix(0.62, 0.36, bevel), mix(0.78, 0.5, bevel), localDenied);

    float visibility = keyVisibility(max(dot(n, key), 0.0));
    vec3 radiance = directional(n, v, key, rl_toLinear(vec3(1.0, 0.965, 0.918)) * 3.4,
        body, roughness) * mix(0.66, 1.0, visibility);
    radiance += directional(n, v, fill, rl_toLinear(vec3(0.875, 0.91, 1.0)) * 0.55,
        body, roughness);
    float environment = 0.8 * (1.0 - localDenied * 0.72);
    vec3 studio = mix(vec3(0.26, 0.28, 0.31), vec3(0.53, 0.49, 0.43), n.y * 0.5 + 0.5);
    float reflected = smoothstep(-0.12, 0.98, reflect(-v, n).y);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float grazing = pow(1.0 - facing, 3.0);
    vec3 orange = rl_toLinear(vec3(1.0, 0.482, 0.0));

    // PV array / extract / 05:03 暗色光学磨砂玻璃阵列着色（抗锯齿丝缎切边 + 线性 PBR 烟熏石英 + 槽深 AO + 内缘限域琥珀导光）
    vec4 turbineOut = vec4(0.0);
    if (uTurbineBlend > 0.001) {
        // vFinHover 打包：
        // bucket 0 (0..1)：常规档案卡（frac = 所属扇区微示权重）
        // bucket 1 (2..3)：紧邻抽出槽的相邻卡（frac = 槽壁暖琥珀反光强度）
        // bucket 2 (4..5)：当前抽出的主角档案卡（frac = 抽出进度 0..1）
        // bucket 3 (6..7)：故障失锁断层卡（frac = 故障强度 0..1）
        float bucket = floor(vFinHover * 0.5 + 0.0001);
        float weight = clamp(vFinHover - bucket * 2.0, 0.0, 1.0);
        float isNeighbor = step(0.5, bucket) * (1.0 - step(1.5, bucket));
        float isHero = step(1.5, bucket) * (1.0 - step(2.5, bucket));
        float isFault = step(2.5, bucket);
        float sectorHint = (1.0 - isHero - isFault - isNeighbor) * weight;
        float activeEnergy = max(isHero * weight, isFault * weight);

        // 局部坐标：vLocal.x ∈ [-0.5, 0.5]（厚 0.31），vLocal.y ∈ [-0.5, 0.5]（宽 5.0），vLocal.z ∈ [-0.5, 0.5]（高 3.7）
        float heightRatio = clamp(vLocal.z + 0.5, 0.0, 1.0);
        float slotAO = mix(0.20, 1.0, pow(heightRatio, 1.25));
        float crestLift = clamp((vWorld.y + 24.0) / 52.0, 0.0, 1.0);
        float topFace = (1.0 - onFace) * smoothstep(0.42, 0.495, vLocal.z);
        float sideFace = (1.0 - onFace) * smoothstep(0.42, 0.495, abs(vLocal.y));
        float topLip = smoothstep(0.40, 0.50, vLocal.z);
        float bottomSlot = exp(-max(0.0, vLocal.z + 0.5) * 4.0);

        // 丝缎拱形顶棱（零高频摩尔纹）+ 仅在近景/主角卡生效的解析抗锯齿光学细棱
        float topCrown = 0.72 + 0.28 * cos(vLocal.x * 3.14159265);
        float fwRm = fwidth(rm);
        float aaFace = 1.0 - smoothstep(0.025, 0.095, fwRm);
        float faceEdge = onFace * aaFace * smoothstep(1.0 - max(0.024, fwRm * 2.0), 1.0 - max(0.004, fwRm * 0.4), rm);
        float cutX = abs(vLocal.x) * 2.0;
        float fwCut = fwidth(cutX);
        float aaCut = 1.0 - smoothstep(0.22, 0.65, fwCut);
        float cutEdgeBevel = (1.0 - onFace) * aaCut * smoothstep(0.72, 0.96, cutX);
        float heroRim = clamp(max(faceEdge, cutEdgeBevel * (0.9 * topFace + 0.7 * sideFace)), 0.0, 1.0);

        // 极细磨砂肌理（自动按像素足迹衰减，远景绝不闪噪）
        float gScale = 96.0;
        float fineGrain = (rl_hash11(dot(floor(vLocal.yz * gScale), vec2(0.103, 0.137)) + vSeed * 53.0) - 0.5)
            * (1.0 - smoothstep(0.45, 1.35, max(fwidth(vLocal.y * gScale), fwidth(vLocal.z * gScale))));

        // 左上微缩索引嵌片（常态极克制暗钛金，仅扇区/主角态点亮）+ 蚀刻编号条 + 四角微定位点
        float inlayMask = step(-0.465, vLocal.y) * step(vLocal.y, -0.395) * step(0.40, vLocal.z);
        float labelBar = onFace * step(-0.36, vLocal.y) * step(vLocal.y, -0.10)
            * step(0.26, vLocal.z) * step(vLocal.z, 0.38);
        float labelRule = onFace * step(-0.35, vLocal.y) * step(vLocal.y, -0.11)
            * step(0.355, vLocal.z) * step(vLocal.z, 0.372);
        vec2 cAbs = abs(vLocal.yz);
        float cornerTicks = onFace * step(0.445, cAbs.x) * step(cAbs.x, 0.468)
            * step(0.415, cAbs.y) * step(cAbs.y, 0.445);

        // 线性色彩空间 PBR 丝缎烟熏磨砂玻璃（平滑厚重、通透温润，既无亮灰琴键也无黑底噪点）
        vec3 glassCore = rl_toLinear(vec3(0.125, 0.138, 0.150));
        vec3 glassCrest = rl_toLinear(vec3(0.255, 0.270, 0.278));
        vec3 glassTopSatin = rl_toLinear(vec3(0.315, 0.332, 0.336));
        vec3 glassSideSatin = rl_toLinear(vec3(0.205, 0.220, 0.228));
        vec3 crystalRim = rl_toLinear(vec3(0.84, 0.86, 0.86));
        vec3 titaniumInlay = rl_toLinear(vec3(0.34, 0.30, 0.25));
        vec3 amberLin = rl_toLinear(vec3(1.0, 0.46, 0.03));
        vec3 amberCoreLin = rl_toLinear(vec3(1.0, 0.72, 0.28));

        vec3 tAlbedo = mix(glassCore, glassCrest, 0.30 * heightRatio + 0.58 * crestLift);
        tAlbedo = mix(tAlbedo, glassTopSatin * topCrown, topFace * 0.82);
        tAlbedo = mix(tAlbedo, glassSideSatin * topCrown, sideFace * 0.65);
        tAlbedo *= 0.96 + vSeed * 0.07 + fineGrain * 0.04;

        // 丝缎粗糙度（顶棱平滑柔反光、宽面细雾漫散，彻底杜绝高频镜面闪烁）
        float tRough = mix(0.50, 0.34, topFace);
        vec3 keyLightLin = rl_toLinear(vec3(1.0, 0.965, 0.91)) * 2.25;
        vec3 rimDir = normalize(vec3(0.65, 0.46, -0.60));
        vec3 rimLightLin = rl_toLinear(vec3(0.76, 0.86, 0.98)) * 0.95;

        float aoGain = mix(slotAO, 1.0, max(isHero * weight, 0.36 * crestLift));
        vec3 tRad = directional(n, v, key, keyLightLin, tAlbedo, tRough) * mix(0.45, 1.0, visibility) * aoGain;
        tRad += directional(n, v, rimDir, rimLightLin, tAlbedo, 0.42) * (0.50 + 0.50 * aoGain);

        // 影棚大柔光箱环境漫反射 + 平滑玻璃菲涅尔 + 波峰暖灰次表面透散
        vec3 reflDir = reflect(-v, n);
        float softbox = smoothstep(0.08, 0.92, reflDir.y) * (0.58 + 0.42 * smoothstep(-0.35, 0.65, -reflDir.x));
        float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 3.6);
        float sss = pow(max(dot(-n, key), 0.0), 1.3) * (0.35 + 0.65 * crestLift) * aoGain;
        tRad += tAlbedo * (vec3(0.085, 0.092, 0.100) + vec3(0.14, 0.148, 0.152) * aoGain + vec3(0.19, 0.184, 0.174) * sss);
        tRad += crystalRim * (fresnel * (0.09 + 0.17 * softbox) * (0.45 + 0.55 * aoGain));
        // 顶部丝缎棱冠柔和承光（平滑连续，勾勒 5×48 阵列流动曲面）
        tRad += crystalRim * topFace * topCrown * (0.045 + 0.085 * softbox + 0.075 * crestLift) * (0.55 + 0.45 * visibility);
        tRad += crystalRim * faceEdge * (0.06 + 0.10 * topLip) * aoGain;

        // 轻微底层透射感
        vec2 tScreen = (gl_FragCoord.xy / uFramePixels - 0.5) * uCssPixels;
        vec3 tBackLin = rl_toLinear(transmittedBackdrop(tScreen + n.xy * 2.0, 3.0, 1.0));
        tRad = mix(tBackLin * 0.90, tRad, 0.80 + 0.14 * topFace);

        // 常规卡面暗打印条
        tRad *= 1.0 - labelBar * 0.36;
        // 左上微缩索引嵌片：常态极克制暗钛金微痕，仅悬停扇区/主角时温润亮起琥珀
        float inlayActive = clamp(sectorHint * 0.85 + activeEnergy, 0.0, 1.0);
        vec3 inlayLin = mix(titaniumInlay * (0.45 + 0.55 * visibility), amberLin * 0.92, inlayActive);
        tRad = mix(tRad, inlayLin, inlayMask * mix(0.32, 0.88, inlayActive));
        // 所属扇区其余卡：沿丝缎顶棱平滑渗入温润克制的琥珀导光（无噪点、不脏面）
        tRad += amberLin * sectorHint * (0.20 * topFace * topCrown + 0.08 * faceEdge * topLip);

        // 抽出槽相邻卡：槽壁承接槽底暖琥珀光漫射（复刻 PV array 第 3 帧开槽暖光）
        if (isNeighbor > 0.5 && weight > 0.001) {
            float wallGlow = clamp(bottomSlot * 0.82 + 0.28 * heightRatio, 0.0, 1.0);
            tRad += mix(amberLin, amberCoreLin, 0.32 * topFace) * weight * wallGlow * (0.28 + 0.52 * topFace * topCrown + 0.35 * heroRim) * 0.68;
        }

        // 主角抽出卡（Hero Extracted Cassette）：清透磨砂石英玻璃 + 莱茵莫比乌斯水印 + 实时蚀刻遥测数据流 + 底部槽光导光至薄棱边
        if (isHero > 0.5 && weight > 0.001) {
            vec3 heroAlb = mix(rl_toLinear(vec3(0.26, 0.28, 0.295)), rl_toLinear(vec3(0.50, 0.51, 0.50)), 0.35 + 0.55 * heightRatio);
            heroAlb *= 0.97 + fineGrain * 0.05;
            vec3 heroRad = directional(n, v, key, keyLightLin * 1.15, heroAlb, mix(0.34, 0.16, heroRim)) * mix(0.60, 1.0, visibility);
            heroRad += directional(n, v, rimDir, rimLightLin * 1.1, heroAlb, 0.28);
            heroRad += heroAlb * (vec3(0.22, 0.23, 0.235) + vec3(0.18, 0.175, 0.165) * sss);
            heroRad += rl_toLinear(vec3(0.95, 0.96, 0.95)) * (fresnel * (0.18 + 0.26 * softbox) + heroRim * (0.26 + 0.30 * softbox));
            // The reverse print reads left-to-right as seen through the back of the plate.
            if (uHeroTexReady > 0.5 && onFace > 0.5 && vLocal.x < 0.0) {
                vec2 uv = clamp(vec2(0.5 - vLocal.y, 0.5 - vLocal.z), vec2(0.002), vec2(0.998));
                vec3 ink = rl_toLinear(texture(uArchiveBack, uv).rgb);
                heroRad = ink * 0.94 + vec3(0.002 + 0.018 * fresnel + 0.14 * heroRim);
            } else if (uHeroTexReady > 0.5 && onFace > 0.5) {
                vec2 cardTexUv = clamp(vec2(vLocal.y + 0.5, 0.5 - vLocal.z), vec2(0.002), vec2(0.998));
                vec4 cardTex = texture(uHeroTex, cardTexUv);
                float texMask = cardTex.a * smoothstep(0.10, 0.55, weight);
                if (texMask > 0.001) {
                    vec3 texLin = rl_toLinear(cardTex.rgb);
                    float inkLum = dot(cardTex.rgb, vec3(0.2126, 0.7152, 0.0722));
                    float isAmberTex = smoothstep(0.28, 0.68, cardTex.r - cardTex.b) * smoothstep(0.25, 0.60, cardTex.r);
                    vec3 etched = mix(texLin * (0.30 + 0.70 * (0.58 + 0.42 * visibility)), texLin * 1.12, clamp(inkLum * 0.72 + isAmberTex * 0.92, 0.0, 1.0));
                    heroRad = mix(heroRad, etched, texMask * 0.94);
                    // 玻璃表层微菲涅尔覆盖，让文字呈现出光学夹层蚀刻感而非平面贴纸
                    heroRad += rl_toLinear(vec3(0.95, 0.96, 0.95)) * fresnel * 0.12 * texMask;
                    heroRad += amberLin * isAmberTex * texMask * 0.34;
                }
            } else {
                // 回退：无动态纹理时保留几何编号条
                heroRad = mix(heroRad, rl_toLinear(vec3(0.04, 0.045, 0.05)), labelBar * 0.72);
                heroRad = mix(heroRad, rl_toLinear(vec3(0.55, 0.57, 0.56)), labelRule * 0.65);
            }
            heroRad = mix(heroRad, rl_toLinear(vec3(0.03, 0.035, 0.04)), cornerTicks * 0.85);
            // 底部抽出缝暖琥珀漫射背光 + 玻璃内全反射沿外缘棱边爬升
            heroRad += amberLin * bottomSlot * (0.36 * onFace * step(0.0,vLocal.x) + 0.82 * (1.0 - onFace));
            heroRad += mix(amberLin, amberCoreLin, 0.42 * topLip) * heroRim * (0.36 + 0.64 * bottomSlot);
            heroRad = mix(heroRad, amberLin * 1.02, inlayMask * 0.92);
            tRad = mix(tRad, heroRad, weight);
        }

        // 故障断层卡：暗石墨锁定 + 丝缎琥珀告警棱边
        if (isFault > 0.5 && weight > 0.001) {
            float faultEdge = clamp(0.62 * topFace * topCrown + 0.42 * sideFace + 0.65 * heroRim + 0.28 * bottomSlot, 0.0, 1.0);
            tRad += mix(amberLin, amberCoreLin, 0.28 * topLip) * weight * (0.06 + 0.66 * faultEdge);
        }

        // 与日常页同源的电影感中性色阶映射 + sRGB 编码
        vec3 tColor = displayColor(neutralGrade(tRad * 1.46));

        // 烟熏磨砂透光不透明度：正面半透叠层自然加深，顶棱丝缎实感清晰、主角卡通透锐利（有动态纹理时不叠加旧 labelBar 不透明块）
        float tAlpha = mix(0.56 + 0.16 * (1.0 - facing) + 0.08 * heightRatio, 0.88, max(topFace * 0.78, max(sideFace * 0.52, heroRim * 0.82)));
        float heroLabelAlpha = labelBar * (1.0 - uHeroTexReady);
        tAlpha = mix(tAlpha, mix(0.78, 0.96, max(heroRim, max(heroLabelAlpha, cornerTicks))), isHero * weight);

        // 无边档案海双重消隐：远景纵深雾化 + 屏幕四周柔雾暗角（融入 #0b0b0c，完全隐藏阵列边界且保障左右文字与底注高对比度）
        float radialFade = 1.0 - smoothstep(230.0, 390.0, length(vWorld.xz));
        float backFade = smoothstep(-340.0, 70.0, dot(vWorld, normalize(uCamera)));
        vec2 vpUv = gl_FragCoord.xy / uFramePixels;
        float sideVignette = 1.0 - smoothstep(0.20, 0.345, abs(vpUv.x - 0.5));
        float bottomVignette = smoothstep(0.08, 0.24, vpUv.y);
        float topVignette = 1.0 - smoothstep(0.68, 0.87, vpUv.y);
        float screenMask = clamp(sideVignette * bottomVignette * topVignette, 0.0, 1.0);
        float worldMask = clamp(radialFade * (0.55 + 0.45 * backFade), 0.0, 1.0);
        float edgeMask = clamp(worldMask * screenMask, 0.0, 1.0);
        edgeMask = mix(edgeMask, clamp(sideVignette * 1.15, 0.0, 1.0), activeEnergy * 0.92);
        edgeMask = mix(1.0, edgeMask, clamp(uTurbineVignette, 0.0, 1.0) * (1.0 - isHero * uReading));
        tColor = mix(vec3(0.043, 0.043, 0.047), tColor, 0.06 + 0.94 * edgeMask);
        tColor *= 1.0 - 0.34 * uReading * (1.0 - isHero);
        tAlpha = mix(tAlpha, vLocal.x < 0.0 ? 0.975 : 0.88, uReading * isHero);
        tAlpha *= smoothstep(0.0, 0.32, edgeMask);
        turbineOut = vec4(tColor * tAlpha, tAlpha);
    }
    if (uTurbineBlend >= 0.999) {
        outColor = turbineOut;
        return;
    }

    float backlight = pow(max(dot(-n, key), 0.0), 0.65);
    float broadReflection = mix(0.15, 0.08, localDenied) * reflected;
    radiance += environment * (body * studio + vec3(broadReflection + 0.025));
    radiance += body * backlight * (0.14 * localDenied) * (1.0 - 0.55 * cutEdge);
    radiance += rl_toLinear(vec3(0.95, 0.93, 0.89)) *
        (0.020 * grazing + cutEdge * (0.018 + 0.075 * reflected));
    vec3 emerald = rl_toLinear(vec3(0.0, 0.73, 0.35));
    vec3 signal = mix(emerald, orange, localDenied);
    float scan = smoothstep(0.55, 1.0, sin(vParam * 6.2831853 * 3.0 - uTime * 2.4));
    radiance *= 1.0 - 0.78 * rim * clamp(vPulse, 0.0, 1.0) * (1.0 - localDenied);
    radiance += rim * orange * (0.25 + 1.6 * scan) * localDenied;
    radiance += vPulse * rim * signal * mix(1.1, 1.4, localDenied);
    float focusDelta = abs(vParam - uFocus);
    focusDelta = min(focusDelta, 1.0 - focusDelta);
    radiance += uFocusMix * exp(-focusDelta * focusDelta * 900.0) * rim * signal * 1.35;
    radiance += vDeform * rim * signal * ${DEFORM.light};
    float ringGlow = uRingPulse * (0.30 + rim * 1.30);
    radiance += ringGlow * signal * 1.8;

    float selectDelta = abs(vParam - uSelect);
    selectDelta = min(selectDelta, 1.0 - selectDelta);
    float selectBand = exp(-selectDelta * selectDelta * 9000.0);
    float selectMask = clamp(uSelectMix * selectBand, 0.0, 1.0);
    vec3 selectGreen = rl_toLinear(vec3(0.56, 0.95, 0.16));
    radiance = mix(radiance, selectGreen * 0.86, selectMask);
    radiance += uVerify * rim * orange * 0.8 * step(0.55, fract(vParam * 18.0 - uTime * 1.2));
    radiance += vTip * rim * vec3(1.0, 0.92, 0.8) * 1.4;

    radiance = neutralGrade(radiance * 1.66);
    radiance = mix(vec3(dot(radiance, vec3(0.2126, 0.7152, 0.0722))), radiance, 0.7);
    float depth = dot(vWorld, normalize(uCamera));
    float distanceFade = 1.0 - smoothstep(-90.0, 40.0, depth);
    vec2 screen = (gl_FragCoord.xy / uFramePixels - 0.5) * uCssPixels;
    float refraction = 2.0 + 2.0 * distanceFade;
    vec2 displacement = n.xy * refraction + vec2(grain, -grain) * 1.1;
    float spread = mix(4.1, 1.65, cutEdge) + 0.95 * distanceFade;
    vec3 behindGlass = transmittedBackdrop(screen + displacement, spread, localDenied);
    float density = 0.70 - 0.09 * distanceFade + 0.10 * grazing;
    density = mix(density, 0.88, cutEdge * 0.82);
    density = min(0.98, density + rim * (0.27 * vPulse + 0.18 * localDenied * scan));
    vec3 surface = displayColor(radiance);
    vec4 baseOut;
    if (uLayered) {
        float frontLight = max(dot(n, key), 0.0);
        float softLight = clamp(0.74 * backlight + 0.42 * frontLight + 0.1 * reflected, 0.0, 1.0);
        // Frosted faces diffuse the key light. The exposed lip catches a narrow reflection.
        float lip = smoothstep(0.945, 1.0, rm);
        float polishedEdge = max(lip, 0.48 * grazing);
        float diffusion = smoothstep(0.18, 1.0, rm);
        float transmission = clamp(softLight + 0.25 * diffusion + 0.12 * grazing, 0.0, 1.0);
        vec3 core = mix(vec3(0.605, 0.516, 0.482), vec3(1.0, 0.968, 0.88), transmission);
        vec3 warmPlate = mix(core, vec3(1.0, 0.987, 0.951), polishedEdge * (0.40 + 0.30 * reflected));
        // Absorption along the cut faces gives pale glass a visible edge on warm paper.
        float glass = (1.0 - uLedgerSweep) * (1.0 - localDenied);
        float cut = (1.0 - onFace) * (0.28 + 0.28 * grazing);
        warmPlate = mix(warmPlate, vec3(0.51,0.45,0.39), glass * cut);
        warmPlate = mix(warmPlate, vec3(1.0,0.99,0.93), glass * rim * 0.58);
        warmPlate += vec3(grain * 0.023 + (vSeed - 0.5) * 0.014);
        warmPlate = mix(warmPlate, vec3(0.31, 0.88, 0.57), min(1.0, vGreenPulse * (0.35 + rim * 0.9)) * ${RHINE_FEEDBACK.finPulseGreenOpacity.toFixed(3)});
        warmPlate = mix(warmPlate, vec3(1.0, 0.97, 0.88), min(1.0, rim * vTip));
        warmPlate = mix(warmPlate, selectGreen * 0.86, selectMask);
        float activeMatch = uActiveFin.y * step(abs(vFinId - uActiveFin.x), 0.25);
        if (activeMatch > 0.001) {
            vec3 limeCore = mix(vec3(0.53, 0.70, 0.10), vec3(0.7255, 0.8941, 0.1961),
                clamp(0.28 + 0.86 * softLight, 0.0, 1.0));
            vec3 limePlate = mix(limeCore, vec3(0.87, 0.96, 0.45), polishedEdge * 0.50)
                + vec3(grain * 0.020);
            warmPlate = mix(warmPlate, limePlate, activeMatch);
        }
        warmPlate = mix(warmPlate, mix(warmPlate, vec3(0.31, 0.88, 0.57), ${RHINE_FEEDBACK.ringPulseGreenOpacity.toFixed(3)}), clamp(uGreenRingPulse, 0.0, 1.0));
        float opacity = mix(0.32 + 0.23 * facing - 0.10 * diffusion, 0.68, polishedEdge);
        opacity += glass * (cut * 0.27 + rim * 0.11);
        opacity = mix(opacity, 0.96, activeMatch);
        opacity = mix(opacity, 1.0, selectMask);
        opacity = max(opacity, min(0.96, rim * (0.65 * vPulse + 0.58 * vTip)));
        opacity = mix(opacity, 1.0, smoothstep(0.06, 0.98, localDenied));
        vec3 color = mix(warmPlate, mix(behindGlass, surface, density), localDenied);
        baseOut = vec4(color * opacity, opacity);
    } else {
        baseOut = vec4(mix(surface, mix(behindGlass, surface, density), localDenied), 1.0);
    }
    float ack = vArchive.w;
    if (abs(ack) > 0.001) {
        vec3 pigment = ack > 0.0 ? vec3(0.7255,0.8941,0.1961) : vec3(1.0,0.56,0.10);
        baseOut.rgb = mix(baseOut.rgb,pigment * baseOut.a,abs(ack) * 0.88);
    }
    if (uReading > 0.0) {
        baseOut.rgb = mix(baseOut.rgb,vec3(0.92,0.90,0.85)*baseOut.a,0.36*uReading);
        baseOut *= 1.0 - 0.19*uReading;
    }
    if (vArchive.x > 0.0) {
        float core = 1.0 - step(1.5, vArchive.y);
        float edge = smoothstep(0.94,1.0,rm);
        float light = 0.46 + 0.36 * vLocal.z + 0.32 * abs(vLocal.y) + 0.09 * bevel;
        vec3 finish = mix(vec3(0.74,0.675,0.615), vec3(1.0,0.99,0.955), light);
        finish = mix(finish, vec3(0.97,0.96,0.93), core * 0.82);
        finish = mix(finish, vec3(1.0), edge);
        vec2 uv = vLocal.yz + 0.5;
        float inFlight = core * (1.0 - smoothstep(0.84, 0.99, vArchive.x));
        float band = step(uv.x,0.45) * step(0.78,uv.y) * step(uv.y,0.88);
        finish = mix(finish, vec3(0.075), band * inFlight);
        vec2 pixels = (1.0 - rq) / max(fwidth(rq), vec2(0.00001));
        float outline = 1.0 - smoothstep(0.8, 2.1, min(pixels.x,pixels.y));
        finish = mix(finish, vec3(0.55,0.52,0.46), outline * 0.36);
        float alpha = mix(0.42 + 0.23 * edge,0.94,core);
        baseOut = mix(baseOut, vec4(finish * alpha,alpha), smoothstep(0.1,0.85,vArchive.x));
    }
    // Ledger: warm frosted A and smoked optical B, with a fine dark bevel on A.
    if (uLedgerSweep > 0.0) {
        // Physical IDs are stable even when the draw order and packed hover tags change.
        float sideB = step(${halfCount.toFixed(1)}, vFinId);
        float front = mix(-0.12, 1.16, uLedgerSweep);
        float reveal = uLedgerSweep >= 1.0 ? 1.0 :
            1.0 - smoothstep(front - 0.12, front + 0.12, length(vWorld) / 345.0);
        // One moving studio strip. Frost scatters it, polished glass resolves a thin reflection.
        vec3 axis = vec3(${DNA_AXIS[0]}, ${DNA_AXIS[1]}, 0.0);
        float band = 0.5 + 0.5 * cos(dot(vWorld, axis) * 0.026 - uTime * 1.05);
        float diffuse = clamp(0.54 * abs(dot(n, key)) + 0.28 * reflected + 0.18 * band, 0.0, 1.0);
        vec3 frost = mix(vec3(0.60, 0.54, 0.47), vec3(0.99, 0.97, 0.91), diffuse);
        frost += 0.025 * grain + 0.06 * band * band - 0.09 * cutEdge;
        frost = mix(frost, vec3(1.0, 0.99, 0.95), rim * 0.86);
        frost = mix(frost, vec3(0.38, 0.33, 0.27), 0.56 * smoothstep(0.54, 1.0, cutEdge));
        float frostAlpha = 0.77 + 0.16 * cutEdge;
        float glint = pow(max(0.0, dot(reflect(-v, n), key)), 22.0);
        float spec = clamp(glint + pow(band, 14.0) * (0.14 + 0.42 * reflected) +
            rim * 0.78 + grazing * 0.42, 0.0, 1.0);
        vec3 optical = mix(vec3(0.21, 0.23, 0.23), vec3(0.49, 0.51, 0.50), diffuse);
        optical = mix(optical - 0.07 * cutEdge, vec3(0.99, 0.99, 0.97), spec);
        float opticalAlpha = clamp(0.46 + 0.23 * cutEdge + 0.19 * grazing + 0.27 * spec, 0.0, 0.96);
        vec3 glass = mix(frost, optical, sideB);
        float alpha = mix(frostAlpha, opticalAlpha, sideB);
        baseOut = mix(baseOut, vec4(glass * alpha, alpha), reveal);
    }
    if (uDnaHold > 0.0) {
        float sideB = step(${halfCount.toFixed(1)}, vFinId);
        float focusMix = step(1.5, vFinHover);
        float share = mix(uDnaShareA, uDnaShareB, sideB);
        vec3 accent = mix(vec3(0.18, 0.91, 0.42), vec3(1.0, 123.0 / 255.0, 0.0), sideB);
        if (share <= 0.0 && focusMix < 0.5) {
            float ghost = mix(0.18 + 0.16 * cutEdge, 0.06, vDnaBridge);
            baseOut *= mix(1.0, ghost, uDnaHold);
        }
        float along = clamp(abs(vLocal.z) * 2.0, 0.0, 1.0);
        float reach = mix(0.35, 1.0, share);
        float glow = smoothstep(1.0 - reach, 1.0, along) * (0.30 + 0.70 * rim);
        // 点选游戏后，对应横档亮绿/橙
        float amount = focusMix * clamp(0.55 + 0.45 * glow, 0.0, 1.0) * (0.75 + 0.35 * share);
        baseOut.rgb = mix(baseOut.rgb, accent * baseOut.a, uDnaHold * clamp(amount, 0.0, 0.96));
        if (vFinHover >= 4.0 && vDnaBridge > 0.5) {
            float dash = step(0.38, fract((vLocal.z + 0.5) * 6.0));
            baseOut *= mix(1.0, 0.14 + 0.64 * dash, uDnaHold);
        }
    }
    outColor = mix(mix(baseOut, turbineOut, uTurbineBlend), dnaOut, uDnaError);
}`;

  // Initialization owns all allocations until the full program and FBO are ready.
  const allocations = [];
  function allocate(kind, ...args) {
    const object = gl['create'+kind](...args);
    if (!object) throw new Error('WebGL allocation failed: '+kind);
    allocations.push([kind,object]);
    return object;
  }
  function finishSetup(success) {
    if (!success) {
      gl.useProgram(null);
      gl.bindVertexArray(null);
    }
    for (const [kind,object] of allocations.reverse()) {
      if (!success || kind === 'Shader') gl['delete'+kind](object);
    }
    allocations.length = 0;
  }
  function compile(type, source) {
    const shader = allocate('Shader', type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  const box = makeFoldedFin(0.0);
  const HERO_TEX_W = 800;
  const HERO_TEX_H = 592;
  let shadowMap;
  let shadowFramebuffer;
  let heroCardTex = null, archiveBack = null;
  let heroCardTexReady = false;
  let orderBuffer, meshVAO, sceneProgram, frozen, morphBuffer;
  const sortedFins = Array.from({ length: finCount }, (_, index) => ({ index, depth: 0 }));
  const orderData = new Float32Array(finCount);

  function setup() {
    const program = allocate('Program');
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.transformFeedbackVaryings(program,
      ['tfCenterId', 'tfOrientation', 'tfSizeMaterial', 'tfClip'], gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    sceneProgram = program;
    gl.useProgram(program);
    menuBuffer = allocate('Buffer');
    gl.bindBuffer(gl.UNIFORM_BUFFER, menuBuffer);
    gl.bufferData(gl.UNIFORM_BUFFER, menuFins, gl.DYNAMIC_DRAW);
    gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, 'MenuFins'), 0);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, menuBuffer);
    morphBuffer = allocate('Buffer');
    gl.bindBuffer(gl.UNIFORM_BUFFER, morphBuffer);
    gl.bufferData(gl.UNIFORM_BUFFER, finCount * 12 * 4, gl.DYNAMIC_DRAW);
    gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, 'MorphFins'), 1);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, morphBuffer);
    meshVAO = allocate('VertexArray');
    gl.bindVertexArray(meshVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, allocate('Buffer'));
    gl.bufferData(gl.ARRAY_BUFFER, box, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    orderBuffer = allocate('Buffer');
    gl.bindBuffer(gl.ARRAY_BUFFER, orderBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, orderData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 4, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    shadowMap = allocate('Texture');
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    shadowFramebuffer = allocate('Framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) throw new Error('Could not initialize the shadow map');

    // Keep the shadow map on unit 0 and the two printed faces on separate units.
    function makePlateTexture(unit) {
      gl.activeTexture(unit);
      const texture = allocate('Texture');
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, HERO_TEX_W, HERO_TEX_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
        || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
        || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
      if (aniso) {
        const maxAniso = Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1);
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      }
      gl.generateMipmap(gl.TEXTURE_2D);
      return texture;
    }
    heroCardTex = makePlateTexture(gl.TEXTURE1);
    archiveBack = makePlateTexture(gl.TEXTURE2);
    heroCardTexReady = false;
    gl.activeTexture(gl.TEXTURE0);

    const names = ['uCamera', 'uCameraShift', 'uAngles', 'uFrameAspect', 'uFramePixels', 'uCssPixels', 'uGridOrigin', 'uTime', 'uDenied', 'uDeniedSweep', 'uVerify', 'uDisorder',
      'uAlign', 'uDissolve', 'uBootPose', 'uAssemble', 'uSpin', 'uFlow', 'uPulseT[0]', 'uPulseO[0]', 'uPulseGreen[0]',
      'uFocus', 'uFocusMix', 'uDeform', 'uDeformMix', 'uSelect', 'uSelectMix', 'uActiveFin', 'uRingPulse', 'uGreenRingPulse', 'uDnaError', 'uDnaBend',
      'uIntercept', 'uPosePath', 'uMorphPose', 'uLiveMobiusMix', 'uFocal', 'uTurbineBlend', 'uTurbineVignette', 'uReading', 'uDnaHold', 'uLedgerSweep', 'uDnaShareA', 'uDnaShareB', 'uLayered', 'uErrorFins', 'uStaticPulse', 'uShadowPass', 'uShadow', 'uHeroTex', 'uArchiveBack', 'uHeroTexReady', 'uMenuDepth'];
    return Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
  }

  let uniforms;
  function initialize() {
    try {
      uniforms = setup();
      if (!canvas.isConnected) slot.append(canvas);
      finishSetup(true);
    } catch (error) {
      finishSetup(false);
      window.__motifError = String((error && error.message) || error);
      console.warn('Rhine 3D:', error);
      return false;
    }
    return true;
  }

  const svgLayers = ['mobiusRingGhost', 'mobiusRingMain', 'mobiusOrbitTrack']
    .map(id => svgFallback?.querySelector('#' + id))
    .filter(Boolean);
  const previousVisibility = svgLayers.map(layer => layer.style.visibility);
  function showModel(ready) {
    canvas.style.visibility = ready ? 'visible' : 'hidden';
    svgLayers.forEach((layer, index) => {
      layer.style.visibility = ready ? 'hidden' : previousVisibility[index];
    });
    slot.dataset.rhine3d = ready ? 'ready' : 'fallback';
  }

  if (!initialize()) return;
  let frame = 0;
  let previousTime = 0;
  let lastPointer = -Infinity;
  let paintedPose;
  let pointerX = 0;
  let pointerY = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let resized = true;
  let deniedOverride = null;
  let deniedSweep = 1;
  let deniedTween = null;
  let trembleMotion = null;
  let styleState = '';
  let lost = false;
  const lifetime = new AbortController();
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    lifetime.abort();
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    cancelAnimationFrame(frame);
    if (frozen) cancelAnimationFrame(frozen.animation);
    showModel(false);
    if (interactive && window.RhineMotif?.canvas === canvas) {
      slot.dispatchEvent(new Event('rhine-renderer-lost'));
    }
  }, {once:true});
  let visible = true;
  let phase = boot && document.documentElement.hasAttribute('data-startup') ? 0 : 1.35;
  if (boot) window.addEventListener('rhine:boot-end', () => {
    phase = Math.max(phase,1.35);
    requestDraw();
  }, {once:true,signal:lifetime.signal});
  let dissolveSmooth = 0;
  let flow = 0;
  let spin = 0;
  let disorder = 0;
  let dolly = 0;
  const pulseTimes = new Float32Array(16).fill(-99);
  const pulseOrigins = new Float32Array(16).fill(0.25);
  const pulseGreen = new Float32Array(16);
  let focusParam = 0.25;
  let focusMix = 0;
  let focusTargetMix = 0;
  let selectParam = 0;
  let selectMix = 0;
  let selectTargetMix = 0;
  let ringPulse = 0;
  let pulseSlot = 0;
  let deformParam = 0, deformMix = 0;
  let ledgerPreview = 0;
  function previewLedger(progress) {
    ledgerPreview = amount(progress);
    requestDraw();
  }
  let staticPulse = 0;
  let staticPulseTimeout;

  let hostHidden = false;
  const paused = ()=>hostHidden || document.hidden;
  function requestDraw() {
    if (frozen?.progress===1 && motionPreference.matches && visible && !lost && !paused()) frozen.resumeDrawing?.();
    if (!frozen && !frame && !lost && visible && !paused()) frame = requestAnimationFrame(draw);
  }
  function syncDrawing() {
    if (lost) return;
    if (paused()) {
      cancelAnimationFrame(frame);
      frame = 0;
      if (frozen?.progress===1) cancelAnimationFrame(frozen.animation);
    } else {
      resized = true;
      previousTime = 0;
      if (frozen?.progress===1) frozen.resumeDrawing?.();
      else requestDraw();
    }
  }
  document.addEventListener('visibilitychange',syncDrawing,{signal:lifetime.signal});
  motionPreference.addEventListener('change',syncDrawing,{signal:lifetime.signal});
  const hostVisibility = event=>{
    if (event.data!=='rhine:hidden' && event.data!=='rhine:shown') return;
    hostHidden = event.data==='rhine:hidden';
    syncDrawing();
  };
  window.chrome?.webview?.addEventListener?.('message',hostVisibility);
  lifetime.signal.addEventListener('abort',()=>{
    window.chrome?.webview?.removeEventListener?.('message',hostVisibility);
    clearTimeout(staticPulseTimeout);
  },{once:true});

  function amount(source) {
    const value = Number(source);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  }

  function readDenied() {
    return amount(slot.dataset.denied ?? getComputedStyle(slot).getPropertyValue('--denied'));
  }

  function tremble({ duration = 420, amplitude = 6, cycles = 3 } = {}) {
    if (motionPreference.matches || duration <= 0) return;
    trembleMotion = { duration, amplitude, cycles, start: performance.now() };
    requestDraw();
  }

  function setDenied(target, { duration = 0, sweep = 0, delay = 0, hold = 0, release = 0, start = performance.now(), ease } = {}) {
    if (target === null) {
      deniedOverride = deniedTween = null;
      deniedSweep = 1;
    } else if ((motionPreference.matches && !release) || !Math.max(duration, sweep, delay, hold, release)) {
      deniedOverride = amount(target);
      deniedTween = null;
      deniedSweep = 1;
    } else {
      deniedTween = {
        from: deniedOverride, target: amount(target), duration, sweep, start: start + delay,
        sweepFrom: deniedTween ? deniedSweep : null,
        hold, release, ease, restore: deniedTween?.release ? deniedTween.restore : deniedOverride,
      };
      if (ease) updateDenied(start);
    }
    requestDraw();
  }

  function updateDenied(time) {
    if (!deniedTween || time < deniedTween.start) return;
    deniedTween.from ??= readDenied();
    const { from, target, duration, sweep, start, sweepFrom, hold, release, restore, ease } = deniedTween;
    if (target === from && sweepFrom === null && !release) {
      deniedOverride = target;
      deniedSweep = 1;
      deniedTween = null;
      return;
    }
    const elapsed = time - start;
    const progressAt = time => {
      const fraction = time ? amount(elapsed / time) : 1;
      return ease ? amount(ease(fraction)) : fraction;
    };
    const progress = progressAt(duration);
    deniedOverride = from + (target - from) * progress;
    const end = Number(target > from);
    const initialSweep = sweepFrom ?? (1 - end);
    deniedSweep = sweep ? initialSweep + (end - initialSweep) * progressAt(sweep) : 1;
    const releaseStart = Math.max(duration, sweep) + hold;
    if (release && elapsed >= releaseStart) {
      const recovery = amount((elapsed - releaseStart) / release);
      deniedOverride = target + ((restore ?? readDenied()) - target) * recovery;
      if (recovery === 1) {
        deniedOverride = restore;
        deniedTween = null;
      }
    } else if (!release && elapsed >= releaseStart) {
      deniedTween = null;
      deniedSweep = 1;
    }
  }

  let intercept = 0;
  function renderScene(shadows) {
    gl.uniform1f(uniforms.uIntercept, intercept);
    gl.uniform1i(uniforms.uShadowPass, Number(shadows));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, box.length / 6, finCount);
  }

  const finId = param => Math.round(param * finCount) % finCount;
  const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  let archiveDirty = false;
  let previewSettling = false;
  let metricFins = new Set();
  const dailyTint = new Float32Array(finCount);
  let dailyScan = null;
  function setDailyFins(params) {
    dailyTint.fill(0);
    for (const param of params) {
      const anchor = finId(param);
      for (let offset=-4; offset<=4; offset++) {
        const id = (anchor + offset + finCount) % finCount;
        dailyTint[id] = Math.max(dailyTint[id], 0.34 - Math.abs(offset)*0.06);
      }
    }
    archiveDirty = true;
    requestDraw();
  }
  function previewMetric(params) {
    const next = new Set(params.map(finId));
    if (next.size === metricFins.size && [...next].every(id => metricFins.has(id))) return;
    metricFins = next;
    archiveDirty = true;
    requestDraw();
  }
  // Follow the shortest arc to a fixed pickup point on the near left bend.
  // For right-lobe / cross-lobe fins, stage camera framing early, let the ring
  // finish sliding to a clear stop at the pickup point, then extract the sheet.
  function advanceRetrieval(now, reduce) {
    if (!retrieval) return;
    const { start, zoom, offset, delta, panSpan, slideSpan } = retrieval;
    const opening = archiveIndex >= 0;
    const elapsed = now - start;
    const pan = reduce ? 1 : smoothstep01(segment(elapsed, panSpan[0], panSpan[1]));
    readingMix = mixNumber(zoom, opening ? 1 : 0, pan);
    const slideRaw = reduce ? 1 : segment(elapsed, slideSpan[0], slideSpan[1]);
    const slide = opening ? easeInOutCubic(slideRaw) : smoothstep01(slideRaw);
    flow = offset + delta * slide;
    if (pan === 1 && slideRaw === 1) {
      if (!opening) flow = 0;
      retrieval = null;
    }
  }

  // The original fin stays in its slot in the instance buffer. Reversing an
  // extraction simply changes its destination from its current travel value.
  function setMenuFrame(param, boundParams, rect) {
    if (rect) {
      if (menuRect?.wide !== rect.wide) resized = true;
      menuRect = rect;
    }
    const index = param == null ? -1 : finId(param);
    if (index === archiveIndex) { requestDraw(); return retrievalDuration; }
    const now = performance.now();
    const swap = index >= 0 && archiveIndex >= 0;
    archiveIndex = index;
    const target = index < 0 ? 0 : Math.round(finCount * 0.506) - index;
    const rawDelta = target - flow;
    const delta = rawDelta - finCount * Math.round(rawDelta / finCount);
    const travelRatio = Math.min(1, Math.abs(delta) / (finCount * 0.5));
    const far = index < 0 ? 0 : smoothstep01(segment(travelRatio, 0.25, 0.68));
    const panSpan = index < 0
      ? [95, 500]
      : swap
        ? [0, 210]
        : [Math.round(mixNumber(36, 0, far)), Math.round(mixNumber(455, 245, far))];
    const slideSpan = index < 0
      ? [202, 490]
      : swap
        ? [105, Math.round(mixNumber(271, 515, far))]
        : [55, Math.round(mixNumber(305, 535, far))];
    const extractDelay = swap
      ? Math.round(mixNumber(280, 650, far))
      : Math.round(mixNumber(297, 675, far));
    const openDuration = swap
      ? Math.round(mixNumber(185, 225, far))
      : Math.round(mixNumber(335, 320, far));
    if (index >= 0) {
      retrievalDuration = swap
        ? Math.round(mixNumber(465, 895, far))
        : Math.round(mixNumber(680, 1035, far));
    }
    retrieval = { start: now, zoom: readingMix, offset: flow, swap, delta, panSpan, slideSpan };
    const targets = new Map();
    if (index >= 0) {
      const reserved = new Set(boundParams.map(finId));
      targets.set(index, { role: 1, row: 0 });
      let count = 0;
      for (let d = 1; d <= finsPerEdge * 2 && count < finsPerEdge * 2; d++) {
        for (const sign of [-1, 1]) {
          const id = (index + d * sign + finCount) % finCount;
          if (reserved.has(id) || count === finsPerEdge * 2) continue;
          targets.set(id, { role: 2 + count % 2, row: Math.floor(count / 2) });
          count++;
        }
      }
    }
    for (const id of new Set([...movingMenuFins, ...targets.keys()])) {
      const dest = targets.get(id);
      const old = flights.get(id);
      if (!dest && !old?.open) continue;
      const { role, row } = dest || old;
      const core = role === 1;
      const delay = dest
        ? extractDelay + (core ? 0 : swap ? 14 + row * 9 : 43 + row * 16)
        : (core && !swap ? 24 : 0);
      const duration = dest ? openDuration : (swap ? 153 : 250);
      const from = menuFins[id * 4 + 2];
      flights.set(id, { role, row, open: !!dest, start: now + delay, from,
        duration: duration * Math.max(0.25, dest ? 1 - from : from) });
      movingMenuFins.add(id);
    }
    requestDraw();
    return retrievalDuration;
  }

  function updateMenuFins(bounds, camera, dt, reduce) {
    const now = performance.now();
    const denied = deniedOverride ?? readDenied();
    const calm = 1 - denied;
    const seeking = !reduce && archiveIndex >= 0 && (retrieval || menuFins[archiveIndex * 4 + 2] < 1);
    const preview = !reduce && focusTargetMix && archiveIndex < 0;
    const pinned = !reduce && archiveIndex < 0 && !preview && activeFin >= 0 && calm > 0.001;
    const focus = seeking ? archiveIndex : preview ? finId(focusParam) : activeFin;
    for (const [id, pulse] of acknowledgements) {
      if (reduce || now - pulse.start > 340) { acknowledgements.delete(id); archiveDirty = true; }
    }
    if (dailyScan && (reduce || now - dailyScan.start > 980)) {
      dailyScan = null;
      archiveDirty = true;
    }
    const step = reduce ? 1 : 1 - Math.exp(-19 * dt);
    let changed = archiveDirty;
    archiveDirty = false;
    const updatePreview = seeking || preview || pinned || previewSettling || changed || acknowledgements.size || dailyScan;
    previewSettling = false;
    for (let id = 0; updatePreview && id < finCount; id++) {
      const offset = id * 4 + 2;
      const d = focus >= 0 ? Math.abs(id - focus) : finCount;
      const gap = Math.min(d, finCount - d);
      // Let the chosen plate lead. Its two neighbours barely follow the edge.
      let goal = preview && gap <= 2
        ? calm * (gap === 0 ? 1 : gap === 1 ? 0.18 : 0.06)
        : pinned && !gap ? calm * 0.28 : 0;
      if (seeking && gap < 12) {
        // Lead with the file edge, then let neighbouring fins recede in order.
        const pickup = flights.get(archiveIndex);
        const age = now - pickup.start;
        const lift = smoothstep01(segment(age, -220, -40));
        const clear = smoothstep01(segment(age - gap * 10, -65, 105));
        const ridge = 1 - menuFins[archiveIndex * 4 + 2];
        goal = gap ? (0.65 * lift - 1.12 * clear) * (1 - gap / 12)
                   : ridge * (0.45 + 1.22 * lift);
      }
      let signal = dailyTint[id] * calm;
      if (dailyScan) {
        const distance = (id - dailyScan.anchor + finCount) % finCount;
        const age = (now - dailyScan.start - distance * 800 / finCount) / 180;
        if (age > 0 && age < 1) signal = Math.max(signal, Math.sin(age * Math.PI) * 0.85);
      }
      for (const [anchor, pulse] of acknowledgements) {
        const diff = Math.abs(anchor - id);
        const distance = Math.min(diff, finCount - diff);
        const age = (now - pulse.start - (pulse.sign > 0 ? distance : 9-distance) * 16) / 195;
        if (distance <= 9 && age > 0 && age < 1) {
          signal = Math.sin(age * Math.PI) * pulse.sign * (1 - distance / 12);
          goal += 0.42 * Math.abs(signal);
        }
      }
      // Metric previews use the same track as a single game.
      if (metricFins.has(id)) {
        signal = calm;
        if (archiveIndex < 0 && !reduce) goal = Math.max(goal, 0.72 * calm);
      }
      const feedback = Math.fround(signal);
      if (parts[offset + 1] !== feedback) { parts[offset + 1] = feedback; changed = true; }
      // The lobes meet at cos(t)=0. Ease to zero there before changing sides.
      const side = Math.cos((id + flow) * 2 * Math.PI / finCount);
      goal *= previewTravel * Math.sign(side) * smoothstep01(segment(Math.abs(side), 0.16, 0.52));
      const last = parts[offset];
      if (!goal && !last) continue;
      parts[offset] = Math.abs(goal - last) < 0.08 ? goal : last + (goal - last) * step;
      if (last !== parts[offset]) changed = true;
      if (parts[offset] !== 0) previewSettling = true;
    }
    for (const id of movingMenuFins) {
      const flight = flights.get(id);
      const { role, row, from, open, start, duration } = flight;
      const i = id * 4;
      const progress = reduce ? 1 : segment(now, start, start + duration);
      const travel = mixNumber(from, open ? 1 : 0, smoothstep01(progress));
      const { left, top, width, height } = menuRect;
      const core = role === 1;
      const side = role === 2 ? -1 : 1;
      const x = left + width / 2 - bounds.left - camera.shiftX;
      const y = top + height / 2 - bounds.top - camera.shiftY;
      // Short registration tabs on the spine, longer overlapping leaves toward the ring.
      const blade = role === 2 ? 22 : (84 - row * 15) * Math.max(1, height / 465);
      const tx = Math.fround(core ? x : x + side * (width / 2 + blade * 0.29));
      const ty = Math.fround(core ? y : y + height * (role === 2
        ? [-0.402,-0.34,0.34,0.402][row] : -0.19 + row * 0.093));
      const w = Math.fround(core ? width + 10 : blade);
      const h = Math.fround(core ? height + 10 : height * (role === 2 ? 0.046 : 0.085));
      if (travel !== menuFins[i + 2] || tx !== menuFins[i] || ty !== menuFins[i + 1] ||
          menuFins[i + 3] !== w || parts[i] !== h || parts[i + 1] !== role) changed = true;
      menuFins[i] = tx;
      menuFins[i + 1] = ty;
      menuFins[i + 2] = travel;
      menuFins[i + 3] = w;
      parts[i] = h;
      parts[i + 1] = role;
      if (!open && progress === 1) {
        movingMenuFins.delete(id);
        flights.delete(id);
      }
    }
    lastMenuDepth = Math.hypot(...camera) - 205;
    gl.uniform1f(uniforms.uMenuDepth, lastMenuDepth);
    if (changed) {
      gl.bindBuffer(gl.UNIFORM_BUFFER, menuBuffer);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, menuFins);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }
  }

  function sortFins(currentFlow, camera, angles, helixWeight, gather) {
    const [cx, cy, cz] = angles.map(Math.cos);
    const [sx, sy, sz] = angles.map(Math.sin);
    const [cameraX, cameraY, cameraZ] = camera;
    const distance = Math.hypot(cameraX, cameraY, cameraZ);
    const menuDepth = distance * (distance - lastMenuDepth);
    for (const fin of sortedFins) {
      if (frozen && frozen.final) {
        fin.depth = dot3(camera, frozen.final[fin.index].center);
        continue;
      }
      const t = ((fin.index + currentFlow) / finCount) * 2 * Math.PI;
      const [x, y, z] = dailyProjection && parts[fin.index * 4 + 2]
        ? dailyFinCenter(fin.index, t, dailyProjection) : curvePointJS(t);
      const rolledX = cz * x - sz * y;
      const rolledY = sz * x + cz * y;
      const pitchedY = cx * rolledY - sx * z;
      const pitchedZ = sx * rolledY + cx * z;
      fin.depth = cameraX * (cy * rolledX + sy * pitchedZ) + cameraY * pitchedY
        + cameraZ * (cy * pitchedZ - sy * rolledX);
      if (helixWeight > 0) {
        const sin = Math.sin(t);
        const tilt = 0.48 * gather;
        const ringDepth = distance * (2 * bootDialRadius * distance / focal)
          * (1 + 0.17 * gather) * sin * Math.sin(tilt);
        const weight=contactWeight(fin.index,helixWeight);
        fin.depth += (ringDepth - fin.depth) * weight
          + distance * sin * 74 * weight * (1 - weight) * 4;
      }
      const mix = menuFins[fin.index * 4 + 2];
      if (mix) fin.depth += (menuDepth - fin.depth) * mix + distance * 240 * mix * (1 - mix);
    }
    sortedFins.sort((left, right) => left.depth - right.depth || left.index - right.index);
    if (entryParams.length && helixWeight === 0 && currentForm() === 'mobius') {
      const first = sortedFins.findIndex(fin => fin.index === firstEntryFin);
      const second = sortedFins.findIndex(fin => fin.index === secondEntryFin);
      if (first < second && sortedFins[second].depth - sortedFins[first].depth < 40 * distance) {
        [sortedFins[first], sortedFins[second]] = [sortedFins[second], sortedFins[first]];
      }
    }
    sortedFins.forEach((fin, index) => { orderData[index] = fin.index; });
    gl.bindBuffer(gl.ARRAY_BUFFER, orderBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, orderData);
  }

  function paintFrame(currentFlow, camera, angles, helixWeight, gather, layered) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFramebuffer);
    gl.uniform1i(uniforms.uLayered, 0);
    gl.viewport(0, 0, shadowSize, shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    renderScene(true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (layered) {
      sortFins(currentFlow, camera, angles, helixWeight, gather);
      gl.uniform1i(uniforms.uLayered, 1);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      renderScene(false);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
    } else {
      renderScene(false);
    }
    paintedPose = frozen
      ? { source: 'morph', form: currentForm(), progress: frozen.progress }
      : { source: 'idle', form: 'mobius', progress: 1 };
  }

  const referencePoints = [
    ['center', [0, 0, 0]],
    ['faceA', [0.5, -0.35, -0.35]],
    ['faceB', [0.5, -0.10, 0.35]],
    ['faceC', [0.5, -0.35, 0.35]],
  ];

  const turbinePoints = [
    ...referencePoints,
    ...[-0.5, 0.5].flatMap(x => [-0.5, 0.5].flatMap(y =>
      [-0.5, 0.5].map(z => ['corner', [x, y, z]]))),
  ];
  const colorProbePoints = () => currentForm() === 'turbine' ? turbinePoints : referencePoints;
  const finReadoutProbe = [['center', [0, 0, 0]]];

  function captureProbes({ shadow = false, compare = true, probes = referencePoints, morphPose } = {}) {
    const vao = gl.createVertexArray();
    const points = gl.createBuffer();
    const feedback = gl.createTransformFeedback();
    const output = gl.createBuffer();
    const count = probes.length;
    const stride = 16;
    const oldData = new Float32Array(finCount * count * stride);
    const newData = new Float32Array(oldData.length);
    const layered = gl.getUniform(sceneProgram, uniforms.uLayered);
    const posePathBefore = gl.getUniform(sceneProgram, uniforms.uPosePath);
    const morphPoseBefore = morphPose === undefined ? undefined : gl.getUniform(sceneProgram, uniforms.uMorphPose);
    try {
      if (morphPoseBefore !== undefined) gl.uniform1i(uniforms.uMorphPose, Number(morphPose));
      if (shadow) {
        gl.uniform1i(uniforms.uLayered, 0);
        gl.uniform1i(uniforms.uShadowPass, 1);
      }
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(probes.flatMap(([, point]) => point)), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, orderBuffer);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(2, 1);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
      gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, output);
      gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, newData.byteLength, gl.STREAM_READ);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, output);
      gl.enable(gl.RASTERIZER_DISCARD);
      for (const [posePath, data] of compare ? [[false, oldData], [true, newData]] : [[true, newData]]) {
        gl.uniform1i(uniforms.uPosePath, Number(posePath));
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArraysInstanced(gl.POINTS, 0, count, finCount);
        gl.endTransformFeedback();
        gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, data);
      }
    } finally {
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.uniform1i(uniforms.uPosePath, Number(posePathBefore));
      if (morphPoseBefore !== undefined) gl.uniform1i(uniforms.uMorphPose, Number(morphPoseBefore));
      gl.uniform1i(uniforms.uLayered, Number(layered));
      gl.uniform1i(uniforms.uShadowPass, 0);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
      gl.bindVertexArray(meshVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, orderBuffer);
      gl.deleteTransformFeedback(feedback);
      gl.deleteBuffer(output);
      gl.deleteBuffer(points);
      gl.deleteVertexArray(vao);
    }
    return { oldData, newData, stride };
  }

  function finReadout() {
    if (!paintedPose || lost || gl.isContextLost()) return null;
    // resume() resets the uniforms before the first daily paint. Sample the pose still on screen.
    const { newData, stride } = captureProbes({
      compare: false, probes: finReadoutProbe, morphPose: paintedPose.source === 'morph',
    });
    const fins = new Array(finCount);
    for (let offset = 0; offset < newData.length; offset += stride) {
      const id = newData[offset + 3];
      if (!identities[id] || fins[id]) throw new Error('Invalid physical ID in transform feedback');
      fins[id] = {
        id,
        center: Array.from(newData.subarray(offset, offset + 3)),
        size: Array.from(newData.subarray(offset + 8, offset + 11)),
      };
    }
    return { ...paintedPose, fins };
  }

  function readFrozenFrame(rect, previousRecords) {
    const probes = colorProbePoints();
    const { oldData, newData, stride } = captureProbes({ probes });
    const count = probes.length;
    const records = new Array(finCount);
    const projection = [];
    const order = [];
    const css = (data, offset) => {
      const [x, y, , w] = data.subarray(offset + 12, offset + 16);
      return [(1 + x / w) * rect.width / 2, (1 - y / w) * rect.height / 2];
    };
    for (let drawIndex = 0; drawIndex < finCount; drawIndex++) {
      const offset = drawIndex * count * stride;
      const id = newData[offset + 3];
      if (!identities[id] || records[id]) throw new Error('Invalid physical ID in transform feedback');
      order.push(id);
      records[id] = {
        id, ...forms[currentForm()][id],
        center: Array.from(newData.subarray(offset, offset + 3)),
        orientation: Array.from(newData.subarray(offset + 4, offset + 8)),
        size: Array.from(newData.subarray(offset + 8, offset + 11)),
        materialMix: newData[offset + 11],
      };
      for (let point = 0; point < count; point++) {
        const start = offset + point * stride;
        if (oldData[start + 3] !== id || newData[start + 3] !== id) {
          throw new Error('Probe paths disagree on physical ID');
        }
        const oldCss = css(oldData, start), newCss = css(newData, start);
        const distance = Math.hypot(oldCss[0] - newCss[0], oldCss[1] - newCss[1]);
        if (!Number.isFinite(distance)) throw new Error('Non-finite projection for ID ' + id);
        projection.push({ id, point: probes[point][0], oldCss, newCss, distance });
      }
    }
    let previous = previousRecords?.[0].orientation;
    for (const record of records) {
      const q = record.orientation;
      const dot = previous && q.reduce((sum, value, index) => sum + value * previous[index], 0);
      if (dot < 0) record.orientation = q.map(value => -value);
      previous = record.orientation;
    }
    return { records, order, projection };
  }

  /* ======================================================================
   * 三大标准终态几何生成器（240 固定物理 ID 映射）
   *   1. Mobius 莫比乌斯 ∞（frozen.base）
   *   2. Turbine 时长页上下两组切片（turbineRecords）
   *   3. DNA 双螺旋 + 横向碱基桥接（dnaTargetRecords）
   * ====================================================================== */
  const morphDuration = 1700;
  const morphFrameMs = 1000 / 60;
  const mixNumber = (a, b, t) => a + (b - a) * t;
  const segment = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));
  const smoothstep01 = t => t * t * (3 - 2 * t);
  const smootherstep01 = t => t * t * t * (t * (t * 6 - 15) + 10);
  // 轻启 + 长磁吸阻尼落位：起止速度与加速度均为 0，中段流畅掠过、末段柔和入槽
  const opticalEase = t => smootherstep01(1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 1.35));

  // 标准 DNA 双螺旋终态（240 片独立分布于双链骨架与横档桥接）
  const ledgerLift = new Float32Array(finCount);
  let draftKey = '', pulseKey = '', ledgerPulseAt = -Infinity;
  function dnaTargetRecords(spinPhase = 0) {
    const { radius, length, sweep, rungCount } = DNA;
    const strandIntervals = rungCount * 3 - 1;
    const sliceLength = 0.95 * DNA_STRAND_SPEED / strandIntervals;
    const halfGap = radius * 0.04;
    const bridgeLength = radius - halfGap - 4;
    const [c, s] = DNA_AXIS;

    return forms.dna.map(({ role, slot }, id) => {
      const bridge = role === 'bridge';
      const t = (bridge ? slot.group * 3 + 1 : slot) / strandIntervals;
      const side = bridge ? slot.side : role;
      const phase = (t - 0.5) * sweep + spinPhase + (side === 'B' ? Math.PI : 0);
      const radial = [s * Math.sin(phase), -c * Math.sin(phase), Math.cos(phase)];
      const angular = cross3(DNA_AXIS, radial);
      const tangent = angular.map((value, i) =>
        (radius * sweep * value - length * DNA_AXIS[i]) / DNA_STRAND_SPEED);
      // The mesh uses local X for thickness, Y for width and Z for length.
      const orientation = bridge
        ? quatFromAxes(angular, DNA_AXIS, radial)
        : quatFromAxes(radial, cross3(tangent, radial), tangent);
      const sideShare = side === 'A' ? dnaShare.a : dnaShare.b;
      const shareWidth = 0.62 + 0.95 * sideShare;   // 宽度 0.62x ~ 1.57x
      const shareThick = 0.80 + 0.45 * sideShare;
      // 横档按 group 命中；主链片按所属 group（每 3 片一组）一起点亮
      const focusKey = `${side}:${bridge ? slot.group : Math.floor(slot / 3)}`;
      const rungWeight = bridge ? (dnaRungAmount.get(`${side}:${slot.group}`) ?? 0) : 0;
      const rungScale = 0.62 + 1.15 * rungWeight;   // 0.62x ~ 1.77x
      const focused = dnaFocus.keys.has(focusKey);
      const draft = focusKey === draftKey;
      const elapsed = (performance.now() - ledgerPulseAt) / 700;
      const pulse = !motionPreference.matches && pulseKey===focusKey && elapsed<1 ? Math.sin(Math.PI*elapsed) : 0;
      const lift = ledgerLift[id] + pulse * 1.6;
      const distance = (bridge ? halfGap + bridgeLength / 2 : radius) + lift * (bridge ? 10 : 5);
      return {
        id, role, slot,
        center: DNA_AXIS.map((value, i) => Math.fround(length * (0.5 - t) * value + radial[i] * distance)),
        orientation,
        size: bridge
          ? [12 * shareThick * rungScale, 2.2 * shareWidth * rungScale, bridgeLength]
          : [9 * shareThick, 18 * shareWidth, sliceLength],
        materialMix: (side === 'A' ? 0 : 1) + (draft ? 4 : focused ? 2 : 0),
      };
    });
  }

  let turbineHighlight = [0, 0];
  let timeFault = false, faultMix = 0;
  let dnaShare = { a: 0.5, b: 0.5 };
  let dnaFocus = { on: false, keys: new Set() };   // 选中的游戏对应横档（'A:3' 形式）
  let dnaRungAmount = new Map();                    // 'A:3' -> 0..1（该横档对应账单金额的相对大小）

  const defaultTurbineWeights = [5, 4, 3, 2, 1];
  function buildTurbineSectorLayout(role, weights = defaultTurbineWeights) {
    const { count, length } = turbineRings[role];
    const raw = Array.isArray(weights) && weights.length
      ? weights.map(v => Math.max(0, Number(v) || 0))
      : defaultTurbineWeights;
    const n = Math.min(raw.length, Math.max(1, Math.floor(count / 6)));
    const slice = raw.slice(0, n);
    const sum = slice.reduce((a, b) => a + b, 0);
    const minSpan = Math.min(Math.max(6, Math.floor(count * 0.055)), Math.floor(count / n));
    const rem = Math.max(0, count - n * minSpan);
    const quotas = slice.map(v => (sum > 0 ? v / sum : 1 / n) * rem);
    const spans = quotas.map(q => minSpan + Math.floor(q));
    const leftover = count - spans.reduce((a, b) => a + b, 0);
    const order = quotas.map((q, i) => ({ i, frac: q - Math.floor(q) })).sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < leftover; k++) spans[order[k % order.length].i]++;

    const bounds = [0];
    for (const s of spans) bounds.push(bounds[bounds.length - 1] + s);
    const lengths = new Float32Array(count).fill(length);
    const markers = new Uint8Array(count);
    const sectorOf = new Uint8Array(count);
    for (let s = 0; s < n; s++) {
      const start = bounds[s], end = bounds[s + 1];
      if (n > 1 && start < count) markers[start] = 1;
      for (let slot = start; slot < end && slot < count; slot++) sectorOf[slot] = s;
    }
    return { bounds, lengths, markers, sectorOf, count: n };
  }

  const turbineSectors = {
    outer: buildTurbineSectorLayout('outer'),
    inner: buildTurbineSectorLayout('inner'),
  };

  // 轨道阻尼状态（参照 LBEILC/RhineLabUI：切换选中游戏时，阵列平滑滑移使目标卡片进入黄金视窗，肩部波峰连续跟随）
  let archiveRailRow = 23.5;
  let archiveFocusLane = 2.0;
  let archiveHeroStrength = 0;
  // The card and its texture travel together, including during a rapid change of target.
  const pickup = { id:-1, pending:-1, dwell:0, progress:0, read:0, releasing:false };
  const inspection = { target:0, angle:0, from:0, elapsed:0, drag:false };
  const pickupDuration = 1.02;
  const releaseDuration = 0.92;
  const hoverReturnDuration = 0.33;
  const turnDuration = 0.57;
  let archiveAperture = 0;
  let projectedCard = false;
  let archiveWavePulseAt = -10;
  let archiveAnimating = false;
  const bellCurve = (x, width) => Math.exp(-0.5 * (x / width) * (x / width));

  // 时长页抽出主角卡：离屏 800×592 动态遥测画布（真编号/名字/时长 + 莱茵莫比乌斯水印 + 实时滚动假遥测日志）
  let heroCardCanvas = null;
  let heroCardCtx = null;
  let heroWatermarkCanvas = null;
  let heroCardMeta = null;
  let heroCardActiveMeta = null;
  let heroCardCell = { lane: 0, row: 23 };
  let heroStreamRows = [];
  let heroWaveSamples = Array.from({ length: 28 }, (_, i) => 0.5 + 0.28 * Math.sin(i * 0.55));
  let heroBarLevels = Array.from({ length: 14 }, (_, i) => 0.25 + 0.5 * ((i * 7) % 11) / 10);
  let heroStreamSeq = 1024;
  let heroStreamAddr = 0x3A40;
  let heroStreamLastTick = 0;
  let heroStreamDirty = false;

  function ensureHeroCanvas() {
    if (heroCardCtx) return heroCardCtx;
    heroCardCanvas = document.createElement('canvas');
    heroCardCanvas.width = HERO_TEX_W;
    heroCardCanvas.height = HERO_TEX_H;
    heroCardCtx = heroCardCanvas.getContext('2d');
    return heroCardCtx;
  }

  // 离屏缓存一张莱茵生命莫比乌斯带几何底纹（沿用 #mobiusRingMain 双半圆+三次贝塞尔正切拓扑，带明确前后穿插断口与切片刻纹）
  function ensureHeroWatermark() {
    if (heroWatermarkCanvas) return heroWatermarkCanvas;
    heroWatermarkCanvas = document.createElement('canvas');
    heroWatermarkCanvas.width = HERO_TEX_W;
    heroWatermarkCanvas.height = HERO_TEX_H;
    const wctx = heroWatermarkCanvas.getContext('2d');
    const cx = HERO_TEX_W * 0.5;
    const cy = 392;
    const s = 0.57; // 1200×570 基准映射至卡面中下部（约 490×245 px）
    const mx = x => cx + (x - 600) * s;
    const my = y => cy + (y - 285) * s;
    const r = 215 * s;
    const bandW = 46;

    const traceUnderAndLobes = () => {
      // 后穿带面：右下 (815,500) -> 左上 (385,70)
      wctx.moveTo(mx(815), my(500));
      wctx.bezierCurveTo(mx(705), my(500), mx(495), my(70), mx(385), my(70));
      // 左圆环：上 (385,70) 逆时针绕至下 (385,500)
      wctx.arc(mx(385), my(285), r, -Math.PI / 2, Math.PI / 2, true);
      // 右圆环：上 (815,70) 顺时针绕至下 (815,500)
      wctx.moveTo(mx(815), my(70));
      wctx.arc(mx(815), my(285), r, -Math.PI / 2, Math.PI / 2, false);
    };

    const traceOverPass = () => {
      // 前穿带面：左下 (385,500) -> 右上 (815,70)
      wctx.moveTo(mx(385), my(500));
      wctx.bezierCurveTo(mx(495), my(500), mx(705), my(70), mx(815), my(70));
    };

    // 1. 极淡双圆几何基准虚线（呼应日常页构图线）
    wctx.save();
    wctx.strokeStyle = 'rgba(12, 16, 20, 0.11)';
    wctx.lineWidth = 1.1;
    wctx.setLineDash([4, 8]);
    wctx.beginPath();
    wctx.arc(mx(385), my(285), r, 0, Math.PI * 2);
    wctx.stroke();
    wctx.beginPath();
    wctx.arc(mx(815), my(285), r, 0, Math.PI * 2);
    wctx.stroke();
    wctx.restore();

    // 2. 绘制底层双环与后穿带面（清晰双边缘轮廓 + 柔暗磨砂带面 + 微切片刻纹）
    wctx.save();
    wctx.lineCap = 'butt';
    wctx.lineJoin = 'round';
    wctx.beginPath();
    traceUnderAndLobes();
    wctx.strokeStyle = 'rgba(10, 14, 18, 0.22)';
    wctx.lineWidth = bandW + 2.6;
    wctx.stroke();
    wctx.globalCompositeOperation = 'destination-out';
    wctx.beginPath();
    traceUnderAndLobes();
    wctx.strokeStyle = 'rgba(0,0,0,1)';
    wctx.lineWidth = bandW - 2.6;
    wctx.stroke();
    wctx.globalCompositeOperation = 'source-over';
    wctx.beginPath();
    traceUnderAndLobes();
    wctx.strokeStyle = 'rgba(12, 16, 20, 0.11)';
    wctx.lineWidth = bandW - 2.6;
    wctx.stroke();
    wctx.setLineDash([1.6, 8.8]);
    wctx.strokeStyle = 'rgba(12, 16, 20, 0.11)';
    wctx.lineWidth = bandW - 10;
    wctx.beginPath();
    traceUnderAndLobes();
    wctx.stroke();
    wctx.restore();

    // 3. 仅在中央交汇区切出前后穿插物理断口（绝不咬伤左右圆弧切点）
    wctx.save();
    wctx.globalCompositeOperation = 'destination-out';
    wctx.lineCap = 'butt';
    wctx.beginPath();
    wctx.moveTo(cx - 56, cy + 75);
    wctx.lineTo(cx + 56, cy - 75);
    wctx.strokeStyle = 'rgba(0, 0, 0, 1)';
    wctx.lineWidth = bandW + 18;
    wctx.stroke();
    wctx.restore();

    // 4. 绘制前穿带面（略深一层形成前后层级 + 中脊柔亮霜光 + 切片刻纹）
    wctx.save();
    wctx.lineCap = 'butt';
    wctx.lineJoin = 'round';
    wctx.beginPath();
    traceOverPass();
    wctx.strokeStyle = 'rgba(10, 14, 18, 0.28)';
    wctx.lineWidth = bandW + 2.6;
    wctx.stroke();
    wctx.globalCompositeOperation = 'destination-out';
    wctx.beginPath();
    traceOverPass();
    wctx.strokeStyle = 'rgba(0,0,0,1)';
    wctx.lineWidth = bandW - 2.6;
    wctx.stroke();
    wctx.globalCompositeOperation = 'source-over';
    wctx.beginPath();
    traceOverPass();
    wctx.strokeStyle = 'rgba(12, 16, 20, 0.16)';
    wctx.lineWidth = bandW - 2.6;
    wctx.stroke();
    wctx.setLineDash([1.6, 8.4]);
    wctx.strokeStyle = 'rgba(12, 16, 20, 0.16)';
    wctx.lineWidth = bandW - 10;
    wctx.beginPath();
    traceOverPass();
    wctx.stroke();
    wctx.setLineDash([]);
    // 前穿带面中脊微弱高光，暗示立体扭转
    wctx.beginPath();
    traceOverPass();
    wctx.strokeStyle = 'rgba(248, 250, 250, 0.22)';
    wctx.lineWidth = 2.0;
    wctx.stroke();
    wctx.restore();

    return heroWatermarkCanvas;
  }

  function hexPad(n, len) {
    return (n >>> 0).toString(16).toUpperCase().padStart(len, '0').slice(-len);
  }

  function formatStreamClock(offsetMs = 0) {
    const d = new Date(Date.now() - offsetMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${hh}:${mm}:${ss}.${ms}`;
  }

  function buildHeroTelemetryRow(meta, cell, seq, fault, offsetMs = 0) {
    const seed = ((seq * 2654435761) >>> 0);
    const r0 = (seed & 0xffff) / 65536;
    const r1 = ((seed >>> 16) & 0xffff) / 65536;
    heroStreamAddr = (heroStreamAddr + 4 + ((seed >>> 3) & 0x1c)) & 0xffff;
    const addr = '0x' + hexPad(heroStreamAddr, 4);
    const ts = formatStreamClock(offsetMs);
    const colStr = String(cell.lane + 1).padStart(2, '0');
    const rowStr = String(cell.row + 1).padStart(2, '0');
    const code = meta?.code || `S-${colStr}`;
    const idTag = meta?.appid ? String(meta.appid) : (meta?.source === 'STEAM' ? 'STM_00' : 'LOC_IO');
    const hrs = meta?.hoursText ?? '0.0';
    const share = Number.isFinite(meta?.share) ? meta.share.toFixed(1) : '0.0';
    const rankStr = String(meta?.rank || 1).padStart(2, '0');

    if (fault) {
      const fOps = [
        ['BAND_DESYNC', `SLOT=${colStr}:${rowStr}  DRIFT=+${(4 + r0 * 18).toFixed(2)}ms`, '[ERR!]'],
        ['LOCK_RETRY ', `NODE=${code}  CRC=${hexPad(seed, 4)}  N=${1 + (seq % 7)}`, '[WARN]'],
        ['BUS_JITTER ', `ID=${idTag}  V=${(0.82 + r1 * 0.14).toFixed(3)}V`, '[FAULT]'],
        ['PHASE_SLIP ', `AZ=-54.${Math.floor(r0 * 9)}°  ACC=${hrs}h`, '[ERR!]'],
      ];
      const pick = fOps[seq % fOps.length];
      return { ts, addr, op: pick[0], body: pick[1], tag: pick[2], accent: true };
    }

    const templates = [
      ['SECTOR_POLL', `ID=${idTag.padEnd(7, ' ')}  MEM=${String(320 + Math.floor(r0 * 480)).padStart(4, '0')}M`, 'SYNC', false],
      ['FRAME_LOCK ', `dt=${(16.58 + (r0 - 0.5) * 0.24).toFixed(2)}ms  CRC=${hexPad(seed ^ 0x5A3C, 4)}`, 'OK', false],
      ['OPTIC_SCAN ', `SLOT=${colStr}:${rowStr}  AZ=-54.0°  EX=2.85`, 'PASS', false],
      ['SAMPLE_BUF ', `ACC=${hrs.padStart(6, ' ')}h  VAR=0.00${1 + Math.floor(r1 * 8)}`, 'OK', false],
      ['BUS_COMMIT ', `TX=${String(2048 + Math.floor(r0 * 6) * 512).padStart(4, '0')}B  LAT=${(0.28 + r1 * 0.44).toFixed(2)}ms`, '[MARK]', true],
      ['INDEX_HASH ', `NODE=${code}  SHA=${hexPad(seed * 3, 6)}`, 'VERF', false],
      ['CACHE_SYNC ', `HIT=${(98.2 + r0 * 1.7).toFixed(1)}%  PG=0x${hexPad(seq * 13, 3)}`, 'OK', false],
      ['IO_BURST   ', `BW=${(118 + r0 * 64).toFixed(0)}MB/s  Q=${String(1 + (seq % 9)).padStart(2, '0')}/16`, '[SCAN]', true],
      ['ARC_VERIFY ', `RNK=#${rankStr}  SHR=${share.padStart(4, ' ')}%  CHK=00`, 'PASS', false],
      ['CLOCK_SKEW ', `JIT=0.0${String(10 + Math.floor(r1 * 28)).padStart(2, '0')}ms  PLL=LOCK`, 'SYNC', false],
      ['MEM_AUDIT  ', `BLK=0x${hexPad(0x100 + (seq % 240), 3)}  ECC=0000`, 'OK', false],
      ['THERM_READ ', `T=${(33.4 + r0 * 2.8).toFixed(1)}C  BIAS=${(1.16 + r1 * 0.05).toFixed(3)}V`, '[PEAK]', true],
    ];
    const pick = templates[(seq + (cell.lane * 3)) % templates.length];
    return { ts, addr, op: pick[0], body: pick[1], tag: pick[2], accent: pick[3] };
  }

  function resetHeroStream(meta, cell) {
    heroStreamRows = [];
    const baseSeq = heroStreamSeq + 12;
    for (let i = 0; i < 12; i++) {
      heroStreamRows.push(buildHeroTelemetryRow(meta, cell, baseSeq - i, timeFault, i * 95));
    }
    heroStreamSeq = baseSeq;
    for (let i = 0; i < heroWaveSamples.length; i++) {
      heroWaveSamples[i] = 0.5 + 0.34 * Math.sin((i + baseSeq) * 0.48) * Math.cos((i + cell.lane) * 0.23);
    }
    heroStreamDirty = true;
  }

  function advanceHeroStream(meta, cell) {
    heroStreamSeq += 1;
    heroStreamRows.unshift(buildHeroTelemetryRow(meta, cell, heroStreamSeq, timeFault, 0));
    if (heroStreamRows.length > 12) heroStreamRows.length = 12;
    const s = heroStreamSeq * 0.42 + cell.lane * 0.9;
    const nextWave = Math.max(0.10, Math.min(0.92,
      0.5 + 0.26 * Math.sin(s) + 0.14 * Math.sin(s * 2.37 + 1.1) + (Math.random() - 0.5) * 0.14));
    heroWaveSamples.shift();
    heroWaveSamples.push(nextWave);
    for (let i = 0; i < heroBarLevels.length; i++) {
      const target = 0.18 + 0.72 * (0.5 + 0.5 * Math.sin(s * 0.9 + i * 0.65)) * (0.65 + 0.35 * Math.random());
      heroBarLevels[i] = heroBarLevels[i] * 0.45 + target * 0.55;
    }
    heroStreamDirty = true;
  }

  function drawFittedText(ctx, text, x, y, maxW, maxSize, minSize, fontSpec) {
    const str = String(text || '—');
    let size = maxSize;
    ctx.font = fontSpec(size);
    while (size > minSize && ctx.measureText(str).width > maxW) {
      size -= 2;
      ctx.font = fontSpec(size);
    }
    let out = str;
    if (ctx.measureText(out).width > maxW) {
      while (out.length > 1 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
      out += '…';
    }
    ctx.fillText(out, x, y);
  }

  function renderHeroCardTexture(meta, cell, nowMs) {
    const ctx = ensureHeroCanvas();
    if (!ctx || !heroCardTex || lost) return;
    const W = HERO_TEX_W, H = HERO_TEX_H;
    const MONO = '"Cascadia Mono", "Consolas", "SFMono-Regular", ui-monospace, monospace';
    const CJK = getComputedStyle(document.body).getPropertyValue('--cjk').trim() || 'sans-serif';
    const NUM = 'Arial, "Helvetica Neue", sans-serif';
    const padL = 44, padR = W - 44;
    const colStr = String(cell.lane + 1).padStart(2, '0');
    const rowStr = String(cell.row + 1).padStart(2, '0');

    ctx.clearRect(0, 0, W, H);

    // 极轻磨砂读数衬底：保持光学玻璃透光，同时叠入莱茵生命莫比乌斯水印
    ctx.fillStyle = 'rgba(232, 236, 236, 0.16)';
    ctx.fillRect(22, 16, W - 44, H - 32);
    ctx.drawImage(ensureHeroWatermark(), 0, 0);

    // 1. 顶部身份栏（左侧避开卡角琥珀索引嵌片 x=28..88，右侧避开角定位符）
    const codeText = `${meta?.code || 'S-01'}  //  ${meta?.sectorLabel || 'ARCHIVE'}`;
    ctx.font = `700 19px ${MONO}`;
    const pillW = Math.min(300, Math.max(198, Math.ceil(ctx.measureText(codeText).width) + 26));
    ctx.fillStyle = 'rgba(10, 12, 15, 0.94)';
    ctx.fillRect(104, 24, pillW, 34);
    ctx.fillStyle = 'rgba(244, 242, 236, 0.98)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeText, 117, 41.5);

    // 右上角实时流指示 + 槽位坐标（避开右上 cornerTick）
    const pulseOn = timeFault || (Math.floor(nowMs / 360) % 2 === 0);
    const liveLabel = `${timeFault ? 'FAULT' : 'LIVE'}  ·  COL ${colStr}:${rowStr}  ·  #${String(heroStreamSeq % 10000).padStart(4, '0')}`;
    ctx.font = `700 17px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(12, 14, 18, 0.90)';
    ctx.fillText(liveLabel, padR - 14, 41.5);
    const liveW = ctx.measureText(liveLabel).width;
    ctx.fillStyle = pulseOn ? 'rgba(255, 123, 0, 0.98)' : 'rgba(255, 123, 0, 0.42)';
    ctx.fillRect(padR - 14 - liveW - 18, 36.5, 9, 9);

    // 顶部分割重线
    ctx.fillStyle = 'rgba(12, 14, 18, 0.84)';
    ctx.fillRect(padL, 69, padR - padL, 2);

    // 2. 真编号 / 真游戏名 / 真累计时长区
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(8, 10, 12, 0.96)';
    drawFittedText(ctx, meta?.title || `SPECIMEN ${colStr}-${rowStr}`, padL, 128, 468, 46, 30, s => `700 ${s}px ${CJK}`);

    const subParts = [];
    if (meta?.titleEn) subParts.push(meta.titleEn.toUpperCase());
    subParts.push(meta?.appid ? `STEAM APP ${meta.appid}` : (meta?.source === 'STEAM' ? 'STEAM RECORD' : 'LOCAL TRACK'));
    if (Number.isFinite(meta?.share)) subParts.push(`${meta.share.toFixed(1)}%`);
    ctx.fillStyle = 'rgba(18, 22, 26, 0.82)';
    drawFittedText(ctx, subParts.join('  /  '), padL, 160, 472, 16, 13, s => `700 ${s}px ${MONO}`);

    // 右侧大字时长读数（真实小时数 + 琥珀单位 h）
    const hrsStr = meta?.hoursText ?? '—';
    ctx.textAlign = 'right';
    ctx.font = `700 26px ${MONO}`;
    ctx.fillStyle = 'rgba(255, 123, 0, 0.98)';
    ctx.fillText('h', padR, 132);
    const unitW = ctx.measureText('h').width + 7;
    ctx.fillStyle = 'rgba(8, 10, 12, 0.96)';
    drawFittedText(ctx, hrsStr, padR - unitW, 132, 232, 58, 40, s => `700 ${s}px ${NUM}`);

    const rankText = meta
      ? `RANK #${String(meta.rank).padStart(2, '0')}/${String(meta.totalInBank).padStart(2, '0')}`
        + (Number.isFinite(meta.sessions) ? `  ·  ${meta.sessions} SESS` : '')
      : `SECTOR ${colStr}:${rowStr}`;
    ctx.font = `700 16px ${MONO}`;
    ctx.fillStyle = 'rgba(18, 22, 26, 0.84)';
    ctx.fillText(rankText, padR, 160);

    // 3. 中段实时仪器微遥测条（频谱柱 + 总线校验 + 动态示波线）
    const stripY = 178, stripH = 54;
    ctx.fillStyle = 'rgba(10, 12, 16, 0.10)';
    ctx.fillRect(padL, stripY, padR - padL, stripH);
    ctx.fillStyle = 'rgba(12, 14, 18, 0.72)';
    ctx.fillRect(padL, stripY, padR - padL, 1.5);
    ctx.fillRect(padL, stripY + stripH, padR - padL, 1.5);
    ctx.fillRect(282, stripY + 6, 1, stripH - 12);
    ctx.fillRect(516, stripY + 6, 1, stripH - 12);

    // Cell 1: BUS 地址 + 14 根实时跳动柱
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 13px ${MONO}`;
    ctx.fillStyle = 'rgba(12, 14, 18, 0.86)';
    ctx.fillText(`BUS 0x${hexPad(heroStreamAddr, 4)} // CH-0${cell.lane + 1}`, padL + 8, stripY + 6);
    const barX0 = padL + 8, barBaseY = stripY + stripH - 7;
    for (let i = 0; i < heroBarLevels.length; i++) {
      const lv = heroBarLevels[i];
      const bh = Math.max(4, Math.round(lv * 24));
      ctx.fillStyle = lv > 0.76 ? 'rgba(255, 123, 0, 0.96)' : 'rgba(14, 17, 21, 0.84)';
      ctx.fillRect(barX0 + i * 16, barBaseY - bh, 11, bh);
    }

    // Cell 2: 校验位与总线时钟
    ctx.fillStyle = 'rgba(12, 14, 18, 0.88)';
    ctx.font = `700 13px ${MONO}`;
    ctx.fillText(`CRC ${hexPad(heroStreamSeq * 2971, 4)}-${hexPad(heroStreamAddr ^ 0xA51F, 4)}`, 294, stripY + 8);
    ctx.fillStyle = timeFault ? 'rgba(255, 123, 0, 0.98)' : 'rgba(18, 22, 26, 0.78)';
    ctx.fillText(`RATE 10.5Hz  ·  ${timeFault ? 'DESYNC' : 'PLL LOCK'}`, 294, stripY + 30);

    // Cell 3: 实时滚动波形折线
    const wx0 = 528, wy0 = stripY + 8, ww = padR - wx0 - 10, wh = stripH - 16;
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(wx0, wy0 + wh * 0.5);
    ctx.lineTo(wx0 + ww, wy0 + wh * 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(10, 12, 15, 0.92)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < heroWaveSamples.length; i++) {
      const px = wx0 + (i / (heroWaveSamples.length - 1)) * ww;
      const py = wy0 + (1 - heroWaveSamples[i]) * wh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    const lastWaveY = wy0 + (1 - heroWaveSamples[heroWaveSamples.length - 1]) * wh;
    ctx.fillStyle = 'rgba(255, 123, 0, 0.98)';
    ctx.fillRect(wx0 + ww - 4, lastWaveY - 4, 8, 8);

    // 4. 下半区高密度实时遥测日志流（12 行满铺）
    const logHeadY = 246;
    ctx.fillStyle = 'rgba(10, 12, 15, 0.92)';
    ctx.fillRect(padL, logHeadY, 174, 21);
    ctx.fillStyle = 'rgba(244, 242, 236, 0.96)';
    ctx.font = `700 13px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('TELEMETRY STREAM', padL + 8, logHeadY + 11);

    ctx.fillStyle = 'rgba(18, 22, 26, 0.80)';
    ctx.fillText('SPECIMEN BUS // REAL-TIME FEED', padL + 186, logHeadY + 11);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 123, 0, 0.98)';
    ctx.fillText(timeFault ? '[FAULT_TRACE]' : '[STREAMING]', padR, logHeadY + 11);

    const rowStartY = 282;
    const rowStepY = 22.0;
    ctx.font = `700 14px ${MONO}`;
    ctx.textBaseline = 'middle';
    for (let i = 0; i < heroStreamRows.length; i++) {
      const row = heroStreamRows[i];
      const ry = rowStartY + i * rowStepY;
      const fade = i === 0 ? 0.98 : Math.max(0.68, 0.94 - i * 0.024);
      if (i === 0) {
        ctx.fillStyle = 'rgba(10, 12, 16, 0.14)';
        ctx.fillRect(padL, ry - 10, padR - padL, 20);
        ctx.fillStyle = 'rgba(255, 123, 0, 0.98)';
        ctx.fillRect(padL, ry - 10, 4, 20);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = `rgba(10, 12, 15, ${fade.toFixed(2)})`;
      const prefix = i === 0 ? '▸ ' : '  ';
      ctx.fillText(`${prefix}[${row.ts}] ${row.addr}  ${row.op}  ${row.body}`, padL + 6, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = row.accent
        ? `rgba(255, 118, 0, ${Math.min(1, fade + 0.08).toFixed(2)})`
        : `rgba(16, 20, 24, ${(fade * 0.88).toFixed(2)})`;
      ctx.fillText(row.tag, padR - 4, ry);
    }

    // 底部微缩工程刻线，自然过渡入槽底琥珀光
    ctx.fillStyle = 'rgba(12, 14, 18, 0.45)';
    ctx.fillRect(padL, H - 28, padR - padL, 1);
    for (let x = padL; x < padR; x += 24) {
      ctx.fillRect(x, H - 27, 2, (x % 96 === 0) ? 7 : 4);
    }

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, heroCardTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, heroCardCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    heroCardTexReady = true;
    heroStreamDirty = false;
  }

  // A static print from the actual snapshot. Re-upload only on record changes,
  // independently of the live decorative stream on the other side.
  function printAnalysis(meta) {
    const ctx = ensureHeroCanvas();
    if (!ctx || !archiveBack || lost || !meta) return;
    const white = '#f1efe9', grey = '#abaeae', amber = '#ff8022';
    const mono = 'Consolas, monospace';
    const sans = getComputedStyle(document.body).getPropertyValue('--cjk').trim() || 'sans-serif';
    const rect = (x,y,w,h,color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x,y,w,h);
    };
    const label = (text,x,y,size,color=white,font=sans,align='left',weight=500,maxWidth=350) => {
      ctx.font = weight+' '+size+'px '+font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      drawFittedText(ctx,String(text).replace(/ +/g,' ').trim(),x,y,maxWidth,size,14,s=>weight+' '+s+'px '+font);
    };
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    rect(0,0,800,592,'#0e1113');
    rect(42,34,100,35,amber);
    label(meta.code,92,60,24,'#080b0c',mono,'center',700);
    label('TIME ANALYSIS',163,60,23,white,mono);
    label(meta.sectorLabel,758,60,22,grey,sans,'right',500,330);
    rect(42,87,716,2,'#777a7a');
    ctx.fillStyle = white;
    ctx.textAlign = 'left';
    drawFittedText(ctx,meta.title,42,150,710,46,30,s=>'700 '+s+'px '+sans);
    label(uiText('累计时长  /  HOURS'),42,203,21,grey,sans);
    ctx.fillStyle = white;
    drawFittedText(ctx,meta.hoursText,38,289,468,92,54,s=>'500 '+s+'px Arial');
    label(uiText('组内排名'),752,203,21,grey,sans,'right');
    label(String(meta.rank).padStart(2,'0')+' / '+String(meta.totalInBank).padStart(2,'0'),755,282,45,white,mono,'right');
    if (meta.activity) {
      const {daily, windows, active, key, partial} = meta.activity;
      const headings = [key.slice(5).replace('-','.')+uiText(' 当日'),uiText('近 7 日'),uiText('近 30 日')];
      rect(42,316,716,1,'#777a7a');
      for (const [i,value] of windows.entries()) {
        const x = [42,400,758][i], align = ['left','center','right'][i];
        label(headings[i],x,351,22,grey,sans,align,500,222);
        label(value,x,393,32,i===0 ? amber : white,sans,align,600,222);
      }
      const peak = Math.max(1,...daily);
      daily.forEach((ms,i)=>{
        const x = 42 + i*24, h = ms ? Math.max(5,Math.round(84*ms/peak)) : 0;
        rect(x,416,19,84,'#1c2022');
        rect(x,500-h,19,h,i>=23 ? amber : '#b5b9b9');
        rect(x,505,19,2,i>=23 ? amber : '#616768');
      });
      label(meta.durationText,42,554,26);
      label((partial?uiText('部分记录'):uiText('本地'))+uiText('  /  活跃 ')+active+uiText(' 天'),758,554,24,partial?amber:grey,sans,'right');
    } else {
      const gauges = [[uiText('组内占比'), meta.share],[uiText('总时长占比'),meta.totalShare]];
      for (const [index,[title,value]] of gauges.entries()) {
        const y = 345+index*66;
        label(title,42,y+7,24,white,sans,'left',500,154);
        rect(204,y-10,403,14,'#393e40');
        rect(204,y-10,403*value/100,14,index ? white : amber);
        for (let i=1;i<50;i++) rect(204+Math.floor(403*i/50),y-10,2,14,'#0e1113');
        label(value.toFixed(1)+'%',756,y+8,32,index ? white : amber,mono,'right',700);
      }
      rect(42,454,716,1,'#777a7a');
      label(meta.sessions>0 ? uiText('本地会话') : uiText('时长折算'),42,495,22,grey);
      label(meta.durationText,42,546,29,white);
      label(uiText('数据来源'),755,495,22,grey,sans,'right');
      label(meta.source==='STEAM'?uiText('Steam 累计'):uiText('本地进程计时'),755,546,27,white,sans,'right');
    }
    ctx.restore();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D,archiveBack);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,heroCardCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }

  function updateHeroCardStream(heroId, heroCell, nowMs, reduced) {
    if (heroId < 0) return;
    const meta = heroCardMeta || heroCardActiveMeta;
    const cellChanged = heroCardCell.lane !== heroCell.lane || heroCardCell.row !== heroCell.row;
    const metaChanged = meta?.id !== heroCardActiveMeta?.id || meta?.hoursText !== heroCardActiveMeta?.hoursText;
    if (meta && (meta !== heroCardActiveMeta || !heroCardTexReady)) {
      printAnalysis(meta);
      heroCardActiveMeta = meta;
    }
    heroCardCell = { lane: heroCell.lane, row: heroCell.row };

    if (!heroStreamRows.length || metaChanged || cellChanged) {
      resetHeroStream(heroCardActiveMeta, heroCardCell);
      heroStreamLastTick = nowMs;
    } else if (!reduced && Math.abs(inspection.angle % 2) !== 1 && nowMs - heroStreamLastTick >= 95) {
      // The front telemetry is fully occluded while the analysis side is at rest.
      advanceHeroStream(heroCardActiveMeta, heroCardCell);
      heroStreamLastTick = nowMs;
    }
    if (heroStreamDirty || !heroCardTexReady) {
      renderHeroCardTexture(heroCardActiveMeta, heroCardCell, nowMs);
    }
  }

  function archiveCellOf(id) {
    if (id < outerCount) {
      // Bank A：左 3 列（lane 0, 1, 2），行主序铺满 48 行，使 5 款游戏沿纵深自然排开
      return { lane: id % archiveOuterLanes, row: Math.floor(id / archiveOuterLanes) };
    }
    const s = id - outerCount;
    // Bank B：右 2 列（lane 3, 4），同样行主序铺满 48 行
    return { lane: archiveOuterLanes + (s % 2), row: Math.floor(s / 2) };
  }

  function advancePickup(request, dt, reduced, elapsed) {
    if (pickup.pending !== request) {
      pickup.pending = request;
      pickup.dwell = 0;
    }
    pickup.dwell += dt;
    // A fresh pointer target takes priority over a deliberate unlock.
    if (reduced || request >= 0) pickup.releasing = false;
    if (reduced) {
      pickup.id = request;
      pickup.progress = Number(request >= 0);
    } else {
      if (pickup.id !== request) {
        // Reverse the same path before handing the single texture to a new slot.
        const duration = pickup.releasing ? releaseDuration : hoverReturnDuration;
        pickup.progress = Math.max(0, pickup.progress - dt / duration);
        if (pickup.progress === 0) {
          pickup.id = -1;
          pickup.releasing = false;
        }
      }
      if (pickup.id < 0 && request >= 0 && pickup.dwell >= 0.085) {
        pickup.id = request;
        archiveWavePulseAt = elapsed;
      }
      if (pickup.id === request && request >= 0)
        pickup.progress = Math.min(1, pickup.progress + dt / pickupDuration);
    }
    pickup.read = smoothstep01(segment(pickup.progress, 0.43, 1));
    // A new slot must present the original face before it can be turned.
    if (pickup.id < 0) {
      inspection.angle = inspection.from = inspection.elapsed = 0;
    } else if (pickup.progress === 1) {
      inspection.elapsed += dt;
      const phase = reduced || inspection.drag ? 1 : smoothstep01(segment(inspection.elapsed,0,turnDuration));
      inspection.angle = phase === 1 ? inspection.target : mixNumber(inspection.from, inspection.target, phase);
    }
  }

  // Local +X is the printed face, +Y the long edge and +Z the top of the file.
  // Keep the plate oblique enough to show its glass edge at reading distance.
  function presentArchiveCard(record) {
    const elev = TUNE.turbineCamElev * degrees;
    const angle = inspection.angle * Math.PI;
    const back = (1-Math.cos(angle))/2;
    const yaw = (-13 + 9*back) * degrees, tilt = elev - (7 - 5*back) * degrees;
    const normal = [Math.cos(tilt)*Math.sin(yaw),Math.sin(tilt),Math.cos(tilt)*Math.cos(yaw)];
    const width = [Math.cos(yaw),0,-Math.sin(yaw)];
    const face = quatFromAxes(normal, width, cross3(normal, width));
    const forward = 208;
    const up = 3;
    const destination = [0, forward*Math.sin(elev) + up*Math.cos(elev), forward*Math.cos(elev) - up*Math.sin(elev)];
    const viewWidth = TUNE.archiveWidth * focalTurbine * frozen.rect.height / (2 * (475 - forward));
    const scale = archiveAperture ? Math.min(1,archiveAperture*0.78/viewWidth)
      : Math.min(1.66,frozen.rect.width*0.68/viewWidth);
    record.orientation = slerp(record.orientation, face, pickup.read);
    if (angle) {
      // Turn around the plate's own vertical axis. Wind back to the nearest
      // front on descent even after repeated drags in the same direction.
      const turn = Math.atan2(Math.sin(angle),Math.cos(angle)) * smoothstep01(segment(pickup.progress,0.60,1));
      const c = Math.cos(turn), s = Math.sin(turn);
      const local = v=>rotateByQuaternion(record.orientation,v);
      record.orientation = quatFromAxes(local([c,s,0]),local([-s,c,0]),local([0,0,1]));
    }
    record.center = record.center.map((v,i)=>mixNumber(v, destination[i], pickup.read));
    record.size = record.size.map(v=>v * mixNumber(1, scale, pickup.read));
  }

  // PV array & LBEILC/RhineLabUI 5×48 档案阵列（左 3 列 A 单机 + 右 2 列 B 持续运营）
  function turbineRecords(elapsed = 0, interactivePose = false, dt = 1 / 30) {
    const reduced = motionPreference.matches;
    const t = reduced ? 0 : elapsed;
    const safeDt = Number.isFinite(dt) ? Math.max(0.001, Math.min(0.08, dt)) : 1 / 30;
    const step = reduced ? 1 : 1 - Math.exp(-4.55 * safeDt);
    const prevFaultMix = faultMix;
    faultMix += (Number(timeFault) - faultMix) * step;

    const az = (TUNE.archiveAzimuth ?? -54) * degrees;
    const pt = (TUNE.archivePitch ?? 2) * degrees;
    const cA = Math.cos(az), sA = Math.sin(az);
    const cP = Math.cos(pt), sP = Math.sin(pt);
    const toWorld = (u, v, w) => {
      // 局部 (u=列向, v=行向纵深, w=竖直向上) -> 世界 (u, w, -v) 后绕 X 微俯仰、绕 Y 方位角旋转
      let x = u, y = w, z = -v;
      const y1 = y * cP - z * sP, z1 = y * sP + z * cP;
      y = y1; z = z1;
      return [x * cA + z * sA, y, -x * sA + z * cA];
    };
    const uAxis = toWorld(1, 0, 0);
    const vAxis = toWorld(0, 1, 0);
    const wAxis = toWorld(0, 0, 1);
    // 严格右手正交基：厚度轴 T = -vAxis（朝向行前），宽度轴 W = uAxis（跨列宽 5.0），高度轴 H = wAxis（竖直高 3.7）
    const T = [-vAxis[0], -vAxis[1], -vAxis[2]];
    const W = uAxis;
    const H = wAxis;
    const baseOrientation = quatFromAxes(T, W, H);

    const hasHighlight = interactivePose && turbineHighlight[1] > turbineHighlight[0];
    const request = hasHighlight ? Math.floor((turbineHighlight[0] + turbineHighlight[1] - 1) * 0.5) : -1;
    advancePickup(request, safeDt, reduced, t);
    const heroId = pickup.id;
    const heroCell = heroId >= 0 ? archiveCellOf(heroId) : { lane: 2, row: 23.5 };
    if (heroId >= 0 && heroId === request)
      updateHeroCardStream(heroId, heroCell, performance.now(), reduced);
    const targetRow = Math.max(9, Math.min(38, heroCell.row));
    const targetLane = heroCell.lane;
    const speed = heroId < 0 ? 4.2 : 5.35 * smoothstep01(segment(pickup.progress,0,0.18));
    const railStep = reduced ? 1 : 1 - Math.exp(-speed * safeDt);
    archiveRailRow += (targetRow - archiveRailRow) * railStep;
    archiveFocusLane += (targetLane - archiveFocusLane) * railStep;
    archiveHeroStrength = smoothstep01(segment(pickup.progress, 0, 0.38));
    const lift = smootherstep01(segment(pickup.progress, 0.13, 0.52));
    // Let the rack sink part of the clearance distance so the plate need not
    // travel a whole file height upward under the elapsed-time readout.
    const sink = 23 * smoothstep01(segment(pickup.progress, 0.02, 0.47));

    const waveAge = t - archiveWavePulseAt;
    archiveAnimating = !reduced && (
      Math.abs(targetRow - archiveRailRow) > 0.02 ||
      Math.abs(targetLane - archiveFocusLane) > 0.008 ||
      heroId !== request || (heroId >= 0 && (pickup.progress < 1 || inspection.angle !== inspection.target)) ||
      Math.abs(Number(timeFault) - faultMix) > 0.005 ||
      Math.abs(faultMix - prevFaultMix) > 0.002 ||
      (waveAge >= 0 && waveAge < 3.0)
    );
    const cardW = TUNE.archiveWidth;
    const cardH = TUNE.archiveHeight;
    const cardT = TUNE.archiveThick;
    const rowStep = TUNE.archiveRowSpacing;
    const laneStep = TUNE.archiveLaneSpacing;
    // 常态周期巡航波（参照 PV array 27–30s 连续检索浪峰）
    const patrolPos = 23.5 + Math.sin(t * 0.42) * 14.0;

    return forms.turbine.map(({ role, slot }, id) => {
      const { lane, row } = archiveCellOf(id);
      const isHero = id === heroId;
      const inSector = hasHighlight && id >= turbineHighlight[0] && id < turbineHighlight[1];
      const heroLift = isHero ? lift : 0;

      // 1. 常态静息双频微呼吸（直接转译 LBEILC/RhineLabUI idleWave：8s + 13s 慢速错相）
      const idle = reduced ? 0 : (
        0.10 * Math.sin((t * Math.PI * 2) / 8 + row * 0.30 - lane * 0.45) +
        0.04 * Math.sin((t * Math.PI * 2) / 13 - row * 0.17 + lane * 0.30)
      ) * ARCHIVE_SCALE;

      // 2. 常态检索巡航波峰（无悬停时让无边档案海保持 PV 28s 的活体曲面张力）
      const dPatrol = (row - patrolPos) + (lane - 2) * 0.85;
      const patrolWave = (1 - archiveHeroStrength) * (
        0.95 * bellCurve(dPatrol, 4.4) - 0.24 * bellCurve(dPatrol - 6.0, 3.8)
      ) * ARCHIVE_SCALE;

      // 3. 选中肩部曲面（直接转译 LBEILC/RhineLabUI settlingWave + columnStrength）
      const dRow = row - heroCell.row;
      const dLane = lane - heroCell.lane;
      const colGain = 0.25 + 0.75 * bellCurve(dLane, 0.72);
      const shoulderEnv = Math.max(-0.20, 1.15 - 0.13 * (Math.sqrt(dRow * dRow + 1) - 1));
      const shoulder = archiveHeroStrength * shoulderEnv * colGain * ARCHIVE_SCALE;

      // 4. 切换时的传播涟漪（直接转译 LBEILC/RhineLabUI baselineSelectionWave）
      let ripple = 0;
      if (!reduced && waveAge >= 0 && waveAge < 3.0) {
        const dist = Math.hypot(dRow, dLane * 2.4);
        const front = dist - waveAge * 8.5;
        ripple = 0.52 * Math.min(1, waveAge / 0.18) * Math.exp(-waveAge * 1.15)
          * Math.cos(front * 0.58) * bellCurve(front, 3.4) * ARCHIVE_SCALE;
      }

      // Clear the neighboring fins before turning the face toward the camera.
      const extractionY = (cardH + cardT) * heroLift;

      // 6. 紧邻主角卡前后 1 格槽壁的暖琥珀反光强度
      const neighborGlow = (!isHero && archiveHeroStrength > 0.02 && lane === heroCell.lane && Math.abs(dRow) <= 2)
        ? archiveHeroStrength * (Math.abs(dRow) === 1 ? 1.0 : 0.42)
        : 0;

      // 快照读取失败时，两道跨列断层带垂直错位。
      const faultBand = (row >= 16 && row <= 20) || (row >= 29 && row <= 33);
      const faultSplit = faultBand ? faultMix : 0;
      const faultLift = faultSplit * ((row <= 20 ? 1 : -1) * 18 + ((lane % 2) * 2 - 1) * 4);

      // 近景无边海：平缓跟踪目标列与行，让抽出主角卡始终落于中央净空内且不暴露阵列边界
      const u = (lane - 2.0 - (archiveFocusLane - 2.0) * 0.74) * laneStep;
      const v = (row - archiveRailRow) * rowStep;
      const w = -24 - sink + idle + patrolWave + shoulder + ripple + extractionY + faultLift;

      const center = toWorld(u, v, w).map(Math.fround);
      let materialMix;
      if (heroLift > 0.02) {
        materialMix = 4 + heroLift;
      } else if (faultSplit > 0.05) {
        materialMix = 6 + faultSplit;
      } else if (neighborGlow > 0.02) {
        materialMix = 2 + neighborGlow;
      } else {
        materialMix = inSector ? 0.85 : 0;
      }

      const record = {
        id, role, slot,
        center,
        orientation: baseOrientation,
        size: [Math.fround(cardT), Math.fround(cardW), Math.fround(cardH)],
        materialMix,
      };
      if (isHero && pickup.read > 0) presentArchiveCard(record);
      return record;
    });
  }

  function slerp(a, b, t) {
    const product = a.reduce((sum, value, i) => sum + value * b[i], 0);
    const sign = product < 0 ? -1 : 1;
    const angle = Math.acos(Math.min(1, Math.abs(product)));
    const w = Math.sin(angle);
    const start = w > 1e-6 ? Math.sin((1 - t) * angle) / w : 1 - t;
    const end = w > 1e-6 ? Math.sin(t * angle) / w : t;
    const q = a.map((value, i) => start * value + end * sign * b[i]);
    const norm = Math.hypot(...q);
    return q.map(value => value / norm);
  }

  /* ======================================================================
   * 通用全员独立并发路径插值器（240 片独立解体 -> 空间弧线平移 -> 稳态咬合）
   * ====================================================================== */
  const morphBeats = { moveEnd: 0.56, holdEnd: 0.68 }; // 950ms 位移 + 200ms 停顿咬合 + 550ms 叶片尺寸重塑

  function concurrentMorph(sourceRecords, targetRecords, p, options = {}) {
    if (p <= 0) return sourceRecords;
    if (p >= 1) return targetRecords;

    const stagger = TUNE.stagger ?? 0.22;
    const arc = options.arc ?? (TUNE.arc ?? 0.16);
    const swirl = options.swirl ?? 0.18;
    const shape = segment(p, morphBeats.holdEnd, 1);
    const shapeEase = smoothstep01(shape);

    return targetRecords.map((tgt, id) => {
      const src = sourceRecords[id];
      // 依据物理 ID 分配独立错时相位，全员同时独立起飞无需排队
      const phase = ((id * 0.6180339887) % 1) * 0.45 + (id / finCount) * 0.55;
      const win = Math.max(0.25, 1 - stagger);
      const moveLocal = segment(p, stagger * phase, stagger * phase + morphBeats.moveEnd * win);
      const moveEase = smoothstep01(moveLocal);
      const sizeEase = options.sizeWithMotion ? moveEase : shapeEase;

      // 线性基底位移 + 空间螺旋弧线偏置，避免穿模与机械直线僵硬感
      const dx = tgt.center[0] - src.center[0];
      const dy = tgt.center[1] - src.center[1];
      const dz = tgt.center[2] - src.center[2];
      const dist = Math.hypot(dx, dy, dz);
      const bow = Math.sin(Math.PI * moveEase);

      const angleOffset = (id / finCount) * Math.PI * 2;
      const perpX = -dy;
      const perpY = dx;
      const perpLen = Math.hypot(perpX, perpY) || 1;
      const radialSign = (id % 2 === 0 ? 1 : -1);

      const cx = mixNumber(src.center[0], tgt.center[0], moveEase)
        + (perpX / perpLen) * dist * arc * 0.38 * bow * radialSign;
      const cy = mixNumber(src.center[1], tgt.center[1], moveEase)
        + (perpY / perpLen) * dist * arc * 0.38 * bow * radialSign
        + Math.sin(angleOffset) * dist * swirl * 0.18 * bow;
      const cz = mixNumber(src.center[2], tgt.center[2], moveEase)
        + Math.cos(angleOffset) * dist * arc * 0.42 * bow;

      return {
        ...src,
        role: tgt.role,
        slot: tgt.slot,
        center: [cx, cy, cz].map(Math.fround),
        orientation: slerp(src.orientation, tgt.orientation, moveEase).map(Math.fround),
        size: src.size.map((v, i) => Math.fround(mixNumber(v, tgt.size[i], sizeEase))),
        materialMix: p >= 0.48 && tgt.materialMix !== undefined ? tgt.materialMix : src.materialMix,
      };
    });
  }

  // 专属 5×48 档案海展开/收束编排：中心向外有序涟漪展开、齐平后垂向柔和入槽（无随机抖动与中段死停）
  function archiveSeaMorph(sourceRecords, targetRecords, p, toTurbine) {
    if (p <= 0) return sourceRecords;
    if (p >= 1) return targetRecords;
    const stagger = toTurbine ? 0.28 : 0.26;
    const span = toTurbine ? 0.68 : 0.70;
    return targetRecords.map((tgt, id) => {
      const src = sourceRecords[id];
      const { lane, row } = archiveCellOf(id);
      const rowNorm = (row - 23.5) / 23.5;
      const rowDist = Math.abs(rowNorm);
      const laneNorm = lane / Math.max(1, archiveLanes - 1);
      const micro = ((id * 0.6180339887) % 1) * 0.07;
      // 进入档案海：中央视野先舒展，远近排次逐层涟漪向外铺开；返回日常：远端先收拢，中央随后合环
      const wave = Math.min(1, toTurbine
        ? rowDist * 0.73 + laneNorm * 0.20 + micro
        : (1 - rowDist) * 0.72 + (1 - laneNorm) * 0.20 + micro);
      const local = segment(p, wave * stagger, wave * stagger + span);
      const posT = opticalEase(local);
      const rotT = toTurbine
        ? smootherstep01(segment(local, 0.0, 0.80))
        : smootherstep01(segment(local, 0.12, 0.96));
      const sizeT = toTurbine
        ? smootherstep01(segment(local, 0.04, 0.86))
        : smootherstep01(segment(local, 0.08, 0.90));

      const bow = Math.sin(Math.PI * posT);
      const laneOffset = lane - 2.0;
      // 柔和的光学抬升弧线 + 末段垂向滑入槽位，避免卡片直撞镜头或乱向穿插
      const slotDrop = toTurbine
        ? 26 * Math.sin(Math.PI * Math.pow(posT, 1.35)) * (1 - posT)
        : 22 * Math.sin(Math.PI * Math.pow(1 - posT, 1.35)) * posT;
      const loftY = (24 + laneOffset * 4.5) * bow + slotDrop;
      const lateral = laneOffset * (toTurbine ? 11 : -10) * bow;
      const depthSweep = rowNorm * (toTurbine ? 16 : -14) * bow;

      const cx = mixNumber(src.center[0], tgt.center[0], posT) + lateral;
      const cy = mixNumber(src.center[1], tgt.center[1], posT) + loftY;
      const cz = mixNumber(src.center[2], tgt.center[2], posT) + depthSweep;

      return {
        ...src,
        role: tgt.role,
        slot: tgt.slot,
        center: [cx, cy, cz].map(Math.fround),
        orientation: slerp(src.orientation, tgt.orientation, rotT).map(Math.fround),
        size: src.size.map((v, i) => Math.fround(mixNumber(v, tgt.size[i], sizeT))),
        materialMix: toTurbine
          ? (p >= 0.08 && tgt.materialMix !== undefined ? tgt.materialMix : src.materialMix)
          : (p <= 0.88 && src.materialMix !== undefined ? src.materialMix : tgt.materialMix),
      };
    });
  }

  // 路由 1：日常莫比乌斯 ∞ → 5×48 暗色档案海（巡航波速度在 p=1 时与静态巡航 C¹ 连续）
  function enterArchiveRecords(p, source) {
    const spinElapsed = (frozen.turbineElapsed || 0) + 0.5 * (morphDuration / 1000) * p * p;
    const target = turbineRecords(spinElapsed);
    return archiveSeaMorph(source, target, p, true);
  }

  // 路由 1R：5×48 暗色档案海 → 日常莫比乌斯 ∞（反向归环，供暗色页 RETURN 直达日常页）
  function turbineToMobiusRecords(p) {
    const idleSpin = (frozen.turbineElapsed || 0) + (1 - smoothstep01(segment(p, 0, 0.48))) * 0.32;
    const source = turbineRecords(idleSpin);
    const target = frozen.base;
    if (p <= 0) return source;
    if (p >= 1) return target;
    return archiveSeaMorph(source, target, p, false);
  }

  // 时长档案收束回账本。
  function turbineToDnaRecords(p) {
    if (p >= 1) return dnaTargetRecords(frozen.dnaSpin || 0);
    const idleSpin = frozen.turbineElapsed || 0;
    const source = turbineRecords(idleSpin);
    const target = dnaTargetRecords(frozen.dnaSpin || 0);
    if (p <= 0) return source;
    return archiveSeaMorph(source, target, p, false);
  }

  // 路由 3：DNA 双螺旋 → 日常莫比乌斯 ∞（双螺旋解旋退化，240 片回归无穷大扭转闭环）
  function dnaToMobiusRecords(p) {
    const source = dnaTargetRecords(frozen.dnaSpin || 0);
    const target = frozen.base;
    if (p <= 0) return source;
    if (p >= 1) return target;
    return concurrentMorph(source, target, p, { arc: (TUNE.arc || 0.16) * 1.1, swirl: -0.24 });
  }

  function turbineDiagnostics() {
    const { outer, inner } = turbineRings;
    return {
      outerCount: outer.count,
      innerCount: inner.count,
      outerBounds: [...turbineSectors.outer.bounds],
      innerBounds: [...turbineSectors.inner.bounds],
      highlight: [...turbineHighlight],
      pickup: {...pickup}, turn: inspection.angle,
      fault: timeFault,
    };
  }

  function computeTurbineCamera(dest, p) {
    if (frozen?.staticTurbine) return 1.0;
    if (dest === 'dna-turbine' || dest === 'mobius-turbine' || dest === 'turbine') return smootherstep01(segment(p, 0.04, 0.92));
    if (dest === 'turbine-mobius') return 1.0 - smootherstep01(segment(p, 0.06, 0.94));
    if (dest === 'turbine-dna') return 1.0 - smootherstep01(segment(p, 0.06, 0.88));
    return 0.0;
  }

  function computeTurbineBlend(dest, p) {
    if (frozen?.staticTurbine) return 1.0;
    if (dest === 'dna-turbine' || dest === 'mobius-turbine' || dest === 'turbine') return smootherstep01(segment(p, 0.08, 0.66));
    if (dest === 'turbine-dna') return 1.0 - smootherstep01(segment(p, 0.05, 0.68));
    if (dest === 'turbine-mobius') return 1.0 - smootherstep01(segment(p, 0.34, 0.86));
    return 0.0;
  }

  function computeTurbineVignette(dest, p) {
    if (frozen?.staticTurbine) return 1.0;
    // 卡片展开初期保持四周清晰可见，在侧栏淡入前让边角柔雾提前落稳，保证左右文字纯净暗底
    if (dest === 'dna-turbine' || dest === 'mobius-turbine' || dest === 'turbine') return smootherstep01(segment(p, 0.28, 0.78));
    if (dest === 'turbine-mobius') return 1.0 - smootherstep01(segment(p, 0.04, 0.54));
    if (dest === 'turbine-dna') return 1.0 - smootherstep01(segment(p, 0.04, 0.50));
    return 0.0;
  }

  function slotCompensate(refRect, curRect, refShiftNdc = [0, 0]) {
    if (!refRect || !curRect || !curRect.width || !curRect.height || !refRect.height) {
      return { focalScale: 1, shiftX: refShiftNdc[0] || 0, shiftY: refShiftNdc[1] || 0 };
    }
    const refCx = refRect.left + refRect.width * 0.5;
    const refCy = refRect.top + refRect.height * 0.5;
    const curCx = curRect.left + curRect.width * 0.5;
    const curCy = curRect.top + curRect.height * 0.5;
    return {
      focalScale: refRect.height / curRect.height,
      shiftX: (2 * (refCx - curCx) + refRect.width * (refShiftNdc[0] || 0)) / curRect.width,
      shiftY: (-2 * (refCy - curCy) + refRect.height * (refShiftNdc[1] || 0)) / curRect.height,
    };
  }

  function syncFrozenCanvasSize() {
    if (!frozen || lost) return false;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const nextW = Math.round(rect.width * ratio);
    const nextH = Math.round(rect.height * ratio);
    const changed = canvas.width !== nextW || canvas.height !== nextH ||
      Math.abs(rect.left - frozen.rect.left) > 0.5 || Math.abs(rect.top - frozen.rect.top) > 0.5 ||
      Math.abs(rect.width - frozen.rect.width) > 0.5 || Math.abs(rect.height - frozen.rect.height) > 0.5;
    if (!changed && !resized) return false;
    canvas.width = nextW;
    canvas.height = nextH;
    gl.uniform2f(uniforms.uFramePixels, canvas.width, canvas.height);
    gl.uniform2f(uniforms.uCssPixels, rect.width, rect.height);
    gl.uniform2f(uniforms.uGridOrigin, rect.left + rect.width / 2, rect.top + rect.height / 2);
    frozen.rect = rect.toJSON();
    frozen.aspect = canvas.width / canvas.height;
    gl.uniform1f(uniforms.uFrameAspect, frozen.aspect);
    resized = false;
    return true;
  }

  function dnaBend() {
    const { destination, progress } = frozen;
    if (destination === 'dna-mobius') return 1 - smoothstep01(segment(progress, 0, 0.5));
    return smoothstep01(segment(progress, 0.5, 1));
  }

  function drawMorphFrame(frameDt = 1 / 30) {
    const { flow, view, angles, bootPose, layered, progress, control } = frozen;
    const dest = frozen.destination;
    const turbine = frozen.staticTurbine;
    const liveMobius = frozen.liveReturn ? smoothstep01(segment(progress, LIVE_MOBIUS_START, 1)) : 0;

    if (dest === 'dna' || dest === 'turbine-dna') {
      const ease = motionPreference.matches ? 1 : 1 - Math.exp(-frameDt * 14);
      for (let i=0;i<finCount;i++) {
        const side=i<halfCount?'A':'B';
        const group=Math.floor(Math.min(i,finCount-1-i)/4);
        const goal=dnaFocus.keys.has(side+':'+group) ? 1 : 0;
        ledgerLift[i] += (goal-ledgerLift[i])*ease;
      }
    }
    if (turbine) {
      frozen.final = turbineRecords(frozen.turbineElapsed || 0, true, frameDt);
    } else if (dest === 'dna') {
      frozen.final = concurrentMorph(frozen.base, dnaTargetRecords(frozen.dnaSpin), progress);
    } else if (dest === 'turbine-dna') {
      frozen.final = turbineToDnaRecords(progress);
    } else if (dest === 'dna-mobius') {
      frozen.final = dnaToMobiusRecords(progress);
    } else if (dest === 'turbine-mobius') {
      frozen.final = turbineToMobiusRecords(progress);
    } else {
      frozen.final = enterArchiveRecords(progress, dest === 'dna-turbine' ? dnaTargetRecords(frozen.dnaSpin) : frozen.base);
    }

    if (control && progress > 0) {
      const [a, b] = control;
      frozen.final[b] = { ...frozen.final[b], center: frozen.final[a].center.slice() };
    }

    const form = currentForm();
    const returningDna = frozen.liveReturn && dest === 'dna-mobius';
    const dnaHold = dest === 'dna' ? smoothstep01(segment(progress, 0.56, 0.94))
      : dest === 'dna-mobius' || dest === 'dna-turbine' ? 1 - smoothstep01(segment(progress, 0, 0.28))
      : dest === 'turbine-dna' ? smoothstep01(segment(progress, 0.72, 1)) : 0;
    const ledgerSweep = dest === 'dna-mobius' ? 1 - smoothstep01(segment(progress, 0.48, 1))
      : (dest === 'dna' || dest === 'turbine-dna' || dest === 'dna-turbine') ? 1 : 0;
    // The optional ?dnaerr=new material follows the same daily handoff.
    const dnaError = DNA_ERROR_MODE * (returningDna ? dnaHold : Number(form === 'dna'));
    const data = new Float32Array(finCount * 12);
    for (const record of frozen.final) {
      const { role, slot } = forms.dna[record.id];
      // Distribute sixteen signal pairs among the rungs (32 of 240 slices).
      const signalPairs = 16;
      const bridge = role === 'bridge' ? 1 + Number(
        ((slot.group + 1) * signalPairs) % DNA.rungCount < signalPairs
      ) : 0;
      data.set([...record.center, bridge, ...record.orientation, ...record.size, record.materialMix], 12 * record.id);
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, morphBuffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);

    const turboCam = computeTurbineCamera(dest, progress);
    const turboBlend = computeTurbineBlend(dest, progress);
    const turboVignette = computeTurbineVignette(dest, progress);
    gl.uniform1i(uniforms.uMorphPose, 1);
    gl.uniform1f(uniforms.uLiveMobiusMix, liveMobius);
    gl.uniform1f(uniforms.uTurbineBlend, turboBlend);
    gl.uniform1f(uniforms.uTurbineVignette, turboVignette);
    gl.uniform1i(uniforms.uHeroTex, 1);
    gl.uniform1i(uniforms.uArchiveBack, 2);
    gl.uniform1f(uniforms.uHeroTexReady, heroCardTexReady ? 1.0 : 0.0);
    const now = performance.now();
    const reduce = motionPreference.matches;
    const sceneTime = reduce ? 0 : frozenSceneTime(now);
    updateDenied(now);
    const rawDenied = deniedOverride ?? readDenied();
    let effectiveDenied = rawDenied;
    if (dest === 'dna-turbine' || dest === 'turbine-dna') {
      effectiveDenied = turboBlend;
    } else if (turbine) {
      effectiveDenied = 1;
    } else if (dest === 'mobius-turbine' || dest === 'turbine') {
      effectiveDenied = Math.max(rawDenied, smootherstep01(segment(progress, 0.0, 0.28)));
    } else if (dest === 'turbine-mobius') {
      effectiveDenied = Math.max(0, 1 - smootherstep01(segment(progress, 0.42, 0.92)));
    } else if (returningDna) {
      effectiveDenied = Math.min(rawDenied, 1 - liveMobius);
    }
    gl.uniform1f(uniforms.uDnaError, dnaError);
    gl.uniform1f(uniforms.uDnaHold, dnaHold);
    gl.uniform1f(uniforms.uReading, turbine ? pickup.read : 0);
    gl.uniform1f(uniforms.uLedgerSweep, ledgerSweep);
    gl.uniform1f(uniforms.uDnaBend, dnaError ? dnaBend() : 0);
    gl.uniform1f(uniforms.uDnaShareA, dnaShare.a);
    gl.uniform1f(uniforms.uDnaShareB, dnaShare.b);
    gl.uniform1f(uniforms.uDenied, effectiveDenied);
    gl.uniform1f(uniforms.uDeniedSweep, deniedSweep);
    gl.uniform1f(uniforms.uTime, sceneTime);
    if (frozen.liveReturn) {
      gl.uniform1f(uniforms.uSpin, reduce ? 0 : spin);
      gl.uniform1f(uniforms.uDisorder, disorder);
      gl.uniform1f(uniforms.uAlign, amount(slot.dataset.verify) * 0.5);
      gl.uniform1f(uniforms.uDeform, deformParam);
      gl.uniform1f(uniforms.uDeformMix, deformMix);
    }
    gl.uniform1fv(uniforms['uPulseT[0]'], pulseTimes);
    gl.uniform1fv(uniforms['uPulseO[0]'], pulseOrigins);
    gl.uniform1fv(uniforms['uPulseGreen[0]'], pulseGreen);
    gl.uniform1f(uniforms.uStaticPulse, reduce ? staticPulse : 0);
    gl.uniform2f(uniforms.uActiveFin, -2, 0);
    const ringEnvelope = start => Math.max(0, 1 - (now - (start ?? -Infinity)) / 700) ** 2;
    gl.uniform1f(uniforms.uRingPulse, ringEnvelope(frozen.pulseStart));
    gl.uniform1f(uniforms.uGreenRingPulse, ringEnvelope(frozen.greenPulseStart));

    // 全视口画布与日常/DNA 槽位间做精确屏幕投影补偿，消除切页首尾视口切换时的缩放跳变
    let nonTurbineRefRect = frozen.rect;
    if (dest === 'mobius-turbine' || dest === 'turbine' || dest === 'dna-turbine') {
      nonTurbineRefRect = frozen.sourceRect;
    } else if (dest === 'turbine-mobius' || dest === 'turbine-dna') {
      // The CSS reference follows the current window, including resizes in the archive.
      // After the handoff the actual canvas becomes the reference again.
      if (rotating && progress > 0) {
        const target = returnFrame?.getBoundingClientRect();
        if (target?.height) nonTurbineRefRect = target;
      }
    }
    const comp = slotCompensate(nonTurbineRefRect, frozen.rect, frozen.shift);
    const nonTurbineFocal = focal * comp.focalScale;
    const dailyAspect = (nonTurbineRefRect && nonTurbineRefRect.height > 0)
      ? nonTurbineRefRect.width / nonTurbineRefRect.height
      : frozen.aspect;

    const originalRadius = Math.hypot(...view) || 1;
    const camRadius = mixNumber(originalRadius, 475, turboCam);
    const elevNow = Math.asin(Math.max(-1, Math.min(1, view[1] / originalRadius)));
    const azimuth = Math.atan2(view[0], view[2]) * (1 - turboCam);
    const elev = elevNow + ((TUNE.turbineCamElev ?? 67) * degrees - elevNow) * turboCam;
    const roll = angles[2] + ((TUNE.turbineRoll ?? -8) * degrees - angles[2]) * turboCam;
    const camFrom = [
      camRadius * Math.cos(elev) * Math.sin(azimuth),
      camRadius * Math.sin(elev),
      camRadius * Math.cos(elev) * Math.cos(azimuth),
    ];
    const dailyView = liveMobius > 0 ? dailyCamera(dailyAspect, 1) : camFrom;
    const camNow = camFrom.map((value, i) => mixNumber(value, dailyView[i], liveMobius));
    gl.uniform3f(uniforms.uCamera, ...camNow);
    const turbineShiftY = -2 * (TUNE.turbineDrop ?? 0);
    let shiftX = comp.shiftX * (1 - turboCam);
    let shiftY = mixNumber(comp.shiftY, turbineShiftY, turboCam);
    camNow.lens = mixNumber(nonTurbineFocal, focalTurbine, turboCam);
    // Only follow the edges while the file is moving. The closest corner depends
    // on the slot, the viewport aspect and the angle of the turning plate.
    if (turbine && pickup.progress > 0 && pickup.progress < 1 && archiveAperture) {
      const {rect,aspect} = frozen;
      const corners = [[0.5,-0.5,0.5],[0.5,0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5]]
        .map(local=>projectFinCenter(morphPoint(pickup.id,local),camNow,[0,0],aspect,rect))
        .filter(Boolean);
      const reach = smoothstep01(segment(pickup.progress,0.1,0.38));
      const top = Math.min(...corners.map(p=>p.y-rect.top));
      const left = Math.min(...corners.map(p=>p.x-rect.left));
      const right = Math.max(...corners.map(p=>p.x-rect.left));
      const margin = (rect.width-archiveAperture)/2;
      const over = n => n<=0 ? 0 : n<12 ? n*n/24 : n-6;
      shiftY -= reach*2*over(0.19*rect.height-top)/rect.height;
      shiftX += reach*2*(over(margin-left)-over(right+margin-rect.width))/rect.width;
    }
    gl.uniform2f(uniforms.uCameraShift,
      mixNumber(shiftX, comp.shiftX + 2 * (TUNE.shiftX || 0) / frozen.rect.width, liveMobius),
      mixNumber(shiftY, comp.shiftY - 2 * (TUNE.shiftY || 0) / frozen.rect.height, liveMobius));
    gl.uniform3f(uniforms.uAngles, mixNumber(angles[0], dailyPitch(sceneTime), liveMobius),
      angles[1] * (1 - liveMobius), roll * (1 - liveMobius));
    gl.uniform1f(uniforms.uFocal, camNow.lens);
    // 时长页及其进出变形强制启用分层画家排序，确保长按满圈（uDenied=1）进入时烟熏磨砂玻璃透光与叠层仍完整生效。
    const turbinePath = turbine || dest === 'dna-turbine' || dest === 'turbine-dna' || dest === 'mobius-turbine' || dest === 'turbine' || dest === 'turbine-mobius' || turboBlend > 0.001;
    const blendLayers = turbinePath || (returningDna && liveMobius > 0 ? effectiveDenied < 0.98 || deniedSweep < 1 : layered);
    paintFrame(flow, camNow, angles, bootPose[1], bootPose[0], blendLayers && dnaError < 1);
    // Project the printed edge from the same pose, lens and canvas used for this frame.
    let archiveProjection;
    if (turbine && pickup.read > 0 && pickup.id === pickup.pending && heroCardActiveMeta) {
      const side = pickup.id < outerCount ? -1 : 1;
      const rect = archiveAperture ? frozen.rect : canvas.getBoundingClientRect();
      const project = local => projectFinCenter(morphPoint(pickup.id, local),camNow,[shiftX,shiftY],frozen.aspect,rect);
      let edge = project([0.5,side*0.5,0.18]);
      let bounds;
      if (edge && pickup.progress === 1) {
        const corners = [];
        for (const face of [-0.5,0.5]) for (const end of [-0.5,0.5]) {
          const point = project([face,end,0.18]);
          if (point && side*point.x > side*edge.x) edge = point;
          corners.push(project([face,end,0.5]),project([face,end,-0.5]));
        }
        if (corners.every(Boolean)) {
          const xs = corners.map(p=>p.x), ys = corners.map(p=>p.y);
          bounds = {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
        }
      }
      if (edge && (pickup.progress !== 1 || bounds)) archiveProjection = {
        x:edge.x, y:edge.y, side, bounds, progress:pickup.read, id:heroCardActiveMeta.id, ...heroCardCell
      };
    }
    if (archiveProjection || projectedCard) {
      projectedCard = Boolean(archiveProjection);
      slot.dispatchEvent(new CustomEvent('rhine-archive-projection', {detail:archiveProjection}));
    }
    if (form === 'dna' && progress === 1) {
      const points=[];
      for (const rec of frozen.final) {
        const entry=forms.dna[rec.id];
        if (entry.role!=='bridge') continue;
        const pos=projectFinCenter(rec.center,camNow,[shiftX,shiftY],frozen.aspect,frozen.rect);
        if (pos) points.push({...pos,key:entry.slot.side+':'+entry.slot.group});
      }
      slot.dispatchEvent(new CustomEvent('rhine-ledger-projection',{detail:points}));
    }
    syncMorphControls();
    if (currentForm() === 'mobius') slot.dispatchEvent(new Event('rhine-fin-projection'));
  }

  function frozenSceneTime(now) {
    return phase + (now - frozen.clockStart) / 1000;
  }

  function scrub(progress) {
    if (!frozen) diagnostics().freeze();
    if (!Number.isFinite(progress)) throw new TypeError('Progress must be finite');
    pauseMorph();
    return seekMorph(progress);
  }

  function seekMorph(progress) {
    frozen.staticTurbine = false;
    frozen.progress = segment(progress, 0, 1);
    drawMorphFrame();
    return frozen.progress;
  }

  function pauseMorph() {
    if (!frozen) return;
    cancelAnimationFrame(frozen.animation);
    frozen.animation = 0;
  }

  function playMorph() {
    if (!frozen) diagnostics().freeze();
    if (frozen.animation) return;
    if (frozen.staticTurbine) {
      const origin = performance.now() - (frozen.turbineElapsed || 0) * 1000;
      function spin(now) {
        frozen.turbineElapsed = Math.max(frozen.turbineElapsed || 0, (now - origin) / 1000);
        drawMorphFrame();
        frozen.animation = requestAnimationFrame(spin);
      }
      frozen.animation = requestAnimationFrame(spin);
      return;
    }
    let previous = performance.now();
    function advance(now) {
      const elapsed = Math.max(0, Math.min(morphFrameMs, now - previous));
      previous = now;
      const p = seekMorph(frozen.progress + frozen.direction * elapsed / morphDuration);
      const hasDistance = frozen.direction > 0 ? p < 1 : p > 0;
      frozen.animation = hasDistance ? requestAnimationFrame(advance) : 0;
    }
    frozen.animation = requestAnimationFrame(advance);
  }

  function rotateByQuaternion(q, v) {
    const t = cross3(q, v).map(value => 2 * value);
    const u = cross3(q, t);
    return v.map((value, i) => value + q[3] * t[i] + u[i]);
  }

  function morphPoint(id, local) {
    const record = frozen?.final[id];
    if (!record) return null;
    const scaled = local.map((value, i) => value * record.size[i]);
    const offset = rotateByQuaternion(record.orientation, scaled);
    const point = record.center.map((value, i) => value + offset[i]);
    if (currentForm() !== 'dna' || forms.dna[id].role === 'bridge') return point;
    const t = scaled[2] / DNA_STRAND_SPEED;
    const section = rotateByQuaternion(record.orientation, [scaled[0], scaled[1], 0]);
    const bent = rotAxis(record.center.map((value, i) => value + section[i]), DNA_AXIS, t * DNA.sweep)
      .map((value, i) => value - DNA_AXIS[i] * t * DNA.length);
    const bend = dnaBend();
    return point.map((value, i) => mixNumber(value, bent[i], bend));
  }

  function activeAnchor(id) {
    const point = frozen?.final[id]?.center;
    if (!point) return null;
    const { view, shift, aspect } = frozen;
    return projectFinCenter(point, view, shift, aspect, canvas.getBoundingClientRect());
  }

  function projectFinCenter(point, camera, shift, aspect, rect) {
    if (!rect.width || !rect.height) return null;
    const back = norm3(camera);
    const right = norm3(cross3([0, 1, 0], back));
    const up = cross3(back, right);
    const depth = Math.hypot(...camera) - dot3(point, back);
    if (depth < 20 || depth > 6000) return null;
    return {
      x: rect.left + (1 + shift[0] + dot3(point, right) * (camera.lens ?? focal) / aspect / depth) * rect.width / 2,
      y: rect.top + (1 - shift[1] - dot3(point, up) * (camera.lens ?? focal) / depth) * rect.height / 2,
      depth,
    };
  }

  function measureMorph() {
    const { records, projection: color } = readFrozenFrame(frozen.rect);
    const { newData, stride } = captureProbes({ shadow: true, compare: false });
    const shadow = [];
    for (let id = 0; id < finCount; id++) {
      const offset = id * referencePoints.length * stride;
      shadow.push({
        id: newData[offset + 3],
        center: Array.from(newData.subarray(offset, offset + 3)),
        orientation: Array.from(newData.subarray(offset + 4, offset + 8)),
        size: Array.from(newData.subarray(offset + 8, offset + 11)),
      });
    }
    return { color, records, shadow, order: frozen.layered ? Array.from(orderData) : identities.map(({ id }) => id) };
  }

  function penetrationDepth(a, b) {
    const delta = b.center.map((value, i) => value - a.center[i]);
    const support = (box, axis) =>
      box.axes.reduce((sum, v, i) => sum + box.half[i] * Math.abs(dot3(v, axis)), 0);
    const axes = [...a.axes, ...b.axes, ...a.axes.flatMap(x => b.axes.map(y => cross3(x, y)))];
    let depth = Infinity;
    for (const axis of axes) {
      const length = Math.hypot(...axis);
      if (length <= 1e-8) continue;
      const overlap = (support(a, axis) + support(b, axis) - Math.abs(dot3(delta, axis))) / length;
      if (overlap <= 0) return 0;
      depth = Math.min(depth, overlap);
    }
    return depth;
  }

  function collisionReport(records = frozen.final, details = false) {
    const epsilon = 0.0001;
    const boxes = records.map(({ center, orientation, size }) => {
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => rotateByQuaternion(orientation, axis));
      const half = size.map(value => value / 2);
      const extent = center.map((_, i) => axes.reduce((sum, axis, j) => sum + half[j] * Math.abs(axis[i]), 0));
      return { center, axes, half, extent };
    });
    const hits = [];
    const critical = [];
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const A = boxes[a], B = boxes[b];
        if (A.center.some((value, i) => A.extent[i] + B.extent[i] -
            Math.abs(value - B.center[i]) <= 0)) continue;
        const margin = penetrationDepth(A, B);
        if (margin <= 0) continue;
        const hit = { a, b, depth: margin, progress: frozen.progress, direction: frozen.direction };
        if (details && Math.abs(margin - epsilon) <= epsilon) critical.push({ a, b, margin });
        if (margin > epsilon) hits.push(hit);
      }
    }
    return details ? { hits, critical } : hits;
  }

  let morphSlider;
  let completedMobiusRotation = null;
  function syncMorphControls() {
    if (!morphSlider) return;
    morphSlider.value = frozen.progress;
    morphSlider.setAttribute('aria-valuetext', frozen.progress.toFixed(4));
  }

  function diagnostics() {
    const readUniform = name => uniforms[name] === null ? null : gl.getUniform(sceneProgram, uniforms[name]);
    const resume = () => {
      if (!frozen) return;
      pauseMorph();
      phase = frozenSceneTime(performance.now());
      frozen = null;
      deniedOverride = null;
      deniedTween = null;
      deniedSweep = 1;
      gl.uniform1i(uniforms.uPosePath, 0);
      gl.uniform1i(uniforms.uMorphPose, 0);
      gl.uniform1f(uniforms.uTurbineBlend, 0.0);
      gl.uniform1f(uniforms.uTurbineVignette, 0.0);
      resized = true;
      previousTime = performance.now();
      requestDraw();
    };
    function freeze({ yaw = frozen?.yaw ?? 0 } = {}) {
      if (!Number.isFinite(yaw)) throw new TypeError('yaw must be finite (degrees)');
      if (!lastCamera || lost || !visible || document.hidden || resized) {
        throw new Error('Wait for a visible daily frame with stable canvas dimensions');
      }
      const rect = canvas.getBoundingClientRect().toJSON();
      if (frozen && (rect.width !== frozen.rect.width || rect.height !== frozen.rect.height)) {
        throw new Error('Canvas resized during capture; resume before freezing again');
      }
      if (!frozen) {
        const bootPose = readUniform('uBootPose');
        if (readUniform('uAssemble') !== 1 || bootPose[1] !== 0 ||
            retrieval || movingMenuFins.size > 0) {
          throw new Error('Wait for full assembly and close the ring menu before freezing');
        }
        completedMobiusRotation = null;
        frozen = {
          rect, sourceRect: rect, camera: Array.from(readUniform('uCamera')), destination: 'mobius-turbine',
          angles: Array.from(readUniform('uAngles')), bootPose: Array.from(bootPose),
          flow: readUniform('uFlow'), layered: readUniform('uLayered'),
          shift: Array.from(readUniform('uCameraShift')), aspect: readUniform('uFrameAspect'),
          progress: 0, yaw, direction: 1, animation: 0, turbineElapsed: 0, dnaSpin: 0,
          clockStart: performance.now(),
        };
        cancelAnimationFrame(frame);
        frame = 0;
      }

      try {
        const { camera: base, angles, bootPose, flow, layered } = frozen;
        const camera = rotAxis(base, [0, 1, 0], yaw * degrees);
        gl.uniform3f(uniforms.uCamera, ...camera);
        frozen.yaw = yaw;
        frozen.view = camera;
        gl.uniform1i(uniforms.uPosePath, 1);
        if (!frozen.base) {
          if (layered) sortFins(flow, camera, angles, bootPose[1], bootPose[0]);
          gl.uniform1i(uniforms.uLayered, Number(layered));
          frozen.base = readFrozenFrame(rect).records;
        }
        drawMorphFrame();
        const { records, order, projection } = readFrozenFrame(rect, frozen.records);
        frozen.records = records;
        return { rect, phase, yaw, progress: frozen.progress, order, records, projection };
      } catch (error) {
        resume();
        throw error;
      }
    }
    return {
      freeze,
      forms: () => structuredClone(forms),
      route: name => {
        const valid = ['dna-turbine', 'turbine', 'mobius-turbine', 'turbine-dna', 'turbine-mobius', 'dna-mobius', 'dna'];
        if (!valid.includes(name)) throw new RangeError('Unknown motif route: ' + name);
        if (!frozen) freeze();
        frozen.staticTurbine = false;
        frozen.destination = name;
        scrub(0);
        return name;
      },
      spinTurbine: (active = true) => {
        if (!frozen) freeze();
        pauseMorph();
        frozen.staticTurbine = Boolean(active);
        if (frozen.staticTurbine) {
          frozen.destination = 'mobius-turbine';
          frozen.progress = 1;
          playMorph();
        }
      },
      advanceTurbine: dt => {
        if (!frozen) freeze();
        frozen.turbineElapsed = (frozen.turbineElapsed || 0) + dt;
        drawMorphFrame();
      },
      advanceDna: dSpin => {
        if (!frozen) freeze();
        frozen.dnaSpin = (frozen.dnaSpin || 0) + dSpin;
        drawMorphFrame();
      },
      timing: () => ({ durationMs: morphDuration, maxFrameMs: morphFrameMs }),
      pose: id => structuredClone(frozen?.final?.[id] ?? frozen?.records?.[id]),
      scrub,
      step: (delta = 1 / 120) => scrub(frozen.progress + frozen.direction * delta),
      reverse: () => (frozen.direction *= -1),
      play: playMorph,
      pause: pauseMorph,
      reset: () => scrub(0),
      point: (id, local = [0, 0, 0]) => morphPoint(id, local),
      measure: measureMorph,
      collisions: () => collisionReport(),
      collisionDetails: records => collisionReport(records, true),
      state: () => {
        const pose = frozen ?? completedMobiusRotation;
        return pose && ({ destination: pose.destination, progress: pose.progress, direction: pose.direction });
      },
      turbine: turbineDiagnostics,
      resume,
    };
  }

  function dailyPitch(sceneTime) {
    return ((TUNE.camPitch ?? cameraPitch) + Math.sin(sceneTime * 0.11) * 3) * degrees;
  }

  function dailyCamera(frameAspect, intro) {
    const fit = interactive ? Math.min(1, (16 / 9) / frameAspect) : (16 / 9) / frameAspect;
    const camDist = (TUNE.camDist ?? cameraDistance) * (TUNE.zoom ?? 1);
    const camElev = (TUNE.camElev ?? 0) * degrees;
    const camera = [parallaxX * 40 * fit,
      (camDist * Math.tan(camElev) + (TUNE.camElev ? 0 : cameraHeight) + parallaxY * 24) * fit,
      (camDist + (1 - intro) * 300 - dolly) * fit];
    camera.shiftX = TUNE.shiftX || 0;
    camera.shiftY = TUNE.shiftY || 0;
    return camera;
  }

  function advanceFinMotion(dt, motionDt, denied, verify) {
    spin += motionDt * (Math.PI / 5 + verify * 1.4);
    disorder += (denied * 0.12 - disorder) * (1 - Math.exp(-dt * 3.2));
  }

  function draw(time) {
    frame = 0;
    if (frozen || !visible || lost || paused()) return;
    const reduce = motionPreference.matches;
    const clock = boot ? slot.dataset.bootClock : null;
    const [bootStart, assembleStart, assembleEnd, releaseAt] = clock ? clock.split(',').map(Number) : [];
    const bootTime = (time - bootStart) / 1000;
    const smooth = p => p * p * (3 - 2 * p);
    const gather = clock ? smooth(amount((bootTime - releaseAt) / 0.75)) : 1;
    const helixWeight = clock && !reduce ? 1 - amount((bootTime - assembleStart) / (assembleEnd - assembleStart)) : 0;
    if (reduce || document.documentElement.dataset.transition || slot.dataset.transition) {
      trembleMotion = null;
    }
    const activeMotion = Boolean(retrieval) || movingMenuFins.size > 0;
    const moving = !reduce && !helixWeight && time - lastPointer < 650;
    const elapsed = previousTime ? Math.max(0, time - previousTime) : 34;
    if (interactive && !clock && !reduce && !moving && !activeMotion && !resized && !deniedTween && !trembleMotion && elapsed < 1000 / 30 - 0.8) {
      requestDraw();
      return;
    }

    const dt = Math.min(elapsed, 100) / 1000;
    const motionDt = helixWeight ? 0 : clock && !reduce
      ? Math.min(dt, Math.max(0, bootTime - assembleEnd)) : dt;
    previousTime = time;
    const animatingDenied = Boolean(deniedTween);
    updateDenied(time);
    if (deniedTween) requestDraw();
    const denied = deniedOverride ?? readDenied();
    const verify = amount(slot.dataset.verify);
    const dissolveTarget = amount(slot.dataset.dissolve);
    dissolveSmooth += (dissolveTarget - dissolveSmooth) * (1 - Math.exp(-2.6 * dt));
    focusMix += (focusTargetMix - focusMix) * (reduce ? 1 : 1 - Math.exp(-7.0 * dt));
    selectMix += (selectTargetMix - selectMix) * (reduce ? 1 : 1 - Math.exp(-4.2 * dt));
    const displayFin = archiveIndex >= 0 ? archiveIndex : activeFin;
    const targetActive = displayFin >= 0 ? 1 - denied : 0;
    activeFinMix += (targetActive - activeFinMix) * (reduce ? 1 : 1 - Math.exp(-15.0 * dt));
    ringPulse *= Math.exp(-1.7 * dt);
    if (ringPulse < 0.002) ringPulse = 0;
    if (Math.abs(focusTargetMix - focusMix) > 0.004 || Math.abs(targetActive - activeFinMix) > 0.003) requestDraw();
    const dissolve = reduce || Math.abs(dissolveTarget - dissolveSmooth) < 0.002 ? dissolveTarget : dissolveSmooth;
    const nextState = [denied.toFixed(3), deniedSweep.toFixed(3), verify.toFixed(3), dissolveTarget.toFixed(3), staticPulse,
      focusParam, focusTargetMix, selectParam, selectTargetMix, displayFin, activeFinMix.toFixed(3), deformParam, deformMix].join('/');
    if (menu) {
      advanceRetrieval(performance.now(), reduce);
      const expanded = (archiveIndex >= 0 || !!retrieval) && menuRect?.wide;
      if (expanded && (canvas.clientWidth !== innerWidth || canvas.clientHeight !== Math.round(innerHeight * .9))) resized = true;
      if (readingViewport !== !!expanded) {
        readingViewport = !!expanded;
        resized = true;
      }
    }
    if (reduce && !resized && !animatingDenied && styleState === nextState && !archiveDirty && !movingMenuFins.size) return;

    if (resized) {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      // Reserve overscan once. Keep the original slot and its interaction area stable.
      const width = readingViewport ? innerWidth : slot.clientWidth;
      const height = readingViewport ? Math.round(innerHeight * 0.9) : slot.clientHeight;
      if (menu) Object.assign(canvas.style, readingViewport
        ? { position:'absolute', left:'50%', top:'50%', transform:'translate(-50%,-50%)',
            width:width+'px', height:height+'px' }
        : { position:'', left:'', top:'', transform:'', width:'100%', height:'100%' });
      if (!width || !height) return;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      gl.uniform2f(uniforms.uFramePixels, canvas.width, canvas.height);
      gl.uniform2f(uniforms.uCssPixels, width, height);
      resized = false;
    }

    if (reduce) {
      parallaxX = 0;
      parallaxY = 0;
      pulseTimes.fill(-99);
      phase = Math.max(phase, 1.35);
      disorder = denied * 0.12;
      dolly = verify * 70;
    } else {
      if (clock) phase = Math.max(phase, 1.35);
      phase += motionDt;
      advanceFinMotion(dt, motionDt * (1 - intercept), denied, verify);
      const damping = 1 - Math.exp(-(moving ? 3 : 2.2) * dt);
      parallaxX += ((moving ? pointerX : 0) - parallaxX) * damping;
      parallaxY += ((moving ? -pointerY : 0) - parallaxY) * damping;
      dolly += (verify * 70 - dolly) * (1 - Math.exp(-dt * 2));
    }

    const intro = (1 - Math.cos(Math.PI * Math.min(1, phase / 1.35))) / 2;
    const frameAspect = canvas.width / canvas.height;
    const sceneTime = reduce ? 0 : phase;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !canvas.height || !canvas.width ||
        (readingViewport && (!slot.clientWidth || !slot.clientHeight))) return;
    gl.uniform2f(uniforms.uGridOrigin, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    gl.uniform1f(uniforms.uFrameAspect, frameAspect);
    const camera = dailyCamera(readingViewport ? slot.clientWidth / slot.clientHeight : frameAspect, intro);
    camera.lens = focal;
    if (readingViewport) {
      // Keep the extraction gap behind the sheet, including on ultrawide displays.
      const span = Math.min(slot.clientWidth * 2.2, innerHeight * 2.5,
        Math.max(innerHeight * 2.15, (innerWidth - menuRect.right) * 3.35));
      const zoom = span / slot.clientWidth;
      const center = menuRect.right + span * 0.294;
      camera.shiftX += readingMix * (center - bounds.left - bounds.width / 2);
      camera.lens *= slot.clientHeight / bounds.height * mixNumber(1, zoom, readingMix);
    }
    if (trembleMotion) {
      const { start, duration, amplitude, cycles } = trembleMotion;
      const progress = Math.max(0, (time - start) / duration);
      if (progress >= 1) {
        trembleMotion = null;
      } else {
        const decay = amplitude * Math.exp(-1.5 * progress);
        const angle = 2 * Math.PI * cycles * progress;
        camera.shiftX += decay * Math.sin(angle);
        camera.shiftY += 0.4 * decay * Math.sin(angle + 0.35) * Math.min(1, progress * 20, (1 - progress) * 20);
      }
    }
    const grantTime = clock && slot.dataset.bootGrant ? (time - Number(slot.dataset.bootGrant)) / 1000 : -1;
    const angles = [dailyPitch(sceneTime), (-(1 - intro) * 32) * degrees, 0];
    const currentFlow = flow;
    lastCamera = camera; lastAngles = angles; lastFlow = currentFlow; lastAspect = frameAspect;
    lastDissolve = dissolve;
    if (menu) updateMenuFins(bounds, camera, dt, reduce);
    gl.uniform3f(uniforms.uCamera, ...camera);
    gl.uniform2f(uniforms.uCameraShift, 2 * camera.shiftX / bounds.width, -2 * camera.shiftY / bounds.height);
    gl.uniform3f(uniforms.uAngles, ...angles);
    gl.uniform1f(uniforms.uFocal, camera.lens);
    gl.uniform1f(uniforms.uTime, sceneTime);
    gl.uniform1f(uniforms.uSpin, reduce ? 0 : spin);
    gl.uniform1f(uniforms.uFlow, currentFlow);
    gl.uniform1f(uniforms.uAssemble, intro);
    gl.uniform1f(uniforms.uDenied, denied);
    gl.uniform2f(uniforms.uErrorFins, -2, -2);
    gl.uniform1f(uniforms.uDeniedSweep, deniedSweep);
    gl.uniform1f(uniforms.uVerify, verify);
    gl.uniform1f(uniforms.uAlign, verify * 0.5);
    gl.uniform1f(uniforms.uDisorder, disorder);
    gl.uniform1f(uniforms.uDissolve, dissolve);
    gl.uniform3f(uniforms.uBootPose, gather, helixWeight, grantTime);
    gl.uniform1fv(uniforms['uPulseT[0]'], pulseTimes);
    gl.uniform1fv(uniforms['uPulseO[0]'], pulseOrigins);
    gl.uniform1fv(uniforms['uPulseGreen[0]'], pulseGreen);
    gl.uniform1f(uniforms.uStaticPulse, reduce ? staticPulse : 0);
    gl.uniform1f(uniforms.uFocus, focusParam);
    gl.uniform1f(uniforms.uFocusMix, focusMix);
    gl.uniform1f(uniforms.uDeform, deformParam);
    gl.uniform1f(uniforms.uDeformMix, deformMix);
    gl.uniform1f(uniforms.uSelect, selectParam);
    gl.uniform1f(uniforms.uSelectMix, selectMix);
    gl.uniform2f(uniforms.uActiveFin, displayFin, activeFinMix);
    gl.uniform1f(uniforms.uRingPulse, ringPulse);
    gl.uniform1f(uniforms.uGreenRingPulse, ringPulse);
    gl.uniform1f(uniforms.uDnaError, 0);
    gl.uniform1f(uniforms.uDnaHold, 0);
    gl.uniform1f(uniforms.uReading, readingMix);
    gl.uniform1f(uniforms.uLedgerSweep, reduce ? 0 : ledgerPreview);
    gl.uniform1i(uniforms.uShadow, 0);
    gl.uniform1i(uniforms.uHeroTex, 1);
    gl.uniform1i(uniforms.uArchiveBack, 2);
    gl.uniform1f(uniforms.uHeroTexReady, 0.0);
    gl.uniform1f(uniforms.uTurbineBlend, 0.0);
    gl.uniform1f(uniforms.uTurbineVignette, 0.0);
    gl.uniform1f(uniforms.uDnaShareA, dnaShare.a);
    gl.uniform1f(uniforms.uDnaShareB, dnaShare.b);

    dailyProjection = intro === 1 && helixWeight === 0 && lastDissolve === 0 ? {
      bounds, sceneTime, spin: reduce ? 0 : spin, align: verify * 0.5, disorder,
      selectParam, selectMix, deformParam, deformMix,
      pulseTimes: pulseTimes.slice(), pulseOrigins: pulseOrigins.slice(),
    } : null;
    paintFrame(currentFlow, camera, angles, helixWeight, gather, denied < 0.98 || deniedSweep < 1);
    if (interactive) slot.dispatchEvent(new Event('rhine-fin-projection'));
    styleState = nextState;
    if (slot.dataset.rhine3d !== 'ready') showModel(true);
    if (!reduce) requestDraw();
  }

  if (interactive) window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || motionPreference.matches) return;
    pointerX = 2 * event.clientX / window.innerWidth - 1;
    pointerY = 2 * event.clientY / window.innerHeight - 1;
    lastPointer = performance.now();
  }, { passive: true, signal:lifetime.signal });

  function triggerPulse({ source } = {}) {
    if (!visible || lost || paused() || slot.dataset.bootClock) return;
    // 视觉脉冲仅用于日常环。
    if (source === 'hold' && currentForm() !== 'mobius') return;
    const green = source !== 'hold';
    if (frozen) {
      frozen.pulseStart = performance.now();
      if (green) frozen.greenPulseStart = frozen.pulseStart;
    }
    if (motionPreference.matches) {
      staticPulse = 1;
      clearTimeout(staticPulseTimeout);
      staticPulseTimeout = setTimeout(() => {
        staticPulse = 0;
        requestDraw();
      }, 700);
    } else {
      pulseOrigins[pulseSlot] = 0.25;
      pulseGreen[pulseSlot] = Number(green);
      pulseTimes[pulseSlot] = frozen ? frozenSceneTime(performance.now()) : phase;
      pulseSlot = (pulseSlot + 1) % pulseTimes.length;
    }
    requestDraw();
  }

  if (interactive) slot.addEventListener('rhine-pulse', triggerPulse,{signal:lifetime.signal});
  const resizeObserver = new ResizeObserver(() => {
    resized = true;
    if (frozen) {
      if (!paused() && syncFrozenCanvasSize() && visible) drawMorphFrame();
    } else if (visible && !lost && !paused()) {
      // A synchronous resize draw replaces the scheduled daily frame, never adds a second loop.
      cancelAnimationFrame(frame);
      draw(performance.now());
    } else {
      requestDraw();
    }
  });
  resizeObserver.observe(slot);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (frozen?.progress===1) {
      if (visible && !paused() && !lost) frozen.resumeDrawing?.();
      else cancelAnimationFrame(frozen.animation);
    } else requestDraw();
  });
  visibilityObserver.observe(slot);

  function rotAxis(v, axis, a) {
    const sN = Math.sin(a), cN = Math.cos(a);
    const d = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
    return [
      v[0] * cN + (axis[1] * v[2] - axis[2] * v[1]) * sN + axis[0] * d * (1 - cN),
      v[1] * cN + (axis[2] * v[0] - axis[0] * v[2]) * sN + axis[1] * d * (1 - cN),
      v[2] * cN + (axis[0] * v[1] - axis[1] * v[0]) * sN + axis[2] * d * (1 - cN)
    ];
  }
  const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; };
  const dot3 = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const cross3 = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

  function curvePointJS(t) {
    const s = Math.sin(t), c = Math.cos(t);
    const lobeRound = 1.0 / (1.0 + 0.15 * s * s);
    const crossGate = Math.exp(-(c * c) * 7.0);
    return [
      radius * c * lobeRound,
      radius * curveAspect * s * c * lobeRound,
      curveDepth * 0.32 * s * crossGate
    ];
  }

  const fract = x => x - Math.floor(x);
  function hash11(v) {
    const f = Math.fround;
    let p = fract(f(v * f(0.1031)));
    p = f(p * f(p + f(33.33)));
    return fract(f(p * f(p + p)));
  }

  // Match the center offsets in rl_finTransform for an assembled daily fin.
  function dailyFinCenter(id, t, pose) {
    const p = curvePointJS(t);
    const { sceneTime, selectParam, selectMix, deformParam, deformMix } = pose;
    const param = t / (2 * Math.PI);
    let pulse = 0;
    for (let i = 0; i < pose.pulseTimes.length; i++) {
      const age = sceneTime - pose.pulseTimes[i];
      if (age < 0 || age >= 3.7) continue;
      const front = fract(pose.pulseOrigins[i] + age * 0.32);
      const distance = fract(param - front + 0.5) - 0.5;
      const life = smoothstep01(Math.min(1, age / 0.05))
        * (1 - smoothstep01(Math.max(0, Math.min(1, (age - 3.05) / 0.4))));
      pulse += Math.exp(-distance * distance * 900) * life;
    }
    pulse = Math.min(pulse, 1.4);
    const selected = Math.min(Math.abs(param - selectParam), 1 - Math.abs(param - selectParam));
    const lift = pulse * 7 + selectMix * Math.exp(-selected * selected * 9000) * 26;
    const slide = parts[id * 4 + 2];
    if (!lift && !deformMix && !slide) return p;

    const ahead = curvePointJS(t + 0.002), behind = curvePointJS(t - 0.002);
    const tangent = norm3(ahead.map((value, i) => value - behind[i]));
    const normal = norm3(tangent.map((value, i) => Number(i === 2) - tangent[2] * value));
    const binormal = cross3(tangent, normal);
    const roll = t * 0.5 + pose.spin;
    const seed = hash11(Math.fround(Math.fround(id * Math.fround(1.618)) + Math.fround(4.7)));
    const phi = mixNumber(roll + 0.14 * Math.sin(2 * roll) + pulse * 1.3, Math.PI / 2, pose.align)
      + (seed - 0.5) * pose.disorder * 3 + Math.sin(sceneTime * 9 + seed * 40) * pose.disorder * 0.2;
    const w = normal.map((value, i) => Math.cos(phi) * value + Math.sin(phi) * binormal[i]);
    const h = cross3(tangent, w);
    const lean = 0.52 * Math.sin(phi);
    const tilted = tangent.map((value, i) => Math.cos(lean) * value + Math.sin(lean) * h[i]);
    const height = cross3(tilted, w);
    const along = dot3(binormal, tilted);
    const track = norm3(binormal.map((value, i) => value - tilted[i] * along));
    const offset = (fract(param - deformParam + 0.5) - 0.5) * Math.sqrt(DEFORM.sigma);
    const deform = deformMix * Math.exp(-offset * offset);
    return p.map((value, i) =>
      value + track[i] * slide + height[i] * (lift + deform * DEFORM.push) + tilted[i] * deform * offset * DEFORM.tangent);
  }

  function paramScreen(param, atRest = false) {
    if (!Number.isFinite(param) || lost || !visible || document.hidden || resized) return null;
    const id = Math.round(fract(param) * finCount) % finCount;
    if (!atRest && frozen) return activeAnchor(id);
    if (!dailyProjection) return null;

    const { bounds } = dailyProjection;
    const t = 2 * Math.PI * fract((id + lastFlow) / finCount);
    let point = atRest ? curvePointJS(t) : dailyFinCenter(id, t, dailyProjection);
    point = rotAxis(point, [0, 0, 1], lastAngles[2]);
    point = rotAxis(point, [1, 0, 0], lastAngles[0]);
    point = rotAxis(point, [0, 1, 0], lastAngles[1]);
    const shift = [2 * lastCamera.shiftX / bounds.width, -2 * lastCamera.shiftY / bounds.height];
    const projected = projectFinCenter(point, lastCamera, shift, lastAspect, bounds);
    const i = id * 4;
    if (projected && !atRest) projected.extension = Math.min(1, Math.abs(parts[i + 2]) / previewTravel);
    const menuMix = atRest ? 0 : menuFins[i + 2];
    if (!projected || !menuMix) return projected;

    // The shader mixes world positions before perspective division.
    const arc = 4 * menuMix * (1 - menuMix);
    const depth = mixNumber(projected.depth, lastMenuDepth, menuMix) - arc * 60;
    const originX = bounds.left + bounds.width / 2 + lastCamera.shiftX;
    const originY = bounds.top + bounds.height / 2 + lastCamera.shiftY;
    const source = (1 - menuMix) * projected.depth;
    const dock = menuMix * lastMenuDepth;
    const rise = arc * 32 * lastCamera.lens * bounds.height / 2;
    return {
      x: originX + ((projected.x - originX) * source + (menuFins[i] - bounds.width/2) * dock) / depth,
      y: originY + ((projected.y - originY) * source + (menuFins[i+1] - bounds.height/2) * dock - rise) / depth,
      depth,
    };
  }

  function setFocusParam(param, on) {
    focusParam = ((param % 1) + 1) % 1;
    focusTargetMix = on === false ? 0 : 1;
    requestDraw();
  }

  function pulseParam(param) {
    if (!visible || lost || slot.dataset.bootClock) return;
    pulseOrigins[pulseSlot] = ((param % 1) + 1) % 1;
    pulseGreen[pulseSlot] = 1;
    pulseTimes[pulseSlot] = frozen ? frozenSceneTime(performance.now()) : phase;
    pulseSlot = (pulseSlot + 1) % pulseTimes.length;
    requestDraw();
  }

  function paramFor(index, total) {
    const n = Math.max(1, Number(total) || 1);
    const i = Math.max(0, Math.min(n - 1, Number(index) || 0));
    return ((i + 0.5) / n + 0.25) % 1;
  }

  let rotating = false;

  function rotate(targetOverride) {
    if (rotating || !lastCamera || lost || !visible || document.hidden ||
        document.documentElement.hasAttribute('data-startup') || slot.dataset.bootClock ||
        (!frozen && (phase < 1.35 || resized ||
          retrieval || movingMenuFins.size > 0))) return null;

    // 环心在白色页面之间切换，时钟从两页进入档案并原路返回。
    const form = currentForm();
    const target = targetOverride ?? ({ mobius: 'dna', dna: 'mobius' })[form];
    const route = {
      mobius: { dna: 'dna', turbine: 'mobius-turbine' },
      dna: { mobius: 'dna-mobius', turbine: 'dna-turbine' },
      turbine: { dna: 'turbine-dna', mobius: 'turbine-mobius' },
    }[form]?.[target];
    if (!route) return null;
    const controls = diagnostics();
    const start = performance.now();
    rotating = true;
    try {
      // Route scrubbing cancels the outgoing idle frame before queuing this route.
      if (route === 'dna-turbine') frozen.sourceRect = frozen.rect;
      controls.route(route);
    } catch (error) {
      rotating = false;
      throw error;
    }
    const pose = frozen;
    pose.liveReturn = target === 'mobius';
    const spinStart = pose.turbineElapsed + morphDuration / 2000;
    // 仅时长档案使用暗幕。
    slot.dataset.rhineTarget = target;
    slot.setAttribute('data-rhine-rotating', '');
    let lastForm = currentForm();
    let lastSelection = selectParam;
    let lastFocus = focusParam;
    let lastPaint = start;
    const deadline = start + morphDuration;
    // Complete at the same deadline even when the browser stops delivering frames.
    const completion = setTimeout(finish, Math.ceil(Math.max(0, deadline - performance.now())));

    function endRotation() {
      clearTimeout(completion);
      rotating = false;
      slot.removeAttribute('data-rhine-rotating');
    }

    function finish() {
      if (pose.progress === 1) return;
      cancelAnimationFrame(pose.animation);
      advance(deadline);
    }

    pose.resumeDrawing = ()=>{
      cancelAnimationFrame(pose.animation);
      lastPaint = performance.now()-34;
      pose.animation = requestAnimationFrame(advance);
    };
    function advance(frameTime) {
      if ((!visible || paused()) && pose.progress===1) return;
      if (lost || frozen !== pose) {
        endRotation();
        return;
      }
      const now = Math.max(frameTime, performance.now());
      const progress = now >= deadline ? 1 : segment(now - start, 0, morphDuration);
      const finishing = pose.progress < 1 && progress === 1;
      const isActiveMorph = pose.progress < 1;
      const needsFullFps = isActiveMorph || (pose.staticTurbine && archiveAnimating);
      if (!finishing && !needsFullFps && now - lastPaint < 1000 / 30 - 0.8) {
        pose.animation = requestAnimationFrame(advance);
        return;
      }
      const dt = Math.max(0.001, (now - lastPaint) / 1000);
      lastPaint = now;
      if (pose.liveReturn && !motionPreference.matches) {
        const dailyDenied = deniedOverride ?? readDenied();
        advanceFinMotion(dt, dt, dailyDenied, amount(slot.dataset.verify));
      }
      if (resized) syncFrozenCanvasSize();
      const selectionChanged = lastSelection !== selectParam || selectMix !== selectTargetMix ||
        lastFocus !== focusParam || focusMix !== focusTargetMix;
      if (selectionChanged) {
        lastSelection = selectParam;
        lastFocus = focusParam;
        selectMix = selectTargetMix;
        focusMix = focusTargetMix;
        gl.uniform1f(uniforms.uSelect, selectParam);
        gl.uniform1f(uniforms.uSelectMix, selectMix);
        gl.uniform1f(uniforms.uFocus, focusParam);
        gl.uniform1f(uniforms.uFocusMix, focusMix);
      }
      if (pose.progress < 1) {
        seekMorph(progress);
        if (progress === 1) {
          endRotation();
          // The page observer now restores the smaller ledger slot. Its resize
          // notification may arrive after the next frame projects the guide.
          if (route === 'turbine-dna') resized = true;
          if (target === 'mobius') {
            completedMobiusRotation = { destination: pose.destination, progress: pose.progress, direction: pose.direction };
            controls.resume();
          }
          if (target === 'turbine') {
            // Continue from the spin phase used by the final morph frame.
            pose.turbineElapsed = spinStart;
            pose.staticTurbine = true;
          }
        }
      } else {
        if (pose.staticTurbine) pose.turbineElapsed = spinStart + (now - start - morphDuration) / 1000;
        if (target === 'dna' && !motionPreference.matches) {
          if (dnaFocus.lock && dnaFocus.on) {
            const [side,g] = dnaFocus.keys.values().next().value.split(':');
            const phase = ((Number(g)*3+1)/(DNA.rungCount*3-1)-0.5)*DNA.sweep;
            const delta = (side==='A'?1:-1)*1.32 - phase - pose.dnaSpin;
            pose.dnaSpin += Math.atan2(Math.sin(delta),Math.cos(delta)) * (1-Math.exp(-dt*5));
          } else pose.dnaSpin += DNA.spinRate * dt * (1 - intercept) * (dnaFocus.on ? 0.12 : 1);   // 选中游戏时降到 12% 慢巡航，不停死
        }
        drawMorphFrame(dt);
      }
      const form = currentForm();
      if (lastForm !== form) {
        lastForm = form;
        slot.dispatchEvent(new Event('rhine-form-change'));
      }
      if (frozen === pose && (pose.progress<1 || (visible && !paused() &&
          (!motionPreference.matches || finishing || resized)))) pose.animation = requestAnimationFrame(advance);
    }
    pose.animation = requestAnimationFrame(advance);
    return target;
  }

  requestDraw();
  return {
    canvas, setDenied, tremble, form: currentForm, finReadout,
    setIntercept(value) { intercept = amount(value); if (!frozen) requestDraw(); },
    denied: () => ({ value: deniedOverride ?? readDenied(), sweep: deniedSweep }),
    ...(interactive && entryParams.length ? { rotate, previewLedger } : {}),
    param: paramFor,
    paramScreen,
    focusAt: setFocusParam,
    anchor: activeAnchor,
    finCount,
    previewMetric,
    pulse: triggerPulse,
    // 项目页面（rhine-orbit.js / app.js）在用的入口，Gemini 那版没带过来
    selectAt: function (param, on) {
      const next = on === false || param == null || !Number.isFinite(Number(param))
        ? -1 : finId(((Number(param) % 1) + 1) % 1);
      if (next !== activeFin) {
        activeFin = next;
        archiveDirty = true;
      }
      requestDraw();
    },
    clearSelect: function () {
      if (activeFin !== -1) {
        activeFin = -1;
        archiveDirty = true;
      }
      selectTargetMix = 0;
      requestDraw();
    },
    focus: function (index, total, on) { setFocusParam(paramFor(index, total), on); },
    clearFocus: function () { focusTargetMix = 0; requestDraw(); },
    setDailyFins,
    pulseFin(param, done = true, firstComplete = false) {
      if (motionPreference.matches || currentForm() !== 'mobius') return;
      const anchor = finId(param), start = performance.now();
      acknowledgements.set(anchor, {start, sign: done ? 1 : -1});
      if (!done) dailyScan = null;
      else if (firstComplete) dailyScan = {anchor, start:start+170};
      requestDraw();
    },
    pulseAt: function (index, total) { pulseParam(paramFor(index, total)); },
    pulseLedger(key) { pulseKey=key; ledgerPulseAt=performance.now(); },
    setLedgerFocus(items, lock=false) {
      const keys = new Set((items || []).map(item => `${item.side}:${item.group}`));
      dnaFocus = { on: keys.size > 0, keys, lock };
      requestDraw();
    },
    getLedgerFocus() { return { on: dnaFocus.on, keys: [...dnaFocus.keys] }; },
    setLedgerDraft(key) {
      draftKey = key;
      requestDraw();
    },
    setLedgerRungs(items) {
      const list = (items || []).filter(item => item && !item.preview && Number.isFinite(item.group));
      const amounts=new Map();
      for (const item of list) {
        const key=item.side+':'+item.group;
        amounts.set(key,(amounts.get(key)||0)+Math.max(0,Number(item.amount)||0));
      }
      const max=Math.max(1e-6,...amounts.values());
      dnaRungAmount=new Map([...amounts].map(([key,n])=>[key,n/max]));
      requestDraw();
    },
    getLedgerRungs() { return [...dnaRungAmount.entries()]; },
    setLedgerShare(a, b) {
      const total = Math.max(1e-6, (Number(a) || 0) + (Number(b) || 0));
      dnaShare = { a: (Number(a) || 0) / total, b: (Number(b) || 0) / total };
      resized = true;
      requestDraw();
    },
    setTimeFault(on) {
      timeFault = !!on;
      requestDraw();
      heroStreamDirty = true;
    },
    setArchiveAperture(width) { if (archiveAperture !== width) { archiveAperture = width; requestDraw(); } },
    releaseArchiveCard() {
      pickup.releasing = pickup.id >= 0;
      requestDraw();
    },
    setArchiveTurn(target, drag = false) {
      inspection.from = inspection.angle;
      inspection.target = target;
      inspection.drag = drag;
      inspection.elapsed = 0;
      archiveAnimating = true;
      requestDraw();
    },
    setTurbineSectors(outerWeights, innerWeights) {
      turbineSectors.outer = buildTurbineSectorLayout('outer', outerWeights);
      turbineSectors.inner = buildTurbineSectorLayout('inner', innerWeights);
      requestDraw();
    },
    highlightTurbineSector(role, index, sectors, meta = null) {
      requestDraw();
      const layout = turbineSectors[role];
      if (!layout || index < 0 || index >= layout.count) {
        turbineHighlight = [0, 0];
        heroCardMeta = null;
        return;
      }
      const offset = role === 'inner' ? outerCount : 0;
      turbineHighlight = [offset + layout.bounds[index], offset + layout.bounds[index + 1]];
      if (meta) {
        heroCardMeta = meta;
        heroStreamDirty = true;
      }
    },
    ...(menu ? { setMenuFrame } : {}),
    ...(interactive && entryParams.length ? { diagnostics } : {}),
  };
};

window.RhineMotif = {mount:mountRhineMotif};
try {
  Object.assign(window.RhineMotif, mountRhineMotif({boot:true}));
} catch (error) {
  console.warn('三维画布初始化失败，切换至平面模式', error);
}
