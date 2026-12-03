import mesh from "./assets/mesh.js";

const vertex = `
  attribute vec3 position, normal, tangent;
  attribute float handedness;
  attribute vec2 uv;
  uniform vec3 right, up, eye;
  uniform vec2 scale;
  varying vec2 texcoord;
  varying vec3 n,t,b;
  void main() {
    n=normal; t=tangent; b=cross(normal,tangent)*handedness; texcoord=uv;
    gl_Position=vec4(vec2(dot(position,right),dot(position,up))*scale,-dot(position,eye)*.8,1.);
  }`;
const fragment = `
  varying vec2 texcoord;
  varying vec3 n,t,b;
  uniform sampler2D albedo, bump;
  uniform vec3 eye,right,up;
  uniform float lens;
  void main() {
    vec3 base=texture2D(albedo,texcoord).rgb;
    vec3 detail=texture2D(bump,texcoord).xyz*2.-1.;
    vec3 N=normalize(normalize(n)*max(detail.z,.4)+(normalize(t)*detail.x+normalize(b)*detail.y)*.65);
    vec3 key=normalize(-right*.62+up*.9+eye*.68), rim=normalize(right*.66+up*.35-eye*.32);
    float edge=pow(1.-clamp(dot(N,eye),0.,1.),3.);
    vec3 ref=reflect(-eye,N);
    float strip=pow(max(dot(ref,normalize(-right*.65+up*.48+eye*.5)),0.),12.);
    float shine=pow(max(dot(N,normalize(key+eye)),0.),38.);
    vec3 lit=base*(vec3(.62,.67,.73)+vec3(.64,.62,.56)*max(dot(N,key),0.)+.21*max(dot(N,rim),0.));
    lit+=vec3(.86,.95,1.)*(shine*.19+strip*(.09+lens*.43));
    gl_FragColor=vec4(lit+vec3(.20,.35,.42)*edge*(.40+lens*.32),1.);
  }`;

export class FlashlightRenderer {
  constructor(canvas, images) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
    if (!gl) throw Error("WebGL unavailable");
    this.gl = gl;
    const program = gl.createProgram();
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision
      ? "highp"
      : "mediump";
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, "precision " + precision + " float;\n" + source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.uniforms = {};
    for (const key of ["right", "up", "eye", "scale", "albedo", "bump", "lens"])
      this.uniforms[key] = gl.getUniformLocation(program, key);
    for (const [name, size, data] of [
      ["position", 3, mesh.positions],
      ["normal", 3, mesh.normals],
      ["tangent", 3, mesh.tangents],
      ["handedness", 1, mesh.handedness],
      ["uv", 2, mesh.uv],
    ]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    this.maxResolution = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.surface = gl.createTexture();
    this.lens = gl.createTexture();
    this.normal = gl.createTexture();
    this.setTexture(this.normal, images.normal);
    this.setTexture(this.lens, images.lens);
    this.setSkin(images.yellow);
    this.home();
  }

  setTexture(texture, image) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  setSkin(image) {
    this.setTexture(this.surface, image);
  }
  home() {
    this.yaw = -1.05;
    this.pitch = 0.38;
    this.zoom = 1;
  }
  turn(x, y) {
    this.yaw = (this.yaw + x) % (2 * Math.PI);
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + y));
  }
  zoomBy(factor) {
    this.zoom = Math.max(0.65, Math.min(1.65, this.zoom * factor));
  }
  draw() {
    const gl = this.gl,
      u = this.uniforms,
      canvas = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)),
      h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      p = Math.sin(this.pitch),
      q = Math.cos(this.pitch);
    gl.uniform3f(u.eye, s * q, p, c * q);
    gl.uniform3f(u.right, c, 0, -s);
    gl.uniform3f(u.up, -s * p, q, -c * p);
    const factor = Math.min(w * 0.81, h * 1.03) * this.zoom;
    gl.uniform2f(u.scale, (2 * factor) / w, (2 * factor) / h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.normal);
    gl.uniform1i(u.bump, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.albedo, 0);
    for (const group of mesh.groups) {
      gl.uniform1f(u.lens, group.slot === 1 ? 1 : 0);
      gl.bindTexture(gl.TEXTURE_2D, group.slot === 1 ? this.lens : this.surface);
      gl.drawElements(gl.TRIANGLES, group.count, gl.UNSIGNED_SHORT, group.start * 2);
    }
  }
}
