import { WORLD, SLIME_TIERS } from './config.js';

let nextSlimeId = 1;

export class SoftSlime {
  constructor(level, x, y, vx = 0, vy = 0, popScale = 1) {
    this.id = nextSlimeId++;
    this.level = level;
    const tier = SLIME_TIERS[level];
    this.radius = tier.radius;
    this.n = tier.nodes;
    this.mass = Math.pow(this.radius / 20, 1.55);
    this.invMass = 1 / this.mass;

    this.nodes = [];
    this.restOffsets = [];
    const angleStep = (Math.PI * 2) / this.n;
    const initR = this.radius * popScale;

    for (let i = 0; i < this.n; i++) {
      const a = i * angleStep;
      const rx = Math.cos(a) * this.radius;
      const ry = Math.sin(a) * this.radius;
      this.restOffsets.push({ x: rx, y: ry });
      const nx = x + Math.cos(a) * initR;
      const ny = y + Math.sin(a) * initR;
      this.nodes.push({
        x: nx,
        y: ny,
        px: nx,
        py: ny,
        vx,
        vy,
      });
    }

    this.edgeLen = 2 * this.radius * Math.sin(Math.PI / this.n);
    this.bendLen = 2 * this.radius * Math.sin((2 * Math.PI) / this.n);
    this.restArea = 0.5 * this.n * this.radius * this.radius * Math.sin((2 * Math.PI) / this.n);

    // Derived state
    this.cx = x;
    this.cy = y;
    this.angle = 0;
    this.smoothAngle = 0;
    this.minX = x - initR;
    this.maxX = x + initR;
    this.minY = y - initR;
    this.maxY = y + initR;

    // Gameplay / visual state
    this.age = 0;
    this.merging = false;
    this.blinkTimer = 1.5 + Math.random() * 4.0;
    this.blinkDuration = 0;
    this.happyTimer = popScale < 1 ? 0.45 : 0;
    this.squishImpact = 0;
    this.overDangerTime = 0;
  }

  updateMetrics() {
    let sx = 0;
    let sy = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const nodes = this.nodes;
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const p = nodes[i];
      sx += p.x;
      sy += p.y;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    this.cx = sx / n;
    this.cy = sy / n;
    this.minX = minX;
    this.maxX = maxX;
    this.minY = minY;
    this.maxY = maxY;

    // Compute best-fit rotation via 2D shape matching
    let cosSum = 0;
    let sinSum = 0;
    const rest = this.restOffsets;
    for (let i = 0; i < n; i++) {
      const qx = nodes[i].x - this.cx;
      const qy = nodes[i].y - this.cy;
      const rx = rest[i].x;
      const ry = rest[i].y;
      cosSum += qx * rx + qy * ry;
      sinSum += qy * rx - qx * ry;
    }
    this.angle = Math.atan2(sinSum, cosSum);
  }

  applyRadialImpulse(strength) {
    this.updateMetrics();
    for (let i = 0; i < this.n; i++) {
      const p = this.nodes[i];
      const dx = p.x - this.cx;
      const dy = p.y - this.cy;
      const len = Math.hypot(dx, dy) || 1;
      p.vx += (dx / len) * strength;
      p.vy += (dy / len) * strength;
    }
  }
}

export class SlimePhysicsWorld {
  constructor() {
    this.slimes = [];
    this.gravity = 1820;
    this.substeps = 6;
    this.solverIterations = 3;
    this.skin = 1.2;
  }

  addSlime(slime) {
    this.slimes.push(slime);
  }

  removeSlime(slime) {
    const idx = this.slimes.indexOf(slime);
    if (idx !== -1) this.slimes.splice(idx, 1);
  }

  clear() {
    this.slimes = [];
  }

