// The scene supplies extended sRGB divided by encoded peak white. Copy it
// before WebGL discards the drawing buffer. No CPU readback or frame queue.
function createHDR(canvas, report) {
  const high = matchMedia("(dynamic-range: high)");
  let active = null,
    requested = false,
    revision = 0,
    failed = "";
  function status() {
    report(
      failed
        ? "SDR fallback · " + failed
        : !requested
          ? "Standard dynamic range"
          : !active
            ? "Checking extended output…"
            : high.matches
              ? "HDR · extended output"
              : "Extended output enabled · display HDR not detected. Highlights may clip.",
    );
  }
  function changed() {
    if (requested) {
      requested = false;
      enable(true);
    }
  }
  high.addEventListener?.("change", changed);
  function dispose() {
    canvas.hidden = true;
    if (active) {
      const { ctx, device, texture } = active;
      active = null;
      ctx.unconfigure();
      texture?.destroy();
      device.destroy();
    }
  }
  function fail(reason) {
    dispose();
    failed = reason;
    status();
  }
  async function enable(value) {
    if (requested === value) return;
    requested = value;
    const id = ++revision;
    dispose();
    failed = "";
    status();
    if (!value) return;
    let device, ctx;
    try {
      if (!high.matches) throw Error("HDR display not detected");
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) throw Error("WebGPU unavailable");
      if (adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter)
        throw Error("Hardware WebGPU required");
      device = await adapter.requestDevice();
      if (id !== revision) {
        device.destroy();
        return;
      }
      ctx = canvas.getContext("webgpu");
      if (!ctx) throw Error("WebGPU canvas unavailable");
      ctx.configure({
        device,
        format: "rgba16float",
        colorSpace: "srgb",
        alphaMode: "opaque",
        toneMapping: { mode: "extended" },
      });
      if (
        ctx.getConfiguration &&
        ctx.getConfiguration()?.toneMapping?.mode !== "extended"
      )
        throw Error("Extended tone mapping unavailable");
      const module = device.createShaderModule({
        code: `
        @group(0) @binding(0) var image: texture_2d<f32>;
        @group(0) @binding(1) var<uniform> scale: f32;
        @vertex fn vs(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f{
          let p=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
          return vec4f(p[i],0,1);
        }
        @fragment fn fs(@builtin(position) pos:vec4f) -> @location(0) vec4f {
          return vec4f(textureLoad(image,vec2i(pos.xy),0).rgb*scale,1);
        }`,
      });
      const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [{ format: "rgba16float" }],
        },
      });
      const scale = device.createBuffer({
        size: 4,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      active = { device, ctx, pipeline, scale };
      device.lost.then(() => {
        if (active?.device === device) fail("WebGPU device lost");
      });
      device.addEventListener("uncapturederror", () => {
        if (active?.device === device) fail("WebGPU presentation error");
      });
      status();
    } catch (e) {
      ctx?.unconfigure();
      device?.destroy();
      if (id === revision) fail(e.message);
    }
  }
  function present(source, peak) {
    const { device, ctx, pipeline, scale } = active;
    const { width, height } = source;
    try {
      if (
        !active.texture ||
        width !== canvas.width ||
        height !== canvas.height
      ) {
        if (Math.max(width, height) > device.limits.maxTextureDimension2D)
          throw Error("Resolution exceeds WebGPU limit");
        active.texture?.destroy();
        canvas.width = width;
        canvas.height = height;
        active.texture = device.createTexture({
          size: [width, height],
          format: "rgba8unorm",
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        });
        active.bind = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: active.texture.createView() },
            { binding: 1, resource: { buffer: scale } },
          ],
        });
      }
      device.queue.writeBuffer(
        scale,
        0,
        new Float32Array([1.055 * peak ** (1 / 2.4) - 0.055]),
      );
      device.queue.copyExternalImageToTexture(
        { source },
        { texture: active.texture },
        [width, height],
      );
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: [0, 0, 0, 1],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, active.bind);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      canvas.hidden = false;
    } catch (e) {
      fail(e.message);
    }
  }
  status();
  return {
    enable,
    present,
    destroy() {
      high.removeEventListener?.("change", changed);
      revision++;
      dispose();
    },
    get ready() {
      return !!active;
    },
  };
}
