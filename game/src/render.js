// WRECK YARD renderer: canvas 2D, flat-design art with gradients, shadows,
// particles, screen shake. Pure drawing — no images, no network.

export class Particles {
  constructor() { this.list = []; }
  burst(x, y, n, colors, speed = 260, life = 0.9, size = 5) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.list.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
        life: life * (0.5 + Math.random() * 0.5), maxLife: life,
        size: size * (0.5 + Math.random()), color: colors[(Math.random() * colors.length) | 0],
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 12,
      });
    }
    if (this.list.length > 600) this.list.splice(0, this.list.length - 600);
  }
  confetti(x, y, n = 80) {
    this.burst(x, y, n, ['#f5a623', '#e2483d', '#8fe388', '#4aa8ff', '#ff7ad9', '#ffe9b0'], 420, 1.6, 7);
  }
  update(dt) {
    for (const p of this.list) {
      p.life -= dt;
      p.vy += 900 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > 760) { p.y = 760; p.vy *= -0.4; p.vx *= 0.7; }
    }
    this.list = this.list.filter((p) => p.life > 0);
  }
  draw(ctx) {
    for (const p of this.list) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }
  }
}

const WOOD = ['#b5772e', '#c98f3d', '#a5661f'];
const METAL = ['#5a6b7a', '#7a8b9c', '#46545f'];