  step(dt, onMerge, onBounce) {
    const clampedDt = Math.min(dt, 1 / 30);
    const subDt = clampedDt / this.substeps;
    const mergeQueue = [];
    const mergedIds = new Set();

    for (let i = 0; i < this.slimes.length; i++) {
      const s = this.slimes[i];
      s.age += clampedDt;
      if (s.happyTimer > 0) s.happyTimer = Math.max(0, s.happyTimer - clampedDt);
      if (s.squishImpact > 0) s.squishImpact = Math.max(0, s.squishImpact - clampedDt * 3.5);

      // Natural blinking
      if (s.blinkDuration > 0) {
        s.blinkDuration -= clampedDt;
      } else {
        s.blinkTimer -= clampedDt;
        if (s.blinkTimer <= 0) {
          s.blinkDuration = 0.13;
          s.blinkTimer = 2.2 + Math.random() * 4.5;
        }
      }
    }

    for (let step = 0; step < this.substeps; step++) {
      // 1. Predict positions with gravity & damping
      for (let i = 0; i < this.slimes.length; i++) {
        const s = this.slimes[i];
        const nodes = s.nodes;
        const n = s.n;

        // Light jelly viscosity (keeps surface smooth while preserving juicy pudding waves!)
        for (let k = 0; k < n; k++) {
          const a = nodes[k];
          const b = nodes[(k + 1) % n];
          const dvx = (b.vx - a.vx) * 0.024;
          const dvy = (b.vy - a.vy) * 0.024;
          a.vx += dvx;
          a.vy += dvy;
          b.vx -= dvx;
          b.vy -= dvy;
        }

        for (let k = 0; k < n; k++) {
          const p = nodes[k];
          p.px = p.x;
          p.py = p.y;
          p.vy += this.gravity * subDt;
          // Very light damping so Q-elastic wobble rings out naturally
          p.vx *= 0.9985;
          p.vy *= 0.9985;
          // Clamp extreme velocities for rock-solid stability
          const maxV = 1400;
          const speedSq = p.vx * p.vx + p.vy * p.vy;
          if (speedSq > maxV * maxV) {
            const scale = maxV / Math.sqrt(speedSq);
            p.vx *= scale;
            p.vy *= scale;
          }
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;
        }
      }

      // 2. Solve internal soft-body & collision constraints
      for (let iter = 0; iter < this.solverIterations; iter++) {
        // Internal constraints for each slime
        for (let i = 0; i < this.slimes.length; i++) {
          const s = this.slimes[i];
          this.solveInternalConstraints(s, iter === 0);
          this.solveWallCollisions(s, step === 0 && iter === 0 ? onBounce : null);
          s.updateMetrics();
        }

        // Slime-to-slime collisions
        const count = this.slimes.length;
        for (let i = 0; i < count; i++) {
          const a = this.slimes[i];
          if (a.merging) continue;
          for (let j = i + 1; j < count; j++) {
            const b = this.slimes[j];
            if (b.merging) continue;

            // Broadphase AABB check with small margin
            const pad = this.skin + 2;
            if (
              a.maxX + pad < b.minX ||
              b.maxX + pad < a.minX ||
              a.maxY + pad < b.minY ||
              b.maxY + pad < a.minY
            ) {
              continue;
            }

            const touched = this.resolveSlimePair(a, b);
            if (
              touched &&
              a.level === b.level &&
              a.level < SLIME_TIERS.length - 1 &&
              !mergedIds.has(a.id) &&
              !mergedIds.has(b.id)
            ) {
              mergedIds.add(a.id);
              mergedIds.add(b.id);
              a.merging = true;
              b.merging = true;
              mergeQueue.push([a, b]);
            }
          }
        }
      }

      // 3. Derive new velocities from PBD position deltas
      const invSubDt = 1 / subDt;
      for (let i = 0; i < this.slimes.length; i++) {
        const s = this.slimes[i];
        const nodes = s.nodes;
        const n = s.n;
        for (let k = 0; k < n; k++) {
          const p = nodes[k];
          p.vx = (p.x - p.px) * invSubDt;
          p.vy = (p.y - p.py) * invSubDt;

          // Surface friction when touching floor or walls (still lets jelly slide & jiggle)
          if (p.y >= WORLD.floorY - 1.5) {
            p.vx *= 0.95;
          }
          if (p.x <= WORLD.wallPad + 1.5 || p.x >= WORLD.width - WORLD.wallPad - 1.5) {
            p.vy *= 0.97;
          }
        }
      }
    }

    // Final metrics update & smooth face angle tracking
    for (let i = 0; i < this.slimes.length; i++) {
      const s = this.slimes[i];
      s.updateMetrics();
      // Gently clamp visual face tilt so slimes stay adorable
      let targetAngle = Math.sin(s.angle) * 0.35;
      s.smoothAngle += (targetAngle - s.smoothAngle) * Math.min(1, clampedDt * 12);
    }

    // Process merges outside the physics substep loop
    if (mergeQueue.length > 0 && onMerge) {
      for (const [a, b] of mergeQueue) {
        onMerge(a, b);
      }
    }
  }

