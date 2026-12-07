import { WORLD, SLIME_TIERS } from './config.js';

export class SlimeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(WORLD.width * this.dpr);
    this.canvas.height = Math.round(WORLD.height * this.dpr);
  }

  render(state) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    this.drawBackground(ctx, state);
    this.drawDangerLine(ctx, state);
    this.drawAimGuide(ctx, state);

    // Draw all physics slimes
    for (let i = 0; i < state.slimes.length; i++) {
      this.drawSoftSlime(ctx, state.slimes[i], state.time);
    }

    // Draw held/preview slime at top
    if (!state.gameOver && state.canDrop && state.currentLevel !== null) {
      this.drawPreviewSlime(ctx, state);
    }

    // Draw particles & shockwave rings
    this.drawParticles(ctx, state.particles);
    this.drawRings(ctx, state.rings);

    // Draw floating score popups
    this.drawPopups(ctx, state.popups);

    ctx.restore();
  }

  drawBackground(ctx, state) {
    // Deep midnight-navy backdrop matching the video
    ctx.fillStyle = '#06111c';
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    // Soft central radial teal glow
    const glow = ctx.createRadialGradient(
      WORLD.width * 0.5,
      WORLD.height * 0.48,
      10,
      WORLD.width * 0.5,
      WORLD.height * 0.48,
      WORLD.width * 0.62
    );
    glow.addColorStop(0, 'rgba(32, 152, 142, 0.26)');
    glow.addColorStop(0.55, 'rgba(16, 78, 86, 0.11)');
    glow.addColorStop(1, 'rgba(6, 17, 28, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    // Subtle danger-zone warning glow when close to game over
    if (state.dangerRatio > 0.05) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 12);
      const alpha = Math.min(0.28, state.dangerRatio * 0.24 * (0.7 + 0.3 * pulse));
      const warnGrad = ctx.createLinearGradient(0, 0, 0, WORLD.dangerY + 30);
      warnGrad.addColorStop(0, `rgba(255, 82, 110, ${alpha})`);
      warnGrad.addColorStop(1, 'rgba(255, 82, 110, 0)');
      ctx.fillStyle = warnGrad;
      ctx.fillRect(0, 0, WORLD.width, WORLD.dangerY + 30);
    }
  }

  drawDangerLine(ctx, state) {
    ctx.save();
    const isWarn = state.dangerRatio > 0.05;
    const pulse = isWarn ? 0.6 + 0.4 * Math.sin(state.time * 14) : 1;
    ctx.strokeStyle = isWarn
      ? `rgba(255, 110, 130, ${0.5 + 0.45 * pulse})`
      : 'rgba(255, 168, 184, 0.28)';
    ctx.lineWidth = isWarn ? 2.2 : 1.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(WORLD.wallPad + 4, WORLD.dangerY);
    ctx.lineTo(WORLD.width - WORLD.wallPad - 4, WORLD.dangerY);
    ctx.stroke();
    ctx.restore();
  }

  drawAimGuide(ctx, state) {
    if (state.gameOver || !state.canDrop || state.currentLevel === null) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(210, 245, 245, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.moveTo(state.aimX, WORLD.spawnY);
    ctx.lineTo(state.aimX, WORLD.floorY);
    ctx.stroke();
    ctx.restore();
  }

  drawPreviewSlime(ctx, state) {
    const tier = SLIME_TIERS[state.currentLevel];
    const pop = Math.max(0, Math.min(1, state.spawnAnim));
    // Elastic ease-out
    const rawScale = pop < 1 ? 1 - Math.pow(1 - pop, 3) * Math.cos(pop * Math.PI * 1.5) : 1;
    const scale = Math.max(0.08, rawScale);
    const wobble = Math.sin(state.time * 4.5) * 0.035;
    const rx = Math.max(1, tier.radius * scale * (1 + wobble));
    const ry = Math.max(1, tier.radius * scale * (1 - wobble));
    const cx = state.aimX;
    const cy = WORLD.spawnY;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);

    const grad = ctx.createRadialGradient(
      cx - rx * 0.28,
      cy - ry * 0.3,
      rx * 0.08,
      cx,
      cy,
      Math.max(rx, ry) * 1.1
    );
    grad.addColorStop(0, tier.highlight);
    grad.addColorStop(0.58, tier.fill);
    grad.addColorStop(1, tier.shade);
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp rim highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.3, cy - ry * 0.32, rx * 0.22, ry * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();

    this.drawFace(ctx, cx, cy, tier.radius * scale, 0, tier, false, false);
    ctx.restore();
  }

  drawSoftSlime(ctx, s, time) {
    const tier = SLIME_TIERS[s.level];
    const nodes = s.nodes;
    const n = s.n;

    ctx.save();

    // Build smooth closed quadratic midpoint spline as a reusable Path2D
    const blobPath = new Path2D();
    const firstMidX = (nodes[n - 1].x + nodes[0].x) * 0.5;
    const firstMidY = (nodes[n - 1].y + nodes[0].y) * 0.5;
    blobPath.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < n; i++) {
      const curr = nodes[i];
      const next = nodes[(i + 1) % n];
      const midX = (curr.x + next.x) * 0.5;
      const midY = (curr.y + next.y) * 0.5;
      blobPath.quadraticCurveTo(curr.x, curr.y, midX, midY);
    }
    blobPath.closePath();

    // King slime golden glow
    if (tier.isKing) {
      ctx.shadowColor = 'rgba(255, 224, 102, 0.55)';
      ctx.shadowBlur = 18;
    }

    // Plump 3D jelly radial gradient
    const r = s.radius;
    const grad = ctx.createRadialGradient(
      s.cx - r * 0.24,
      s.cy - r * 0.26,
      r * 0.08,
      s.cx,
      s.cy,
      r * 1.18
    );
    grad.addColorStop(0, tier.highlight);
    grad.addColorStop(0.58, tier.fill);
    grad.addColorStop(1, tier.shade);
    ctx.fillStyle = grad;
    ctx.fill(blobPath);

    ctx.shadowBlur = 0;

    // Inner translucent rim glow & bottom subtle depth
    ctx.save();
    ctx.clip(blobPath);

    // Glossy inner edge rim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = Math.max(3, r * 0.085);
    ctx.stroke(blobPath);

    // Soft upper-left jelly shine
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(
      s.cx - r * 0.28,
      s.cy - r * 0.34,
      r * 0.23,
      r * 0.1,
      -0.48 + s.smoothAngle * 0.4,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Subtle bottom shadow inside the jelly for extra plumpness
    const bottomGrad = ctx.createLinearGradient(s.cx, s.cy, s.cx, s.maxY);
    bottomGrad.addColorStop(0, 'rgba(0, 12, 24, 0)');
    bottomGrad.addColorStop(1, 'rgba(0, 12, 24, 0.14)');
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(s.minX - 4, s.cy, s.maxX - s.minX + 8, s.maxY - s.cy + 4);

    ctx.restore();

    // Delicate dark outer contour on the actual blob silhouette
    ctx.strokeStyle = 'rgba(6, 16, 28, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.stroke(blobPath);

    // Cute slime face
    const isBlinking = s.blinkDuration > 0;
    const isHappy = s.happyTimer > 0;
    this.drawFace(ctx, s.cx, s.cy, r, s.smoothAngle, tier, isBlinking, isHappy);

    // Tiny sparkle for the Golden Slime King
    if (tier.isKing) {
      const sparkle = 0.65 + 0.35 * Math.sin(time * 5);
      ctx.fillStyle = `rgba(255, 255, 235, ${sparkle})`;
      this.drawStar(ctx, s.cx + r * 0.34, s.cy - r * 0.38, 7, 3);
    }

    ctx.restore();
  }

  drawFace(ctx, cx, cy, r, angle, tier, isBlinking, isHappy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Match the video's iconic centered minimalist kawaii face
    const eyeSpacing = Math.max(4.5, Math.min(20, r * 0.25));
    const eyeY = -r * 0.04;
    const eyeRx = Math.max(1.7, Math.min(4.6, r * 0.068));
    const eyeRy = Math.max(2.6, Math.min(8.2, r * 0.115));

    // Blush cheeks (tucked cleanly inside even on tiny slimes)
    const cheekX = eyeSpacing + Math.max(2.2, r * 0.1);
    const cheekY = eyeY + eyeRy * 0.9;
    const cheekRx = Math.max(1.8, Math.min(8.2, r * 0.095));
    const cheekRy = Math.max(1.2, Math.min(4.6, r * 0.055));
    ctx.fillStyle = tier.cheek;
    ctx.beginPath();
    ctx.ellipse(-cheekX, cheekY, cheekRx, cheekRy, 0, 0, Math.PI * 2);
    ctx.ellipse(cheekX, cheekY, cheekRx, cheekRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#111922';
    ctx.strokeStyle = '#111922';
    ctx.lineCap = 'round';

    if (isHappy) {
      ctx.lineWidth = Math.max(1.8, eyeRx * 0.8);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * eyeSpacing, eyeY + eyeRy * 0.2, eyeRx * 1.35, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      }
    } else if (isBlinking) {
      ctx.lineWidth = Math.max(1.7, eyeRx * 0.72);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * eyeSpacing - eyeRx * 1.25, eyeY);
        ctx.lineTo(side * eyeSpacing + eyeRx * 1.25, eyeY);
        ctx.stroke();
      }
    } else {
      for (const side of [-1, 1]) {
        const ex = side * eyeSpacing;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tiny crisp white eye catchlight
        if (r >= 22) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(ex - eyeRx * 0.25, eyeY - eyeRy * 0.34, Math.max(0.9, eyeRx * 0.34), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#111922';
        }
      }
    }

    ctx.restore();
  }

  drawParticles(ctx, particles) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawRings(ctx, rings) {
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const t = 1 - ring.life / ring.maxLife;
      const alpha = (1 - t) * 0.55;
      const r = ring.startR + (ring.endR - ring.startR) * (1 - Math.pow(1 - t, 3));
      ctx.save();
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(1, 3.5 * (1 - t));
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPopups(ctx, popups) {
    for (let i = 0; i < popups.length; i++) {
      const pop = popups[i];
      const progress = 1 - pop.life / pop.maxLife;
      const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      const scale = progress < 0.16 ? 0.7 + (progress / 0.16) * 0.45 : 1.15 - Math.min(0.15, (progress - 0.16) * 0.6);

      ctx.save();
      ctx.translate(pop.x, pop.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(6, 17, 28, 0.78)';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }
  }

  drawStar(ctx, cx, cy, outerR, innerR) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / 4;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
}
