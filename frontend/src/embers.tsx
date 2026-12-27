import { useEffect, useRef } from "react";

export default function Embers() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current!;
    const gl = element.getContext("webgl", { alpha: true, antialias: false });
    if (!gl) return;

    const vertex = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vertex, `
      attribute vec3 seed;
      uniform float time;
      varying float glow;
      void main() {
        float y = fract(seed.y + time * (0.025 + seed.z * 0.04));
        float depth = 1.0 + seed.z * 0.85;
        float x = seed.x + sin(y * 7.0 + seed.z * 18.0) * 0.10;
        gl_Position = vec4(x / depth, (y * 2.0 - 1.0) / depth, 0.0, 1.0);
        gl_PointSize = 1.0 + 4.0 * seed.z;
        glow = sin(y * 3.14159) * (1.0 - 0.5 * seed.z);
      }
    `);
    gl.compileShader(vertex);
    const fragment = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fragment, `
      precision mediump float;
      varying float glow;
      void main() {
        float falloff = max(0.0, 1.0 - 2.0 * length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(1.0, 0.51, 0.20, falloff * glow);
      }
    `);
    gl.compileShader(fragment);
    const program = gl.createProgram()!;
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
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const points = new Float32Array(120);
    for (let i = 0; i < points.length; i += 3) {
      points[i] = Math.random() * 2.4 - 1.2;
      points[i + 1] = Math.random();
      points[i + 2] = Math.random();
    }
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    const seed = gl.getAttribLocation(program, "seed");
    const time = gl.getUniformLocation(program, "time");
    gl.vertexAttribPointer(seed, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(seed);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const resize = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio || 1, 1.5);
      element.width = Math.max(1, element.clientWidth * scale);
      element.height = Math.max(1, element.clientHeight * scale);
      gl.viewport(0, 0, element.width, element.height);
    });
    resize.observe(element);
    let frame = 0;
    const draw = (now: number) => {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(time, now / 1000);
      gl.drawArrays(gl.POINTS, 0, points.length / 3);
      frame = requestAnimationFrame(draw);
    };
    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(draw);
    });
    visibility.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      resize.disconnect();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, []);
  return <canvas ref={canvas} className="hero-embers" aria-hidden="true" />;
}