  solveInternalConstraints(s, applyShape = true) {
    const nodes = s.nodes;
    const n = s.n;

    // A. Perimeter edge distance constraints (extra-stretchy slime membrane)
    const edgeStiff = 0.24;
    const targetEdge = s.edgeLen;
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = ((dist - targetEdge) / dist) * 0.5 * edgeStiff;
      const ox = dx * diff;
      const oy = dy * diff;
      a.x += ox;
      a.y += oy;
      b.x -= ox;
      b.y -= oy;
    }

    // B. Minimal bending stiffness (melts into pillowy rounded-polygon shapes like real slime)
    const bendStiff = 0.012;
    const targetBend = s.bendLen;
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      const b = nodes[(i + 2) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = ((dist - targetBend) / dist) * 0.5 * bendStiff;
      const ox = dx * diff;
      const oy = dy * diff;
      a.x += ox;
      a.y += oy;
      b.x -= ox;
      b.y -= oy;
    }

    // C. High volume / area preservation (energetic Q-elastic puff-out when squished!)
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % n];
      area += a.x * b.y - b.x * a.y;
    }
    area *= 0.5;

    const areaError = s.restArea - area;
    if (Math.abs(areaError) > 0.1) {
      let gradSumSq = 0;
      const gx = new Float64Array(n);
      const gy = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const prev = nodes[(i - 1 + n) % n];
        const next = nodes[(i + 1) % n];
        const dx = 0.5 * (next.y - prev.y);
        const dy = 0.5 * (prev.x - next.x);
        gx[i] = dx;
        gy[i] = dy;
        gradSumSq += dx * dx + dy * dy;
      }
      if (gradSumSq > 0.001) {
        const pressureStiff = 0.88;
        const lambda = (areaError / (gradSumSq + 1e-4)) * pressureStiff;
        for (let i = 0; i < n; i++) {
          nodes[i].x += gx[i] * lambda;
          nodes[i].y += gy[i] * lambda;
        }
      }
    }

    // D. Whisper-soft shape matching once per substep (maximum squish + safe anti-inversion)
    if (applyShape) {
      s.updateMetrics();
      const cosA = Math.cos(s.angle);
      const sinA = Math.sin(s.angle);
      const rest = s.restOffsets;
      const shapeStiff = 0.0018 + Math.max(0, (44 - s.radius) * 0.00009);
      const minRad = s.radius * 0.22;

      for (let i = 0; i < n; i++) {
        const p = nodes[i];
        const rx = rest[i].x;
        const ry = rest[i].y;
        const tx = s.cx + rx * cosA - ry * sinA;
        const ty = s.cy + rx * sinA + ry * cosA;
        p.x += (tx - p.x) * shapeStiff;
        p.y += (ty - p.y) * shapeStiff;

        // Hard anti-inversion guard
        const dx = p.x - s.cx;
        const dy = p.y - s.cy;
        const dist = Math.hypot(dx, dy);
        if (dist < minRad) {
          if (dist > 0.001) {
            const push = (minRad - dist) / dist;
            p.x += dx * push * 0.5;
            p.y += dy * push * 0.5;
          } else {
            p.x = tx;
            p.y = ty;
          }
        }
      }
    }
  }

  solveWallCollisions(s, onBounce) {
    const left = WORLD.wallPad;
    const right = WORLD.width - WORLD.wallPad;
    const floor = WORLD.floorY;
    const nodes = s.nodes;
    const n = s.n;
    let maxImpact = 0;

    for (let i = 0; i < n; i++) {
      const p = nodes[i];
      if (p.x < left) {
        p.x = left;
      } else if (p.x > right) {
        p.x = right;
      }
      if (p.y > floor) {
        const impact = p.vy;
        if (impact > maxImpact) maxImpact = impact;
        p.y = floor;
      }
    }

    if (onBounce && maxImpact > 320 && s.squishImpact < 0.2) {
      s.squishImpact = Math.min(1, maxImpact / 680);
      // Q-elastic landing squash-and-rebound wave!
      const boost = Math.min(165, maxImpact * 0.24);
      for (let i = 0; i < n; i++) {
        const p = nodes[i];
        const dx = p.x - s.cx;
        const dy = p.y - s.cy;
        const len = Math.hypot(dx, dy) || 1;
        // Spread sideways on impact & lightly spring upward
        p.vx += (dx / len) * boost * 0.72;
        p.vy -= boost * 0.22;
      }
      onBounce(s, maxImpact);
    }
  }

  resolveSlimePair(a, b) {
    let touched = false;
    const invMassA = a.invMass;
    const invMassB = b.invMass;
    const totalInvMass = invMassA + invMassB;
    const wA = invMassA / totalInvMass;
    const wB = invMassB / totalInvMass;

    if (this.pushNodesOutOfSlime(a, b, wA, wB)) touched = true;
    if (this.pushNodesOutOfSlime(b, a, wB, wA)) touched = true;
    return touched;
  }

  pushNodesOutOfSlime(src, dst, wSrc, wDst) {
    const srcNodes = src.nodes;
    const dstNodes = dst.nodes;
    const sn = src.n;
    const dn = dst.n;
    const skin = this.skin;
    const skinSq = skin * skin;
    let touched = false;

    const dMinX = dst.minX - skin;
    const dMaxX = dst.maxX + skin;
    const dMinY = dst.minY - skin;
    const dMaxY = dst.maxY + skin;

    for (let i = 0; i < sn; i++) {
      const p = srcNodes[i];
      if (p.x < dMinX || p.x > dMaxX || p.y < dMinY || p.y > dMaxY) continue;

      const inside = pointInPolygon(p.x, p.y, dstNodes, dn);

      // Find closest point on dst's perimeter edges
      let bestDistSq = Infinity;
      let bestIdx = 0;
      let bestT = 0;
      let bestQx = 0;
      let bestQy = 0;

      for (let j = 0; j < dn; j++) {
        const e0 = dstNodes[j];
        const e1 = dstNodes[(j + 1) % dn];
        const ex = e1.x - e0.x;
        const ey = e1.y - e0.y;
        const lenSq = ex * ex + ey * ey;
        let t = 0;
        if (lenSq > 1e-6) {
          t = ((p.x - e0.x) * ex + (p.y - e0.y) * ey) / lenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
        }
        const qx = e0.x + ex * t;
        const qy = e0.y + ey * t;
        const dx = p.x - qx;
        const dy = p.y - qy;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = j;
          bestT = t;
          bestQx = qx;
          bestQy = qy;
        }
      }

      if (!inside && bestDistSq >= skinSq) continue;

      touched = true;
      const e0 = dstNodes[bestIdx];
      const e1 = dstNodes[(bestIdx + 1) % dn];

      let nx = 0;
      let ny = 0;
      let pen = 0;
      const dist = Math.sqrt(bestDistSq);

      if (inside) {
        // Push p outward from inside dst toward closest edge + skin
        if (dist > 1e-4) {
          nx = (bestQx - p.x) / dist;
          ny = (bestQy - p.y) / dist;
        } else {
          const ex = e1.x - e0.x;
          const ey = e1.y - e0.y;
          const elen = Math.hypot(ex, ey) || 1;
          nx = ey / elen;
          ny = -ex / elen;
        }
        pen = dist + skin;
      } else {
        // Outside but within skin distance
        if (dist > 1e-4) {
          nx = (p.x - bestQx) / dist;
          ny = (p.y - bestQy) / dist;
        } else {
          const ex = e1.x - e0.x;
          const ey = e1.y - e0.y;
          const elen = Math.hypot(ex, ey) || 1;
          nx = ey / elen;
          ny = -ex / elen;
        }
        pen = skin - dist;
      }

      const corr = pen * 0.78;
      p.x += nx * corr * wSrc;
      p.y += ny * corr * wSrc;

      const bPush = corr * wDst;
      const w0 = 1 - bestT;
      const w1 = bestT;
      // Distribute edge reaction proportionally to barycentric weights
      const denom = w0 * w0 + w1 * w1 || 1;
      e0.x -= nx * bPush * (w0 / denom);
      e0.y -= ny * bPush * (w0 / denom);
      e1.x -= nx * bPush * (w1 / denom);
      e1.y -= ny * bPush * (w1 / denom);
    }

    return touched;
  }

  applyExplosion(cx, cy, radius, strength, ignoreId = -1) {
    for (let i = 0; i < this.slimes.length; i++) {
      const s = this.slimes[i];
      if (s.id === ignoreId) continue;
      const nodes = s.nodes;
      for (let k = 0; k < s.n; k++) {
        const p = nodes[k];
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < radius && dist > 1) {
          const falloff = 1 - dist / radius;
          const imp = strength * falloff * falloff;
          p.vx += (dx / dist) * imp;
          p.vy += (dy / dist) * imp;
        }
      }
    }
  }
}

function pointInPolygon(px, py, nodes, n) {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = nodes[i].x;
    const yi = nodes[i].y;
    const xj = nodes[j].x;
    const yj = nodes[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
