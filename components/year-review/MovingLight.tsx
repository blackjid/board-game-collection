"use client";

import { useEffect, useRef } from "react";
import { coverUrl } from "@/lib/year-picture";

const VERTEX = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
// The cover's colours, blurred and slowly bent by two waves, with a soft band of light
const FRAGMENT = `precision mediump float;varying vec2 v;uniform sampler2D c;uniform float t,r;
vec3 soft(vec2 u){vec3 s=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture2D(c,clamp(u+vec2(float(i),float(j))*.075,.03,.97)).rgb;return s/9.;}
float n(vec2 q){return sin(q.x+sin(q.y*1.3+t*.21))*.5+sin(q.y*.9-t*.17+sin(q.x*1.1-t*.13))*.5;}
void main(){vec2 q=vec2(v.x*r,v.y)*2.6;float a=n(q),b=n(q.yx*1.2+3.1+a);
vec3 col=soft(vec2(v.x,1.-v.y)+vec2(a,b)*.24);float g=dot(col,vec3(.3,.59,.11));col=mix(vec3(g),col,1.35);
float light=pow(1.-abs(sin(q.x*1.1+q.y*.6+a*1.9+t*.12)),3.);col+=col*light*.26;
col*=.8-.22*length(v-.5);float d=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5);gl_FragColor=vec4(col+(d-.5)/160.,1.);}`;

const FRAME_MS = 32;
/** Then it comes to rest: nobody looks at a backdrop for longer */
const MOVES_MS = 20_000;
const SLOWS_MS = 3_000;

/** Null where the browser cannot draw it */
function painter(canvas: HTMLCanvasElement, cover: HTMLImageElement) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  const small = document.createElement("canvas");
  small.width = small.height = 16;
  const context = small.getContext("2d");
  const program = gl?.createProgram();
  if (!gl || !context || !program) return null;
  context.drawImage(cover, 0, 0, 16, 16);

  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, small);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  const time = gl.getUniformLocation(program, "t");
  const ratio = gl.getUniformLocation(program, "r");
  return {
    draw(seconds: number) {
      // Half size is enough for something this soft
      const width = Math.max(1, Math.round(canvas.clientWidth / 2));
      const height = Math.max(1, Math.round(canvas.clientHeight / 2));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform1f(ratio, width / height);
      gl.uniform1f(time, 20 + seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // Browsers allow few of these at once
    release: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}

/**
 * The colours of a cover, flowing slowly behind it. Decoration: put a still
 * backdrop under it, which stays when there is no WebGL or less motion is asked
 * for. It rests while it is off screen, and for good after a while.
 */
export function MovingLight({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = box.current;
    if (!parent || !window.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // A canvas of its own for each run: a released context never comes back
    const canvas = document.createElement("canvas");
    canvas.className = "size-full opacity-0 transition-opacity duration-700";
    let paint: ReturnType<typeof painter> = null;
    let frame = 0;
    let last = 0;
    let shown = 0; // Milliseconds of movement so far
    let phase = 0;

    const step = (now: number) => {
      const passed = now - last;
      if (passed >= FRAME_MS) {
        last = now;
        // After a pause it goes on from where it was
        const delta = Math.min(passed, 100);
        shown += delta;
        phase += (delta / 1000) * Math.min(1, Math.max(0, (MOVES_MS - shown) / SLOWS_MS));
        paint?.draw(phase);
      }
      frame = shown < MOVES_MS ? requestAnimationFrame(step) : 0;
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const visible = new IntersectionObserver(([entry]) => {
      stop();
      if (entry.isIntersecting && shown < MOVES_MS) frame = requestAnimationFrame(step);
    });
    const cover = new Image();
    cover.onload = () => {
      paint = painter(canvas, cover);
      if (!paint) return;
      parent.append(canvas);
      paint.draw(0);
      canvas.style.opacity = "1";
      visible.observe(canvas);
    };
    const lost = () => {
      stop();
      canvas.remove();
    };
    canvas.addEventListener("webglcontextlost", lost);
    cover.src = coverUrl(src, 256);

    return () => {
      cover.onload = null;
      visible.disconnect();
      stop();
      canvas.removeEventListener("webglcontextlost", lost);
      paint?.release();
      canvas.remove();
    };
  }, [src]);

  return <div ref={box} aria-hidden className="absolute inset-0 print:hidden" />;
}
