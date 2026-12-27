import { useEffect, useRef } from "react";

export default function Embers({ scrollProgress = 0 }: { scrollProgress?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(scrollProgress);
  progressRef.current = scrollProgress;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = element.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" });
    } catch {
      return;
    }
    if (!gl) return;

    const vertex = gl.createShader(gl.VERTEX_SHADER);
    const fragment = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vertex || !fragment) return;

    gl.shaderSource(
      vertex,
      `
      attribute vec4 seed;
      uniform float time;
      uniform float scroll;
      uniform vec2 pointer;
      varying float glow;
      varying float heat;
      void main() {
        float speed = 0.022 + seed.z * 0.045;
        float y = fract(seed.y + time * speed + scroll * (0.18 + seed.z * 0.25));
        float depth = 0.9 + seed.z * 1.15;
        float drift = sin(y * 6.28318 + seed.w * 6.28318) * (0.06 + 0.07 * seed.z);
        float px = (pointer.x - 0.5) * 0.14 * (1.0 - seed.z * 0.55);
        float py = (pointer.y - 0.5) * -0.08 * (1.0 - seed.z * 0.55);
        float x = seed.x + drift + px;
        gl_Position = vec4(x / depth, ((y * 2.15 - 1.075) + py) / depth, 0.0, 1.0);
        gl_PointSize = (2.0 + 7.5 * (1.0 - seed.z * 0.7)) * (0.85 + 0.3 * sin(time * 2.2 + seed.w * 12.0));
        glow = sin(clamp(y, 0.0, 1.0) * 3.14159) * (0.35 + 0.65 * (1.0 - seed.z * 0.6));
        heat = seed.w;
      }
      `,
    );
    gl.compileShader(vertex);

    gl.shaderSource(
      fragment,
      `
      precision mediump float;
      varying float glow;
      varying float heat;
      void main() {
        float dist = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(1.0, 0.0, dist);
        float halo = pow(core, 2.2);
        vec3 amber = vec3(1.0, 0.66, 0.28);
        vec3 ember = vec3(0.95, 0.34, 0.12);
        vec3 gold = vec3(1.0, 0.87, 0.56);
        vec3 col = mix(ember, mix(amber, gold, core * 0.65), heat);
        gl_FragColor = vec4(col, halo * glow * 0.85);
      }
      `,
    );
    gl.compileShader(fragment);

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    gl.useProgram(program);
    const count = 64;
    const points = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      points[i * 4] = Math.random() * 2.6 - 1.3;
      points[i * 4 + 1] = Math.random();
      points[i * 4 + 2] = Math.random();
      points[i * 4 + 3] = Math.random();
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);

    const seedLoc = gl.getAttribLocation(program, "seed");
    const timeLoc = gl.getUniformLocation(program, "time");
    const scrollLoc = gl.getUniformLocation(program, "scroll");
    const pointerLoc = gl.getUniformLocation(program, "pointer");
    gl.vertexAttribPointer(seedLoc, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(seedLoc);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    let px = 0.5;
    let py = 0.5;
    let tpx = 0.5;
    let tpy = 0.5;
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      tpx = event.clientX / Math.max(1, window.innerWidth);
      tpy = event.clientY / Math.max(1, window.innerHeight);
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const resize = new ResizeObserver(() => {
      if (!gl) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      element.width = Math.max(1, Math.round(element.clientWidth * scale));
      element.height = Math.max(1, Math.round(element.clientHeight * scale));
      gl.viewport(0, 0, element.width, element.height);
    });
    resize.observe(element);

    let frame = 0;
    let inView = true;
    const draw = (now: number) => {
      if (!gl || document.hidden || !inView) return;
      px += (tpx - px) * 0.05;
      py += (tpy - py) * 0.05;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(timeLoc, now / 1000);
      gl.uniform1f(scrollLoc, progressRef.current);
      gl.uniform2f(pointerLoc, px, py);
      gl.drawArrays(gl.POINTS, 0, count);
      frame = requestAnimationFrame(draw);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      if (inView && !document.hidden) frame = requestAnimationFrame(draw);
    };

    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) start();
      else cancelAnimationFrame(frame);
    });
    visibility.observe(element);

    const onHidden = () => {
      if (document.hidden) cancelAnimationFrame(frame);
      else start();
    };
    document.addEventListener("visibilitychange", onHidden);

    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      resize.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onHidden);
      gl?.deleteBuffer(buffer);
      gl?.deleteProgram(program);
    };
  }, []);

  return <canvas ref={canvas} className="hero-embers" aria-hidden="true" />;
}
