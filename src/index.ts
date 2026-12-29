function base83decode(source: string) {
  let result = 0;
  for (let i = 0; i < source.length; i++) {
    result =
      result * 83 +
      "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~".indexOf(
        source[i]
      );
  }
  return result;
}

function transform(source: Float32Array, width: number, height: number) {
  const target = new Float32Array(source.length);
  for (let w = 0; w < width; w++) {
    for (let x = 0; x < width; x++) {
      const basis =
        (3 * Math.cos((Math.PI * x * (w + 0.5)) / width)) /
        (2 + Math.cos((Math.PI * x) / width));
      for (let y = 0; y < height; y++) {
        for (let i = 0; i < 3; i++) {
          target[(w * height + y) * 3 + i] +=
            source[(y * width + x) * 3 + i] * basis;
        }
      }
    }
  }
  return target;
}

function dc(source: number, target: Float32Array) {
  target[0] = dcInner(source >> 16);
  target[1] = dcInner((source >> 8) & 255);
  target[2] = dcInner(source & 255);
}

function dcInner(source: number) {
  const value = source / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function ac(source: number, target: Float32Array, maximum: number) {
  target[0] = acInner(Math.floor(source / 361)) * maximum;
  target[1] = acInner(Math.floor(source / 19) % 19) * maximum;
  target[2] = acInner(source % 19) * maximum;
}

function acInner(source: number) {
  const value = (source - 9) / 9;
  return Math.sign(value) * Math.abs(value) ** 2;
}

const resources = new WeakMap<WebGL2RenderingContext, readonly [program: WebGLProgram, texture: WebGLTexture]>();

let shared: HTMLCanvasElement | OffscreenCanvas | undefined;

export function render(
  source: string,
  target: HTMLCanvasElement | OffscreenCanvas,
  punch = 1
) {
  const { width, height } = target;
  if (!width || !height) {
    return;
  }
  const context = target.getContext("2d") as CanvasRenderingContext2D | null;
  if (!context) {
    return draw(source, target, punch);
  }
  if (!shared || (shared.getContext("webgl2") as WebGL2RenderingContext).isContextLost()) {
    shared =
      typeof document === "undefined"
        ? new OffscreenCanvas(width, height)
        : document.createElement("canvas");
  }
  if (shared.width !== width) {
    shared.width = width;
  }
  if (shared.height !== height) {
    shared.height = height;
  }
  draw(source, shared, punch);
  context.drawImage(shared, 0, 0);
}

function draw(
  source: string,
  target: HTMLCanvasElement | OffscreenCanvas,
  punch: number
) {
  const size = base83decode(source[0]);
  const width = (size % 9) + 1;
  const height = (size - width + 1) / 9 + 1;
  const maximum = ((base83decode(source[1]) + 1) / 166) * punch;
  const parameters = new Float32Array(3 * width * height);
  for (let i = 0; i < width * height; i++) {
    if (i) {
      ac(
        base83decode(source.slice(i * 2 + 4, i * 2 + 6)),
        parameters.subarray(i * 3, (i + 1) * 3),
        maximum
      );
    } else {
      dc(base83decode(source.slice(2, 6)), parameters.subarray(0, 3));
    }
  }
  const colors = transform(
    transform(parameters, width, height),
    height,
    width
  );
  const gl = target.getContext("webgl2")! as WebGL2RenderingContext;
  if (gl.isContextLost()) {
    return;
  }
  const [program, texture] = resources.get(gl) ?? setup(gl);
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGB16F,
    width,
    height,
    0,
    gl.RGB,
    gl.FLOAT,
    colors
  );
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function setup(gl: WebGL2RenderingContext) {
  const vertexShader = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(
    vertexShader,
    `#version 300 es
out vec2 a;` +
      `void main(){` +
      `a=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;` +
      `gl_Position=vec4(a*2.-1.,0.,1.);` +
      `a.y=1.-a.y;` +
      `}`
  );
  gl.compileShader(vertexShader);
  const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(
    fragmentShader,
    // prettier-ignore
    `#version 300 es
precision highp float;` +
      `in vec2 a;` +
      `uniform sampler2D b;` +
      `out vec4 c;` +
      `void main(){` +
      `vec2 d=vec2(textureSize(b,0)),` +
           `e=a*d-.5,` +
           `f=fract(e),` +
           `g=1.-f,` +
           `h=(4.-6.*f*f+3.*f*f*f)/6.,` +
           `j=g*g*g/6.+h,` +
           `k=1.-j,` +
           `l=(e-f-.5+h/j)/d,` +
           `m=(e-f+1.5+f*f*f/6./k)/d;` +
      `vec3 n=max(mix(mix(texture(b,m),texture(b,vec2(l.x,m.y)),j.x),mix(texture(b,vec2(m.x,l.y)),texture(b,l),j.x),j.y).rgb,0.);` +
      `c=vec4(mix(n*12.92,pow(n,vec3(1./2.4))*1.055-.055,step(.0031308,n)),1.);` +
      `}`
  );
  gl.compileShader(fragmentShader);
  const program = gl.createProgram()!;
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const result = [program, texture] as const;
  resources.set(gl, result);
  gl.canvas.addEventListener("webglcontextlost", () => resources.delete(gl), {
    once: true,
  });
  return result;
}
