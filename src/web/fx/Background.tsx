import { useEffect, useRef } from 'preact/hooks';

// Domain-warped "paint swirl" in the spirit of Balatro's backdrop, drawn at low resolution
// and scaled up pixelated. The palette eases between moods for each phase of the hand.

export type Mood = 'title' | 'election' | 'play' | 'result';

const MOODS: Record<Mood, [number[], number[], number[]]> = {
  // [deep, mid, highlight] RGB 0..1
  title: [[0.09, 0.05, 0.16], [0.45, 0.09, 0.2], [0.95, 0.62, 0.22]],
  election: [[0.06, 0.07, 0.2], [0.24, 0.16, 0.52], [0.9, 0.45, 0.32]],
  play: [[0.03, 0.12, 0.12], [0.07, 0.36, 0.33], [0.78, 0.2, 0.22]],
  result: [[0.12, 0.07, 0.04], [0.58, 0.32, 0.08], [0.98, 0.8, 0.35]],
};

const FRAG = `
precision mediump float;
uniform vec2 res;
uniform float t;
uniform vec3 c0; uniform vec3 c1; uniform vec3 c2;
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*res) / res.y;
  float r = length(uv);
  float a = atan(uv.y, uv.x) + 0.9*sin(t*0.07) * (1.2 - r);
  vec2 p = vec2(cos(a), sin(a)) * r * 3.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    p += 0.55 * vec2(sin(p.y*1.3 + t*0.21 + fi), cos(p.x*1.1 - t*0.17 + fi*1.7));
  }
  float v = 0.5 + 0.5*sin(p.x*0.9 + p.y*0.7);
  float w = 0.5 + 0.5*sin(length(p)*1.4 - t*0.3);
  vec3 col = mix(c0, c1, smoothstep(0.15, 0.85, v));
  col = mix(col, c2, smoothstep(0.82, 0.98, v*w) * 0.75);
  col *= 1.0 - 0.45*smoothstep(0.35, 1.0, r);
  gl_FragColor = vec4(col, 1.0);
}`;

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

export function Background({ mood, still }: { mood: Mood; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(MOODS[mood]);
  target.current = MOODS[mood];

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: false });
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const cur = MOODS.title.map((c) => [...c]);
    let raf = 0;
    const t0 = performance.now();
    const frame = () => {
      const w = 320;
      const h = Math.round((w * window.innerHeight) / Math.max(1, window.innerWidth));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) cur[k][j] += (target.current[k][j] - cur[k][j]) * 0.03;
      gl.uniform2f(u('res'), w, h);
      gl.uniform1f(u('t'), still ? 12 : (performance.now() - t0) / 1000);
      gl.uniform3fv(u('c0'), cur[0]);
      gl.uniform3fv(u('c1'), cur[1]);
      gl.uniform3fv(u('c2'), cur[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [still]);

  return <canvas ref={ref} class="bg-canvas" aria-hidden="true" />;
}
