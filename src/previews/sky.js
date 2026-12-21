// Sample the cylindrical artwork along each camera ray. The polar caps
// continue past the artwork with a stationary procedural star field.
function buildSky(canvas) {
  const T = THREE;
  const webgl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  if (!webgl) {
    // CSS fallback for browsers without GPU support.
    return (eye, w, h, px) => {
      const [r, u, f] = eye;
      const half = Math.hypot(w, h) / 2;
      const limit = Math.max(0, px * Math.PI * 0.32 - half);
      Object.assign(canvas.style, {
        width: half * 2 + "px",
        height: half * 2 + "px",
        left: w / 2 - half + "px",
        top: h / 2 - half + "px",
        transform: "rotate(" + Math.atan2(r[2], u[2]) + "rad)",
        backgroundSize: 2 * Math.PI * px + "px auto",
        backgroundPosition:
          half -
          px * (Math.PI + Math.atan2(f[0], f[1])) +
          "px " +
          (half -
            px * Math.PI * 0.32 +
            Math.max(-limit, Math.min(limit, px * Math.asin(f[2])))) +
          "px",
      });
    };
  }
  const renderer = new T.WebGLRenderer({ canvas, context: webgl });
  const scene = new T.Scene(),
    cam = new T.Camera();
  let ready = false,
    previous;
  const image = new T.TextureLoader().load("../cockpit-assets/sky.webp", () => {
    ready = true;
  });
  image.minFilter = T.LinearFilter;
  image.generateMipmaps = false;
  const uniforms = {
    sky: { value: image },
    rays: { value: new T.Matrix3() },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen=position.xy;
        gl_Position=vec4(screen,0.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D sky;
      uniform mat3 rays;
      varying vec2 screen;
      vec3 polar(vec3 n) {
        vec2 p=n.xy*260.;
        vec2 cell=floor(p);
        float seed=fract(sin(dot(cell,vec2(73.15,327.4)))*4359.3);
        float star=exp(-65.*dot(fract(p)-.5,fract(p)-.5))*smoothstep(.96,1.,seed);
        return vec3(.015,.029,.064)+star*vec3(.68,.82,1.);
      }
      void main(){
        vec3 n=normalize(rays*vec3(screen,1.));
        float lng=atan(n.x,n.y)/6.2831853+.5;
        float lat=asin(clamp(n.z,-1.,1.))/2.0106193;
        vec3 color=texture2D(sky,vec2(lng,.5+lat)).rgb;
        // Blend the edges of the original strip at the rear meridian.
        float edge=min(lng,1.-lng);
        if(edge<.024) color=mix(color,texture2D(sky,vec2(1.-lng,.5+lat)).rgb,
                               .5*(1.-smoothstep(0.,.024,edge)));
        if(abs(lat)>.41) color=mix(color,polar(n),smoothstep(.41,.50,abs(lat)));
        gl_FragColor=vec4(color,1.);
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  canvas.addEventListener("webglcontextrestored", () => {
    previous = null;
  });
  return (eye, w, h, px, dpr) => {
    if (!ready) return;
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    const resize = canvas.width !== width || canvas.height !== height;
    const [r, u, f] = eye;
    const a = w / (2 * px),
      b = h / (2 * px);
    const rays = uniforms.rays.value;
    rays.set(
      a * r[0],
      b * u[0],
      f[0],
      a * r[1],
      b * u[1],
      f[1],
      a * r[2],
      b * u[2],
      f[2],
    );
    if (!resize && previous && rays.equals(previous)) return;
    if (resize) renderer.setSize(width, height, false);
    previous = rays.clone();
    canvas.style.background = "none";
    renderer.render(scene, cam);
  };
}
