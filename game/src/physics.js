// WRECK YARD physics: a small impulse-based rigid-body engine.
// Circles and oriented boxes, pin joints, gravity + wind, restitution + friction.
// Pure JavaScript, no DOM — safe to run in Node for stability tests.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let NEXT_ID = 1;

export class Body {
  constructor(opts) {
    this.id = NEXT_ID++;
    this.type = opts.type; // 'box' | 'circle'
    this.x = opts.x; this.y = opts.y;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0;
    this.angle = opts.angle || 0;
    this.angVel = opts.angVel || 0;
    this.w = opts.w || 0; this.h = opts.h || 0; // box half extents stored as full w/h
    this.r = opts.r || 0; // circle radius
    this.density = opts.density || 1;
    this.restitution = opts.restitution ?? 0.3;
    this.friction = opts.friction ?? 0.4;
    this.pinned = !!opts.pinned;
    this.group = opts.group || 0; // bodies sharing a nonzero group never collide (e.g. a truck and its own wheels, which overlap by design and are held together by joints instead)
    this.color = opts.color || '#b5772e';
    this.label = opts.label || '';
    this.kind = opts.kind || 'part'; // part | target | truck | ball | bomb | wrecker | shell
    this.dead = false;
    this.sleepy = 0;
    this.asleep = false;
    this.homeX = this.x; this.homeY = this.y; // for wrecked-% measurement
    this.computeMass();
  }
  computeMass() {
    if (this.pinned) { this.mass = Infinity; this.invMass = 0; this.inertia = Infinity; this.invInertia = 0; return; }
    const area = this.type === 'circle' ? Math.PI * this.r * this.r : this.w * this.h;
    this.mass = Math.max(0.05, area * this.density * 0.001);
    this.invMass = 1 / this.mass;
    if (this.type === 'circle') {
      this.inertia = 0.5 * this.mass * this.r * this.r;
    } else {
      this.inertia = (this.mass * (this.w * this.w + this.h * this.h)) / 12;
    }
    this.invInertia = 1 / this.inertia;
  }
  setPinned(p) {
    this.pinned = p;
    this.computeMass();
    if (p) { this.vx = 0; this.vy = 0; this.angVel = 0; }
  }
  // cheap broadphase: bounding radius (half-diagonal for boxes)
  radius() {
    if (this.type === 'circle') return this.r;
    return Math.hypot(this.w, this.h) / 2;
  }
  // box vertices in world space (clockwise)
  vertices() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const hw = this.w / 2, hh = this.h / 2;
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    return pts.map(([px, py]) => ({ x: this.x + px * c - py * s, y: this.y + px * s + py * c }));
  }
  axes() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [{ x: c, y: s }, { x: -s, y: c }];
  }
}

export class Joint {
  // pin joint: keeps body point (lx,ly local) at world anchor (ax,ay), or links two bodies
  constructor(a, ax, ay, b, bx, by, wx, wy) {
    this.a = a; this.ax = ax; this.ay = ay;
    this.b = b || null; this.bx = bx || 0; this.by = by || 0;
    this.rest = 0;
    this.slack = 0; // distance the two points may drift from rest before the joint pulls: a suspension joint (rest 15, slack 15) lets a wheel ride 12 px up a step without lifting the body it hangs from
    if (b) {
      const pa = a.localToWorld(ax, ay);
      const pb = b.localToWorld(bx, by);
      this.rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    } else {
      // world-space pin: body point (ax, ay in local coords) is held at the
      // world anchor (wx, wy); defaults to where that point is right now
      const p = a.localToWorld(ax, ay);
      this.wx = wx !== undefined ? wx : p.x;
      this.wy = wy !== undefined ? wy : p.y;
    }
  }
}

Body.prototype.localToWorld = function (lx, ly) {
  const c = Math.cos(this.angle), s = Math.sin(this.angle);
  return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
};
Body.prototype.worldToLocal = function (wx, wy) {
  const c = Math.cos(-this.angle), s = Math.sin(-this.angle);
  const dx = wx - this.x, dy = wy - this.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
};

