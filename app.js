/**
 * IEEE Orientation Keynote Stage Visual & Ambient Loop
 * Minimalist, ultra-clean, high-performance controller with collapsible Dynamics Hotbar.
 */

document.addEventListener('DOMContentLoaded', () => {

  // 1. Lucide Icons
  if (window.lucide) {
    window.lucide.createIcons();
  }

  // 2. WebGL Obsidian Fluid Dynamics Simulation (Default 2.0x Fast)
  let fluidBg = null;
  try {
    fluidBg = new FluidSimulation('fluid-canvas');
  } catch (e) {
    console.warn('Fluid simulation init:', e);
  }

  // 3. Ambient Ultraviolet Dust & Laser Particles (Self-looping)
  const particleCanvas = document.getElementById('particles-canvas');
  const pCtx = particleCanvas ? particleCanvas.getContext('2d') : null;
  let particles = [];
  let particleSpeedMultiplier = 2.0;
  const PARTICLE_COUNT = 40;

  function resizeParticleCanvas() {
    if (!particleCanvas || !pCtx) return;
    const rect = particleCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    particleCanvas.width = rect.width * dpr;
    particleCanvas.height = rect.height * dpr;
    pCtx.scale(dpr, dpr);
  }

  class Particle {
    constructor(w, h) {
      this.reset(w, h, true);
    }

    reset(w, h, initial = false) {
      this.x = Math.random() * w;
      this.y = initial ? Math.random() * h : h + 10;
      this.size = Math.random() * 2.2 + 0.8;
      this.baseSpeedY = Math.random() * 0.35 + 0.15;
      this.speedX = (Math.random() - 0.5) * 0.25;
      this.alpha = Math.random() * 0.6 + 0.2;
      this.pulse = Math.random() * Math.PI * 2;
    }

    update(w, h) {
      this.y -= this.baseSpeedY * (particleSpeedMultiplier * 0.6);
      this.x += this.speedX;
      this.pulse += 0.025;
      if (this.y < -10 || this.x < -10 || this.x > w + 10) {
        this.reset(w, h);
      }
    }

    draw(ctx) {
      const currentAlpha = Math.max(0.1, this.alpha + Math.sin(this.pulse) * 0.2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(251, 113, 133, ${currentAlpha})`;
      ctx.shadowBlur = 10;
      ctx.shadowColor = '#C50337';
      ctx.fill();
      ctx.restore();
    }
  }

  function initParticles() {
    if (!particleCanvas) return;
    resizeParticleCanvas();
    const w = particleCanvas.clientWidth;
    const h = particleCanvas.clientHeight;
    particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push(new Particle(w, h));
    }
  }

  function animateParticles() {
    if (!particleCanvas || !pCtx) return;
    const w = particleCanvas.clientWidth;
    const h = particleCanvas.clientHeight;
    pCtx.clearRect(0, 0, w, h);

    particles.forEach(p => {
      p.update(w, h);
      p.draw(pCtx);
    });

    requestAnimationFrame(animateParticles);
  }

  initParticles();
  animateParticles();

  window.addEventListener('resize', () => {
    resizeParticleCanvas();
    if (fluidBg && typeof fluidBg.handleResize === 'function') {
      fluidBg.handleResize();
    }
  });

  // 4. Collapsible Dynamics Hotbar Settings Panel
  const stageHotbar = document.getElementById('stage-hotbar');
  const btnHotbarToggle = document.getElementById('btn-hotbar-toggle');
  const btnHotbarClose = document.getElementById('btn-hotbar-close');
  const speedSlider = document.getElementById('speed-slider');
  const speedBadge = document.getElementById('speed-badge');
  const intensitySlider = document.getElementById('intensity-slider');
  const intensityBadge = document.getElementById('intensity-badge');
  const syncParticlesToggle = document.getElementById('sync-particles-toggle');
  const presetButtons = document.querySelectorAll('.preset-btn');

  function toggleHotbar(forceState = null) {
    if (!stageHotbar) return;
    const shouldOpen = forceState !== null ? forceState : !stageHotbar.classList.contains('active');
    stageHotbar.classList.toggle('active', shouldOpen);
    stageHotbar.setAttribute('aria-hidden', shouldOpen ? 'false' : 'true');
  }

  if (btnHotbarToggle) {
    btnHotbarToggle.addEventListener('click', () => toggleHotbar());
  }

  if (btnHotbarClose) {
    btnHotbarClose.addEventListener('click', () => toggleHotbar(false));
  }

  function applySpeed(speedValue) {
    const val = parseFloat(speedValue) || 2.0;
    if (speedBadge) speedBadge.textContent = `${val.toFixed(1)}x`;
    if (speedSlider) speedSlider.value = val;

    if (fluidBg && typeof fluidBg.setSpeed === 'function') {
      fluidBg.setSpeed(val);
    }

    if (syncParticlesToggle && syncParticlesToggle.checked) {
      particleSpeedMultiplier = val;
      const ribbonDuration = Math.max(8, 28 / val);
      document.documentElement.style.setProperty('--ribbon-speed', `${ribbonDuration.toFixed(1)}s`);
    }

    // Highlight matching preset button
    presetButtons.forEach(btn => {
      const pSpeed = parseFloat(btn.getAttribute('data-speed'));
      if (Math.abs(pSpeed - val) < 0.15) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  if (speedSlider) {
    speedSlider.addEventListener('input', (e) => {
      applySpeed(e.target.value);
    });
  }

  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetSpeed = parseFloat(btn.getAttribute('data-speed'));
      applySpeed(targetSpeed);
    });
  });

  const INTENSITY_LABELS = { 1: 'Gentle', 2: 'High', 3: 'Turbo' };
  if (intensitySlider) {
    intensitySlider.addEventListener('input', (e) => {
      const level = parseInt(e.target.value) || 2;
      if (intensityBadge) intensityBadge.textContent = INTENSITY_LABELS[level] || 'High';
      if (fluidBg && typeof fluidBg.setIntensity === 'function') {
        fluidBg.setIntensity(level);
      }
    });
  }

  // Apply initial default speed of 2.0x
  applySpeed(2.0);

  // 5. Clean Cursor & UI Auto-Hiding for Projector
  let hideTimer;
  function resetHideTimer() {
    document.body.classList.remove('hide-cursor');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      // Don't hide cursor if user has the settings panel open
      if (!stageHotbar || !stageHotbar.classList.contains('active')) {
        document.body.classList.add('hide-cursor');
      }
    }, 4000);
  }

  window.addEventListener('mousemove', resetHideTimer);
  window.addEventListener('keydown', resetHideTimer);
  resetHideTimer();

  // 6. Fullscreen Toggle
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const stageContainer = document.getElementById('stage-container');

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      if (stageContainer && stageContainer.requestFullscreen) {
        stageContainer.requestFullscreen().catch(err => {
          console.warn(`Fullscreen error: ${err.message}`);
        });
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  }

  if (btnFullscreen) {
    btnFullscreen.addEventListener('click', toggleFullscreen);
  }

  // 7. Global Stage Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;

    if (e.key === 'o' || e.key === 'O') {
      toggleHotbar();
    } else if (e.key === 'Escape') {
      toggleHotbar(false);
    } else if (e.key === 'f' || e.key === 'F') {
      toggleFullscreen();
    } else if (e.key === 'h' || e.key === 'H') {
      document.body.classList.toggle('hide-cursor');
    }
  });

});
