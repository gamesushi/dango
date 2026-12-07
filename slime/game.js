import { WORLD, SLIME_TIERS } from './config.js';
import { SoftSlime, SlimePhysicsWorld } from './physics.js';
import { SlimeRenderer } from './renderer.js';
import { SlimeAudio } from './audio.js';

const BEST_SCORE_KEY = 'slime_daxigua_best_v1';

class SlimeGame {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.nextCanvas = document.getElementById('nextCanvas');
    this.scoreEl = document.getElementById('scoreVal');
    this.bestEl = document.getElementById('bestVal');
    this.muteBtn = document.getElementById('muteBtn');
    this.restartBtn = document.getElementById('restartBtn');
    this.overlayEl = document.getElementById('gameOverOverlay');
    this.finalScoreEl = document.getElementById('finalScore');
    this.finalBestEl = document.getElementById('finalBest');
    this.highestTierEl = document.getElementById('highestTier');
    this.playAgainBtn = document.getElementById('playAgainBtn');
    this.tierStripEl = document.getElementById('tierStrip');

    this.world = new SlimePhysicsWorld();
    this.renderer = new SlimeRenderer(this.canvas);
    this.audio = new SlimeAudio();

    this.score = 0;
    this.bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
    this.bestEl.textContent = String(this.bestScore);

    this.highestLevel = 0;
    this.dropCount = 0;
    this.currentLevel = 0;
    this.nextLevel = 1;
    this.aimX = WORLD.width * 0.5;
    this.canDrop = true;
    this.dropCooldown = 0;
    this.spawnAnim = 1;
    this.gameOver = false;
    this.dangerRatio = 0;
    this.time = 0;

    this.combo = 0;
    this.comboTimer = 0;

    this.particles = [];
    this.rings = [];
    this.popups = [];

    this.isPointerDown = false;
    this.keys = { left: false, right: false };

    this.buildTierStrip();
    this.bindEvents();
    this.resetGame();

    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  buildTierStrip() {
    this.tierStripEl.innerHTML = '';
    this.tierDots = SLIME_TIERS.map((tier, idx) => {
      const dot = document.createElement('span');
      dot.className = 'tier-dot';
      dot.title = `${idx + 1}. ${tier.name}`;
      const size = Math.round(9 + idx * 1.15);
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.background = `radial-gradient(circle at 35% 32%, ${tier.highlight}, ${tier.fill} 60%, ${tier.shade})`;
      this.tierStripEl.appendChild(dot);
      return dot;
    });
  }

  updateTierStrip() {
    this.tierDots.forEach((dot, idx) => {
      dot.classList.toggle('unlocked', idx <= this.highestLevel);
      dot.classList.toggle('current-max', idx === this.highestLevel);
    });
  }

