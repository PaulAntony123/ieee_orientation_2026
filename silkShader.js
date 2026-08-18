/**
 * WebGL Deep Obsidian & Ultraviolet Liquid Fluid Shader
 * Simulates high-viscosity liquid mercury / fluid satin with realistic
 * ripple waves, chromatic dispersion, velocity vortex swirls, and high-gloss specular sheen.
 */

class LiquidSilkBackground {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;

    this.gl = this.canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true }) || 
              this.canvas.getContext('experimental-webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    
    this.mouse = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5 };
    this.mouseSpeed = 0;
    this.targetSpeed = 0;
    this.mouseForce = 0;
    this.lastMouse = { x: 0.5, y: 0.5 };
    this.time = 0;
    this.speed = 0.7;

    // Deep Obsidian Violet & Cyber Amethyst Palette
    this.cHighlight = [0.92, 0.52, 1.00];  // Radiant Liquid Violet / Sheen
    this.cMid = [0.26, 0.05, 0.48];        // Velvet Obsidian Violet
    this.cDark = [0.025, 0.008, 0.065];    // Void Obsidian Black
    this.cBeam = [0.72, 0.25, 0.98];       // Volumetric Liquid Beam

    this.init();
  }

  init() {
    if (!this.gl) {
      this.initFallback2D();
      return;
    }

    this.initShaders();
    this.initBuffers();
    this.handleResize();
    this.addEventListeners();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initShaders() {
    const vsSource = `
      attribute vec2 a_position;
      varying vec2 v_uv;
      void main() {
        v_uv = (a_position + 1.0) * 0.5;
        v_uv.y = 1.0 - v_uv.y;
        gl_Position = vec4(a_position, 0.0, 1.0);
      }
    `;

    const fsSource = `
      precision highp float;
      varying vec2 v_uv;
      uniform vec2 u_resolution;
      uniform float u_time;
      uniform vec2 u_mouse;
      uniform float u_mouse_speed;
      uniform float u_mouse_force;
      uniform vec3 u_cHighlight;
      uniform vec3 u_cMid;
      uniform vec3 u_cDark;
      uniform vec3 u_cBeam;

      mat2 rot(float a) {
        float s = sin(a), c = cos(a);
        return mat2(c, -s, s, c);
      }

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      // Fractional Brownian Motion for silky liquid turbulence
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        vec2 shift = vec2(100.0);
        mat2 r = rot(0.5);
        for (int i = 0; i < 4; ++i) {
          v += a * noise(p);
          p = r * p * 2.0 + shift;
          a *= 0.5;
        }
        return v;
      }

      // Viscous Liquid Surface Height with Dynamic Hover Ripple & Swirl
      float liquidHeight(vec2 uv, float t) {
        vec2 p = uv * 2.6;
        p = rot(-0.28) * p;

        // Base undulating silky fluid folds
        float f1 = sin(p.x * 1.6 + sin(p.y * 1.3 + t * 0.55) * 1.4 + t * 0.38);
        float f2 = cos(p.y * 1.9 - cos(p.x * 1.1 + t * 0.45) * 1.2 - t * 0.28);
        float f3 = sin((p.x + p.y) * 1.35 + t * 0.6);
        float micro = fbm(p * 1.8 + t * 0.15) * 0.25;

        // Interactive Liquid Hover Physics:
        vec2 mDelta = uv - u_mouse;
        float dist = length(mDelta);

        // 1. Concentric outward expanding liquid ripples on hover/move
        float rippleWave = sin(dist * 32.0 - t * 4.5) * exp(-dist * 4.2);
        
        // 2. Liquid vortex swirl distortion around cursor
        float angle = atan(mDelta.y, mDelta.x);
        float swirl = sin(angle * 3.0 + dist * 16.0 - t * 3.0) * exp(-dist * 5.0);

        // 3. Fluid depression / bulge under mouse
        float liquidBulge = exp(-dist * 6.5) * 0.65;

        // Combined dynamic liquid disturbance scaled by mouse energy
        float hoverForce = max(u_mouse_force, 0.35);
        float liquidPerturb = (rippleWave * 0.65 + swirl * 0.45 + liquidBulge) * hoverForce;

        return (f1 * 0.48 + f2 * 0.34 + f3 * 0.24 + micro + liquidPerturb);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        float t = u_time * 0.65;

        // Finite difference normal calculation with liquid perturbation
        vec2 eps = vec2(1.0 / u_resolution.x, 1.0 / u_resolution.y) * 2.4;
        float hC = liquidHeight(uv, t);
        float hR = liquidHeight(uv + vec2(eps.x, 0.0), t);
        float hT = liquidHeight(uv + vec2(0.0, eps.y), t);

        vec3 normal = normalize(vec3((hC - hR) / eps.x * 0.22, (hC - hT) / eps.y * 0.22, 1.0));

        // Light sources: Key spotlight + Volumetric light beam
        vec3 lightPos = normalize(vec3(0.0, 0.95, 0.65));
        vec3 viewDir = vec3(0.0, 0.0, 1.0);

        float diff = max(dot(normal, lightPos), 0.0);
        vec3 halfVec = normalize(lightPos + viewDir);

        // Sharp high-gloss liquid specular glint
        float specSharp = pow(max(dot(normal, halfVec), 0.0), 48.0);
        float specSoft = pow(max(dot(normal, halfVec), 0.0), 12.0) * 0.4;
        float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.6);

        // Center volumetric stage beam
        float beamGlow = exp(-length(vec2(uv.x - 0.5, uv.y - 0.95) * vec2(1.4, 0.75)) * 2.0);
        
        // Base obsidian velvet shading
        float foldShadow = smoothstep(-1.15, 0.9, hC);
        vec3 color = mix(u_cDark, u_cMid, foldShadow * 0.85);

        // Add specular liquid reflection and neon violet luminescence
        color += u_cHighlight * (specSharp * 1.1 + specSoft * 0.5 + fresnel * 0.48);
        color += u_cBeam * (beamGlow * 0.75 + diff * 0.35);

        // Liquid cursor proximity glow
        float cursorGlow = exp(-length(uv - u_mouse) * 4.5) * u_mouse_force * 0.4;
        color += u_cHighlight * cursorGlow;

        // Stage vignette
        float vig = 1.0 - length(uv - vec2(0.5, 0.5)) * 0.45;
        color *= clamp(vig, 0.0, 1.0);

        // Floor ground fog gradient
        float floorDarkness = smoothstep(0.38, 0.05, uv.y);
        color = mix(color, u_cDark * 0.85, floorDarkness * 0.5);

        gl_FragColor = vec4(color, 1.0);
      }
    `;

    this.program = this.createProgram(vsSource, fsSource);
    this.locs = {
      position: this.gl.getAttribLocation(this.program, "a_position"),
      resolution: this.gl.getUniformLocation(this.program, "u_resolution"),
      time: this.gl.getUniformLocation(this.program, "u_time"),
      mouse: this.gl.getUniformLocation(this.program, "u_mouse"),
      mouseSpeed: this.gl.getUniformLocation(this.program, "u_mouse_speed"),
      mouseForce: this.gl.getUniformLocation(this.program, "u_mouse_force"),
      cHighlight: this.gl.getUniformLocation(this.program, "u_cHighlight"),
      cMid: this.gl.getUniformLocation(this.program, "u_cMid"),
      cDark: this.gl.getUniformLocation(this.program, "u_cDark"),
      cBeam: this.gl.getUniformLocation(this.program, "u_cBeam"),
    };
  }

  createShader(type, source) {
    const shader = this.gl.createShader(type);
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
      console.error("Shader error:", this.gl.getShaderInfoLog(shader));
      this.gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  createProgram(vsSource, fsSource) {
    const vs = this.createShader(this.gl.VERTEX_SHADER, vsSource);
    const fs = this.createShader(this.gl.FRAGMENT_SHADER, fsSource);
    const program = this.gl.createProgram();
    this.gl.attachShader(program, vs);
    this.gl.attachShader(program, fs);
    this.gl.linkProgram(program);
    return program;
  }

  initBuffers() {
    this.quadBuffer = this.gl.createBuffer();
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.quadBuffer);
    this.gl.bufferData(
      this.gl.ARRAY_BUFFER,
      new Float32Array([
        -1.0, -1.0,  1.0, -1.0, -1.0,  1.0,
        -1.0,  1.0,  1.0, -1.0,  1.0,  1.0
      ]),
      this.gl.STATIC_DRAW
    );
  }

  handleResize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
    }

    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  addEventListeners() {
    window.addEventListener("resize", () => this.handleResize());
    
    window.addEventListener("mousemove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;

      // Calculate instantaneous mouse displacement / speed
      const dx = x - this.lastMouse.x;
      const dy = y - this.lastMouse.y;
      const distMoved = Math.sqrt(dx * dx + dy * dy);

      this.targetSpeed = Math.min(distMoved * 18.0, 2.5);
      this.mouseForce = Math.min(this.mouseForce + distMoved * 12.0, 1.8);

      this.lastMouse.x = x;
      this.lastMouse.y = y;

      this.mouse.targetX = Math.max(0, Math.min(1, x));
      this.mouse.targetY = Math.max(0, Math.min(1, y));
    });

    window.addEventListener("touchmove", (e) => {
      if (e.touches.length > 0) {
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.touches[0].clientX - rect.left) / rect.width;
        const y = (e.touches[0].clientY - rect.top) / rect.height;
        this.mouse.targetX = Math.max(0, Math.min(1, x));
        this.mouse.targetY = Math.max(0, Math.min(1, y));
        this.mouseForce = 1.4;
      }
    }, { passive: true });
  }

  animate(currentTime) {
    // Smooth fluid interpolation on cursor position and viscous inertia decay
    this.mouse.x += (this.mouse.targetX - this.mouse.x) * 0.08;
    this.mouse.y += (this.mouse.targetY - this.mouse.y) * 0.08;

    this.mouseSpeed += (this.targetSpeed - this.mouseSpeed) * 0.1;
    this.targetSpeed *= 0.92;
    this.mouseForce = Math.max(0.2, this.mouseForce * 0.95);

    this.time += 0.016 * this.speed;

    if (this.gl && this.program) {
      this.gl.useProgram(this.program);
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.quadBuffer);
      this.gl.enableVertexAttribArray(this.locs.position);
      this.gl.vertexAttribPointer(this.locs.position, 2, this.gl.FLOAT, false, 0, 0);

      this.gl.uniform2f(this.locs.resolution, this.canvas.width, this.canvas.height);
      this.gl.uniform1f(this.locs.time, this.time);
      this.gl.uniform2f(this.locs.mouse, this.mouse.x, this.mouse.y);
      this.gl.uniform1f(this.locs.mouseSpeed, this.mouseSpeed);
      this.gl.uniform1f(this.locs.mouseForce, this.mouseForce);

      this.gl.uniform3fv(this.locs.cHighlight, this.cHighlight);
      this.gl.uniform3fv(this.locs.cMid, this.cMid);
      this.gl.uniform3fv(this.locs.cDark, this.cDark);
      this.gl.uniform3fv(this.locs.cBeam, this.cBeam);

      this.gl.drawArrays(this.gl.TRIANGLES, 0, 6);
    }

    requestAnimationFrame(this.animate);
  }

  initFallback2D() {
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

window.LiquidSilkBackground = LiquidSilkBackground;