export class World {
  constructor(opts = {}) {
    this.bodies = [];
    this.joints = [];
    this.gravity = opts.gravity ?? 980; // px / s^2
    this.wind = opts.wind ?? 0;
    this.groundY = opts.groundY ?? 760;
    this.width = opts.width ?? 1280;
    this.iterations = 4;
    this.solvePass = 0;
    this.onImpact = null; // (a, b, speed, x, y) => void
    this.time = 0;
    // the ground as a real (pinned) body, so box-ground contact gets the same
    // two-point impulse treatment as box-box: a single deepest-vertex push
    // lets a resting box rock on one corner and topples tall stacks
    this.groundBody = new Body({
      type: 'box', x: this.width / 2, y: this.groundY + 500,
      w: this.width * 4, h: 1000, pinned: true, friction: 0.5, restitution: 0.3,
    });
  }
  add(body) { this.bodies.push(body); return body; }
  addJoint(j) { this.joints.push(j); return j; }
  remove(body) { body.dead = true; }
  box(x, y, w, h, opts = {}) { return this.add(new Body({ type: 'box', x, y, w, h, ...opts })); }
  circle(x, y, r, opts = {}) { return this.add(new Body({ type: 'circle', x, y, r, ...opts })); }

  wakeNear(x, y, r) {
    for (const b of this.bodies) {
      if (b.dead) continue;
      const dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < r * r) { b.asleep = false; b.sleepy = 0; }
    }
  }

  step(dt) {
    this.time += dt;
    const g = this.gravity;
    for (const b of this.bodies) {
      if (b.dead || b.pinned || b.asleep) continue;
      b.vy += g * dt;
      b.vx += this.wind * dt;
      // mild air drag + angular damping keeps piles calm
      b.vx *= (1 - 0.02 * dt * 60 * 0.05);
      b.vy *= (1 - 0.005 * dt * 60 * 0.05);
      b.angVel *= (1 - 0.06 * dt * 60 * 0.05);
      // speed clamp: keeps explosions and runaway joints from leaving the yard
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 2600) { b.vx *= 2600 / sp; b.vy *= 2600 / sp; }
      if (b.angVel > 30) b.angVel = 30;
      if (b.angVel < -30) b.angVel = -30;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
    }
    // joints (distance constraints, Gauss-Seidel)
    for (let it = 0; it < this.iterations; it++) {
      for (const j of this.joints) {
        const pa = j.a.localToWorld(j.ax, j.ay);
        if (!j.b) {
          // anchor in world space (j.wx, j.wy); pull the body's local point toward it
          const tx = j.wx, ty = j.wy;
          const ddx = pa.x - tx, ddy = pa.y - ty;
          const d = Math.hypot(ddx, ddy);
          if (d < 1e-6) continue;
          const corr = 0.8;
          if (j.a.invMass === 0) continue;
          const lambda = (d * corr) / j.a.invMass;
          const nx = ddx / d, ny = ddy / d;
          j.a.x -= nx * lambda * j.a.invMass;
          j.a.y -= ny * lambda * j.a.invMass;
          continue;
        }
        const pb = j.b.localToWorld(j.bx, j.by);
        let dx = pb.x - pa.x, dy = pb.y - pa.y;
        let d = Math.hypot(dx, dy);
        if (d < 1e-6) continue;
        // slack: the joint only pulls when the points drift past rest +/- slack
        let target = j.rest;
        if (j.slack) {
          if (d > j.rest + j.slack) target = j.rest + j.slack;
          else if (d < j.rest - j.slack) target = Math.max(0, j.rest - j.slack);
          else continue;
        }
        const diff = (d - target) / d;
        const w1 = j.a.invMass, w2 = j.b.invMass;
        const sum = w1 + w2;
        if (sum === 0) continue;
        const corr = 0.8 * diff;
        j.a.x += dx * corr * (w1 / sum);
        j.a.y += dy * corr * (w1 / sum);
        j.b.x -= dx * corr * (w2 / sum);
        j.b.y -= dy * corr * (w2 / sum);
      }
    }
    // collisions (solved a few times per step so stacks settle instead of sinking).
    // The ground is solved inside the same loop: if the bottom box only meets
    // the ground after the pairs, it falls during pair solving and swallows
    // the impulse meant for the box above it, so stacks never come to rest.
    const list = this.bodies.filter((b) => !b.dead);
    for (let it = 0; it < 8; it++) {
      this.solvePass = it;
      for (let i = 0; i < list.length; i++) {
        const A = list[i];
        for (let k = i + 1; k < list.length; k++) {
          const B = list[k];
          // broadphase: bounding circles
          const rr = A.radius() + B.radius();
          const dx = B.x - A.x, dy = B.y - A.y;
          if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
          if (A.group && A.group === B.group) continue;
          this.collide(A, B);
        }
      }
      for (const b of list) this.collideGround(b);
    }
    // sleep: a BOX that has barely moved for 20 steps freezes. Sequential
    // impulses leave a tiny residual spin that grows into a topple over
    // seconds; freezing kills the drift. Circles keep rolling (they have no
    // torque problem). Any real impact wakes the body and its neighbours.
    for (const b of list) {
      if (b.pinned || b.dead || b.type !== 'box' || b.noSleep) continue;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < 40 && Math.abs(b.angVel) < 0.6) {
        b.sleepy++;
        if (b.sleepy > 20) {
          b.asleep = true;
          b.vx = 0; b.vy = 0; b.angVel = 0;
        }
      } else {
        b.sleepy = 0;
      }
    }
    // cleanup
    this.bodies = this.bodies.filter((b) => !b.dead);
    this.joints = this.joints.filter((j) => !j.a.dead && (!j.b || !j.b.dead));
  }

  collideGround(b) {
    if (b.pinned) return;
    const restitution = b.restitution;
    if (b.type === 'circle') {
      if (b.y + b.r > this.groundY) {
        const impact = Math.abs(b.vy);
        b.y = this.groundY - b.r;
        if (b.vy > 0) {
          if (impact > 220 && this.onImpact) this.onImpact(b, null, impact, b.x, this.groundY);
          if (impact > 150) { b.asleep = false; b.sleepy = 0; }
          b.vy = impact > 120 ? -b.vy * restitution : 0;
          if (Math.abs(b.vy) < 24) b.vy = 0;
          b.vx *= (1 - b.friction * 0.25);
          b.angVel *= 0.9;
        }
      }
    } else {
      // box vs ground: two-point contact (the two lowest vertices), solved
      // with the same impulse code as box-box, so a resting box cannot rock
      const vs = b.vertices();
      let deepest = 0;
      for (const v of vs) deepest = Math.max(deepest, v.y - this.groundY);
      if (deepest > 0) {
        const impact = Math.abs(b.vy);
        this.correctPosition(this.groundBody, b, 0, -1, deepest);
        const sorted = [...vs].sort((p, q) => q.y - p.y);
        const contacts = [sorted[0]];
        if (sorted[1] && sorted[1].y > this.groundY - 1) contacts.push(sorted[1]);
        if (this.solvePass % 2 === 1) contacts.reverse();
        for (const c of contacts) this.applyImpulse(this.groundBody, b, 0, -1, c);
        if (impact > 150) { b.asleep = false; b.sleepy = 0; }
      }
    }
    // side walls (soft)
    const m = 30;
    if (b.type === 'circle') {
      if (b.x - b.r < -m) { b.x = -m + b.r; b.vx = Math.abs(b.vx) * 0.4; }
      if (b.x + b.r > this.width + m) { b.x = this.width + m - b.r; b.vx = -Math.abs(b.vx) * 0.4; }
    } else {
      const hw = (Math.abs(Math.cos(b.angle)) * b.w + Math.abs(Math.sin(b.angle)) * b.h) / 2;
      if (b.x - hw < -m) { b.x = -m + hw; b.vx = Math.abs(b.vx) * 0.4; }
      if (b.x + hw > this.width + m) { b.x = this.width + m - hw; b.vx = -Math.abs(b.vx) * 0.4; }
    }
    if (b.y > this.groundY + 400) b.dead = true; // fell out of the world
  }

  collide(a, b) {
    if (a.pinned && b.pinned) return;
    if (a.type === 'circle' && b.type === 'circle') return this.circleCircle(a, b);
    if (a.type === 'box' && b.type === 'box') return this.boxBox(a, b);
    const circle = a.type === 'circle' ? a : b;
    const box = a.type === 'box' ? a : b;
    return this.circleBox(circle, box);
  }

  circleCircle(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (d >= min || d < 1e-6) return;
    const nx = dx / d, ny = dy / d;
    const overlap = min - d;
    const contact = { x: a.x + nx * a.r, y: a.y + ny * a.r };
    this.correctPosition(a, b, nx, ny, overlap);
    this.applyImpulse(a, b, nx, ny, contact);
  }

  circleBox(c, bx) {
    // closest point on box to circle center, in box local space
    const local = bx.worldToLocal(c.x, c.y);
    const hw = bx.w / 2, hh = bx.h / 2;
    const cx = Math.max(-hw, Math.min(hw, local.x));
    const cy = Math.max(-hh, Math.min(hh, local.y));
    const inside = cx === local.x && cy === local.y;
    let nx, ny, depth, px, py;
    if (inside) {
      // push out along smallest penetration axis
      const dx = hw - Math.abs(local.x), dy = hh - Math.abs(local.y);
      if (dx < dy) { nx = local.x >= 0 ? 1 : -1; ny = 0; depth = dx + c.r; }
      else { nx = 0; ny = local.y >= 0 ? 1 : -1; depth = dy + c.r; }
      const w = bx.localToWorld(cx, cy);
      px = w.x; py = w.y;
      // rotate normal to world
      const ca = Math.cos(bx.angle), sa = Math.sin(bx.angle);
      const wnx = nx * ca - ny * sa, wny = nx * sa + ny * ca;
      nx = wnx; ny = wny;
    } else {
      const w = bx.localToWorld(cx, cy);
      px = w.x; py = w.y;
      let ddx = c.x - px, ddy = c.y - py;
      let d = Math.hypot(ddx, ddy);
      if (d >= c.r) return;
      if (d < 1e-6) { nx = 0; ny = -1; d = 1e-6; ddx = 0; ddy = -1e-6; }
      nx = ddx / d; ny = ddy / d;
      depth = c.r - d;
    }
    // NOTE: correctPosition/applyImpulse expect the normal to point from
    // their first argument to their second. Here the normal points from the
    // box toward the circle, so the box goes first and the circle second;
    // passing (circle, box) flips the sign and the circle is pushed INTO
    // the box instead of out of it (a wheel then falls straight through a
    // cliff top, and a ball sinks into a plank).
    this.correctPosition(bx, c, nx, ny, depth);
    this.applyImpulse(bx, c, nx, ny, { x: px, y: py });
  }

  boxBox(a, b) {
    const axes = [...a.axes(), ...b.axes()];
    let minOverlap = Infinity;
    let minAxis = null;
    for (const ax of axes) {
      const pa = project(a.vertices(), ax);
      const pb = project(b.vertices(), ax);
      const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return; // separated
      if (overlap < minOverlap) { minOverlap = overlap; minAxis = ax; }
    }
    // normal should point from a to b
    const dx = b.x - a.x, dy = b.y - a.y;
    let nx = minAxis.x, ny = minAxis.y;
    if (dx * nx + dy * ny < 0) { nx = -nx; ny = -ny; }
    // contact points: the two candidate vertices farthest apart (a face contact
    // needs two points or the box balances on a single pivot and topples)
    const pts = [];
    for (const v of b.vertices()) if (pointInBox(v, a)) pts.push(v);
    for (const v of a.vertices()) if (pointInBox(v, b)) pts.push(v);
    let contacts;
    if (pts.length === 0) {
      contacts = [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }];
    } else if (pts.length === 1) {
      contacts = [pts[0]];
    } else {
      // two contacts: the candidates farthest apart ALONG the contact face
      // (tangent direction) — a diagonal pair would spin the boxes apart
      const tx = -ny, ty = nx;
      let lo = pts[0], hi = pts[0], loD = Infinity, hiD = -Infinity;
      for (const p of pts) {
        const d = p.x * tx + p.y * ty;
        if (d < loD) { loD = d; lo = p; }
        if (d > hiD) { hiD = d; hi = p; }
      }
      contacts = lo === hi ? [lo] : [lo, hi];
    }
    // alternate contact order each solver pass: sequential solving always
    // favours the first contact, which leaves a one-sided residual torque
    if (this.solvePass % 2 === 1) contacts.reverse();
    this.correctPosition(a, b, nx, ny, minOverlap);
    for (const c of contacts) this.applyImpulse(a, b, nx, ny, c);
  }

  correctPosition(a, b, nx, ny, overlap) {
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) return;
    const percent = 1.0;
    const slop = 0.2;
    const corr = (Math.max(overlap - slop, 0) / totalInv) * percent;
    a.x -= nx * corr * a.invMass;
    a.y -= ny * corr * a.invMass;
    b.x += nx * corr * b.invMass;
    b.y += ny * corr * b.invMass;
  }

  applyImpulse(a, b, nx, ny, contact) {
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) return;

    // impulse with rotation at contact point
    const ra = { x: contact.x - a.x, y: contact.y - a.y };
    const rb = { x: contact.x - b.x, y: contact.y - b.y };
    const va = { x: a.vx - a.angVel * ra.y, y: a.vy + a.angVel * ra.x };
    const vb = { x: b.vx - b.angVel * rb.y, y: b.vy + b.angVel * rb.x };
    const rvx = vb.x - va.x, rvy = vb.y - va.y;
    const velAlong = rvx * nx + rvy * ny;
    const impactSpeed = Math.abs(velAlong);
    if (velAlong < 0) {
      // restitution only for real impacts; resting contacts get e = 0 or the
      // bounce impulse is re-applied every solver pass and pumps energy in
      const e = impactSpeed > 120 ? Math.min(a.restitution, b.restitution) : 0;
      const raCn = ra.x * ny - ra.y * nx;
      const rbCn = rb.x * ny - rb.y * nx;
      const denom = totalInv + a.invInertia * raCn * raCn + b.invInertia * rbCn * rbCn;
      if (denom > 0) {
        const j = (-(1 + e) * velAlong) / denom;
        const ix = j * nx, iy = j * ny;
        a.vx -= ix * a.invMass; a.vy -= iy * a.invMass;
        a.angVel -= a.invInertia * (ra.x * iy - ra.y * ix);
        b.vx += ix * b.invMass; b.vy += iy * b.invMass;
        b.angVel += b.invInertia * (rb.x * iy - rb.y * ix);
      }
      if (impactSpeed > 260 && this.onImpact) this.onImpact(a, b, impactSpeed, contact.x, contact.y);
      if (impactSpeed > 150) {
        a.asleep = false; a.sleepy = 0; b.asleep = false; b.sleepy = 0;
        this.wakeNear(contact.x, contact.y, 140);
      }
      // friction
      const tx = -ny, ty = nx;
      const vt = rvx * tx + rvy * ty;
      const mu = Math.sqrt(a.friction * b.friction);
      const raCt = ra.x * ty - ra.y * tx;
      const rbCt = rb.x * ty - rb.y * tx;
      const denomT = totalInv + a.invInertia * raCt * raCt + b.invInertia * rbCt * rbCt;
      if (denomT > 0) {
        let jt = -vt / denomT;
        const maxF = mu * Math.abs((-(1 + e) * velAlong) / denom);
        jt = Math.max(-maxF, Math.min(maxF, jt));
        const fx = jt * tx, fy = jt * ty;
        a.vx -= fx * a.invMass; a.vy -= fy * a.invMass;
        a.angVel -= a.invInertia * (ra.x * fy - ra.y * fx);
        b.vx += fx * b.invMass; b.vy += fy * b.invMass;
        b.angVel += b.invInertia * (rb.x * fy - rb.y * fx);
      }
    }
  }
}

function project(verts, axis) {
  let min = Infinity, max = -Infinity;
  for (const v of verts) {
    const d = v.x * axis.x + v.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function pointInBox(p, box) {
  const l = box.worldToLocal(p.x, p.y);
  return Math.abs(l.x) <= box.w / 2 + 0.5 && Math.abs(l.y) <= box.h / 2 + 0.5;
}
