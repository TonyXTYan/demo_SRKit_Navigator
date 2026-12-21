// A local, rigid exterior model for the flat-spacetime viewer. Right, up,
// forward are +X, +Y, -Z in the mesh. The orbit eye is an inspection camera.
function buildSpacecraft(canvas) {
  const T = THREE;
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.outputEncoding = T.sRGBEncoding;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 0.1, 180);
  let ship = new T.Group();
  scene.add(ship);
  const sun = new T.DirectionalLight(0xffe5c5, 1.1),
    rim = new T.DirectionalLight(0x8ecbff, 0.53);
  sun.position.set(-5, 4, -4);
  rim.position.set(2, 2, 5);
  scene.add(sun, rim, new T.HemisphereLight(0xb0cae3, 0x4f6080, 0.32));
  const material = (color, shininess = 34) =>
    new T.MeshPhongMaterial({
      color: new T.Color(color).convertSRGBToLinear(),
      specular: 0x222a30,
      shininess,
      side: T.DoubleSide,
      flatShading: true,
    });
  const white = material(0xdee4eb),
    ceramic = material(0xa8b6c6),
    black = material(0x152233),
    steel = material(0x435267),
    orange = material(0xff6026),
    gold = material(0xe8b779),
    blue = material(0x0c2940, 80),
    teal = material(0x087f8b);
  const lit = (color) => new T.MeshBasicMaterial({ color, side: T.DoubleSide });
  const light = lit(0xbcfcff),
    red = lit(0xff4927);
  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const obj = new T.Mesh(geo, mat);
    obj.position.set(x, y, z);
    ship.add(obj);
    return obj;
  }
  function plate(points, mat) {
    const geo = new T.BufferGeometry().setFromPoints(
      points.map((p) => new T.Vector3(...p)),
    );
    const indices = [];
    for (let i = 1; i < points.length - 1; i++) indices.push(0, i, i + 1);
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return mesh(geo, mat);
  }
  function box(x, y, z, w, h, d, m) {
    return mesh(new T.BoxGeometry(w, h, d), m, x, y, z);
  }
  // Join chamfered hull sections and put a graphite seam at each bulkhead.
  function hull(x, sections, mats) {
    const shape = [
      [-0.66, 1],
      [0.66, 1],
      [1, 0.28],
      [0.9, -0.59],
      [0.52, -1],
      [-0.52, -1],
      [-0.9, -0.59],
      [-1, 0.28],
    ];
    const ring = ([z, w, h, y]) =>
      shape.map(([i, j]) => [x + w * i, y + h * j, z]);
    let prev = ring(sections[0]);
    plate(prev, black);
    for (const [i, sec] of sections.slice(1).entries()) {
      const next = ring(sec);
      const edge = prev.map((p, j) =>
        p.map((v, k) => v + 0.975 * (next[j][k] - v)),
      );
      for (let j = 0; j < 8; j++) {
        const k = (j + 1) % 8;
        plate(
          [prev[j], prev[k], edge[k], edge[j]],
          j > 1 && j < 6 ? steel : mats[i],
        );
        plate([edge[j], edge[k], next[k], next[j]], black);
      }
      prev = next;
    }
    plate(prev, black);
  }
  hull(
    0,
    [
      [-6, 0.09, 0.08, -0.12],
      [-5.5, 0.24, 0.19, -0.05],
      [-3.1, 0.69, 0.41, 0],
      [-1.6, 0.96, 0.64, 0],
      [0.4, 1.12, 0.72, 0],
      [2.6, 0.95, 0.59, 0.01],
      [3.35, 0.7, 0.34, 0],
    ],
    [black, white, ceramic, white, ceramic, steel],
  );
  hull(
    0,
    [
      [-4.35, 0.12, 0.07, 0.31],
      [-3.2, 0.46, 0.38, 0.39],
      [-2.5, 0.57, 0.55, 0.48],
      [-2.38, 0.57, 0.55, 0.5],
      [-1.24, 0.62, 0.44, 0.59],
      [-0.94, 0.6, 0.38, 0.63],
      [-0.41, 0.45, 0.14, 0.69],
    ],
    [blue, blue, black, blue, black, ceramic],
  );
  box(0, 0.76, 1.26, 0.6, 0.12, 2.52, black);
  for (let i = 0; i < 9; i++)
    box(0, 0.845, 0.28 + i * 0.218, 0.5, 0.04, 0.103, i < 2 ? gold : steel);
  box(0, 0.64, 2.76, 0.58, 0.12, 0.24, orange);
  const tex = document.createElement("canvas");
  tex.width = tex.height = 128;
  const ctx = tex.getContext("2d"),
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, c] of [
    [0, "#ffffffff"],
    [0.13, "#ffffffad"],
    [0.4, "#ffffff30"],
    [1, "#ffffff00"],
  ])
    grad.addColorStop(at, c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const glowTexture = new T.CanvasTexture(tex);
  function flare(x, y, z, size, color) {
    const sp = new T.Sprite(
      new T.SpriteMaterial({
        map: glowTexture,
        color,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    sp.position.set(x, y, z);
    sp.scale.setScalar(size);
    ship.add(sp);
    return sp;
  }
  function cylinder(x, y, z, r1, r2, d, mat) {
    const o = mesh(new T.CylinderGeometry(r1, r2, d, 24), mat, x, y, z);
    o.rotation.x = Math.PI / 2;
    return o;
  }
  // Stencil on the outside of both fins. Independent UVs keep the letters
  // upright on both sides of the aircraft.
  const stencil = document.createElement("canvas");
  stencil.width = 512;
  stencil.height = 256;
  const pen = stencil.getContext("2d");
  pen.fillStyle = "#152233";
  pen.textAlign = "center";
  pen.font = "900 italic 165px sans-serif";
  pen.fillText("07", 256, 157);
  pen.font = "bold 45px monospace";
  pen.fillText("V E C T O R", 256, 217);
  const paint = new T.MeshPhongMaterial({
    map: new T.CanvasTexture(stencil),
    transparent: true,
    alphaTest: 0.2,
    side: T.DoubleSide,
  });
  for (let i = -3; i <= 3; i++) {
    box(i * 0.13, 0, 3.37, 0.082, 0.4, 0.12, steel);
    box(i * 0.13, 0, 3.44, 0.05, 0.16, 0.04, i === 0 ? red : black);
  }
  // Each nozzle points along its exhaust, opposite the applied force.
  // Translation fires matched pods. Reaction wheels produce no plume.
  let exhaust = [];
  const flame = new T.MeshBasicMaterial({
    color: 0x50cdff,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  function nozzle(origin, direction, radius, power, main = false) {
    const axis = new T.Vector3(...direction);
    const base = new T.Vector3(...origin);
    const along = (d) => base.clone().addScaledVector(axis, d);
    const rotation = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      axis,
    );
    function cone(a, b, h, d, material) {
      const o = mesh(new T.CylinderGeometry(a, b, h, 20), material);
      o.quaternion.copy(rotation);
      o.position.copy(along(d));
      return o;
    }
    if (!main) {
      cone(radius * 1.24, radius * 1.48, 0.21, -0.13, steel);
      cone(radius * 1.14, radius * 1.14, 0.05, -0.025, gold);
    }
    const throat = cone(radius, radius, 0.035, 0, black);
    const plume = cone(radius * 0.055, radius, 1, 0, flame);
    const core = cone(radius * 0.05, radius * 0.78, 1, 0, light);
    const glow = flare(...along(0.09).toArray(), 1, 0x46c4ff);
    exhaust.push((drive, pulse, jet) => {
      const level = Math.min(1, power(drive, jet));
      const firing = level > 0.001;
      throat.material = firing ? light : black;
      core.visible = plume.visible = glow.visible = firing;
      if (!firing) return;
      const strength = Math.sqrt(level);
      const size = (main ? 2.8 : 1.65) * strength * pulse;
      for (const part of [plume, core]) {
        const h = part === plume ? size : 0.52 * size;
        part.scale.y = h;
        part.position.copy(base).addScaledVector(axis, h / 2 + 0.018);
      }
      glow.scale.setScalar((main ? 4.6 : 2.15) * strength);
      glow.material.opacity = 0.92 * strength;
    });
  }
  for (const sign of [-1, 1]) {
    const x = sign * 1.52;
    // Swept lifting body. Offset parallel paths form inset control surfaces.
    const wing = (a, b, height, mat) => {
      const path = (r, k) => [
        r * sign,
        0.16 + (r - 1) * 0.05 + height,
        -2.85 + (r - 1) * 1.25 + k * (5.64 - (r - 1) * 1.06),
      ];
      plate([path(a, 0), path(b, 0), path(b, 1), path(a, 1)], mat);
    };
    const section = (r, offset) => [
      r * sign,
      0.16 + (r - 1) * 0.05 + offset,
      -2.85 + (r - 1) * 1.25,
    ];
    const corner = (r, offset) => {
      const p = section(r, offset);
      p[2] += 5.64 - (r - 1) * 1.06;
      return p;
    };
    plate(
      [
        section(0.77, 0),
        section(5.48, 0),
        section(5.48, -0.06),
        section(0.77, -0.23),
      ],
      steel,
    );
    plate(
      [
        corner(0.77, 0),
        corner(5.48, 0),
        corner(5.48, -0.06),
        corner(0.77, -0.23),
      ],
      black,
    );
    plate(
      [
        section(0.77, -0.23),
        section(5.48, -0.06),
        corner(5.48, -0.06),
        corner(0.77, -0.23),
      ],
      steel,
    );
    wing(0.77, 5.48, 0, black);
    wing(0.8, 5.38, 0.02, white);
    wing(1, 2.38, 0.04, steel);
    wing(2.39, 2.65, 0.05, teal);
    wing(3.7, 3.78, 0.05, steel);
    wing(4.48, 4.86, 0.05, orange);
    wing(4.9, 5.5, 0.04, black);
    const P = (a, y, z) => [a * sign, y, z];
    plate(
      [P(2.22, 0.3, 1.04), P(4.57, 0.43, 3.34), P(2.22, 0.3, 2.94)],
      ceramic,
    );
    plate([P(2.28, 0.32, 2), P(3.18, 0.37, 3.05), P(2.28, 0.32, 2.88)], black);
    for (let j = 0; j < 5; j++)
      box(
        sign * (2.34 + j * 0.102),
        0.35 + j * 0.005,
        2.66 + j * 0.048,
        0.045,
        0.042,
        0.33,
        steel,
      );
    box(sign * 5.42, 0.4, 3.23, 0.14, 0.16, 1.8, steel);
    box(sign * 5.44, 0.44, 3.98, 0.15, 0.11, 0.24, sign < 0 ? red : light);
    flare(sign * 5.44, 0.44, 4.12, 0.9, sign < 0 ? 0xff3628 : 0x26ffcd);
    hull(
      x,
      [
        [-1.97, 0.19, 0.19, 0],
        [-0.93, 0.55, 0.41, 0.1],
        [0.37, 0.73, 0.63, 0.08],
        [1.77, 0.76, 0.72, 0.08],
        [2.06, 0.75, 0.71, 0.08],
        [3.24, 0.67, 0.68, 0.08],
        [3.52, 0.6, 0.6, 0.08],
      ],
      [black, ceramic, white, orange, ceramic, black],
    );
    for (let j = 0; j < 5; j++)
      box(x, 0.75, 1.04 + j * 0.115, 0.64, 0.062, 0.057, black);
    // Canted vertical stabilizers with a colored cap.
    function fin(low, high, m) {
      const edge = (h, k, offset = 0) =>
        P(
          1.73 + 0.48 * h + offset,
          0.54 + h,
          0.12 + 1.13 * h + k * (3.1 - 1.14 * h),
        );
      for (const d of [-0.065, 0.065])
        plate(
          [
            edge(low, 0, d),
            edge(low, 1, d),
            edge(high, 1, d),
            edge(high, 0, d),
          ],
          m,
        );
      for (const k of [0, 1])
        plate(
          [
            edge(low, k, -0.065),
            edge(low, k, 0.065),
            edge(high, k, 0.065),
            edge(high, k, -0.065),
          ],
          steel,
        );
    }
    fin(0, 0.36, black);
    fin(0.36, 1.49, white);
    fin(1.49, 1.75, orange);
    fin(1.75, 1.86, black);
    const label = plate(
      [
        P(1.73 + 0.48 * 0.54 + 0.07, 1.08, 1.57),
        P(1.73 + 0.48 * 0.54 + 0.07, 1.08, 3.08),
        P(1.73 + 0.48 * 1.35 + 0.07, 1.89, 3.08),
        P(1.73 + 0.48 * 1.35 + 0.07, 1.89, 1.57),
      ],
      paint,
    );
    label.geometry.setAttribute(
      "uv",
      new T.Float32BufferAttribute(
        sign === 1 ? [1, 0, 0, 0, 0, 1, 1, 1] : [0, 0, 1, 0, 1, 1, 0, 1],
        2,
      ),
    );
    // Heat-resistant edge and panel seams on the upper hull.
    for (const r of [2.9, 3.28, 4.22]) wing(r, r + 0.018, 0.053, steel);
    for (let i = 0; i < 3; i++)
      box(sign * (1.26 + 0.24 * i), 0.782, 2.62, 0.14, 0.03, 0.49, black);
    for (const [z, r, m] of [
      [3.53, 0.69, steel],
      [3.63, 0.59, black],
      [3.73, 0.62, gold],
      [3.84, 0.59, steel],
      [3.96, 0.54, black],
      [4.06, 0.51, steel],
      [4.17, 0.48, black],
    ])
      cylinder(x, 0.08, z, r, r + 0.02, 0.124, m);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const b = box(
        x + Math.cos(a) * 0.55,
        0.08 + Math.sin(a) * 0.55,
        3.94,
        0.08,
        0.09,
        0.36,
        black,
      );
      b.rotation.z = a;
    }
    nozzle([x, 0.08, 4.24], [0, 0, 1], 0.407, (d) => d[2], true);
    nozzle([x, 0, -2.08], [0, 0, -1], 0.21, (d) => -d[2]);
    for (const fore of [-1, 1]) {
      const z = -1.62 * fore;
      const front = fore > 0;
      const height = front ? 0.32 : 0.74;
      const center = front ? 0.03 : 0.08;
      // Clear the swept wings with lateral ports on the nose and tips.
      if (!front) box(sign * 5.43, 0.4, 3.05, 0.26, 0.3, 0.66, steel);
      nozzle(
        [sign * (front ? 0.74 : 5.64), front ? 0 : 0.4, -3.05 * fore],
        [sign, 0, 0],
        0.124,
        (d, j) => -sign * (d[0] + fore * j[0]),
      );
      for (const side of [-1, 1])
        nozzle(
          [x, center + side * height, z],
          [0, side, 0],
          0.129,
          (d, j) => -side * (d[1] + fore * j[1] + sign * j[2]),
        );
    }
  }
  const yellow = material(0xffaf23),
    copper = material(0xba5e2f);
  const cyan = lit(0x66efff),
    amber = lit(0xffc46b);
  // Cylindrical parts run along the spine, nose to tail.
  function drum(x, y, z, r, h, m) {
    return cylinder(x, y, z, r, r, h, m);
  }
  function engine(x, y, z, r, accent) {
    drum(x, y, z - 0.85, r, 1.18, ceramic);
    drum(x, y, z - 1.18, r * 1.02, 0.22, accent);
    for (let i = 0; i < 5; i++)
      drum(x, y, z - 0.87 + 0.13 * i, r * 1.013, 0.06, steel);
    cylinder(x, y, z - 0.16, r * 0.73, r, 0.23, black);
    cylinder(x, y, z + 0.13, r * 0.91, r * 0.67, 0.36, steel);
    drum(x, y, z + 0.3, r * 0.93, 0.075, gold);
    drum(x, y, z + 0.37, r * 0.92, 0.1, black);
    drum(x, y, z + 0.42, r * 0.76, 0.036, steel);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const rib = box(
        x + r * 0.85 * Math.cos(a),
        y + r * 0.85 * Math.sin(a),
        z + 0.37,
        0.125 * r,
        0.106 * r,
        0.24,
        i % 3 === 0 ? gold : steel,
      );
      rib.rotation.z = a;
    }
    nozzle([x, y, z + 0.45], [0, 0, 1], r * 0.64, (d) => d[2], true);
  }
  // Four maneuvering blocks at opposite ends of the ship. A pair of
  // forward-facing retro jets sits on the leading pair.
  function pods(x, y, z, accent) {
    for (const fore of [-1, 1])
      for (const side of [-1, 1]) {
        const a = x * side,
          b = -z * fore;
        box(a * 0.5, 0, b, x, 0.34, 0.44, steel);
        box(a, 0, b, 0.52, 2 * y, 0.68, ceramic);
        box(a, 0, b, 0.56, 2 * y + 0.02, 0.26, accent);
        box(a, 0.1, b + 0.35, 0.32, 0.08, 0.025, side > 0 ? cyan : red);
        flare(a, 0.1, b + 0.41, 0.78, side > 0 ? 0x22ddff : 0xff4229);
        if (fore > 0) nozzle([a, 0, b - 0.4], [0, 0, -1], 0.18, (d) => -d[2]);
        nozzle(
          [a + 0.32 * side, 0, b],
          [side, 0, 0],
          0.13,
          (d, j) => -side * (d[0] + fore * j[0]),
        );
        for (const v of [-1, 1])
          nozzle(
            [a, v * (y + 0.06), b],
            [0, v, 0],
            0.127,
            (d, j) => -v * (d[1] + fore * j[1] + side * j[2]),
          );
      }
  }
  function cabin(z, r, accent) {
    // Pressurized command pod with recessed wrap-around observation band.
    cylinder(0, 0, z, r, r * 0.7, 1.36, white);
    cylinder(0, 0, z - 0.87, r * 0.715, r * 0.56, 0.4, blue);
    drum(0, 0, z - 0.66, 0.73 * r, 0.08, black);
    cylinder(0, 0, z - 1.25, r * 0.59, r * 0.39, 0.37, ceramic);
    drum(0, 0, z - 1.44, 0.39 * r, 0.1, accent);
    drum(0, 0, z - 1.52, 0.29 * r, 0.1, black);
    drum(0, 0, z - 1.58, 0.18 * r, 0.04, steel);
    drum(0, 0, z + 0.56, 1.02 * r, 0.18, accent);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const b = box(
        r * 0.647 * Math.sin(a),
        r * 0.647 * Math.cos(a),
        z - 0.86,
        0.048,
        0.058,
        0.44,
        steel,
      );
      b.rotation.set(-0.34, 0, -a, "ZXY");
    }
  }
  function pioneer() {
    // Three independent propulsion pods around a compact pressure vessel.
    cabin(-3.55, 1.31, orange);
    drum(0, 0, -2.66, 1.28, 0.48, black);
    drum(0, 0, -2.62, 1.32, 0.16, steel);
    cylinder(0, 0, -1.28, 1.53, 1.29, 2.24, white);
    drum(0, 0, -0.35, 1.56, 0.32, orange);
    drum(0, 0, 0.6, 1.49, 1.63, steel);
    drum(0, 0, 2.2, 1.14, 2.45, black);
    drum(0, 0, 3.45, 1.03, 0.23, ceramic);
    drum(0, 0, 3.6, 0.79, 0.15, steel);
    drum(0, 0, 3.69, 0.55, 0.1, black);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3,
        x = Math.sin(a),
        y = Math.cos(a);
      const panel = (d, z, w, h, l, m) => {
        const b = box(d * x, d * y, z, w, h, l, m);
        b.rotation.z = -a;
      };
      panel(1.6, 0.2, 1.22, 0.54, 3.32, steel);
      panel(1.94, 1.1, 1.5, 0.72, 3.12, white);
      panel(2.31, 0.94, 1.08, 0.06, 2.05, black);
      for (let j = 0; j < 8; j++)
        panel(2.36, 0.08 + j * 0.22, 0.86, 0.06, 0.12, j === 0 ? cyan : steel);
      cylinder(1.99 * x, 1.99 * y, -0.26, 0.84, 0.38, 1.6, ceramic);
      drum(1.99 * x, 1.99 * y, -1.08, 0.36, 0.09, black);
      drum(1.99 * x, 1.99 * y, -1.14, 0.24, 0.05, cyan);
      engine(2 * x, 2 * y, 4, 0.94, orange);
      for (const side of [-1, 1])
        drum(
          1.68 * x + side * 0.84 * y,
          1.68 * y - side * 0.84 * x,
          1.1,
          0.088,
          3.5,
          gold,
        );
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const latch = box(
        0.67 * Math.cos(a),
        0.67 * Math.sin(a),
        3.71,
        0.13,
        0.23,
        0.1,
        i % 2 ? black : gold,
      );
      latch.rotation.z = a;
    }
    drum(0, 0, 3.75, 0.38, 0.08, steel);
    drum(0, 0, 3.81, 0.31, 0.05, blue);
    box(0, 0, 3.85, 0.32, 0.052, 0.04, cyan);
    pods(2.86, 0.51, 2.18, orange);
  }
  function argosy() {
    cabin(-3.95, 1.12, yellow);
    box(0, 0, 0.12, 2.36, 2.3, 6.4, steel);
    for (const x of [-1, 1]) {
      box(0.55 * x, 1.25, 0, 0.34, 0.24, 6.73, black);
      drum(0.55 * x, 1.4, 0, 0.09, 6.3, gold);
      for (const v of [-1, 1]) {
        const a = x * 2.09,
          b = v * 0.95;
        // Stacked, ribbed freight canisters with armored end plates.
        const paint = x === v ? yellow : copper;
        box(a, b, -0.18, 1.93, 1.81, 4.95, black);
        box(a, b, -0.18, 1.99, 1.87, 4.55, paint);
        for (let j = 0; j < 9; j++) {
          const z = -2.14 + j * 0.49;
          box(a, b, z, 2.04, 1.93, 0.095, j % 4 === 0 ? steel : paint);
        }
        for (const t of [-1, 1]) {
          box(a, b, t * 2.21 - 0.18, 2.1, 1.98, 0.15, steel);
          box(a + t * 0.86, b + v * 0.96, -0.18, 0.11, 0.095, 4.5, ceramic);
        }
        box(a, b, -2.68, 1.5, 1.41, 0.06, steel);
        box(a, b, -2.72, 1.22, 1.17, 0.035, paint);
        box(a, b, -2.75, 0.89, 0.11, 0.03, black);
        box(a, b, 2.57, 1.79, 1.65, 0.78, steel);
        engine(a, b, 4.19, 0.77, yellow);
      }
    }
    for (const v of [-1, 1]) {
      box(0, v * 1.16, 3.4, 2.68, 0.27, 0.59, yellow);
      for (let j = -3; j <= 3; j++)
        box(j * 0.33, v * 1.16, 3.72, 0.13, 0.27, 0.055, black).rotation.z =
          0.43;
    }
    drum(0, 0, 3.45, 1, 0.97, black);
    drum(0, 0, 3.98, 0.9, 0.16, steel);
    drum(0, 0, 4.13, 0.68, 0.18, black);
    for (let i = -2; i <= 2; i++)
      box(0, 0.16 * i, 4.24, 0.74, 0.045, 0.07, amber);
    pods(2.94, 0.54, 3.21, yellow);
  }
  function halo() {
    cabin(-3.63, 1.05, teal);
    drum(0, 0, -1.29, 0.69, 3.47, black);
    for (let i = 0; i < 6; i++)
      drum(0, 0, -2.61 + i * 0.35, 0.77, 0.11, i === 2 ? teal : ceramic);
    drum(0, 0, 0.2, 1.24, 1.7, ceramic);
    drum(0, 0, 1.97, 0.85, 2.2, steel);
    // A segmented habitat with two illuminated rails and six paired spokes.
    const ring = (r, t, z, m, arc = 2 * Math.PI, start = 0) => {
      const o = mesh(
        new T.TorusGeometry(
          r,
          t,
          10,
          Math.ceil((96 * arc) / (2 * Math.PI)),
          arc,
        ),
        m,
        0,
        0,
        z,
      );
      o.rotation.z = start;
    };
    ring(3.71, 0.39, 0, black);
    for (const side of [-1, 1]) {
      ring(3.68, 0.075, side * 0.54, steel);
      ring(3.68, 0.034, side * 0.608, cyan);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ring(3.74, 0.55, 0, i % 3 === 0 ? teal : white, 0.46, a + 0.032);
      ring(3.74, 0.565, 0, gold, 0.04, a + 0.09);
      if (i % 2) continue;
      for (const side of [-1, 1]) {
        const bar = box(
          2.17 * Math.cos(a),
          2.17 * Math.sin(a),
          0.35 * side,
          2.73,
          0.18,
          0.21,
          steel,
        );
        bar.rotation.z = a;
      }
      drum(3.72 * Math.cos(a), 3.72 * Math.sin(a), 0, 0.39, 1.34, ceramic);
      drum(3.72 * Math.cos(a), 3.72 * Math.sin(a), 0.7, 0.26, 0.14, black);
      drum(3.72 * Math.cos(a), 3.72 * Math.sin(a), 0.78, 0.16, 0.04, amber);
    }
    drum(0, 0, 2.67, 1.35, 0.48, teal);
    engine(0, 0, 4.12, 1.26, teal);
    for (const x of [-1, 1]) {
      drum(1.46 * x, 0, 2.67, 0.42, 1.72, white);
      engine(1.46 * x, 0, 3.74, 0.48, teal);
    }
    pods(2.04, 0.43, 2.07, teal);
  }
  // Build each model once and retain only the chosen one in the scene.
  const fleet = new Map([["vector", { ship, exhaust }]]);
  let current = "vector";
  function select(model) {
    if (current === model) return;
    scene.remove(ship);
    if (!fleet.has(model)) {
      ship = new T.Group();
      exhaust = [];
      ({ pioneer, argosy, halo })[model]();
      fleet.set(model, { ship, exhaust });
    }
    ({ ship, exhaust } = fleet.get(model));
    current = model;
    scene.add(ship);
  }
  let lastW, lastH;
  return function draw({
    w,
    h,
    dpr,
    axes,
    eye,
    zoom,
    focal,
    lift,
    drive,
    jet,
    model,
    clock,
  }) {
    select(model);
    if (w !== lastW || h !== lastH || dpr !== renderer.getPixelRatio()) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      lastW = w;
      lastH = h;
    }
    const world = ([x, y, z]) => new T.Vector3(x, z, -y);
    ship.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(
        world(axes[0]),
        world(axes[1]),
        world(axes[2]).negate(),
      ),
    );
    // Use the sky's perspective in chase so the hull's longitudinal lines
    // converge at FWD. Preserve the inspection camera's framing in orbit.
    const lens = focal || h / (2 * Math.tan((19 * Math.PI) / 180));
    const radius = zoom * Math.max(1, lens / w, lens / (1.45 * h));
    camera.fov = (360 / Math.PI) * Math.atan(h / (2 * lens));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.copy(world(eye[2])).multiplyScalar(-radius);
    camera.up.copy(world(eye[1]));
    camera.lookAt(0, 0, 0);
    // Truck the camera vertically without rotating the sky or forward ray.
    camera.position.addScaledVector(camera.up, (-lift * radius) / lens);
    const pulse = 1 + 0.045 * Math.cos(clock * 48);
    for (const update of exhaust) update(drive, pulse, jet);
    renderer.render(scene, camera);
  };
}
