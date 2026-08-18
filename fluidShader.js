/**
 * Professional WebGL Cosmic Fluid Simulation Engine with Neon Bloom
 * Inspired by the Navier-Stokes WebGL Fluid Dynamics standard (PavelDoGreat style)
 * 
 * Features:
 * - Continuous Eulerian Navier-Stokes GPU fluid dynamics (Advection, Divergence, Jacobi Pressure, Vorticity)
 * - Trajectory-interpolated pointer splats for ultra-smooth, unbroken fluid tendrils
 * - Multi-pass Gaussian Bloom post-processing for radiant neon glow
 * - Harmonious ultraviolet, neon amethyst, laser pink, and cosmic cyan color transitions
 * - Ambient floating vortex plumes for continuous stage atmosphere
 * - High-DPI support, zero-dependency, ultra-high performance (60fps+)
 */

(function () {
  'use strict';

  class FluidSimulation {
    constructor(canvasId, options = {}) {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) return;

      this.config = {
        SIM_RESOLUTION: options.simResolution || 128,
        DYE_RESOLUTION: options.dyeResolution || 768,
        DENSITY_DISSIPATION: options.densityDissipation || 0.975,
        VELOCITY_DISSIPATION: options.velocityDissipation || 0.98,
        PRESSURE: options.pressure || 0.8,
        PRESSURE_ITERATIONS: options.pressureIterations || 20,
        CURL: options.curl || 30.0,
        SPLAT_RADIUS: options.splatRadius || 0.22,
        SPLAT_FORCE: options.splatForce || 6000,
        BLOOM: true,
        BLOOM_ITERATIONS: 6,
        BLOOM_RESOLUTION: 256,
        BLOOM_INTENSITY: 0.85,
        BLOOM_THRESHOLD: 0.4,
        SUNRAYS: false,
        COLOR_PALETTE: [
          [0.77, 0.01, 0.22],  // #C50337 Primary Crimson
          [0.88, 0.11, 0.28],  // #E11D48 Radiant Ruby
          [0.96, 0.25, 0.37],  // #F43F5E Coral Rose
          [0.62, 0.07, 0.22],  // #9F1239 Deep Velvet Wine
          [0.98, 0.44, 0.52],  // #FB7185 Soft Luminous Rose
          [0.35, 0.02, 0.10]   // #5A041A Dark Obsidian Noir
        ],
        BG_COLOR: [0.008, 0.024, 0.055], // #02060E Deep Midnight Obsidian Noir
        SPEED_MULTIPLIER: 2.0, // Default increased speed
        PAUSED: false
      };

      this.colorIndex = 0;
      this.colorTime = 0;

      this.pointers = [{
        id: -1,
        texcoordX: 0.5,
        texcoordY: 0.5,
        prevTexcoordX: 0.5,
        prevTexcoordY: 0.5,
        deltaX: 0,
        deltaY: 0,
        down: false,
        moved: false,
        color: this.generateColor()
      }];

      this.splatQueue = [];
      this.lastTime = performance.now();
      this.ambientTimer = 0;

      this.init();
    }

    setSpeed(speed) {
      this.config.SPEED_MULTIPLIER = Math.max(0.2, Math.min(6.0, parseFloat(speed) || 1.0));
    }

    setIntensity(level) {
      this.config.SWIRL_INTENSITY = parseInt(level) || 2;
    }

    generateColor() {
      const palette = this.config.COLOR_PALETTE;
      this.colorTime += 0.22 * (this.config.SPEED_MULTIPLIER || 1.0);
      const total = palette.length;
      const idx1 = Math.floor(this.colorTime) % total;
      const idx2 = (idx1 + 1) % total;
      const f = this.colorTime - Math.floor(this.colorTime);
      const t = f * f * (3 - 2 * f); // Smooth Hermite S-curve interpolation

      const c1 = palette[idx1];
      const c2 = palette[idx2];

      const r = (c1[0] * (1 - t) + c2[0] * t) * 1.25;
      const g = (c1[1] * (1 - t) + c2[1] * t) * 1.25;
      const b = (c1[2] * (1 - t) + c2[2] * t) * 1.25;

      return { r, g, b };
    }

    init() {
      const params = {
        alpha: false,
        depth: false,
        stencil: false,
        antialias: false,
        preserveDrawingBuffer: false
      };

      this.gl = this.canvas.getContext('webgl2', params);
      this.isWebGL2 = !!this.gl;
      if (!this.isWebGL2) {
        this.gl = this.canvas.getContext('webgl', params) || this.canvas.getContext('experimental-webgl', params);
      }

      if (!this.gl) {
        this.initFallback();
        return;
      }

      this.initExtensions();
      this.initShaders();
      this.initFramebuffers();
      this.initEvents();

      // Initial ambient cosmetic fluid splash
      this.multipleSplats(4);

      this.update = this.update.bind(this);
      requestAnimationFrame(this.update);
    }

    initExtensions() {
      const gl = this.gl;
      if (this.isWebGL2) {
        gl.getExtension('EXT_color_buffer_float');
        this.extLinear = gl.getExtension('OES_texture_float_linear');
      } else {
        this.extHalfFloat = gl.getExtension('OES_texture_half_float');
        this.extLinear = gl.getExtension('OES_texture_half_float_linear');
      }

      this.halfFloatTexType = this.isWebGL2 
        ? gl.HALF_FLOAT 
        : (this.extHalfFloat ? this.extHalfFloat.HALF_FLOAT_OES : gl.UNSIGNED_BYTE);

      if (this.isWebGL2) {
        this.formatRGBA = this.getSupportedFormat(gl, gl.RGBA16F, gl.RGBA, this.halfFloatTexType) || { internalFormat: gl.RGBA, format: gl.RGBA };
        this.formatRG = this.getSupportedFormat(gl, gl.RG16F, gl.RG, this.halfFloatTexType) || this.formatRGBA;
        this.formatR = this.getSupportedFormat(gl, gl.R16F, gl.RED, this.halfFloatTexType) || this.formatRGBA;
      } else {
        this.formatRGBA = { internalFormat: gl.RGBA, format: gl.RGBA };
        this.formatRG = { internalFormat: gl.RGBA, format: gl.RGBA };
        this.formatR = { internalFormat: gl.RGBA, format: gl.RGBA };
      }
    }

    getSupportedFormat(gl, internalFormat, format, type) {
      if (!this.supportRenderTextureFormat(gl, internalFormat, format, type)) {
        switch (internalFormat) {
          case gl.R16F:
            return this.getSupportedFormat(gl, gl.RG16F, gl.RG, type);
          case gl.RG16F:
            return this.getSupportedFormat(gl, gl.RGBA16F, gl.RGBA, type);
          default:
            return null;
        }
      }
      return { internalFormat, format };
    }

    supportRenderTextureFormat(gl, internalFormat, format, type) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(fbo);
      return status === gl.FRAMEBUFFER_COMPLETE;
    }

    compileShader(type, src) {
      const gl = this.gl;
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error("Fluid Shader Error:", gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }

    createProgram(vs, fs) {
      const gl = this.gl;
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'aPosition');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error("Program Link Error:", gl.getProgramInfoLog(prog));
        return null;
      }
      return prog;
    }

    initShaders() {
      const gl = this.gl;

      const baseVS = this.compileShader(gl.VERTEX_SHADER, `
        precision highp float;
        attribute vec2 aPosition;
        varying vec2 vUv;
        varying vec2 vL;
        varying vec2 vR;
        varying vec2 vT;
        varying vec2 vB;
        uniform vec2 texelSize;
        void main () {
          vUv = aPosition * 0.5 + 0.5;
          vL = vUv - vec2(texelSize.x, 0.0);
          vR = vUv + vec2(texelSize.x, 0.0);
          vT = vUv + vec2(0.0, texelSize.y);
          vB = vUv - vec2(0.0, texelSize.y);
          gl_Position = vec4(aPosition, 0.0, 1.0);
        }
      `);

      const clearFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying highp vec2 vUv;
        uniform sampler2D uTexture;
        uniform float value;
        void main () {
          gl_FragColor = value * texture2D(uTexture, vUv);
        }
      `);

      const splatFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        uniform sampler2D uTarget;
        uniform float aspectRatio;
        uniform vec3 color;
        uniform vec2 point;
        uniform float radius;
        void main () {
          vec2 p = vUv - point.xy;
          p.x *= aspectRatio;
          vec3 splat = exp(-dot(p, p) / radius) * color;
          vec3 base = texture2D(uTarget, vUv).xyz;
          gl_FragColor = vec4(base + splat, 1.0);
        }
      `);

      const advectionFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        uniform sampler2D uVelocity;
        uniform sampler2D uSource;
        uniform vec2 texelSize;
        uniform float dt;
        uniform float dissipation;
        void main () {
          vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
          vec4 result = texture2D(uSource, coord);
          float decay = 1.0 + dissipation * dt;
          gl_FragColor = result / decay;
        }
      `);

      const divergenceFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying highp vec2 vUv;
        varying highp vec2 vL;
        varying highp vec2 vR;
        varying highp vec2 vT;
        varying highp vec2 vB;
        uniform sampler2D uVelocity;
        void main () {
          float L = texture2D(uVelocity, vL).x;
          float R = texture2D(uVelocity, vR).x;
          float T = texture2D(uVelocity, vT).y;
          float B = texture2D(uVelocity, vB).y;
          vec2 C = texture2D(uVelocity, vUv).xy;
          if (vL.x < 0.0) { L = -C.x; }
          if (vR.x > 1.0) { R = -C.x; }
          if (vT.y > 1.0) { T = -C.y; }
          if (vB.y < 0.0) { B = -C.y; }
          float div = 0.5 * (R - L + T - B);
          gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
        }
      `);

      const curlFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying highp vec2 vUv;
        varying highp vec2 vL;
        varying highp vec2 vR;
        varying highp vec2 vT;
        varying highp vec2 vB;
        uniform sampler2D uVelocity;
        void main () {
          float L = texture2D(uVelocity, vL).y;
          float R = texture2D(uVelocity, vR).y;
          float T = texture2D(uVelocity, vT).x;
          float B = texture2D(uVelocity, vB).x;
          float vorticity = R - L - T + B;
          gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
        }
      `);

      const vorticityFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        varying vec2 vL;
        varying vec2 vR;
        varying vec2 vT;
        varying vec2 vB;
        uniform sampler2D uVelocity;
        uniform sampler2D uCurl;
        uniform float curl;
        uniform float dt;
        void main () {
          float L = texture2D(uCurl, vL).x;
          float R = texture2D(uCurl, vR).x;
          float T = texture2D(uCurl, vT).x;
          float B = texture2D(uCurl, vB).x;
          float C = texture2D(uCurl, vUv).x;
          vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
          force /= length(force) + 0.0001;
          force *= curl * C;
          force.y *= -1.0;
          vec2 vel = texture2D(uVelocity, vUv).xy;
          gl_FragColor = vec4(vel + force * dt, 0.0, 1.0);
        }
      `);

      const pressureFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying highp vec2 vUv;
        varying highp vec2 vL;
        varying highp vec2 vR;
        varying highp vec2 vT;
        varying highp vec2 vB;
        uniform sampler2D uPressure;
        uniform sampler2D uDivergence;
        void main () {
          float L = texture2D(uPressure, vL).x;
          float R = texture2D(uPressure, vR).x;
          float T = texture2D(uPressure, vT).x;
          float B = texture2D(uPressure, vB).x;
          float div = texture2D(uDivergence, vUv).x;
          float pressure = (L + R + B + T - div) * 0.25;
          gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
        }
      `);

      const gradSubtractFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying highp vec2 vUv;
        varying highp vec2 vL;
        varying highp vec2 vR;
        varying highp vec2 vT;
        varying highp vec2 vB;
        uniform sampler2D uPressure;
        uniform sampler2D uVelocity;
        void main () {
          float L = texture2D(uPressure, vL).x;
          float R = texture2D(uPressure, vR).x;
          float T = texture2D(uPressure, vT).x;
          float B = texture2D(uPressure, vB).x;
          vec2 velocity = texture2D(uVelocity, vUv).xy;
          velocity.xy -= vec2(R - L, T - B) * 0.5;
          gl_FragColor = vec4(velocity, 0.0, 1.0);
        }
      `);

      // Bloom Shaders for Cosmic Neon Aura
      const bloomPrefilterFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        uniform sampler2D uTexture;
        uniform vec3 curve;
        uniform float threshold;
        void main () {
          vec3 c = texture2D(uTexture, vUv).rgb;
          float br = max(c.r, max(c.g, c.b));
          float rq = clamp(br - curve.x, 0.0, curve.y);
          rq = curve.z * rq * rq;
          c *= max(rq, br - threshold) / max(br, 0.0001);
          gl_FragColor = vec4(c, 0.0);
        }
      `);

      const bloomBlurFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        uniform sampler2D uTexture;
        uniform vec2 texelSize;
        void main () {
          vec4 sum = vec4(0.0);
          sum += texture2D(uTexture, vUv - texelSize * 2.0) * 0.12;
          sum += texture2D(uTexture, vUv - texelSize) * 0.25;
          sum += texture2D(uTexture, vUv) * 0.26;
          sum += texture2D(uTexture, vUv + texelSize) * 0.25;
          sum += texture2D(uTexture, vUv + texelSize * 2.0) * 0.12;
          gl_FragColor = sum;
        }
      `);

      const bloomFinalFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        uniform sampler2D uTarget;
        uniform sampler2D uSource;
        uniform float intensity;
        void main () {
          vec3 base = texture2D(uTarget, vUv).rgb;
          vec3 bloom = texture2D(uSource, vUv).rgb * intensity;
          gl_FragColor = vec4(base + bloom, 1.0);
        }
      `);

      // Final Master Display Compositor
      const displayFS = this.compileShader(gl.FRAGMENT_SHADER, `
        precision highp float;
        precision highp sampler2D;
        varying vec2 vUv;
        uniform sampler2D uTexture;
        uniform sampler2D uBloom;
        uniform vec3 uBgColor;
        uniform float uTime;

        void main () {
          vec3 dye = texture2D(uTexture, vUv).rgb;
          vec3 bloom = texture2D(uBloom, vUv).rgb * 0.85;

          // Deep cosmic obsidian gradient background
          float dist = length(vUv - vec2(0.5, 0.5));
          float topGlow = exp(-length(vec2(vUv.x - 0.5, vUv.y - 1.0) * vec2(1.6, 0.8)) * 2.2);
          vec3 bg = mix(uBgColor, vec3(0.18, 0.04, 0.35), topGlow * 0.5);

          // Vivid additive blend with tone mapping
          vec3 color = bg + dye * 1.25 + bloom * 1.1;

          // Subtle cinematic stage vignette
          color *= clamp(1.08 - dist * 0.5, 0.0, 1.0);

          gl_FragColor = vec4(color, 1.0);
        }
      `);

      this.programs = {
        clear: this.createProgram(baseVS, clearFS),
        splat: this.createProgram(baseVS, splatFS),
        advection: this.createProgram(baseVS, advectionFS),
        divergence: this.createProgram(baseVS, divergenceFS),
        curl: this.createProgram(baseVS, curlFS),
        vorticity: this.createProgram(baseVS, vorticityFS),
        pressure: this.createProgram(baseVS, pressureFS),
        gradSubtract: this.createProgram(baseVS, gradSubtractFS),
        bloomPrefilter: this.createProgram(baseVS, bloomPrefilterFS),
        bloomBlur: this.createProgram(baseVS, bloomBlurFS),
        bloomFinal: this.createProgram(baseVS, bloomFinalFS),
        display: this.createProgram(baseVS, displayFS),
      };

      this.initQuad();
    }

    initQuad() {
      const gl = this.gl;
      this.quadVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        -1, -1,
        -1,  1,
         1,  1,
         1, -1
      ]), gl.STATIC_DRAW);

      this.quadEBO = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadEBO);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    }

    blit(target) {
      const gl = this.gl;
      if (!target) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        gl.viewport(0, 0, target.width, target.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadEBO);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    createFBO(w, h, internalFormat, format, type, filtering) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0);
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtering);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtering);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);

      return {
        texture,
        fbo,
        width: w,
        height: h,
        texelSizeX: 1.0 / w,
        texelSizeY: 1.0 / h,
        attach(id) {
          gl.activeTexture(gl.TEXTURE0 + id);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          return id;
        }
      };
    }

    createDoubleFBO(w, h, internalFormat, format, type, filtering) {
      let fbo1 = this.createFBO(w, h, internalFormat, format, type, filtering);
      let fbo2 = this.createFBO(w, h, internalFormat, format, type, filtering);

      return {
        width: w,
        height: h,
        texelSizeX: fbo1.texelSizeX,
        texelSizeY: fbo1.texelSizeY,
        get read() { return fbo1; },
        set read(val) { fbo1 = val; },
        get write() { return fbo2; },
        set write(val) { fbo2 = val; },
        swap() {
          const temp = fbo1;
          fbo1 = fbo2;
          fbo2 = temp;
        }
      };
    }

    getResolution(resolution) {
      const gl = this.gl;
      let aspectRatio = gl.drawingBufferWidth / gl.drawingBufferHeight;
      if (aspectRatio < 1) aspectRatio = 1.0 / aspectRatio;

      const min = Math.round(resolution);
      const max = Math.round(resolution * aspectRatio);

      return (gl.drawingBufferWidth > gl.drawingBufferHeight)
        ? { width: max, height: min }
        : { width: min, height: max };
    }

    initFramebuffers() {
      const gl = this.gl;
      const filtering = this.extLinear ? gl.LINEAR : gl.NEAREST;

      const simRes = this.getResolution(this.config.SIM_RESOLUTION);
      const dyeRes = this.getResolution(this.config.DYE_RESOLUTION);

      this.density = this.createDoubleFBO(dyeRes.width, dyeRes.height, this.formatRGBA.internalFormat, this.formatRGBA.format, this.halfFloatTexType, filtering);
      this.velocity = this.createDoubleFBO(simRes.width, simRes.height, this.formatRG.internalFormat, this.formatRG.format, this.halfFloatTexType, filtering);
      this.divergence = this.createFBO(simRes.width, simRes.height, this.formatR.internalFormat, this.formatR.format, this.halfFloatTexType, gl.NEAREST);
      this.curl = this.createFBO(simRes.width, simRes.height, this.formatR.internalFormat, this.formatR.format, this.halfFloatTexType, gl.NEAREST);
      this.pressure = this.createDoubleFBO(simRes.width, simRes.height, this.formatR.internalFormat, this.formatR.format, this.halfFloatTexType, gl.NEAREST);

      // Bloom Framebuffers
      this.initBloomFramebuffers();
    }

    initBloomFramebuffers() {
      const gl = this.gl;
      const filtering = this.extLinear ? gl.LINEAR : gl.NEAREST;
      const res = this.getResolution(this.config.BLOOM_RESOLUTION);

      this.bloom = this.createFBO(res.width, res.height, this.formatRGBA.internalFormat, this.formatRGBA.format, this.halfFloatTexType, filtering);
      this.bloomFramebuffers = [];

      for (let i = 0; i < this.config.BLOOM_ITERATIONS; i++) {
        let width = res.width >> (i + 1);
        let height = res.height >> (i + 1);
        if (width < 2 || height < 2) break;

        let fbo = this.createFBO(width, height, this.formatRGBA.internalFormat, this.formatRGBA.format, this.halfFloatTexType, filtering);
        this.bloomFramebuffers.push(fbo);
      }
    }

    handleResize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = this.canvas.clientWidth || window.innerWidth;
      const height = this.canvas.clientHeight || window.innerHeight;

      if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
        this.canvas.width = width * dpr;
        this.canvas.height = height * dpr;
        if (this.gl) {
          this.initFramebuffers();
        }
      }
    }

    splat(x, y, dx, dy, color) {
      const gl = this.gl;

      // Splat velocity
      gl.useProgram(this.programs.splat);
      gl.uniform1i(gl.getUniformLocation(this.programs.splat, 'uTarget'), this.velocity.read.attach(0));
      gl.uniform1f(gl.getUniformLocation(this.programs.splat, 'aspectRatio'), this.canvas.width / this.canvas.height);
      gl.uniform2f(gl.getUniformLocation(this.programs.splat, 'point'), x, y);
      gl.uniform3f(gl.getUniformLocation(this.programs.splat, 'color'), dx, dy, 0.0);
      gl.uniform1f(gl.getUniformLocation(this.programs.splat, 'radius'), this.correctRadius(this.config.SPLAT_RADIUS / 100.0));
      this.blit(this.velocity.write);
      this.velocity.swap();

      // Splat dye
      gl.uniform1i(gl.getUniformLocation(this.programs.splat, 'uTarget'), this.density.read.attach(0));
      gl.uniform3f(gl.getUniformLocation(this.programs.splat, 'color'), color.r, color.g, color.b);
      this.blit(this.density.write);
      this.density.swap();
    }

    multipleSplats(amount) {
      for (let i = 0; i < amount; i++) {
        const color = this.generateColor();
        color.r *= 6.0;
        color.g *= 6.0;
        color.b *= 6.0;
        const x = 0.15 + Math.random() * 0.7;
        const y = 0.15 + Math.random() * 0.7;
        const dx = (Math.random() - 0.5) * 1200;
        const dy = (Math.random() - 0.5) * 1200;
        this.splat(x, y, dx, dy, color);
      }
    }

    correctRadius(radius) {
      const aspectRatio = this.canvas.width / this.canvas.height;
      if (aspectRatio > 1) radius *= aspectRatio;
      return radius;
    }

    step(dt) {
      const gl = this.gl;
      gl.disable(gl.BLEND);

      // 1. Curl & Vorticity
      gl.useProgram(this.programs.curl);
      gl.uniform2f(gl.getUniformLocation(this.programs.curl, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.curl, 'uVelocity'), this.velocity.read.attach(0));
      this.blit(this.curl);

      gl.useProgram(this.programs.vorticity);
      gl.uniform2f(gl.getUniformLocation(this.programs.vorticity, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.vorticity, 'uVelocity'), this.velocity.read.attach(0));
      gl.uniform1i(gl.getUniformLocation(this.programs.vorticity, 'uCurl'), this.curl.attach(1));
      gl.uniform1f(gl.getUniformLocation(this.programs.vorticity, 'curl'), this.config.CURL);
      gl.uniform1f(gl.getUniformLocation(this.programs.vorticity, 'dt'), dt);
      this.blit(this.velocity.write);
      this.velocity.swap();

      // 2. Divergence
      gl.useProgram(this.programs.divergence);
      gl.uniform2f(gl.getUniformLocation(this.programs.divergence, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.divergence, 'uVelocity'), this.velocity.read.attach(0));
      this.blit(this.divergence);

      // 3. Pressure Poisson (Jacobi Iterations)
      gl.useProgram(this.programs.clear);
      gl.uniform1i(gl.getUniformLocation(this.programs.clear, 'uTexture'), this.pressure.read.attach(0));
      gl.uniform1f(gl.getUniformLocation(this.programs.clear, 'value'), this.config.PRESSURE);
      this.blit(this.pressure.write);
      this.pressure.swap();

      gl.useProgram(this.programs.pressure);
      gl.uniform2f(gl.getUniformLocation(this.programs.pressure, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.pressure, 'uDivergence'), this.divergence.attach(0));
      for (let i = 0; i < this.config.PRESSURE_ITERATIONS; i++) {
        gl.uniform1i(gl.getUniformLocation(this.programs.pressure, 'uPressure'), this.pressure.read.attach(1));
        this.blit(this.pressure.write);
        this.pressure.swap();
      }

      // 4. Gradient Subtraction
      gl.useProgram(this.programs.gradSubtract);
      gl.uniform2f(gl.getUniformLocation(this.programs.gradSubtract, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.gradSubtract, 'uPressure'), this.pressure.read.attach(0));
      gl.uniform1i(gl.getUniformLocation(this.programs.gradSubtract, 'uVelocity'), this.velocity.read.attach(1));
      this.blit(this.velocity.write);
      this.velocity.swap();

      // 5. Advection (Velocity & Dye)
      gl.useProgram(this.programs.advection);
      gl.uniform2f(gl.getUniformLocation(this.programs.advection, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.advection, 'uVelocity'), this.velocity.read.attach(0));
      gl.uniform1i(gl.getUniformLocation(this.programs.advection, 'uSource'), this.velocity.read.attach(0));
      gl.uniform1f(gl.getUniformLocation(this.programs.advection, 'dt'), dt);
      gl.uniform1f(gl.getUniformLocation(this.programs.advection, 'dissipation'), this.config.VELOCITY_DISSIPATION);
      this.blit(this.velocity.write);
      this.velocity.swap();

      gl.uniform2f(gl.getUniformLocation(this.programs.advection, 'texelSize'), this.velocity.read.texelSizeX, this.velocity.read.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.advection, 'uVelocity'), this.velocity.read.attach(0));
      gl.uniform1i(gl.getUniformLocation(this.programs.advection, 'uSource'), this.density.read.attach(1));
      gl.uniform1f(gl.getUniformLocation(this.programs.advection, 'dissipation'), this.config.DENSITY_DISSIPATION);
      this.blit(this.density.write);
      this.density.swap();
    }

    applyBloom(source, destination) {
      if (this.bloomFramebuffers.length < 2) return;
      const gl = this.gl;

      let last = destination;

      // Prefilter high intensity dye
      gl.useProgram(this.programs.bloomPrefilter);
      let knee = this.config.BLOOM_THRESHOLD * 0.5 + 0.0001;
      let curve0 = this.config.BLOOM_THRESHOLD - knee;
      let curve1 = knee * 2.0;
      let curve2 = 0.25 / knee;
      gl.uniform3f(gl.getUniformLocation(this.programs.bloomPrefilter, 'curve'), curve0, curve1, curve2);
      gl.uniform1f(gl.getUniformLocation(this.programs.bloomPrefilter, 'threshold'), this.config.BLOOM_THRESHOLD);
      gl.uniform1i(gl.getUniformLocation(this.programs.bloomPrefilter, 'uTexture'), source.attach(0));
      this.blit(last);

      // Downsample & Blur
      gl.useProgram(this.programs.bloomBlur);
      for (let i = 0; i < this.bloomFramebuffers.length; i++) {
        let dest = this.bloomFramebuffers[i];
        gl.uniform2f(gl.getUniformLocation(this.programs.bloomBlur, 'texelSize'), last.texelSizeX, last.texelSizeY);
        gl.uniform1i(gl.getUniformLocation(this.programs.bloomBlur, 'uTexture'), last.attach(0));
        this.blit(dest);
        last = dest;
      }

      // Upsample & Additive Blend
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.BLEND);

      for (let i = this.bloomFramebuffers.length - 2; i >= 0; i--) {
        let base = this.bloomFramebuffers[i];
        gl.uniform2f(gl.getUniformLocation(this.programs.bloomBlur, 'texelSize'), last.texelSizeX, last.texelSizeY);
        gl.uniform1i(gl.getUniformLocation(this.programs.bloomBlur, 'uTexture'), last.attach(0));
        this.blit(base);
        last = base;
      }

      gl.disable(gl.BLEND);

      // Final Bloom Composite to destination
      gl.useProgram(this.programs.bloomFinal);
      gl.uniform2f(gl.getUniformLocation(this.programs.bloomFinal, 'texelSize'), last.texelSizeX, last.texelSizeY);
      gl.uniform1i(gl.getUniformLocation(this.programs.bloomFinal, 'uTarget'), destination.attach(0));
      gl.uniform1i(gl.getUniformLocation(this.programs.bloomFinal, 'uSource'), last.attach(1));
      gl.uniform1f(gl.getUniformLocation(this.programs.bloomFinal, 'intensity'), this.config.BLOOM_INTENSITY);
      this.blit(destination);
    }

    render() {
      const gl = this.gl;

      if (this.config.BLOOM) {
        this.applyBloom(this.density.read, this.bloom);
      }

      gl.useProgram(this.programs.display);
      gl.uniform1i(gl.getUniformLocation(this.programs.display, 'uTexture'), this.density.read.attach(0));
      gl.uniform1i(gl.getUniformLocation(this.programs.display, 'uBloom'), this.bloom.attach(1));
      gl.uniform3fv(gl.getUniformLocation(this.programs.display, 'uBgColor'), this.config.BG_COLOR);
      gl.uniform1f(gl.getUniformLocation(this.programs.display, 'uTime'), performance.now() * 0.001);
      this.blit(null);
    }

    update() {
      const now = performance.now();
      const speedMul = this.config.SPEED_MULTIPLIER || 1.0;
      let rawDt = Math.min((now - this.lastTime) / 1000, 0.033);
      this.lastTime = now;
      let dt = rawDt * speedMul;

      this.handleResize();

      // Continuous Smooth Ambient Cosmic Fluid Swirls (scaled by speed)
      this.ambientTimer += rawDt * speedMul;
      const injectionThreshold = 0.75 / Math.sqrt(speedMul);
      if (this.ambientTimer > injectionThreshold) {
        this.ambientTimer = 0;
        const color = this.generateColor();
        color.r *= 5.0;
        color.g *= 5.0;
        color.b *= 5.0;

        // Smooth orbital / Lissajous trajectory for graceful background plumes
        const time = now * 0.00065 * speedMul;
        const x = 0.5 + 0.32 * Math.sin(time * 1.1) + 0.08 * Math.sin(time * 2.7);
        const y = 0.5 + 0.28 * Math.cos(time * 0.8) + 0.08 * Math.cos(time * 2.1);
        const angle = time * 2.4 + Math.sin(time * 0.5);
        const speed = (380 + Math.sin(time * 1.5) * 140) * Math.min(2.5, Math.max(0.7, Math.sqrt(speedMul)));
        this.splat(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, color);
      }

      if (!this.config.PAUSED) {
        this.step(dt);
      }

      this.render();

      requestAnimationFrame(this.update);
    }

    initEvents() {
      window.addEventListener('resize', () => this.handleResize());
    }

    initFallback() {
      const ctx = this.canvas.getContext('2d');
      const draw = () => {
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        const grad = ctx.createRadialGradient(
          this.canvas.width * 0.5, this.canvas.height * 0.3, 50,
          this.canvas.width * 0.5, this.canvas.height * 0.5, this.canvas.width * 0.9
        );
        grad.addColorStop(0, '#3b0764');
        grad.addColorStop(0.5, '#1e0436');
        grad.addColorStop(1, '#05010a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        requestAnimationFrame(draw);
      };
      draw();
    }
  }

  window.FluidSimulation = FluidSimulation;
})();
