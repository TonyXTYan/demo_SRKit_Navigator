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
    ship = new T.Group(),
    camera = new T.PerspectiveCamera(38, 1, 0.1, 180);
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
  // The fore and aft pods provide translation together and torque in pairs.
  const exhaust = [];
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
    exhaust.push(({ drive, yaw, pitch, roll }, pulse) => {
      const level = Math.min(1, power(drive, yaw, pitch, roll));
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
        (d, yaw) => -sign * (d[0] + fore * yaw),
      );
      for (const side of [-1, 1])
        nozzle(
          [x, center + side * height, z],
          [0, side, 0],
          0.129,
          (d, yaw, pitch, roll) => -side * (d[1] + fore * pitch + sign * roll),
        );
    }
  }
  let lastW, lastH;
  return function draw({
    w,
    h,
    dpr,
    axes,
    eye,
    zoom,
    drive,
    rotation,
    pitch,
    clock,
  }) {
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
    const radius = zoom * Math.max(1, (1.46 * h) / w);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.copy(world(eye[2])).multiplyScalar(-radius);
    camera.up.copy(world(eye[1]));
    camera.lookAt(0, 0, 0);
    // Project world-up yaw onto body yaw and roll at high pitch.
    const mix = {
      drive,
      yaw: rotation[0] * Math.cos(pitch),
      pitch: rotation[1],
      roll: rotation[0] * Math.sin(pitch),
    };
    const pulse = 1 + 0.045 * Math.cos(clock * 48);
    for (const update of exhaust) update(mix, pulse);
    renderer.render(scene, camera);
  };
}
