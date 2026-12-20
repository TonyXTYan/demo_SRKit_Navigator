// Motion in the pilot's chosen local reference frame. The two directions
// along a boost are invariant under aberration. Keep them separate from
// thrust, the nose and the camera. The host supplies its eye projection.
function drawHeading(
  ctx,
  { velocity, view, project, arrows = true, inset = 28 },
) {
  const speed = velocity && Math.hypot(...velocity);
  if (!speed || speed < 1e-6) return;
  const dir = Array.from(velocity, (x) => x / speed);
  const { width: w, height: h } = ctx.canvas;
  const dot = (v) => dir[0] * v[0] + dir[1] * v[1] + dir[2] * v[2];
  const inside = (p) =>
    p && p[0] > 24 && p[0] < w - 24 && p[1] > 24 && p[1] < h - 24;
  const forward = project(dir);
  const backward = project(dir.map((x) => -x));
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ctx.fillStyle = "#44ee44";
  ctx.shadowColor = "#001509";
  ctx.shadowBlur = 4;
  ctx.lineCap = "round";
  if (inside(forward) || inside(backward)) {
    const pro = inside(forward);
    const [x, y] = pro ? forward : backward;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    const stroke = (a, b, c, d) => {
      ctx.moveTo(x + a, y + b);
      ctx.lineTo(x + c, y + d);
    };
    if (pro) {
      stroke(-20, 0, -8, 0);
      stroke(8, 0, 20, 0);
      stroke(0, -15, 0, -8);
    } else {
      const k = 8 * Math.SQRT1_2;
      stroke(-k, -k, k, k);
      stroke(-k, k, k, -k);
    }
    ctx.stroke();
  }
  // Match the first-person HUD: only prograde gets an edge arrow.
  if (arrows && !inside(forward)) {
    const right = dot(view[0]),
      down = -dot(view[1]),
      len = Math.hypot(right, down);
    const dx = len > 1e-7 ? right / len : 0,
      dy = len > 1e-7 ? down / len : 1;
    const dist = Math.min(
      (w / 2 - 28) / (Math.abs(dx) || 1e-9),
      (h / 2 - Math.min(inset, h * 0.36)) / (Math.abs(dy) || 1e-9),
    );
    const x = w / 2 + dist * dx,
      y = h / 2 + dist * dy;
    ctx.beginPath();
    ctx.moveTo(x + 14 * dx, y + 14 * dy);
    ctx.lineTo(x - 7 * dy, y + 7 * dx);
    ctx.lineTo(x + 7 * dy, y - 7 * dx);
    ctx.closePath();
    ctx.fill();
    ctx.font = "bold 12px monospace";
    ctx.textAlign = dx > 0.3 ? "right" : dx < -0.3 ? "left" : "center";
    ctx.textBaseline = dy > 0.3 ? "bottom" : dy < -0.3 ? "top" : "middle";
    const angle =
      (Math.acos(Math.max(-1, Math.min(1, dot(view[2])))) * 180) / Math.PI;
    ctx.fillText("PRO " + Math.round(angle) + "°", x - 10 * dx, y - 10 * dy);
  }
  ctx.restore();
}