export function drawBody(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.type === 'circle') {
    if (b.kind === 'wheel') {
      ctx.fillStyle = '#2e2a26';
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f5a623'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 2, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#d8c49a'; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (b.r - 5), Math.sin(a) * (b.r - 5));
        ctx.stroke();
      }
      ctx.fillStyle = '#f5a623';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'truck') {
      // physical body is a rolling circle (r=26); the cab is drawn
      // axis-aligned (counter-rotated) so it never spins, with two wheels
      // whose spokes turn with the roll. The box bottom sits at the
      // circle's bottom, so the truck reads as sitting on its wheels.
      ctx.rotate(-b.angle);
      ctx.fillStyle = '#e2483d';
      roundRect(ctx, -50, -8, 100, 34, 6); ctx.fill();
      ctx.strokeStyle = '#7a1d18'; ctx.lineWidth = 2; roundRect(ctx, -50, -8, 100, 34, 6); ctx.stroke();
      ctx.fillStyle = '#ffe9b0';
      ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TRUCK', 0, 5);
      ctx.fillStyle = '#4aa8ff';
      ctx.fillRect(34, -3, 10, 12);
      for (const wx of [-30, 30]) {
        ctx.save(); ctx.translate(wx, 14); ctx.rotate(b.angle);
        ctx.fillStyle = '#2e2a26'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#f5a623'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#d8c49a'; ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 7, Math.sin(a) * 7); ctx.stroke(); }
        ctx.restore();
      }
      ctx.rotate(b.angle);
    } else if (b.kind === 'bomb') {
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#555'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 2, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#f5a623'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -b.r); ctx.quadraticCurveTo(8, -b.r - 10, 14, -b.r - 6); ctx.stroke();
      ctx.fillStyle = '#ffd94a';
      ctx.beginPath(); ctx.arc(14, -b.r - 6, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(b.r * 0.7)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
    } else if (b.kind === 'wrecker') {
      const g = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.3, 4, 0, 0, b.r);
      g.addColorStop(0, '#8a8f96'); g.addColorStop(1, '#33363b');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 1, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#c9ced4';
      ctx.beginPath(); ctx.arc(-b.r * 0.3, -b.r * 0.3, b.r * 0.18, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'shell') {
      ctx.fillStyle = '#3a3f46';
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e2483d';
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.45, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'target') {
      const g = ctx.createLinearGradient(0, -b.r, 0, b.r);
      g.addColorStop(0, '#ffd94a'); g.addColorStop(1, '#f5a623');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#7a4a00';
      ctx.font = `bold ${Math.round(b.r * 0.9)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1);
    } else {
      // plain bouncy ball
      const g = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.3, 3, 0, 0, b.r);
      g.addColorStop(0, '#ff8a7a'); g.addColorStop(1, '#e2483d');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 1, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.55, Math.PI * 0.9, Math.PI * 1.5); ctx.stroke();
    }
  } else {
    const hw = b.w / 2, hh = b.h / 2;
    if (b.kind === 'plank') {
      ctx.fillStyle = '#c98f3d';
      roundRect(ctx, -hw, -hh, b.w, b.h, 4); ctx.fill();
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2; roundRect(ctx, -hw, -hh, b.w, b.h, 4); ctx.stroke();
      ctx.strokeStyle = 'rgba(122,74,0,0.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-hw + 4, 0); ctx.lineTo(hw - 4, 0); ctx.stroke();
      ctx.fillStyle = '#7a4a00';
      ctx.beginPath(); ctx.arc(-hw + 8, 0, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(hw - 8, 0, 2, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'anchor') {
      ctx.fillStyle = '#2e2a26';
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f5a623'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.stroke();
    } else if (b.kind === 'pillar') {
      ctx.fillStyle = '#6b6f75';
      roundRect(ctx, -hw, -hh, b.w, b.h, 3); ctx.fill();
      ctx.strokeStyle = '#33363b'; ctx.lineWidth = 2; roundRect(ctx, -hw, -hh, b.w, b.h, 3); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(-hw + 4, -hh + 4, 6, b.h - 8);
      ctx.fillStyle = '#ffd94a';
      ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('ANCHOR', 0, 0);
    } else if (b.kind === 'bucket') {
      ctx.fillStyle = '#4aa8ff';
      ctx.beginPath();
      ctx.moveTo(-hw, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw - 6, hh); ctx.lineTo(-hw + 6, hh); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1d4a7a'; ctx.lineWidth = 2; ctx.stroke();
    } else if (b.kind === 'target') {
      const g = ctx.createLinearGradient(0, -hh, 0, hh);
      g.addColorStop(0, '#ffe066'); g.addColorStop(1, '#f5a623');
      ctx.fillStyle = g;
      roundRect(ctx, -hw, -hh, b.w, b.h, 4); ctx.fill();
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3; roundRect(ctx, -hw, -hh, b.w, b.h, 4); ctx.stroke();
      ctx.fillStyle = '#7a4a00';
      ctx.font = `bold ${Math.round(Math.min(b.w, b.h) * 0.5)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1);
    } else {
      // crate
      const idx = (b.id % 3 + 3) % 3;
      ctx.fillStyle = WOOD[idx];
      roundRect(ctx, -hw, -hh, b.w, b.h, 3); ctx.fill();
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2; roundRect(ctx, -hw, -hh, b.w, b.h, 3); ctx.stroke();
      ctx.strokeStyle = 'rgba(122,74,0,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh); ctx.lineTo(hw, hh);
      ctx.moveTo(hw, -hh); ctx.lineTo(-hw, hh);
      ctx.stroke();
    }
  }
  if (b.pinned) {
    ctx.fillStyle = '#e2483d';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawBackground(ctx, W, H, groundY, time) {
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#2b4a6f');
  sky.addColorStop(0.55, '#7fa8c9');
  sky.addColorStop(0.78, '#f7c873');
  sky.addColorStop(1, '#e08a3c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun
  ctx.fillStyle = '#ffd94a';
  ctx.beginPath(); ctx.arc(W - 180, 110, 52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,217,74,0.25)';
  ctx.beginPath(); ctx.arc(W - 180, 110, 78, 0, Math.PI * 2); ctx.fill();
  // clouds (slow drift)
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 317 + time * 12) % (W + 260)) - 130;
    const cy = 70 + i * 42;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 40, cy + 6, 44, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 42, cy + 7, 40, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // far hills
  ctx.fillStyle = '#5d7a4a';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, groundY - 90 - Math.sin(x * 0.006 + 2) * 46);
  ctx.lineTo(W, groundY); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4a6b3d';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, groundY - 34 - Math.sin(x * 0.01 + 5) * 22);
  ctx.lineTo(W, groundY); ctx.closePath(); ctx.fill();
  // ground
  const g = ctx.createLinearGradient(0, groundY, 0, H);
  g.addColorStop(0, '#8a6a3b'); g.addColorStop(0.12, '#6b4e26'); g.addColorStop(1, '#4a3416');
  ctx.fillStyle = g;
  ctx.fillRect(0, groundY, W, H - groundY);
  ctx.fillStyle = '#a8844c';
  ctx.fillRect(0, groundY, W, 8);
  // hazard stripes on the ground edge
  ctx.save();
  ctx.beginPath(); ctx.rect(0, groundY + 8, W, 10); ctx.clip();
  for (let x = -20; x < W + 20; x += 36) {
    ctx.fillStyle = (x / 36) % 2 === 0 ? '#f5a623' : '#222';
    ctx.beginPath();
    ctx.moveTo(x, groundY + 18); ctx.lineTo(x + 18, groundY + 8); ctx.lineTo(x + 36, groundY + 8); ctx.lineTo(x + 18, groundY + 18);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // distant crane silhouette
  ctx.strokeStyle = 'rgba(30,22,12,0.5)'; ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(90, groundY); ctx.lineTo(90, groundY - 210);
  ctx.lineTo(300, groundY - 210); ctx.moveTo(90, groundY - 210); ctx.lineTo(210, groundY - 150);
  ctx.stroke();
  ctx.fillStyle = 'rgba(30,22,12,0.5)';
  ctx.fillRect(286, groundY - 210, 22, 30);
}