  bindEvents() {
    const getWorldX = (clientX) => {
      const rect = this.canvas.getBoundingClientRect();
      const norm = (clientX - rect.left) / rect.width;
      return norm * WORLD.width;
    };

    const setAimFromClient = (clientX) => {
      const r = SLIME_TIERS[this.currentLevel]?.radius ?? 20;
      const minX = WORLD.wallPad + r + 2;
      const maxX = WORLD.width - WORLD.wallPad - r - 2;
      this.aimX = Math.max(minX, Math.min(maxX, getWorldX(clientX)));
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.gameOver) return;
      this.audio.unlock();
      this.isPointerDown = true;
      this.canvas.setPointerCapture(e.pointerId);
      setAimFromClient(e.clientX);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.gameOver) return;
      if (e.pointerType === 'mouse' || this.isPointerDown) {
        setAimFromClient(e.clientX);
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (!this.isPointerDown) return;
      this.isPointerDown = false;
      if (this.gameOver) return;
      setAimFromClient(e.clientX);
      this.dropCurrentSlime();
    });

    this.canvas.addEventListener('pointercancel', () => {
      this.isPointerDown = false;
    });

    window.addEventListener('keydown', (e) => {
      if (this.gameOver) {
        if (e.code === 'Space' || e.code === 'Enter') {
          this.resetGame();
        }
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.keys.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.keys.right = true;
      } else if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
        e.preventDefault();
        this.audio.unlock();
        this.dropCurrentSlime();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
    });

    this.muteBtn.addEventListener('click', () => {
      const muted = !this.audio.muted;
      this.audio.setMuted(muted);
      if (!muted) this.audio.unlock();
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
      this.muteBtn.setAttribute('aria-label', muted ? '开启声音' : '静音');
    });

    this.restartBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.resetGame();
    });

    this.playAgainBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.resetGame();
    });

    window.addEventListener('resize', () => this.renderer.resize());
  }

  pickNextLevel() {
    // Gentle early drops, then classic Suika pool (tiers 0..4)
    if (this.dropCount === 0) return 0;
    if (this.dropCount === 1) return 1;
    if (this.dropCount === 2) return Math.random() < 0.5 ? 0 : 1;
    const weights = [0.28, 0.28, 0.22, 0.14, 0.08];
    let r = Math.random();
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return 0;
  }

  resetGame() {
    this.world.clear();
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.score = 0;
    this.highestLevel = 0;
    this.dropCount = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.dangerRatio = 0;
    this.gameOver = false;
    this.canDrop = true;
    this.dropCooldown = 0;
    this.spawnAnim = 0;

    this.currentLevel = this.pickNextLevel();
    this.dropCount++;
    this.nextLevel = this.pickNextLevel();
    this.aimX = WORLD.width * 0.5;

    this.scoreEl.textContent = '0';
    this.overlayEl.classList.add('hidden');
    this.updateTierStrip();
    this.renderNextPreview();
  }

  dropCurrentSlime() {
    if (!this.canDrop || this.gameOver) return;
    const tier = SLIME_TIERS[this.currentLevel];
    const minX = WORLD.wallPad + tier.radius + 2;
    const maxX = WORLD.width - WORLD.wallPad - tier.radius - 2;
    const spawnX = Math.max(minX, Math.min(maxX, this.aimX));

    // Tiny random horizontal drift avoids sterile vertical stacking
    const jitterVx = (Math.random() - 0.5) * 18;
    const slime = new SoftSlime(this.currentLevel, spawnX, WORLD.spawnY, jitterVx, 60, 1);
    this.world.addSlime(slime);
    this.audio.playDrop();

    if (this.currentLevel > this.highestLevel) {
      this.highestLevel = this.currentLevel;
      this.updateTierStrip();
    }

    this.canDrop = false;
    this.dropCooldown = 0.36;
    this.dropCount++;
    this.currentLevel = this.nextLevel;
    this.nextLevel = this.pickNextLevel();
    this.renderNextPreview();
  }

  handleMerge(a, b) {
    const newLevel = a.level + 1;
    if (newLevel >= SLIME_TIERS.length) return;

    const mx = (a.cx + b.cx) * 0.5;
    const my = (a.cy + b.cy) * 0.5;

    // Average velocity from both slimes
    let avx = 0;
    let avy = 0;
    for (const p of a.nodes) {
      avx += p.vx;
      avy += p.vy;
    }
    for (const p of b.nodes) {
      avx += p.vx;
      avy += p.vy;
    }
    const denom = a.n + b.n;
    avx /= denom;
    avy /= denom;

    this.world.removeSlime(a);
    this.world.removeSlime(b);

    const tier = SLIME_TIERS[newLevel];
    const clampX = Math.max(
      WORLD.wallPad + tier.radius * 0.85,
      Math.min(WORLD.width - WORLD.wallPad - tier.radius * 0.85, mx)
    );
    const clampY = Math.min(WORLD.floorY - tier.radius * 0.78, my);

    // Spawn compressed so internal pressure creates a big juicy Q-elastic pop!
    const merged = new SoftSlime(newLevel, clampX, clampY, avx * 0.4, Math.min(avy * 0.4, -55), 0.7);
    merged.applyRadialImpulse(165);
    this.world.addSlime(merged);

    // Stronger shockwave sends a delicious pudding ripple through nearby slimes
    this.world.applyExplosion(clampX, clampY, tier.radius * 2.8, 300, merged.id);

    // Combo & score
    if (this.comboTimer > 0) {
      this.combo++;
    } else {
      this.combo = 1;
    }
    this.comboTimer = 1.15;

    const gained = tier.score;
    this.score += gained;
    this.scoreEl.textContent = String(this.score);
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      this.bestEl.textContent = String(this.bestScore);
      localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
    }

    if (newLevel > this.highestLevel) {
      this.highestLevel = newLevel;
      this.updateTierStrip();
    }

    this.audio.playMerge(newLevel, this.combo);
    this.spawnMergeEffects(clampX, clampY, tier, gained);
  }

  spawnMergeEffects(x, y, tier, gained) {
    // Expanding jelly ring
    this.rings.push({
      x,
      y,
      startR: tier.radius * 0.55,
      endR: tier.radius * 1.65,
      color: tier.highlight,
      life: 0.34,
      maxLife: 0.34,
    });

    // Translucent jelly droplets
    const count = Math.min(18, 9 + Math.floor(tier.radius / 10));
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 90 + Math.random() * 190;
      this.particles.push({
        x: x + Math.cos(angle) * tier.radius * 0.45,
        y: y + Math.sin(angle) * tier.radius * 0.45,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: 3 + Math.random() * 4.5,
        color: Math.random() < 0.5 ? tier.fill : tier.highlight,
        life: 0.42 + Math.random() * 0.22,
        maxLife: 0.64,
      });
    }

    // Floating +score popup matching the video
    this.popups.push({
      x,
      y: y - tier.radius * 0.25,
      vy: -54,
      text: `+${gained}`,
      color: '#fff6d6',
      size: Math.min(28, 17 + Math.floor(tier.radius / 12)),
      life: 0.85,
      maxLife: 0.85,
    });
  }

  renderNextPreview() {
    const ctx = this.nextCanvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 44;
    this.nextCanvas.width = size * dpr;
    this.nextCanvas.height = size * dpr;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const tier = SLIME_TIERS[this.nextLevel];
    const r = Math.min(16, Math.max(9, tier.radius * 0.38));
    const cx = size * 0.5;
    const cy = size * 0.5;

    const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.28, r * 0.1, cx, cy, r * 1.1);
    grad.addColorStop(0, tier.highlight);
    grad.addColorStop(0.6, tier.fill);
    grad.addColorStop(1, tier.shade);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Mini eyes
    ctx.fillStyle = '#111922';
    const es = Math.max(2.6, r * 0.26);
    ctx.beginPath();
    ctx.ellipse(cx - es, cy - 0.5, 1.2, 2.0, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + es, cy - 0.5, 1.2, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.95;
    }
  }

  checkGameOver(dt) {
    let maxDanger = 0;
    const graceAge = 1.6;
    const triggerSeconds = 2.4;

    for (const s of this.world.slimes) {
      if (s.age > graceAge && s.minY < WORLD.dangerY) {
        s.overDangerTime += dt;
      } else {
        s.overDangerTime = Math.max(0, s.overDangerTime - dt * 2.5);
      }
      if (s.overDangerTime > maxDanger) {
        maxDanger = s.overDangerTime;
      }
    }

    this.dangerRatio = Math.min(1, maxDanger / triggerSeconds);

    if (maxDanger >= triggerSeconds && !this.gameOver) {
      this.gameOver = true;
      this.audio.playGameOver();
      this.finalScoreEl.textContent = String(this.score);
      this.finalBestEl.textContent = String(this.bestScore);
      this.highestTierEl.textContent = SLIME_TIERS[this.highestLevel].name;
      this.overlayEl.classList.remove('hidden');
    }
  }

  loop(now) {
    const dt = Math.max(0, Math.min((now - this.lastFrame) / 1000, 0.05));
    this.lastFrame = now;
    this.time += dt;

    // Keyboard aiming
    if (!this.gameOver && (this.keys.left || this.keys.right)) {
      const speed = 300;
      const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
      const r = SLIME_TIERS[this.currentLevel]?.radius ?? 20;
      this.aimX = Math.max(
        WORLD.wallPad + r + 2,
        Math.min(WORLD.width - WORLD.wallPad - r - 2, this.aimX + dir * speed * dt)
      );
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    if (!this.canDrop && !this.gameOver) {
      this.dropCooldown -= dt;
      if (this.dropCooldown <= 0) {
        this.canDrop = true;
        this.spawnAnim = 0;
        // Re-clamp aimX for the new slime radius
        const r = SLIME_TIERS[this.currentLevel].radius;
        this.aimX = Math.max(
          WORLD.wallPad + r + 2,
          Math.min(WORLD.width - WORLD.wallPad - r - 2, this.aimX)
        );
      }
    }

    if (this.canDrop && this.spawnAnim < 1) {
      this.spawnAnim = Math.min(1, this.spawnAnim + dt * 4.5);
    }

    if (!this.gameOver) {
      this.world.step(
        dt,
        (a, b) => this.handleMerge(a, b),
        (_s, impact) => this.audio.playBounce(impact)
      );
      this.checkGameOver(dt);
    }

    this.updateEffects(dt);

    this.renderer.render({
      slimes: this.world.slimes,
      particles: this.particles,
      rings: this.rings,
      popups: this.popups,
      aimX: this.aimX,
      currentLevel: this.currentLevel,
      canDrop: this.canDrop,
      spawnAnim: this.spawnAnim,
      gameOver: this.gameOver,
      dangerRatio: this.dangerRatio,
      time: this.time,
    });

    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new SlimeGame();
});
