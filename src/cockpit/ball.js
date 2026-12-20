// All inputs use the host's rest-frame axes. The ball looks forward along
// the ship nose, independent of a free-look camera or headset.
function attitudeBall(canvas) {
  const c = canvas.getContext("2d"),
    tau = 2 * Math.PI;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const circle = (x, y, r) => {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
  };
  const grid = [];
  for (let i = -2; i <= 2; i++) {
    const el = (i * Math.PI) / 6;
    grid.push(
      Array.from({ length: 121 }, (_, k) => {
        const a = (k * tau) / 120;
        return [
          Math.cos(a) * Math.cos(el),
          Math.sin(a) * Math.cos(el),
          Math.sin(el),
        ];
      }),
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12;
    grid.push(
      Array.from({ length: 61 }, (_, k) => {
        const el = (k * Math.PI) / 60 - Math.PI / 2;
        return [
          Math.cos(a) * Math.cos(el),
          Math.sin(a) * Math.cos(el),
          Math.sin(el),
        ];
      }),
    );
  }
  return function draw({ axes, velocity, target, thrust, aim }) {
    const [r, u, f] = axes,
      R = 51;
    const s = canvas.width / 132;
    c.setTransform(s, 0, 0, s, canvas.width / 2, canvas.height / 2);
    c.clearRect(-66, -66, 132, 132);
    circle(0, 0, 60);
    c.fillStyle = "#060f19cc";
    c.fill();
    c.strokeStyle = "#c5eaff52";
    c.lineWidth = 0.75;
    c.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i * tau) / 60;
      c.beginPath();
      c.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      c.lineTo(
        Math.cos(a) * (i % 5 ? 56 : 59),
        Math.sin(a) * (i % 5 ? 56 : 59),
      );
      c.strokeStyle = i % 5 ? "#accbd07a" : "#cee5ef";
      c.stroke();
    }
    c.save();
    circle(0, 0, R);
    c.clip();
    c.fillStyle = "#733f2c";
    c.fillRect(-R, -R, 2 * R, 2 * R);
    // The projected equator is half an ellipse. Its signed minor axis
    // determines how much of the northern hemisphere faces the pilot.
    c.save();
    c.rotate(Math.atan2(r[2], u[2]));
    c.beginPath();
    c.arc(0, 0, R, Math.PI, tau);
    for (let k = 0; k <= 64; k++) {
      const a = (k * Math.PI) / 64;
      c.lineTo(R * Math.cos(a), R * f[2] * Math.sin(a));
    }
    c.fillStyle = "#205987";
    c.fill();
    c.restore();
    const shade = c.createRadialGradient(-11, -14, 3, 0, 0, R);
    shade.addColorStop(0, "#c7f7ff21");
    shade.addColorStop(0.68, "#020b191f");
    shade.addColorStop(1, "#0007199f");
    c.fillStyle = shade;
    c.fillRect(-R, -R, 2 * R, 2 * R);
    for (const [i, row] of grid.entries()) {
      c.beginPath();
      let front = false;
      for (const v of row) {
        if (dot(v, f) < -0.0001) {
          front = false;
          continue;
        }
        const x = dot(v, r) * R,
          y = -dot(v, u) * R;
        if (front) c.lineTo(x, y);
        else c.moveTo(x, y);
        front = true;
      }
      c.strokeStyle = i === 2 ? "#e3f6ff" : "#d5e8ff69";
      c.lineWidth = i === 2 ? 1.2 : 0.65;
      c.stroke();
    }
    c.restore();
    circle(0, 0, R);
    c.strokeStyle = "#c3edff77";
    c.lineWidth = 0.75;
    c.stroke();
    c.save();
    c.lineWidth = 1.8;
    c.shadowColor = "#011";
    c.shadowBlur = 4;
    const line = (x, y, a, b) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(a, b);
      c.stroke();
    };
    function mark(d, kind, color) {
      if (!d || Math.hypot(...d) < 1e-6) return;
      const x = dot(d, r),
        y = -dot(d, u),
        back = dot(d, f) < 0;
      const len = Math.hypot(x, y);
      if (back && len < 0.001) return;
      const scale = back ? (R - 1) / len : R / Math.hypot(...d);
      const a = x * scale,
        b = y * scale;
      c.globalAlpha = back ? 0.62 : 1;
      c.strokeStyle = c.fillStyle = color;
      if (kind === "thrust") {
        if (back) c.setLineDash([3, 3]);
        line(0, 0, a, b);
        c.setLineDash([]);
        circle(a, b, 3.5);
        if (back) c.stroke();
        else c.fill();
      } else if (kind === "target") {
        c.beginPath();
        c.moveTo(a, b - 7);
        c.lineTo(a + 7, b);
        c.lineTo(a, b + 7);
        c.lineTo(a - 7, b);
        c.closePath();
        c.stroke();
      } else if (kind === "aim") {
        circle(a, b, 2.5);
        c.fill();
      } else {
        circle(a, b, 4);
        c.stroke();
        if (kind === "pro") {
          line(a - 8, b, a - 4, b);
          line(a + 4, b, a + 8, b);
          line(a, b - 4, a, b - 8);
        } else {
          line(a - 3, b - 3, a + 3, b + 3);
          line(a + 3, b - 3, a - 3, b + 3);
        }
      }
    }
    mark(velocity, "pro", "#b6ff8c");
    mark(
      velocity?.map((x) => -x),
      "retro",
      "#ffa796",
    );
    mark(target, "target", "#ffcb6f");
    mark(aim, "aim", "#fff");
    mark(thrust, "thrust", "#54faff");
    c.globalAlpha = 1;
    c.strokeStyle = "#fff";
    line(-17, 0, -10, 0);
    line(10, 0, 17, 0);
    line(0, 8, 0, 12);
    c.restore();
  };
}
