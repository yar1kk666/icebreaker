// Icebreaker web demo: the game's boat, ice floes, fracture and waves, ported to three.js.
// Coordinates match the game: the bow looks toward -Z, the boat sails toward -Z.
(() => {
  const tr = (k, ...a) => (window.SiteI18n ? SiteI18n.t(k) : k).replace(/\{(\d)\}/g, (m, i) => a[i]);
  const canvas = document.getElementById('sea');
  if (!canvas || !window.THREE) return;
  const T = window.THREE;
  const $ = (id) => document.getElementById(id);
  const hud = { zone: $('hud-zone'), dist: $('hud-dist'), ice: $('hud-ice'), peng: $('hud-peng'), hint: $('hint') };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { canvas.hidden = true; return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(52, 1, 0.3, 200);
  scene.fog = new T.Fog(0xe9f7fc, 38, 105);

  // ---------- Palette (Palette in Assets.swift) ----------
  const P = {
    snow: 0xfafaf6, ice: 0xb8e2f6, wood: 0xb07046, woodDark: 0x804e32, cream: 0xfaeed6,
    red: 0xde564c, glass: 0x466082, iron: 0x606470, fresh: 0x96d4f2, smoke: 0xececf0,
    black: 0x2c303e, white: 0xfafaf8, orange: 0xfa963c, eye: 0x18181e, blush: 0xfaaaaa,
  };
  const mat = (c, r = 0.85) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: 0, flatShading: true });
  const M = {
    snow: mat(P.snow, 0.7), side: mat(P.ice, 0.35), fresh: mat(P.fresh, 0.12),
    wood: mat(P.wood, 0.8), woodDark: mat(P.woodDark, 0.8), cream: mat(P.cream, 0.9), red: mat(P.red, 0.7),
    glass: mat(P.glass, 0.2), iron: mat(P.iron, 0.4),
    black: mat(P.black, 0.6), white: mat(P.white, 0.7), orange: mat(P.orange, 0.6), eye: mat(P.eye, 0.2), blush: mat(P.blush, 0.9),
  };

  // ---------- Light ----------
  const hemi = new T.HemisphereLight(0xe4f4fb, 0x2f7a90, 1.5);
  const sun = new T.DirectionalLight(0xfff3df, 2.4);
  scene.add(hemi, sun, sun.target);
  const lantern = new T.PointLight(0xffd690, 0, 18, 1.4);
  scene.add(lantern);

  // ---------- Waves (Balance.Waves + WaveField.swift) ----------
  const WAVES = [
    [0.15, 1.0, 9.0, 0.42, 0.0], [-0.45, 1.0, 6.3, 0.28, 1.7], [0.6, 1.0, 4.4, 0.2, 3.1],
    [-0.9, 0.5, 3.1, 0.12, 4.4], [0.95, 0.3, 2.3, 0.08, 0.8],
  ].map(([dx, dz, L, w, ph]) => {
    const l = Math.hypot(dx, dz), k = 2 * Math.PI / L;
    return { dx: dx / l, dz: dz / l, k, om: Math.sqrt(9.81 * k) * 0.8, w, ph };
  });
  const AMP_BY_ZONE = [0.14, 0.2, 0.27, 0.3, 0.36, 0.42];
  const ZONES = [[0, tr('Quiet Bay')], [300, tr('Ice Fields')], [900, tr('Pack Ice')], [1800, tr('Polar Night')], [2800, tr('Ice Giants')], [4000, tr('North Pole')]];
  let time = 0, amp = 0.2;
  function wave(x, z) {
    let h = 0, gx = 0, gz = 0;
    for (const w of WAVES) {
      const a = w.k * (w.dx * x + w.dz * z) - w.om * time + w.ph;
      h += w.w * Math.sin(a);
      const c = w.w * w.k * Math.cos(a);
      gx += w.dx * c; gz += w.dz * c;
    }
    return [h * amp, gx * amp, gz * amp];
  }

  const f = (n) => n.toFixed(5);
  const waveGLSL = WAVES.map(w =>
    `{ float a = ${f(w.k)} * dot(vec2(${f(w.dx)}, ${f(w.dz)}), p) - ${f(w.om)} * uTime + ${f(w.ph)};
       h += ${f(w.w)} * sin(a); g += vec2(${f(w.dx)}, ${f(w.dz)}) * (${f(w.w * w.k)} * cos(a)); }`).join('\n');
  const waveFn = `
    uniform float uTime; uniform float uAmp;
    float waves(vec2 p, out vec2 g) { float h = 0.0; g = vec2(0.0); ${waveGLSL} g *= uAmp; return h * uAmp; }`;

  // Water: same look as Water.metal (deep turquoise, Fresnel sky, sun glints, sparse foam).
  const waterUniforms = {
    uTime: { value: 0 }, uAmp: { value: 0.2 }, uNight: { value: 0 },
    uSky: { value: new T.Vector3(0.91, 0.97, 0.99) }, uFog: { value: new T.Vector2(38, 105) },
  };
  const waterMat = new T.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: `${waveFn}
      varying vec3 vW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 g; wp.y += waves(wp.xz, g);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `${waveFn}
      uniform float uNight; uniform vec3 uSky; uniform vec2 uFog;
      varying vec3 vW;
      vec2 ripples(vec2 p, float t, out float crest) {
        float a1 = dot(p, vec2(0.83, 0.55)) * 4.6 - t * 3.1;
        float a2 = dot(p, vec2(-0.6, 0.8)) * 6.3 - t * 3.7 + 1.3;
        float a3 = dot(p, vec2(0.2, -0.98)) * 8.1 - t * 4.4 + 2.1;
        float a4 = dot(p, vec2(-0.95, -0.3)) * 11.0 - t * 5.0 + 0.4;
        crest = 0.5 + 0.5 * (sin(a1) + sin(a2) + sin(a3) + sin(a4)) * 0.25;
        return (vec2(0.83, 0.55) * 4.6 * cos(a1) + vec2(-0.6, 0.8) * 6.3 * cos(a2)
              + vec2(0.2, -0.98) * 8.1 * cos(a3) + vec2(-0.95, -0.3) * 11.0 * cos(a4)) * 0.0045;
      }
      void main() {
        vec2 g; float h = waves(vW.xz, g);
        float rc; vec2 rg = ripples(vW.xz, uTime, rc);
        vec3 n = normalize(vec3(-(g.x + rg.x), 1.0, -(g.y + rg.y)));
        vec3 v = normalize(cameraPosition - vW);
        float crest = clamp(h / (max(uAmp, 0.001) * 1.1) * 0.5 + 0.5, 0.0, 1.0);
        vec3 deep = mix(vec3(0.05, 0.36, 0.47), vec3(0.01, 0.09, 0.15), uNight);
        vec3 body = mix(vec3(0.15, 0.57, 0.67), vec3(0.03, 0.19, 0.27), uNight);
        vec3 col = mix(deep, body, 0.35 + 0.5 * crest);
        float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
        vec3 skyRef = mix(vec3(0.82, 0.92, 0.97), vec3(0.12, 0.2, 0.34), uNight);
        col = mix(col, skyRef, clamp(fres * 0.7, 0.0, 1.0));
        vec3 l = normalize(vec3(-0.42, 0.84, 0.36));
        float glint = pow(clamp(dot(n, normalize(l + v)), 0.0, 1.0), 400.0) * 0.8 * (1.0 - uNight);
        float steep = length(g);
        float foam = smoothstep(0.8, 0.96, crest) * smoothstep(0.16, 0.3, steep) * smoothstep(0.2, 0.65, rc);
        col = mix(col, vec3(0.92, 0.97, 0.99), foam * 0.75);
        col += glint;
        float d = length(cameraPosition - vW);
        col = mix(col, uSky, smoothstep(uFog.x, uFog.y, d));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const water = new T.Mesh(new T.PlaneGeometry(180, 140, 90, 140).rotateX(-Math.PI / 2), waterMat);
  water.frustumCulled = false;
  scene.add(water);

  // ---------- Low-poly prism (MeshBuilder.prismWithOutline) ----------
  function geoFromTris(groups) {
    const pos = [], g = new T.BufferGeometry();
    let start = 0;
    groups.forEach((tris, mi) => {
      for (const t of tris) pos.push(...t);
      const count = tris.length; // number of vertices (each entry is one vertex)
      if (count) g.addGroup(start, count, mi);
      start += count;
    });
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  function tri(list, a, b, c, out) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-7) return;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) list.push(a, c, b); else list.push(a, b, c);
  }
  function prism(s) {
    const n = s.sides, step = 2 * Math.PI / n, outline = [];
    for (let i = 0; i < n; i++) {
      const a = i * step + (Math.random() * 0.5 - 0.25) * step;
      const r = 1 - Math.random() * s.irregularity;
      outline.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const top = [], sides = [], rimY = s.height - s.bevel;
    const C = [0, s.height + s.peak, 0];
    for (let i = 0; i < n; i++) {
      const o0 = outline[i], o1 = outline[(i + 1) % n];
      const t0 = [o0[0] * s.inset, s.height, o0[1] * s.inset], t1 = [o1[0] * s.inset, s.height, o1[1] * s.inset];
      const r0 = [o0[0], rimY, o0[1]], r1 = [o1[0], rimY, o1[1]];
      const b0 = [o0[0] * s.bottomScale, -s.depth, o0[1] * s.bottomScale], b1 = [o1[0] * s.bottomScale, -s.depth, o1[1] * s.bottomScale];
      const mx = (o0[0] + o1[0]) / 2, mz = (o0[1] + o1[1]) / 2;
      tri(top, C, t0, t1, [0, 1, 0]);
      tri(top, t0, t1, r1, [mx, 0.6, mz]); tri(top, t0, r1, r0, [mx, 0.6, mz]);
      tri(sides, r0, r1, b1, [mx, 0, mz]); tri(sides, r0, b1, b0, [mx, 0, mz]);
    }
    return { geo: geoFromTris([top, sides]), outline, spec: s };
  }

  // Floe kinds (Balance.floeKinds): radius, heightRatio, peak, fragments, weight, shake.
  const KINDS = [
    { r: [0.55, 0.85], h: 0.38, peak: 0.0, frag: [2, 3], weight: 0.42, shake: 0.0, slow: 0.04 },
    { r: [1.15, 1.65], h: 0.30, peak: 0.02, frag: [3, 5], weight: 0.36, shake: 0.05, slow: 0.2 },
    { r: [1.9, 2.7], h: 0.28, peak: 0.06, frag: [5, 7], weight: 0.16, shake: 0.15, slow: 0.38 },
    { r: [2.9, 3.8], h: 0.65, peak: 0.55, frag: [7, 10], weight: 0.06, shake: 0.35, slow: 0.62 },
  ];
  const VARIANTS = KINDS.map((k) => Array.from({ length: 5 }, () => {
    const berg = k.peak > 0.2;
    return prism({
      sides: berg ? 7 : 7 + (Math.random() * 3 | 0), irregularity: berg ? 0.3 : 0.25, height: k.h, depth: 0.45,
      bevel: berg ? 0.22 : 0.07, inset: berg ? 0.62 : 0.86, peak: k.peak, bottomScale: 0.85,
    });
  }));

  // ---------- Fracture (Fracture.swift): Voronoi cells by half-plane clipping ----------
  function clip(poly, nx, nz, d) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i], nxt = poly[(i + 1) % poly.length];
      const dc = nx * cur.p[0] + nz * cur.p[1] - d, dn = nx * nxt.p[0] + nz * nxt.p[1] - d;
      const cin = dc <= 0, nin = dn <= 0;
      if (cin) out.push(cur);
      if (cin !== nin) {
        const t = dc / (dc - dn);
        const I = [cur.p[0] + (nxt.p[0] - cur.p[0]) * t, cur.p[1] + (nxt.p[1] - cur.p[1]) * t];
        out.push(cin ? { p: I, cut: true } : { p: I, cut: cur.cut });
      }
    }
    return out;
  }
  function fracture(variant, pieces) {
    const s = variant.spec;
    const seeds = [];
    while (seeds.length < pieces) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.7;
      seeds.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const shards = [];
    const topY = s.height - s.bevel * 0.4, botY = -s.depth * 0.7;
    seeds.forEach((sd, i) => {
      let poly = variant.outline.map((p) => ({ p, cut: false }));
      seeds.forEach((o, j) => {
        if (i === j || poly.length < 3) return;
        const nx = o[0] - sd[0], nz = o[1] - sd[1];
        const mx = (o[0] + sd[0]) / 2, mz = (o[1] + sd[1]) / 2;
        poly = clip(poly, nx, nz, nx * mx + nz * mz);
      });
      if (poly.length < 3) return;
      let cx = 0, cz = 0;
      poly.forEach(({ p }) => { cx += p[0]; cz += p[1]; });
      cx /= poly.length; cz /= poly.length;
      const top = [], side = [], fresh = [];
      const peakY = topY + s.peak * Math.max(0, 1 - Math.hypot(cx, cz) / 0.6);
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length];
        const A = [a.p[0] - cx, a.p[1] - cz], B = [b.p[0] - cx, b.p[1] - cz];
        tri(top, [0, peakY, 0], [A[0], topY, A[1]], [B[0], topY, B[1]], [0, 1, 0]);
        const out = [(A[0] + B[0]) / 2, 0, (A[1] + B[1]) / 2];
        const list = a.cut ? fresh : side;
        tri(list, [A[0], topY, A[1]], [B[0], topY, B[1]], [B[0], botY, B[1]], out);
        tri(list, [A[0], topY, A[1]], [B[0], botY, B[1]], [A[0], botY, A[1]], out);
        tri(side, [0, botY, 0], [B[0], botY, B[1]], [A[0], botY, A[1]], [0, -1, 0]);
      }
      shards.push({ geo: geoFromTris([top, side, fresh]), cx, cz, size: Math.sqrt(poly.reduce((m, { p }) => Math.max(m, (p[0] - cx) ** 2 + (p[1] - cz) ** 2), 0)) });
    });
    return shards;
  }

  // ---------- Ship (ShipModel.swift, with apply(levels:)) ----------
  const DECK = [[-0.4, 0.53, -0.95], [0.4, 0.53, -0.95], [0, 0.53, -1.4], [-0.42, 0.53, 1.25], [0.42, 0.53, 1.25], [0, 0.53, 1.6]];
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const cyl = (h, r, seg = 10) => new T.CylinderGeometry(r, r, h, seg);
  const lampMat = new T.MeshBasicMaterial({ color: 0xd9c48a });
  function buildShip() {
    const root = new T.Group(), body = new T.Group();
    root.add(body);
    const own = { hull: mat(P.wood, 0.8), stripe: mat(P.red, 0.7), sail: mat(P.cream, 0.9), flag: mat(P.red, 0.8), ram: mat(0x966446, 0.5) };
    function add(geo, m, p, opts = {}, parent = body) {
      const e = new T.Mesh(geo, m);
      e.position.set(p[0], p[1], p[2]);
      if (opts.yaw) e.rotation.y = opts.yaw;
      if (opts.rx) e.rotation.x = opts.rx;
      if (opts.rz) e.rotation.z = opts.rz;
      parent.add(e);
      return e;
    }
    add(box(1.5, 0.75, 2.9), own.hull, [0, 0.12, 0.3]);
    add(box(1.06, 0.75, 1.06), own.hull, [0, 0.12, -1.15], { yaw: Math.PI / 4 });
    add(box(1.56, 0.14, 2.96), own.stripe, [0, 0.02, 0.3]);
    add(box(1.1, 0.14, 1.1), own.stripe, [0, 0.02, -1.15], { yaw: Math.PI / 4 });
    add(box(1.3, 0.06, 2.7), M.woodDark, [0, 0.5, 0.32]);
    add(box(1.0, 0.72, 0.95), M.cream, [0, 0.86, 0.55]);
    add(box(1.18, 0.12, 1.12), M.red, [0, 1.27, 0.55]);
    const windows = [-0.25, 0.25].map((x) => add(box(0.28, 0.24, 0.04), M.glass, [x, 0.95, 0.06]));
    const chimney = add(cyl(0.75, 0.17), M.red, [0, 1.6, 0.75]);
    add(cyl(0.12, 0.2), M.woodDark, [0, 0.38, 0], {}, chimney);
    const chimney2 = add(cyl(0.6, 0.13), M.red, [0, 1.5, 1.05]);
    add(cyl(0.1, 0.16), M.woodDark, [0, 0.3, 0], {}, chimney2);
    add(cyl(2.3, 0.05, 6), M.woodDark, [0, 1.6, -0.45]);
    const sail = add(box(1.25, 1.1, 0.05), own.sail, [0, 1.75, -0.38]);
    const flag = add(box(0.4, 0.2, 0.02), own.flag, [0.2, 2.65, -0.45]);
    for (const x of [-0.77, 0.77]) add(new T.TorusGeometry(0.13, 0.05, 6, 12), M.red, [x, 0.3, 0.9], { yaw: Math.PI / 2 });
    const ramPlate = add(box(1.13, 0.5, 1.13), own.ram, [0, 0.08, -1.2], { yaw: Math.PI / 4 });
    const ramSpike = add(new T.ConeGeometry(0.18, 0.6, 8), M.iron, [0, 0.1, -2.05], { rx: -Math.PI / 2 });
    // Red fuel cans on deck (Fuel Tank upgrade).
    const canRed = mat(0xd6342c, 0.5);
    const sacks = [[-0.4, 0.72, -0.55], [0.4, 0.72, -0.55], [0, 0.72, -0.88]].map((p, i) => {
      const can = add(box(0.3, 0.38, 0.17), canRed, p, { yaw: i * 0.4 });
      const handle = new T.Mesh(box(0.16, 0.05, 0.05), canRed); handle.position.set(-0.04, 0.22, 0); can.add(handle);
      const capM = new T.Mesh(cyl(0.06, 0.035, 8), mat(0xf0c83c, 0.4)); capM.position.set(0.1, 0.21, 0); can.add(capM);
      return can;
    });
    const netDrum = add(cyl(0.9, 0.16), mat(0xd6be8c, 1), [0, 0.68, 1.45], { rz: Math.PI / 2 });
    const crane = new T.Group();
    crane.position.set(0.55, 0.55, 1.3);
    body.add(crane);
    add(cyl(1.0, 0.05, 6), M.woodDark, [0, 0.5, 0], {}, crane);
    add(box(0.06, 0.06, 1.0), M.woodDark, [0.25, 1.0, -0.2], { yaw: 0.6 }, crane);
    add(new T.SphereGeometry(0.12, 8, 6), M.red, [0.5, 0.75, -0.5], {}, crane);
    add(cyl(0.6, 0.04, 6), M.woodDark, [0, 0.8, -1.55]);
    const lamp = add(box(0.22, 0.22, 0.22), lampMat, [0, 1.15, -1.55]);
    // --- Version 2.0: upgrades rebuild the boat (same parts as ShipModel.swift) ---
    const ironLight = mat(0xaab2c0, 0.3);
    const knives = [-1, 1].map((sd) => add(box(0.07, 0.42, 1.25), ironLight, [sd * 0.62, 0.08, -1.35], { yaw: sd * 0.5 }));
    const drill = new T.Group();
    drill.position.set(0, 0.12, -1.75);
    body.add(drill);
    const drillCone = new T.Mesh(new T.ConeGeometry(0.46, 1.35, 10), ironLight);
    drillCone.rotation.x = -Math.PI / 2;
    drillCone.position.z = -0.62;
    drill.add(drillCone);
    for (let i = 0; i < 14; i++) {
      const t = i / 14, r = 0.46 * (1 - t * 0.92) + 0.05, a = t * 4.5 * Math.PI;
      const tooth = new T.Mesh(box(0.16, 0.09, 0.2), M.iron);
      tooth.position.set(Math.cos(a) * r, Math.sin(a) * r, -0.05 - t * 1.15);
      tooth.rotation.z = a;
      drill.add(tooth);
    }
    const saws = [-1, 1].map((sd) => {
      const g = new T.Group();
      g.position.set(sd * 0.86, 0.18, -0.95);
      body.add(g);
      const disc = new T.Mesh(cyl(0.06, 0.46, 16), ironLight);
      disc.rotation.z = Math.PI / 2;
      g.add(disc);
      for (let j = 0; j < 10; j++) {
        const a = j / 10 * Math.PI * 2;
        const tooth = new T.Mesh(box(0.07, 0.14, 0.14), M.iron);
        tooth.position.set(0, Math.cos(a) * 0.5, Math.sin(a) * 0.5);
        tooth.rotation.x = a;
        g.add(tooth);
      }
      return g;
    });
    const armor = [-1, 1].map((sd) => add(box(0.08, 0.5, 2.3), M.iron, [sd * 0.79, 0.16, 0.35]));
    const rails = [-1, 1].map((sd) => add(box(0.06, 0.26, 2.4), mat(0xf0f0ec, 0.6), [sd * 0.64, 0.66, 0.3]));
    const bridge = new T.Group();
    bridge.position.set(0, 1.33, 0.32);
    body.add(bridge);
    add(box(0.86, 0.42, 0.46), M.cream, [0, 0.21, 0], {}, bridge);
    add(box(0.98, 0.09, 0.58), M.red, [0, 0.46, 0], {}, bridge);
    add(box(0.7, 0.14, 0.04), M.glass, [0, 0.26, -0.24], {}, bridge);
    const chimney3 = add(cyl(0.7, 0.12), M.red, [-0.38, 1.42, 1.0]);
    add(cyl(0.1, 0.15), M.woodDark, [0, 0.35, 0], {}, chimney3);
    const brass = mat(0xe2b250, 0.3);
    // Stern propellers (engine 3+: one, 7+: two), slightly larger and half above the waterline.
    const turbines = [], props = [];
    for (const x of [0, -0.42, 0.42]) {
      const holder = new T.Group();
      holder.position.set(x, 0.06, 1.88);
      body.add(holder);
      const fan = new T.Group();
      holder.add(fan);
      fan.add(new T.Mesh(new T.SphereGeometry(0.11, 8, 6), brass));
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * Math.PI * 2;
        const blade = new T.Mesh(box(0.12, 0.38, 0.035), brass);
        blade.position.set(Math.sin(a) * 0.19, Math.cos(a) * 0.19, 0);
        blade.rotation.set(0, 0.5, -a);
        fan.add(blade);
      }
      turbines.push(holder);
      props.push(fan);
    }
    const magnet = new T.Group();
    magnet.position.set(0.75, 0.62, -0.75);
    crane.add(magnet);
    magnet.add(new T.Mesh(box(0.5, 0.12, 0.14), M.red));
    for (const x of [-0.2, 0.2]) {
      const leg = new T.Mesh(box(0.12, 0.34, 0.14), M.red); leg.position.set(x, -0.2, 0); magnet.add(leg);
      const tip = new T.Mesh(box(0.13, 0.1, 0.15), ironLight); tip.position.set(x, -0.4, 0); magnet.add(tip);
    }
    let spinAngle = 0;
    const ship = { root, body, windows, sail, flag, lamp, chimneyTop: new T.Vector3(0, 2.0, 0.75), levels: {}, size: 1 };
    ship.animate = (dt, speed) => {
      spinAngle += dt * (4 + speed * 2.2);
      drill.rotation.z = spinAngle * 2.2;
      saws[0].rotation.x = spinAngle * 3; saws[1].rotation.x = -spinAngle * 3;
      props.forEach((p) => { p.rotation.z = spinAngle * 3; });
    };
    ship.apply = (levels = {}) => {
      const lv = (id) => Math.max(0, Math.min(10, levels[id] || 0));
      ship.levels = { ...levels };
      const hull = lv('hull');
      own.hull.color.set(hull >= 7 ? 0xf4f0e8 : hull >= 3 ? 0x466e8c : P.wood);
      own.hull.roughness = hull >= 7 ? 0.5 : 0.8;
      own.stripe.color.set(hull >= 3 && hull < 7 ? 0xfae6be : P.red);
      const engine = lv('engine');
      own.sail.color.set(engine <= 2 ? P.cream : engine <= 5 ? P.red : engine <= 8 ? 0x5a96d2 : 0xf4c850);
      own.flag.color.set(engine >= 3 && engine <= 5 ? P.cream : P.red);
      chimney2.visible = engine >= 5;
      chimney.scale.y = engine >= 8 ? 1.25 : 1;
      ship.chimneyTop.y = engine >= 8 ? 2.1 : 2.0;
      const ram = lv('ram');
      ramPlate.visible = ram >= 1;
      ramSpike.visible = ram >= 6 && ram < 8;
      ramPlate.scale.setScalar(1 + ram * 0.025);
      knives.forEach((k) => { k.visible = ram >= 4; });
      drill.visible = ram >= 8;
      saws.forEach((g) => { g.visible = ram >= 10; });
      armor.forEach((a) => { a.visible = hull >= 3; });
      rails.forEach((r) => { r.visible = hull >= 7; });
      bridge.visible = hull >= 10;
      chimney3.visible = engine >= 8;
      turbines[0].visible = engine >= 3 && engine < 7;
      turbines[1].visible = turbines[2].visible = engine >= 7;
      magnet.visible = lv('nets') >= 8;
      // The boat grows with hull and ram: up to about 1.5x.
      ship.size = 1 + hull * 0.032 + ram * 0.022;
      root.scale.setScalar(ship.size);
      own.ram.color.set(ram >= 8 ? 0xaab4c4 : ram >= 4 ? P.iron : 0x966446);
      [1, 4, 7].forEach((th, i) => { sacks[i].visible = lv('bunker') >= th; });
      netDrum.visible = lv('nets') >= 1;
      crane.visible = lv('nets') >= 5;
    };
    ship.apply({});
    return ship;
  }
  const ship = buildShip();
  const boat = ship.root, body = ship.body, sail = ship.sail, flag = ship.flag, lamp = ship.lamp, windows = ship.windows;
  scene.add(boat);
  const deckUsed = DECK.map(() => false);

  // ---------- Penguin (Creatures.swift) ----------
  const sphere = new T.SphereGeometry(0.5, 10, 8);
  function penguin() {
    const g = new T.Group();
    const part = (m, p, s, rot) => { const e = new T.Mesh(sphere, m); e.position.set(...p); e.scale.set(...s); if (rot) e.rotation.set(...rot); g.add(e); return e; };
    part(M.black, [0, 0.3, 0], [0.42, 0.55, 0.4]);
    part(M.white, [0, 0.27, -0.09], [0.32, 0.44, 0.26]);
    part(M.black, [0, 0.64, 0], [0.3, 0.28, 0.3]);
    part(M.white, [0, 0.63, -0.08], [0.22, 0.18, 0.16]);
    for (const x of [-0.06, 0.06]) {
      part(M.eye, [x, 0.67, -0.15], [0.04, 0.05, 0.04]);
      part(M.blush, [x * 1.7, 0.6, -0.13], [0.05, 0.03, 0.03]);
    }
    const beak = new T.Mesh(new T.ConeGeometry(0.04, 0.12, 6), M.orange);
    beak.position.set(0, 0.62, -0.19); beak.rotation.x = -Math.PI / 2; g.add(beak);
    for (const x of [-0.09, 0.09]) {
      part(M.orange, [x, 0.03, -0.06], [0.1, 0.05, 0.16]);
      part(M.black, [x * 2.3, 0.33, 0], [0.07, 0.3, 0.16], [0, 0, x > 0 ? 0.3 : -0.3]);
    }
    g.scale.setScalar(1.15);
    return g;
  }

  // ---------- Particles: powder and ice chips (instanced) ----------
  const MAXP = 260;
  const chipGeo = new T.TetrahedronGeometry(0.09);
  const chips = new T.InstancedMesh(chipGeo, new T.MeshStandardMaterial({ color: 0xf8fcff, roughness: 0.5, flatShading: true }), MAXP);
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  chips.frustumCulled = false;
  scene.add(chips);
  const parts = [];
  const dummy = new T.Object3D();
  function burst(x, y, z, count, power) {
    for (let i = 0; i < count && parts.length < MAXP; i++) {
      const a = Math.random() * 6.283, s = (0.8 + Math.random() * 2.2) * power;
      parts.push({ x, y, z, vx: Math.cos(a) * s, vy: 1.5 + Math.random() * 3 * power, vz: Math.sin(a) * s, life: 0, max: 0.7 + Math.random() * 0.7, sc: 0.6 + Math.random() * 1.4, r: Math.random() * 6 });
    }
  }

  // Smoke puffs from the chimney.
  const smokeGeo = new T.IcosahedronGeometry(0.22, 0);
  const smoke = Array.from({ length: 18 }, () => {
    const m = new T.Mesh(smokeGeo, new T.MeshStandardMaterial({ color: P.smoke, roughness: 1, flatShading: true, transparent: true, opacity: 0 }));
    m.visible = false; scene.add(m);
    return { m, life: 1, vx: 0, vz: 0 };
  });
  let smokeTimer = 0, smokeIdx = 0;

  // Snow.
  const SNOW = 420;
  const snowGeo = new T.BufferGeometry();
  const snowPos = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++) { snowPos[i * 3] = (Math.random() - 0.5) * 50; snowPos[i * 3 + 1] = Math.random() * 16; snowPos[i * 3 + 2] = -Math.random() * 60 + 14; }
  snowGeo.setAttribute('position', new T.BufferAttribute(snowPos, 3));
  const snowMat = new T.PointsMaterial({ color: 0xffffff, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false });
  const snow = new T.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  scene.add(snow);

  // Night sky: stars and aurora, kept far away and following the camera.
  const starGeo = new T.BufferGeometry();
  const starPos = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) { starPos[i * 3] = (Math.random() - 0.5) * 420; starPos[i * 3 + 1] = 12 + Math.random() * 90; starPos[i * 3 + 2] = -140; }
  starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
  const stars = new T.Points(starGeo, new T.PointsMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0.8, fog: false, depthWrite: false }));
  stars.frustumCulled = false;
  const auroraMat = new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform float uFade; varying vec2 vUv;
      void main(){
        float x = vUv.x * 9.0;
        float band = 0.42 + 0.14 * sin(x * 0.9 + uTime * 0.25) + 0.06 * sin(x * 2.3 - uTime * 0.4);
        float d = vUv.y - band;
        float curtain = smoothstep(0.0, 0.03, d) * exp(-d * 5.5) * step(0.0, d);
        float rays = 0.6 + 0.4 * sin(x * 7.0 + uTime * 0.8) * sin(x * 3.1 - uTime * 0.3);
        vec3 c = mix(vec3(0.25, 0.95, 0.65), vec3(0.45, 0.55, 1.0), smoothstep(0.0, 0.35, d));
        gl_FragColor = vec4(c * curtain * rays * 0.55 * uFade, 1.0);
      }`,
  });
  const aurora = new T.Mesh(new T.PlaneGeometry(420, 110), auroraMat);
  aurora.position.set(0, 40, -150);
  const sky = new T.Group();
  sky.add(stars, aurora);
  scene.add(sky);

  // Sky dome: one gradient that meets the fogged sea exactly at the horizon.
  const domeUniforms = { uTop: { value: new T.Vector3(0.62, 0.84, 0.93) }, uLow: { value: new T.Vector3(0.91, 0.97, 0.99) } };
  const dome = new T.Mesh(new T.SphereGeometry(165, 24, 12), new T.ShaderMaterial({
    uniforms: domeUniforms, side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uTop; uniform vec3 uLow; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(uLow, uTop, smoothstep(0.0, 0.45, vD.y)), 1.0); }',
  }));
  dome.renderOrder = -10;
  scene.add(dome);

  // ---------- Day and night (dark theme, or the Polar Night sea) ----------
  const DAY = { low: [0.914, 0.969, 0.988], top: [0.624, 0.839, 0.925] };
  const NIGHT = { low: [0.051, 0.184, 0.271], top: [0.012, 0.043, 0.086] };
  const heroEl = canvas.closest('.hero');
  let themeNight = 0, nightAmt = -1, nightTarget = 0;
  const cA = new T.Color(), cB = new T.Color();
  const mixc = (m, a, b, n) => m.lerpColors(cA.set(a), cB.set(b), n);
  function applyTheme() {
    // As in the game: the sea is only dark in the Polar Night zone, never because of the page's dark theme.
    themeNight = 0;
  }
  function setNight(n) {
    const low = DAY.low.map((v, i) => v + (NIGHT.low[i] - v) * n);
    const top = DAY.top.map((v, i) => v + (NIGHT.top[i] - v) * n);
    scene.fog.color.setRGB(low[0], low[1], low[2], T.SRGBColorSpace);
    waterUniforms.uSky.value.set(low[0], low[1], low[2]);
    domeUniforms.uLow.value.set(low[0], low[1], low[2]);
    domeUniforms.uTop.value.set(top[0], top[1], top[2]);
    waterUniforms.uNight.value = n;
    hemi.intensity = 1.5 - 0.65 * n;
    mixc(hemi.color, 0xe4f4fb, 0x8fb4d8, n);
    mixc(hemi.groundColor, 0x2f7a90, 0x0b2a3c, n);
    sun.intensity = 2.4 - 1.85 * n;
    mixc(sun.color, 0xfff3df, 0x9fb8ff, n);
    lantern.intensity = 28 * n;
    mixc(lampMat.color, 0xd9c48a, 0xffe296, n);
    windows.forEach((w) => { w.material = n > 0.5 ? lampMat : M.glass; });
    sky.visible = n > 0.02;
    auroraMat.uniforms.uFade.value = n;
    stars.material.opacity = 0.8 * n;
    snowMat.opacity = 0.75 + 0.15 * n;
    if (heroEl) heroEl.classList.toggle('is-night', n > 0.5);
  }

  // ---------- World state ----------
  const floes = [], shards = [], hops = [];
  let boatZ = 0, boatX = 0, targetX = 0, speed = 6, boatYaw = 0;
  let shipY = 0, shipVY = 0, shake = 0, broken = 0, rescued = 0;
  // The autopilot is only an attract mode: once the player steers, the boat obeys them alone.
  let everSteered = false;
  let lastInput = -1e9, nowS = 0, lastZone = -1, progressTick = 0;
  const isNarrow = () => canvas.clientWidth < 640;
  let steam = false, baseFov = 50;
  const keys = new Set();
  let heroSeen = true;
  const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  window.addEventListener('keydown', (e) => {
    if (!heroSeen || typing()) return;
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) { keys.add(e.code); kick(); e.preventDefault(); }
    if (e.code === 'Space' && document.activeElement === document.body) { if (!steam) window.icebreakerDemo?.setSteam(true); e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space' && steam) window.icebreakerDemo?.setSteam(false);
  });
  const floeTarget = () => (isNarrow() ? 34 : 48);
  // Channel between the shores: narrower on phones so the banks stay in frame.
  const SHORE_X = isNarrow() ? 9.6 : 13.2, STEER = SHORE_X - 2.6;

  function pickKind(dist) {
    const late = Math.min(1, dist / 2800);
    const w = KINDS.map((k, i) => k.weight * (i >= 2 ? 1 + late * 1.5 : 1));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i; }
    return 0;
  }
  function spawnFloe(z) {
    const ki = pickKind(-boatZ), k = KINDS[ki];
    const r = k.r[0] + Math.random() * (k.r[1] - k.r[0]);
    let x = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = (Math.random() - 0.5) * 2 * (SHORE_X - 1.6);
      if (!floes.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.4)) break;
    }
    const variant = VARIANTS[ki][Math.random() * VARIANTS[ki].length | 0];
    const mesh = new T.Mesh(variant.geo, [M.snow, M.side]);
    const ys = Math.max(r, 1.15);
    mesh.scale.set(r, ys, r);
    const yaw = Math.random() * 6.283;
    mesh.rotation.order = 'XZY'; // tilt in world axes, yaw in the floe's own frame
    scene.add(mesh);
    const fl = { mesh, x, z, r, ys, ki, variant, yaw, spin: (Math.random() - 0.5) * 0.08, peng: null };
    if ((ki === 1 || ki === 2) && Math.random() < 0.3) {
      fl.peng = penguin();
      fl.pengYaw = Math.random() * 6.283;
      scene.add(fl.peng);
    }
    mesh.userData.floe = fl;
    floes.push(fl);
  }
  for (let i = 0; i < floeTarget(); i++) {
    const z = -9 - Math.random() * 70;
    spawnFloe(z);
  }

  // ---------- Shores (generateShores in GameController.swift): snow banks with pines on both sides ----------
  const SHORE_STEP = 2.4;
  const shoreSnow = mat(P.snow, 1), shoreShade = mat(0xd6e0ee, 1);
  const bankGeos = Array.from({ length: 6 }, () => prism({ sides: 9, irregularity: 0.25, height: 0.45, depth: 0.6, bevel: 0.18, inset: 0.7, peak: 0.2, bottomScale: 1 }).geo);
  // One pine = one mesh with three material groups (needles, trunk, snow cap), like the game's tree prototype.
  const pineGeo = (() => {
    const parts = [
      [new T.CylinderGeometry(0.12, 0.12, 0.5, 6), 0.25, 1], [new T.ConeGeometry(0.65, 1.1, 7), 0.95, 0],
      [new T.ConeGeometry(0.48, 0.85, 7), 1.5, 0], [new T.ConeGeometry(0.24, 0.4, 7), 1.85, 2],
    ];
    const pos = [], nor = [], g = new T.BufferGeometry();
    for (let mi = 0; mi < 3; mi++) {
      const start = pos.length / 3;
      for (const [geo, y, m] of parts) {
        if (m !== mi) continue;
        const ni = geo.toNonIndexed(); ni.translate(0, y, 0);
        pos.push(...ni.attributes.position.array); nor.push(...ni.attributes.normal.array);
      }
      g.addGroup(start, pos.length / 3 - start, mi);
    }
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    return g;
  })();
  const pineMats = [mat(0x3e7868), mat(0x6e4c3a), shoreSnow];
  // A flat snow plain behind each line of banks, so the channel feels enclosed.
  const plains = [-1, 1].map((side) => {
    const m = new T.Mesh(box(60, 0.8, 140), shoreSnow);
    m.userData.side = side;
    scene.add(m);
    return m;
  });
  const shore = [];
  let shoreZ = 20;
  function clearShore() { for (const o of shore) scene.remove(o.m); shore.length = 0; }
  function fillShore(toZ) {
    while (shoreZ > toZ) {
      for (const side of [-1, 1]) {
        const r = 2.6 + Math.random() * 1.6, h = 0.8 + Math.random() * 0.9;
        const z = shoreZ - Math.random() * SHORE_STEP;
        const x = side * (SHORE_X + r * 0.72 + Math.random() * 0.8);
        const m = new T.Mesh(bankGeos[Math.random() * 6 | 0], [shoreSnow, shoreShade]);
        m.scale.set(r, r * 0.6 * h, r * 1.35);
        m.rotation.y = Math.random() * 6.28;
        m.position.set(x, 0.05, z);
        scene.add(m);
        shore.push({ m, z });
        if (Math.random() < 0.55) {
          const t = new T.Mesh(pineGeo, pineMats), sc = 0.8 + Math.random() * 0.6;
          t.scale.setScalar(sc);
          t.position.set(x + side * Math.random() * 1.2, (0.45 + 0.2) * r * 0.6 * h * 0.85, z);
          scene.add(t);
          shore.push({ m: t, z });
        }
        // Pines further back on the snow plain.
        if (Math.random() < 0.7) {
          const t = new T.Mesh(pineGeo, pineMats), sc = 1 + Math.random() * 0.7;
          t.scale.setScalar(sc);
          t.position.set(side * (SHORE_X + 5 + Math.random() * 14), 0.45, z - Math.random() * SHORE_STEP);
          scene.add(t);
          shore.push({ m: t, z });
        }
      }
      shoreZ -= SHORE_STEP;
    }
  }
  function updateShore() {
    fillShore(boatZ - 100);
    for (let i = shore.length - 1; i >= 0; i--) if (shore[i].z > boatZ + 22) { scene.remove(shore[i].m); shore.splice(i, 1); }
    for (const p of plains) p.position.set(p.userData.side * (SHORE_X + 33), 0.05, Math.round(boatZ) - 45);
  }
  fillShore(-100);

  function removeFloe(fl) {
    const i = floes.indexOf(fl);
    if (i >= 0) floes.splice(i, 1);
    scene.remove(fl.mesh);
    if (fl.peng && !fl.pengSaved) scene.remove(fl.peng);
  }

  function breakFloe(fl, fromBoat) {
    if (!floes.includes(fl)) return;
    const k = KINDS[fl.ki];
    const pieces = k.frag[0] + (Math.random() * (k.frag[1] - k.frag[0] + 1) | 0);
    const cy = Math.cos(fl.yaw), sy = Math.sin(fl.yaw);
    const base = fl.mesh.position;
    for (const s of fracture(fl.variant, pieces)) {
      const m = new T.Mesh(s.geo, [M.snow, M.side, M.fresh]);
      m.scale.set(fl.r, fl.ys, fl.r);
      const lx = s.cx * fl.r, lz = s.cz * fl.r;
      // three.js Y rotation: x' = x cos + z sin, z' = -x sin + z cos
      const wx = lx * cy + lz * sy, wz = -lx * sy + lz * cy;
      m.position.set(base.x + wx, base.y, base.z + wz);
      m.rotation.order = 'XZY';
      m.rotation.y = fl.yaw;
      scene.add(m);
      const len = Math.hypot(wx, wz) || 1;
      const push = 1.2 + Math.random() * 1.6;
      shards.push({
        m, x: m.position.x, z: m.position.z, y: base.y,
        vx: wx / len * push + (fromBoat ? (fl.x - boatX) * 0.6 : 0), vz: wz / len * push - (fromBoat ? speed * 0.35 : 0),
        vy: 0.6 + Math.random() * 1.0 + (fl.ki === 3 ? 0.6 : 0),
        yaw: fl.yaw, vyaw: (Math.random() - 0.5) * 1.6, tilt: [0, 0], tiltV: [(Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5],
        life: 0, sink: 2.6 + Math.random() * 1.2, r: s.size * fl.r,
      });
    }
    burst(fl.x, base.y + k.h * fl.r, fl.z, 10 + pieces * 5, 0.8 + fl.r * 0.35);
    if (fromBoat) { shake = Math.max(shake, 0.06 + k.shake); speed *= 1 - k.slow * 0.6; }
    if (fl.peng) rescue(fl);
    removeFloe(fl);
    broken++;
    hud.ice.textContent = broken;
    window.dispatchEvent(new CustomEvent('ib-break', { detail: { kind: fl.ki, total: broken, fromBoat } }));
    if (hud.hint) hud.hint.textContent = broken < 3 ? tr('Crack!') : rescued ? tr('Penguins love your boat') : tr('Keep smashing');
  }

  function rescue(fl) {
    const slot = deckUsed.indexOf(false);
    const from = fl.peng.position.clone();
    fl.pengSaved = true;
    if (slot < 0) {
      // Deck full: the penguin dives into the sea.
      hops.push({ p: fl.peng, from, to: from.clone().add(new T.Vector3((Math.random() - 0.5) * 3, -1.2, -1)), t: 0, dur: 0.8, slot: -1 });
      return;
    }
    deckUsed[slot] = true;
    hops.push({ p: fl.peng, from, t: 0, dur: 0.75, slot });
  }

  // ---------- Input ----------
  const ray = new T.Raycaster(), ndc = new T.Vector2(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3();
  function toNdc(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function steerTo() {
    if (ray.ray.intersectPlane(plane, hit)) { targetX = Math.max(-STEER, Math.min(STEER, hit.x)); lastInput = nowS; everSteered = true; }
  }
  canvas.addEventListener('pointerdown', (e) => {
    toNdc(e);
    const hits = ray.intersectObjects(floes.map((f) => f.mesh), false);
    if (hits.length) { breakFloe(hits[0].object.userData.floe, false); kick(); return; }
    steerTo(); kick();
  });
  canvas.addEventListener('pointermove', (e) => {
    // The boat follows the mouse without pressing; fingers steer while touching.
    if (e.pointerType !== 'mouse' && e.buttons === 0) return;
    toNdc(e); steerTo();
  });
  // While Full Steam is held, the button captures the pointer, so the canvas gets no moves:
  // steer from the pointer anywhere on the page instead, and keep the autopilot out of it.
  window.addEventListener('pointermove', (e) => {
    if (!steam || e.target === canvas) return;
    const r = canvas.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) return;
    toNdc(e); steerTo();
  }, { passive: true });

  // ---------- Resize ----------
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    baseFov = camera.aspect < 0.8 ? 70 : camera.aspect < 1.3 ? 60 : 50;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
  }

  // ---------- Update ----------
  const camPos = new T.Vector3(0, 7.5, 11);
  function update(dt) {
    time += dt;
    nowS += dt;
    const dist = -boatZ;
    let zi = 0; for (let i = 0; i < ZONES.length; i++) if (dist >= ZONES[i][0]) zi = i;
    amp += (AMP_BY_ZONE[zi] - amp) * Math.min(1, dt * 0.3);
    nightTarget = Math.max(themeNight, zi === 3 ? 1 : 0);
    if (nightAmt < 0) { nightAmt = nightTarget; setNight(nightAmt); }
    else if (Math.abs(nightTarget - nightAmt) > 0.001) { nightAmt += (nightTarget - nightAmt) * Math.min(1, dt * 0.9); setNight(nightAmt); }
    if (zi !== lastZone) { lastZone = zi; window.dispatchEvent(new CustomEvent('ib-zone', { detail: { zone: zi } })); }
    if ((progressTick = (progressTick + 1) % 8) === 0) window.dispatchEvent(new CustomEvent('ib-progress', { detail: { dist } }));

    // Autopilot when idle: aim for the nearest floe ahead, otherwise wander.
    if (steam) lastInput = nowS;
    if (!everSteered && nowS - lastInput > 4) {
      let best = null, bestD = 1e9;
      for (const fl of floes) {
        const dz = boatZ - fl.z;
        if (dz < 6 || dz > 26 || Math.abs(fl.x) > 9) continue;
        const d = dz + Math.abs(fl.x - boatX) * 2 - (fl.peng ? 8 : 0);
        if (d < bestD) { bestD = d; best = fl; }
      }
      targetX = best ? best.x : Math.sin(nowS * 0.3) * 5;
    }
    const prevX = boatX;
    boatX += (targetX - boatX) * Math.min(1, dt * 1.6);
    const vx = (boatX - prevX) / Math.max(dt, 1e-4);
    // Keyboard steering (arrows / A D) and Full Steam (space or the button): speed x1.45 like the game.
    const kdir = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    if (kdir) { targetX = Math.max(-STEER, Math.min(STEER, targetX + kdir * 11 * dt)); lastInput = nowS; everSteered = true; }
    const cruise = steam ? 6 * 1.45 : 6;
    speed += (cruise - speed) * Math.min(1, dt * (steam ? 1.6 : 0.8));
    const fovWant = baseFov + (steam ? 6 : 0);
    if (Math.abs(camera.fov - fovWant) > 0.05) { camera.fov += (fovWant - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    boatZ -= speed * dt;
    boatYaw += (Math.max(-0.32, Math.min(0.32, -vx * 0.06)) - boatYaw) * Math.min(1, dt * 4);

    // Buoyancy: spring toward the water under the hull, pitch and roll from the wave slope.
    const [h0, gx, gz] = wave(boatX, boatZ);
    shipVY += ((h0 - shipY) * 42 - shipVY * 4.5) * dt;
    shipY += shipVY * dt;
    boat.position.set(boatX, shipY, boatZ);
    boat.rotation.y = boatYaw;
    // Rotation about X lifts the -Z side for positive angles, about Z lifts the +X side.
    body.rotation.x = -Math.atan(gz) * 0.9;
    body.rotation.z = Math.atan(gx) * 0.9 - Math.max(-0.12, Math.min(0.12, vx * 0.012));
    sail.scale.x = 1 + Math.sin(time * 3) * 0.02;
    flag.rotation.y = Math.sin(time * 6) * 0.25;
    ship.animate(dt, speed);
    lamp.scale.setScalar(0.8 + 0.4 * Math.max(0, nightAmt));
    lantern.position.set(boatX, shipY + 1.4, boatZ - 2.4);

    // Floes: drift, bob on the waves, tilt to the water normal, collide with the bow.
    const bowX = boatX + Math.sin(-boatYaw) * 1.7, bowZ = boatZ - Math.cos(boatYaw) * 1.7;
    for (let i = floes.length - 1; i >= 0; i--) {
      const fl = floes[i];
      if (fl.z > boatZ + 16) { removeFloe(fl); continue; }
      fl.yaw += fl.spin * dt;
      const [h, fx, fz] = wave(fl.x, fl.z);
      fl.mesh.position.set(fl.x, h + 0.06, fl.z);
      fl.mesh.rotation.set(-Math.atan(fz), fl.yaw, Math.atan(fx));
      if (fl.peng && !fl.pengSaved) {
        const k = KINDS[fl.ki];
        fl.peng.position.set(fl.x, h + 0.02 + (k.h + k.peak) * fl.ys, fl.z);
        fl.peng.rotation.y = fl.pengYaw + Math.sin(time * 1.3 + fl.x) * 0.3;
      }
      const d = Math.hypot(fl.x - bowX, fl.z - bowZ);
      const dc = Math.hypot(fl.x - boatX, fl.z - boatZ);
      if (d < fl.r * 0.85 + 0.55 || dc < fl.r * 0.85 + 0.8) breakFloe(fl, true);
    }
    while (floes.length < floeTarget()) spawnFloe(boatZ - 70 - Math.random() * 16);
    updateShore();

    // Shards: fly apart, splash down, float, then sink.
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.life += dt;
      s.x += s.vx * dt; s.z += s.vz * dt;
      s.vx *= 1 - dt * 0.9; s.vz *= 1 - dt * 0.9;
      const [h, sx, sz] = wave(s.x, s.z);
      const sinkY = s.life > s.sink ? -(s.life - s.sink) * 0.5 : 0;
      const floatY = h + 0.03 + sinkY;
      s.vy -= 9.8 * dt;
      s.y += s.vy * dt;
      if (s.y < floatY) { s.y += (floatY - s.y) * Math.min(1, dt * 8); s.vy *= 0.3; }
      s.yaw += s.vyaw * dt; s.vyaw *= 1 - dt;
      s.tilt[0] += (-Math.atan(sz) - s.tilt[0]) * Math.min(1, dt * 3) + s.tiltV[0] * dt;
      s.tilt[1] += (Math.atan(sx) - s.tilt[1]) * Math.min(1, dt * 3) + s.tiltV[1] * dt;
      s.tiltV[0] *= 1 - dt * 2; s.tiltV[1] *= 1 - dt * 2;
      s.m.position.set(s.x, s.y, s.z);
      s.m.rotation.set(s.tilt[0], s.yaw, s.tilt[1]);
      if (s.life > s.sink + 2 || s.z > boatZ + 16) {
        scene.remove(s.m); s.m.geometry.dispose(); shards.splice(i, 1);
      }
    }

    // Penguins hopping aboard.
    for (let i = hops.length - 1; i >= 0; i--) {
      const hp = hops[i];
      hp.t += dt / hp.dur;
      const t = Math.min(1, hp.t);
      const to = hp.slot >= 0 ? body.localToWorld(new T.Vector3(...DECK[hp.slot])) : hp.to;
      hp.p.position.lerpVectors(hp.from, to, t);
      hp.p.position.y += Math.sin(t * Math.PI) * (hp.slot >= 0 ? 2.2 : 1.2);
      hp.p.rotation.x = hp.slot < 0 ? t * 2.5 : 0;
      if (t >= 1) {
        hops.splice(i, 1);
        if (hp.slot >= 0) {
          body.attach(hp.p);
          hp.p.position.set(...DECK[hp.slot]);
          hp.p.rotation.set(0, Math.PI + (Math.random() - 0.5), 0);
          rescued++;
          window.dispatchEvent(new CustomEvent('ib-rescue', { detail: { total: rescued, full: deckUsed.every(Boolean) } }));
          hud.peng.textContent = rescued;
          burst(to.x, to.y, to.z, 6, 0.4);
        } else {
          scene.remove(hp.p);
          burst(hp.p.position.x, 0, hp.p.position.z, 8, 0.5);
        }
      }
    }
    // Rescued penguins wobble on deck.
    body.children.forEach((c, i) => { if (c.userData.isPeng) c.rotation.z = Math.sin(time * 4 + i) * 0.08; });

    // Particles.
    let n = 0;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life > p.max) { parts.splice(i, 1); continue; }
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 6;
    }
    for (const p of parts) {
      const k = 1 - p.life / p.max;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.r, p.r * 0.7, 0);
      dummy.scale.setScalar(p.sc * Math.max(0.05, k));
      dummy.updateMatrix();
      chips.setMatrixAt(n++, dummy.matrix);
    }
    chips.count = n;
    chips.instanceMatrix.needsUpdate = true;

    // Smoke.
    smokeTimer -= dt;
    if (smokeTimer <= 0) {
      smokeTimer = steam ? 0.06 : 0.16;
      const s = smoke[smokeIdx++ % smoke.length];
      const top = body.localToWorld(ship.chimneyTop.clone());
      s.m.position.copy(top); s.life = 0; s.m.visible = true;
      s.vx = 0.25; s.vz = speed * 0.55;
    }
    for (const s of smoke) {
      if (!s.m.visible) continue;
      s.life += dt;
      const k = s.life / 1.6;
      if (k >= 1) { s.m.visible = false; continue; }
      s.m.position.x += s.vx * dt; s.m.position.z += s.vz * dt * 0.35; s.m.position.y += dt * 1.8;
      s.m.scale.setScalar(0.5 + k * 1.6);
      s.m.material.opacity = (1 - k) * 0.4;
    }

    // Snow follows the camera.
    const sp = snowGeo.attributes.position.array;
    for (let i = 0; i < SNOW; i++) {
      sp[i * 3 + 1] -= dt * (1.1 + (i % 5) * 0.15);
      sp[i * 3] += Math.sin(time * 0.7 + i) * dt * 0.3;
      if (sp[i * 3 + 1] < -0.5) { sp[i * 3 + 1] = 14 + Math.random() * 3; }
    }
    // Snow lives in world space; flakes that fall behind the camera wrap to the far side.
    for (let i = 0; i < SNOW; i++) {
      if (sp[i * 3 + 2] > boatZ + 14) sp[i * 3 + 2] -= 60;
      if (sp[i * 3] > camPos.x + 25) sp[i * 3] -= 50; else if (sp[i * 3] < camPos.x - 25) sp[i * 3] += 50;
    }
    snowGeo.attributes.position.needsUpdate = true;

    // Camera: follows like the game, a little lower so the horizon shows behind the title.
    const want = new T.Vector3(boatX * 0.6, 9.5, boatZ + 13);
    camPos.lerp(want, Math.min(1, dt * 4));
    camPos.z = want.z;
    shake = Math.max(0, shake - dt * 0.6);
    const sh = shake * shake * 4;
    camera.position.set(camPos.x + (Math.random() - 0.5) * sh, camPos.y + (Math.random() - 0.5) * sh, camPos.z);
    camera.lookAt(boatX * 0.6, 0, boatZ - 11);
    sun.position.set(camPos.x - 7, 14, boatZ + 6);
    sun.target.position.set(camPos.x, 0, boatZ);
    water.position.set(Math.round(camPos.x / 2) * 2, 0, Math.round(boatZ) - 52);
    sky.position.set(camPos.x, 0, boatZ);
    dome.position.copy(camera.position);
    auroraMat.uniforms.uTime.value = time;
    waterUniforms.uTime.value = time;
    waterUniforms.uAmp.value = amp;

    // HUD.
    hud.dist.textContent = Math.floor(dist).toLocaleString('en-US').replace(/,/g, ' ');
    if (hud.zone.textContent !== ZONES[zi][1]) hud.zone.textContent = ZONES[zi][1];
  }

  // ---------- Loop ----------
  let visible = true, last = performance.now(), activeUntil = 0, rafOn = false;
  function kick() {
    if (reduce) activeUntil = performance.now() + 2500;
    start();
  }
  function start() { if (!rafOn) { rafOn = true; last = performance.now(); requestAnimationFrame(loop); } }
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    renderer.render(scene, camera);
    const keep = visible && !document.hidden && (!reduce || now < activeUntil);
    if (keep) requestAnimationFrame(loop); else rafOn = false;
  }

  applyTheme();
  resize();
  new ResizeObserver(() => { resize(); if (!rafOn) { update(0); renderer.render(scene, camera); } }).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; heroSeen = visible; if (visible) start(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
  // Mark rescued penguins so they wobble.
  const origAttach = body.attach.bind(body);
  body.attach = (o) => { o.userData.isPeng = true; return origAttach(o); };

  update(0.016);
  renderer.render(scene, camera);
  if (reduce) { activeUntil = performance.now() + 600; }
  start();

  // ---------- Page API: the route and the harbor talk to the demo ----------
  window.icebreakerDemo = {
    sailTo(meters) {
      boatZ = -meters;
      for (const fl of floes.slice()) removeFloe(fl);
      for (const s of shards) { scene.remove(s.m); s.m.geometry.dispose(); }
      shards.length = 0;
      parts.length = 0;
      for (let i = 0; i < floeTarget(); i++) spawnFloe(boatZ - 9 - Math.random() * 70);
      clearShore(); shoreZ = boatZ + 20; fillShore(boatZ - 100);
      let zi = 0; for (let i = 0; i < ZONES.length; i++) if (meters >= ZONES[i][0]) zi = i;
      amp = AMP_BY_ZONE[zi];
      camPos.set(boatX * 0.6, 9.5, boatZ + 13);
      for (let i = 0; i < SNOW; i++) snowPos[i * 3 + 2] = boatZ - Math.random() * 60 + 14;
      lastInput = -1e9;
      kick();
    },
    setLevels(levels) { ship.apply(levels); },
    state() { return { boatX, targetX, everSteered, steam }; },
    setSteam(on) { steam = !!on; kick(); window.dispatchEvent(new CustomEvent('ib-steam', { detail: { on: steam } })); },
  };

  // ---------- Harbor (HarborModel.swift): pier on piles, keeper's hut, lamp, crates, snowy shore ----------
  const hc = document.getElementById('harbor');
  if (hc) {
    const r2 = new T.WebGLRenderer({ canvas: hc, antialias: true });
    r2.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r2.outputColorSpace = T.SRGBColorSpace;
    const s2 = new T.Scene();
    s2.fog = new T.Fog(0xe9f7fc, 16, 95); // long, soft fade into the sky
    const cam2 = new T.PerspectiveCamera(38, 1, 0.1, 200);
    const h2 = new T.HemisphereLight(0xe4f4fb, 0x5f8f9e, 1.6);
    const d2 = new T.DirectionalLight(0xfff3df, 2.4);
    d2.position.set(-7, 14, 6);
    s2.add(h2, d2);
    const pierLamp = new T.PointLight(0xffd28c, 0, 10, 1.5);
    pierLamp.position.set(-1.8, 2.9, 4.6);
    s2.add(pierLamp);

    // Sky dome and the same water shader with harbor-calm waves.
    const dome2U = { uTop: { value: new T.Vector3(...DAY.top) }, uLow: { value: new T.Vector3(...DAY.low) } };
    const dome2 = new T.Mesh(new T.SphereGeometry(120, 24, 12), new T.ShaderMaterial({
      uniforms: dome2U, side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uTop; uniform vec3 uLow; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(uLow, uTop, smoothstep(0.0, 0.45, vD.y)), 1.0); }',
    }));
    dome2.renderOrder = -10;
    s2.add(dome2);
    const water2 = waterMat.clone();
    water2.uniforms.uAmp.value = 0.1;
    water2.uniforms.uFog.value.set(16, 95);
    const sea2 = new T.Mesh(new T.PlaneGeometry(260, 260, 130, 130).rotateX(-Math.PI / 2), water2);
    sea2.position.set(20, 0, 0);
    s2.add(sea2);
    const HAMP = 0.1;
    const wave2 = (x, z, t) => {
      let h = 0;
      for (const w of WAVES) h += w.w * Math.sin(w.k * (w.dx * x + w.dz * z) - w.om * t + w.ph);
      return h * HAMP;
    };

    const add2 = (geo, m, p, o = {}, parent = s2) => {
      const e = new T.Mesh(geo, m);
      e.position.set(p[0], p[1], p[2]);
      if (o.yaw) e.rotation.y = o.yaw;
      if (o.rz) e.rotation.z = o.rz;
      parent.add(e);
      return e;
    };
    const plank = mat(0xc48c5c), dark = M.woodDark, snowM = mat(P.snow, 1);

    // Shore: a snowy plateau behind the pier with low-poly drifts along the water.
    add2(box(120, 1.2, 240), snowM, [-66, 0.24, 0]);
    const bankSpec = { sides: 9, irregularity: 0.25, height: 0.45, depth: 0.6, bevel: 0.18, inset: 0.7, peak: 0.2, bottomScale: 1 };
    const shade = mat(0xd6e0ee, 1);
    for (let z = -70; z <= 70; z += 3.2) {
      if (z > -4.5 && z < 7) continue;
      const b = prism(bankSpec);
      const s = 1.8 + Math.random() * 1.2;
      const m = new T.Mesh(b.geo, [snowM, shade]);
      m.scale.set(s, s * 0.9, s);
      m.position.set(-6.4 + Math.random() * 0.8, 0.5, z + Math.random());
      m.rotation.y = Math.random() * 6;
      s2.add(m);
    }
    // Pines (trunk, two cones, snow cap).
    const pine = mat(0x3e7868), trunk = mat(0x6e4c3a);
    const pines = [[-9, -6], [-11.5, -2], [-10, 8], [-13, 11], [-8.6, -12], [-14, -9], [-12, 3.5], [-16, 6]];
    for (let i = 0; i < 46; i++) {
      const z = -70 + Math.random() * 140, x = -9 - Math.random() * 22;
      if (Math.abs(z) < 14 && x > -17) continue;
      pines.push([x, z]);
    }
    pines.forEach(([x, z], i) => {
      const g = new T.Group();
      const sc = 1.1 + (i % 3) * 0.25;
      add2(new T.CylinderGeometry(0.12, 0.12, 0.5, 6), trunk, [0, 0.25, 0], {}, g);
      add2(new T.ConeGeometry(0.65, 1.1, 7), pine, [0, 0.95, 0], {}, g);
      add2(new T.ConeGeometry(0.48, 0.85, 7), pine, [0, 1.5, 0], {}, g);
      add2(new T.ConeGeometry(0.24, 0.4, 7), snowM, [0, 1.85, 0], {}, g);
      g.scale.setScalar(sc);
      g.position.set(x, 0.84, z);
      s2.add(g);
    });

    // Pier deck with snow, piles with snow caps.
    const deckX = -3.6, deckW = 4.4;
    add2(box(deckW, 0.18, 9), plank, [deckX, 0.75, 1]);
    add2(box(deckW - 0.3, 0.05, 8.6), snowM, [deckX - 0.1, 0.86, 1.2]);
    for (const z of [-3.2, -0.4, 2.4, 5.2]) {
      for (const x of [deckX - deckW / 2 + 0.2, deckX + deckW / 2 - 0.2]) {
        add2(cyl(1.6, 0.13, 8), dark, [x, 0.2, z]);
        add2(cyl(0.08, 0.15, 8), snowM, [x, 1.02, z]);
      }
    }
    // Bollard and rope to the ship.
    add2(cyl(0.35, 0.12, 8), dark, [-1.6, 1.0, 0.4]);
    add2(box(0.8, 0.04, 0.04), mat(0xdcc896), [-1.15, 0.85, 0.4], { rz: -0.25 });
    // Crates and a barrel.
    const crate = mat(0xba8050);
    add2(box(0.6, 0.6, 0.6), crate, [-4.6, 1.15, -1.6], { yaw: 0.2 });
    add2(box(0.5, 0.5, 0.5), crate, [-4.4, 1.7, -1.5], { yaw: 0.6 });
    add2(box(0.55, 0.55, 0.55), crate, [-3.9, 1.12, -2.3], { yaw: -0.3 });
    add2(cyl(0.7, 0.28, 10), M.red, [-2.6, 1.2, -2.6]);
    // Keeper's hut with a snowy roof, lit window, door and chimney.
    const house = new T.Group();
    house.position.set(-6.6, 0.84, 2.5);
    s2.add(house);
    add2(box(2.4, 1.7, 2.2), M.red, [0, 0.85, 0], {}, house);
    for (const side of [-1, 1]) add2(box(1.6, 0.16, 2.6), snowM, [side * 0.62, 2.05, 0], { rz: side * -0.62 }, house);
    // Gable: a red triangular prism that closes the space under the roof, plus a snowy ridge.
    const gable = new T.Shape();
    gable.moveTo(-1.2, 1.69); gable.lineTo(1.2, 1.69); gable.lineTo(0, 2.47); gable.closePath();
    const gableGeo = new T.ExtrudeGeometry(gable, { depth: 2.2, bevelEnabled: false });
    gableGeo.translate(0, 0, -1.1);
    add2(gableGeo, M.red, [0, 0, 0], {}, house);
    add2(box(0.32, 0.16, 2.6), snowM, [0, 2.53, 0], {}, house);
    const winMat = new T.MeshBasicMaterial({ color: 0xffd678 });
    add2(box(0.05, 0.5, 0.6), winMat, [1.21, 1.0, 0.3], {}, house);
    add2(box(0.05, 1.0, 0.55), dark, [1.21, 0.5, -0.6], {}, house);
    add2(cyl(0.8, 0.14, 8), mat(0x808696), [-0.6, 2.3, -0.5], {}, house);
    // Pier lamp.
    add2(cyl(2.0, 0.06, 6), dark, [-1.8, 1.85, 4.6]);
    const lampBox = add2(box(0.3, 0.3, 0.3), new T.MeshBasicMaterial({ color: 0xffdc8c }), [-1.8, 2.95, 4.6]);
    // Buoy.
    const buoy = add2(new T.SphereGeometry(0.35, 10, 8), mat(P.red, 0.6), [2.6, 0.1, -4]);
    add2(cyl(0.4, 0.06, 6), M.cream, [0, 0.45, 0], {}, buoy);
    // Rocks with snow tops, and a few floes in the bay.
    const rockSpec = { sides: 6, irregularity: 0.3, height: 0.55, depth: 0.5, bevel: 0.3, inset: 0.5, peak: 0.45, bottomScale: 1 };
    const rockM = mat(0x808696, 0.95);
    const bobbers = [buoy];
    [[3.2, -5.5, 0.8], [6.5, 4.5, 0.7], [-1, -9, 1.1], [20, -6, 1.8]].forEach(([x, z, s]) => {
      const m = new T.Mesh(prism(rockSpec).geo, [snowM, rockM]);
      m.scale.setScalar(s); m.position.set(x, 0, z); m.rotation.y = x;
      s2.add(m);
    });
    [[3.4, 5.5, 0.8, 0], [6.5, -2.5, 1.3, 1], [2.5, 9, 0.7, 0], [19, 3, 1.6, 1]].forEach(([x, z, r, k]) => {
      const v = VARIANTS[k][(x * 7 | 0) % VARIANTS[k].length];
      const m = new T.Mesh(v.geo, [M.snow, M.side]);
      m.scale.set(r, Math.max(r, 1.15), r);
      m.position.set(x, 0, z);
      m.rotation.order = 'XZY';
      m.userData.yaw = x;
      s2.add(m);
      bobbers.push(m);
    });
    // Far shore: low snowy hills across the bay that fade into the fog.
    const hillSpec = { sides: 7, irregularity: 0.3, height: 0.9, depth: 0.5, bevel: 0.35, inset: 0.55, peak: 0.9, bottomScale: 1 };
    for (let i = 0; i < 14; i++) {
      const m = new T.Mesh(prism(hillSpec).geo, [snowM, shade]);
      const sc = 5 + Math.random() * 7;
      m.scale.set(sc, sc * (0.6 + Math.random() * 0.5), sc);
      const a2 = -1.1 + i * 0.17;
      m.position.set(-1 + Math.cos(a2) * (62 + Math.random() * 14), 0, Math.sin(a2) * (62 + Math.random() * 14));
      m.rotation.y = Math.random() * 6;
      s2.add(m);
    }
    // Penguins: one on the pier, one on a floe.
    const p1 = penguin(); p1.position.set(-2.6, 0.89, 3.2); p1.rotation.y = -1.2; s2.add(p1);
    const p2 = penguin(); s2.add(p2);

    // The ship, moored beside the pier.
    const hs = buildShip();
    s2.add(hs.root);

    // Falling snow around the harbor.
    const N2 = 1100;
    const sg = new T.BufferGeometry();
    const sp2 = new Float32Array(N2 * 3);
    for (let i = 0; i < N2; i++) { sp2[i * 3] = (Math.random() - 0.5) * 50; sp2[i * 3 + 1] = Math.random() * 16; sp2[i * 3 + 2] = (Math.random() - 0.5) * 50; }
    sg.setAttribute('position', new T.BufferAttribute(sp2, 3));
    const snow2 = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
    snow2.frustumCulled = false;
    s2.add(snow2);

    let yaw = 2.25, vyaw = 0, dragging = false, lastX = 0, idle = 9, hVisible = false, hOn = false, hLast = 0, ht = 0, hNight = -1;
    hc.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; hc.setPointerCapture(e.pointerId); hStart(); });
    hc.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX; lastX = e.clientX;
      vyaw = -dx * 0.01; yaw += vyaw; idle = 0;
    });
    const end = () => { dragging = false; };
    hc.addEventListener('pointerup', end);
    hc.addEventListener('pointercancel', end);
    function hResize() {
      const w = hc.clientWidth, h = hc.clientHeight;
      if (!w || !h) return;
      r2.setSize(w, h, false);
      cam2.aspect = w / h;
      cam2.updateProjectionMatrix();
    }
    function hTheme() {
      if (hNight === themeNight) return;
      hNight = themeNight;
      const n = themeNight;
      const low = DAY.low.map((v, i) => v + (NIGHT.low[i] - v) * n), top = DAY.top.map((v, i) => v + (NIGHT.top[i] - v) * n);
      dome2U.uLow.value.set(...low); dome2U.uTop.value.set(...top);
      s2.fog.color.setRGB(low[0], low[1], low[2], T.SRGBColorSpace);
      water2.uniforms.uSky.value.set(...low);
      water2.uniforms.uNight.value = n;
      h2.intensity = n ? 0.8 : 1.6; d2.intensity = n ? 0.5 : 2.4;
      d2.color.set(n ? 0x9fb8ff : 0xfff3df);
      pierLamp.intensity = n ? 14 : 0;
      winMat.color.set(n ? 0xffd678 : 0xe0c98a);
      lampBox.material.color.set(n ? 0xffdc8c : 0xd9c48a);
      hs.windows.forEach((w) => { w.material = n ? lampMat : M.glass; });
    }
    function hFrame(now) {
      const dt = Math.min(0.05, (now - hLast) / 1000); hLast = now; ht += dt;
      idle += dt;
      hTheme();
      // The game's harbor camera: a slow orbit in front of and to the right of the ship.
      if (!dragging) { vyaw *= 0.92; yaw += vyaw; if (idle > 2.5 && !reduce) yaw += Math.sin(ht * 0.15) * dt * 0.05 + dt * 0.04; }
      const dist = cam2.aspect < 1 ? 17 : 13.5;
      const cx = -1.2;
      cam2.position.set(cx + Math.sin(yaw) * dist, 5.4, Math.cos(yaw) * dist);
      cam2.lookAt(cx, 0.6, 0);
      dome2.position.copy(cam2.position);
      water2.uniforms.uTime.value = ht;
      const h0 = wave2(0, 0, ht), hb = wave2(0, -1.4, ht), hs2 = wave2(0, 1.4, ht), hl = wave2(-0.7, 0, ht), hr = wave2(0.7, 0, ht);
      hs.root.position.y = h0;
      hs.body.rotation.x = Math.atan2(hb - hs2, 2.8) * 0.9;
      hs.body.rotation.z = Math.atan2(hr - hl, 1.4) * 0.9;
      hs.flag.rotation.y = Math.sin(ht * 6) * 0.25;
      hs.animate(dt, 0.6);
      bobbers.forEach((b, i) => {
        const x = b.position.x, z = b.position.z;
        b.position.y = wave2(x, z, ht) + (i === 0 ? 0.1 : 0.06);
        if (i) b.rotation.set(-(wave2(x, z + 0.5, ht) - wave2(x, z - 0.5, ht)), b.userData.yaw + ht * 0.03, wave2(x + 0.5, z, ht) - wave2(x - 0.5, z, ht));
      });
      const fl = bobbers[2];
      p2.position.set(fl.position.x, fl.position.y + 0.38 * 1.3 + 0.02, fl.position.z);
      p2.rotation.y = Math.sin(ht * 0.7) * 1.2;
      p1.rotation.z = Math.sin(ht * 3) * 0.06;
      const sp = sg.attributes.position.array;
      for (let i = 0; i < N2; i++) {
        sp[i * 3 + 1] -= dt * (0.9 + (i % 5) * 0.15);
        sp[i * 3] += Math.sin(ht * 0.8 + i) * dt * 0.25;
        if (sp[i * 3 + 1] < 0) sp[i * 3 + 1] = 15 + Math.random();
      }
      sg.attributes.position.needsUpdate = true;
      r2.render(s2, cam2);
      if (hVisible && !document.hidden && (!reduce || dragging || Math.abs(vyaw) > 0.001)) requestAnimationFrame(hFrame); else hOn = false;
    }
    function hStart() { if (!hOn) { hOn = true; hLast = performance.now(); requestAnimationFrame(hFrame); } }
    new ResizeObserver(() => { hResize(); hStart(); }).observe(hc);
    new IntersectionObserver(([e]) => { hVisible = e.isIntersecting; if (hVisible) hStart(); }).observe(hc);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && hVisible) hStart(); });
    hResize();
    window.icebreakerHarbor = { setLevels(levels) { hs.apply(levels); hStart(); } };
  }
  window.dispatchEvent(new Event('ib-ready'));
})();
