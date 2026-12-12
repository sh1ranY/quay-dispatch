// Code-drawn Flat Vector Harbour Petri Net renderer + Exam View diagram renderer.
// Uses strictly the pinned flat-vector 10-colour palette and Atkinson Hyperlegible Next font.

const PAL = Object.freeze({
  sky: '#fbf4da',
  surface: '#fff8e2',
  ink: '#163346',
  accent: '#3a6357',
  onAccent: '#fff7dc',
  danger: '#ad402c',
  success: '#387664',
  mid: '#5699ac',
  night: '#173449',
  ground: '#d0dfb3',
});

const SPRITE_FILES = ['tower', 'house', 'village', 'pines', 'marker'];
const sprites = {};
if (typeof Image !== 'undefined') {
  for (const name of SPRITE_FILES) {
    const img = new Image();
    img.src = `./assets/style-flat-vector/${name}.png`;
    sprites[name] = img;
  }
}

export function computeBoardLayout(stageWidth, stageHeight, boardRect) {
  const phone = stageWidth < 720;
  const x = Math.max(10, boardRect.left);
  const y = Math.max(76, boardRect.top);
  const bw = Math.max(240, boardRect.width);
  const bh = Math.max(100, boardRect.height);
  return {
    w: stageWidth,
    h: stageHeight,
    phone,
    x,
    y,
    bw,
    bh,
    hitTargets: [],
    arcSegments: [],
  };
}

function makeRect(left, top, width, height) {
  return {
    x: left,
    y: top,
    width,
    height,
    left,
    top,
    right: left + width,
    bottom: top + height,
  };
}

function roundBox(ctx, x, y, w, h, r, fill, stroke, lineWidth = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(1, w), Math.max(1, h), r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function circle(ctx, x, y, r, fill, stroke, lineWidth = 2.5) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function arrowHead(ctx, tipX, tipY, angle, size, color) {
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size * 0.82, 0);
  ctx.lineTo(-size, size * 0.55);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function boundaryPoint(node, targetX, targetY) {
  const dx = targetX - node.cx;
  const dy = targetY - node.cy;
  const dist = Math.hypot(dx, dy) || 1;
  if (node.kind === 'place') {
    return {
      x: node.cx + (dx / dist) * (node.r + 2),
      y: node.cy + (dy / dist) * (node.r + 2),
    };
  }
  const hw = node.w / 2 + 2;
  const hh = node.h / 2 + 2;
  const sx = Math.abs(dx) > 1e-4 ? hw / Math.abs(dx) : 1e6;
  const sy = Math.abs(dy) > 1e-4 ? hh / Math.abs(dy) : 1e6;
  const s = Math.min(sx, sy);
  return {
    x: node.cx + dx * s,
    y: node.cy + dy * s,
  };
}

function drawDirectedArc(ctx, fromNode, toNode, { weight = 1, curveOffset = 0, color = PAL.ink, badgeBg = PAL.surface, accentWeight = PAL.danger, dashed = false, examMode = false, arcSegments = null }) {
  const mx0 = (fromNode.cx + toNode.cx) / 2;
  const my0 = (fromNode.cy + toNode.cy) / 2;
  const dx = toNode.cx - fromNode.cx;
  const dy = toNode.cy - fromNode.cy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ctrlX = mx0 + nx * curveOffset;
  const ctrlY = my0 + ny * curveOffset;

  const start = curveOffset
    ? boundaryPoint(fromNode, ctrlX, ctrlY)
    : boundaryPoint(fromNode, toNode.cx, toNode.cy);
  const end = curveOffset
    ? boundaryPoint(toNode, ctrlX, ctrlY)
    : boundaryPoint(toNode, fromNode.cx, fromNode.cy);

  if (arcSegments) {
    arcSegments.push({ start, end, ctrlX, ctrlY, curved: Boolean(curveOffset) });
  }

  ctx.save();
  if (dashed) ctx.setLineDash([6, 4]);
  ctx.strokeStyle = color;
  ctx.lineWidth = examMode ? 2.4 : 2.8;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  if (curveOffset) {
    ctx.quadraticCurveTo(ctrlX, ctrlY, end.x, end.y);
  } else {
    ctx.lineTo(end.x, end.y);
  }
  ctx.stroke();
  ctx.restore();

  const angle = curveOffset
    ? Math.atan2(end.y - ctrlY, end.x - ctrlX)
    : Math.atan2(end.y - start.y, end.x - start.x);
  arrowHead(ctx, end.x, end.y, angle, examMode ? 9.5 : 10.5, color);

  if (weight > 1) {
    const labelX = curveOffset ? 0.25 * start.x + 0.5 * ctrlX + 0.25 * end.x : (start.x + end.x) / 2;
    const labelY = curveOffset ? 0.25 * start.y + 0.5 * ctrlY + 0.25 * end.y : (start.y + end.y) / 2;
    roundBox(ctx, labelX - 12, labelY - 11, 24, 22, 6, badgeBg, color, 1.8);
    ctx.fillStyle = examMode ? PAL.ink : accentWeight;
    ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(weight), labelX, labelY + 0.5);
  }
}

function drawTokensInPlace(ctx, cx, cy, r, count, color) {
  if (count <= 0) return;
  const dotR = Math.max(3.8, Math.min(6.8, r * 0.23));
  if (count === 1) {
    circle(ctx, cx, cy, dotR, color, null);
  } else if (count === 2) {
    circle(ctx, cx - dotR * 1.45, cy, dotR, color, null);
    circle(ctx, cx + dotR * 1.45, cy, dotR, color, null);
  } else if (count === 3) {
    circle(ctx, cx, cy - dotR * 1.25, dotR, color, null);
    circle(ctx, cx - dotR * 1.35, cy + dotR * 1.05, dotR, color, null);
    circle(ctx, cx + dotR * 1.35, cy + dotR * 1.05, dotR, color, null);
  } else if (count === 4) {
    const off = dotR * 1.25;
    circle(ctx, cx - off, cy - off, dotR, color, null);
    circle(ctx, cx + off, cy - off, dotR, color, null);
    circle(ctx, cx - off, cy + off, dotR, color, null);
    circle(ctx, cx + off, cy + off, dotR, color, null);
  } else {
    circle(ctx, cx - r * 0.34, cy, dotR * 0.9, color, null);
    ctx.fillStyle = color;
    ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${count}`, cx + r * 0.14, cy + 1);
  }
}

function harbourSceneryStrip(ctx, g, won) {
  const compact = g.w < 360 || g.bh < 130;
  const stripW = compact ? Math.min(108, g.bw * 0.38) : g.phone ? Math.min(132, g.bw * 0.40) : Math.min(246, g.bw * 0.25);
  const stripH = compact ? 34 : g.phone ? 44 : 60;
  const sx = g.x + g.bw - stripW - 8;
  const sy = g.y + (compact ? 4 : 8);
  roundBox(ctx, sx, sy, stripW, stripH, 11, PAL.sky, PAL.ink, 1.8);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(sx, sy, stripW, stripH, 11);
  ctx.clip();
  ctx.fillStyle = PAL.mid;
  ctx.fillRect(sx, sy + stripH * 0.54, stripW, stripH * 0.46);
  ctx.fillStyle = PAL.ground;
  ctx.fillRect(sx, sy + stripH * 0.40, stripW * 0.68, stripH * 0.16);
  if (sprites.tower?.complete && sprites.tower.naturalWidth > 0) {
    ctx.drawImage(sprites.tower, sx + 8, sy + 4, 28, 28);
  }
  if (sprites.house?.complete && sprites.house.naturalWidth > 0 && !g.phone) {
    ctx.drawImage(sprites.house, sx + 40, sy + 8, 24, 24);
  }
  ctx.fillStyle = won ? PAL.success : PAL.danger;
  ctx.beginPath();
  ctx.moveTo(sx + stripW * 0.46, sy + stripH * 0.66);
  ctx.lineTo(sx + stripW * 0.74, sy + stripH * 0.66);
  ctx.lineTo(sx + stripW * 0.70, sy + stripH * 0.82);
  ctx.lineTo(sx + stripW * 0.50, sy + stripH * 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return { x: sx, y: sy, w: stripW, h: stripH };
}

function paintReachabilityPanel(ctx, boxRect, view, examMode) {
  const { x, y, w, h } = boxRect;
  roundBox(ctx, x, y, w, h, examMode ? 4 : 12, PAL.sky, PAL.ink, 1.8);

  const nodes = view.graphNodes || [];
  if (!nodes.length) return;
  const coords = [
    [0.50, 0.17],
    [0.18, 0.52],
    [0.50, 0.52],
    [0.82, 0.52],
    [0.50, 0.84],
    [0.82, 0.84],
  ];
  const byKey = new Map();
  nodes.forEach((n, idx) => {
    const [fx, fy] = coords[idx] || [0.2 + (idx % 3) * 0.3, 0.25 + Math.floor(idx / 3) * 0.45];
    byKey.set(n.key, {
      ...n,
      idx,
      cx: x + fx * w,
      cy: y + fy * h,
      r: Math.min(25, Math.max(16, Math.min(w, h) * 0.10)),
      kind: 'place',
    });
  });

  for (const edge of view.graphEdges || []) {
    const a = byKey.get(edge.fromKey);
    const b = byKey.get(edge.toKey);
    if (!a || !b) continue;
    drawDirectedArc(ctx, a, b, { weight: 1, color: PAL.ink, examMode });
    const mx = (a.cx + b.cx) / 2 + 8;
    const my = (a.cy + b.cy) / 2 - 5;
    ctx.fillStyle = examMode ? PAL.ink : PAL.accent;
    ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(edge.transitionId, mx, my);
  }

  for (const node of byKey.values()) {
    const taggedDl = view.selectedNodes.includes(node.idx);
    const stroke = taggedDl && !examMode ? PAL.danger : PAL.ink;
    circle(ctx, node.cx, node.cy, node.r, PAL.surface, stroke, taggedDl ? 3 : 2);
    ctx.fillStyle = stroke;
    ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.key, node.cx, node.cy);
  }
}

export function paintPetriBoard(ctx, g, view, { lang, examMode, status, hintFocus, turn = 0, lastRuleOk = true }) {
  const { w, h, x, y, bw, bh, phone } = g;
  g.hitTargets = [];
  g.arcSegments = [];

  ctx.fillStyle = examMode ? PAL.surface : PAL.sky;
  ctx.fillRect(0, 0, w, h);

  if (!examMode) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = PAL.ground;
    ctx.fillRect(0, y + bh * 0.55, w, h - (y + bh * 0.55));
    ctx.strokeStyle = PAL.accent;
    ctx.lineWidth = 1;
    for (let py = 28; py < h; py += 38) {
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }
    ctx.restore();
  }

  const radius = examMode ? 4 : 18;
  if (!examMode) {
    ctx.save();
    ctx.globalAlpha = 0.18;
    roundBox(ctx, x + 3, y + 4, bw, bh, radius, PAL.ink, null);
    ctx.restore();
  }
  roundBox(ctx, x, y, bw, bh, radius, PAL.surface, PAL.ink, examMode ? 2.5 : 3);

  // Harbour dispatch rule-verdict lamp bank (static immediate visual cue for every step, including reduced motion)
  const activeLamp = turn > 0 ? (turn - 1) % 3 : -1;
  for (let i = 0; i < 3; i++) {
    const lx = x + 12 + i * 24;
    const ly = y + 8;
    const lit = i === activeLamp;
    const fill = !lit
      ? PAL.sky
      : examMode
        ? PAL.ink
        : lastRuleOk
          ? PAL.success
          : PAL.danger;
    roundBox(ctx, lx, ly, 20, 14, 4, fill, PAL.ink, 1.6);
  }

  if (!examMode) {
    g.harbourBox = harbourSceneryStrip(ctx, g, status === 'won');
  } else {
    g.harbourBox = {
      x: x + bw - (phone ? 96 : 140),
      y: y + 8,
      w: phone ? 86 : 128,
      h: phone ? 40 : 52,
    };
  }

  const isAudit = view.mode === 'reachability-audit';
  let netBox;
  if (isAudit && !phone) {
    netBox = { x: x + 14, y: y + 14, w: bw * 0.46 - 18, h: bh - 28 };
    paintReachabilityPanel(ctx, { x: x + bw * 0.46 + 6, y: y + 14, w: bw * 0.54 - 20, h: bh - 28 }, view, examMode);
  } else if (isAudit && phone) {
    netBox = { x: x + 8, y: y + 10, w: bw - 16, h: bh * 0.45 - 12 };
    paintReachabilityPanel(ctx, { x: x + 8, y: y + bh * 0.45 + 4, w: bw - 16, h: bh * 0.55 - 14 }, view, examMode);
  } else {
    const padX = phone ? 28 : 54;
    const padTop = phone ? 30 : 36;
    const padBottom = phone && turn === 0 ? 72 : phone ? 26 : 32;
    netBox = { x: x + padX, y: y + padTop, w: Math.max(120, bw - padX * 2), h: Math.max(72, bh - padTop - padBottom) };
  }

  const placeR = Math.max(16, Math.min(phone ? 21 : 29, Math.min(netBox.w, netBox.h) * 0.105));
  const barW = phone ? 14 : 18;
  const barH = Math.round(placeR * 1.9);

  const nodeMap = new Map();
  for (let i = 0; i < view.net.places.length; i++) {
    const p = view.net.places[i];
    const cx = netBox.x + p.x * netBox.w;
    const cy = netBox.y + p.y * netBox.h;
    const node = { ...p, kind: 'place', index: i, cx, cy, r: placeR };
    nodeMap.set(p.id, node);
    g.hitTargets.push(node);
  }
  for (const t of view.net.transitions) {
    const cx = netBox.x + t.x * netBox.w;
    const cy = netBox.y + t.y * netBox.h;
    const node = { ...t, kind: 'transition', cx, cy, w: barW, h: barH };
    nodeMap.set(t.id, node);
    g.hitTargets.push(node);
  }

  const arcSums = new Map();
  for (const a of view.net.arcs) {
    const key = `${a.from}->${a.to}`;
    const prev = arcSums.get(key);
    arcSums.set(key, {
      from: a.from,
      to: a.to,
      weight: (prev?.weight ?? 0) + (a.weight ?? 1),
      added: Boolean(prev?.added || a.addedByPart),
    });
  }

  for (const arc of arcSums.values()) {
    const fromNode = nodeMap.get(arc.from);
    const toNode = nodeMap.get(arc.to);
    if (!fromNode || !toNode) continue;
    const hasReverse = arcSums.has(`${arc.to}->${arc.from}`);
    const curveOffset = hasReverse ? 22 : 0;
    const arcColor = examMode
      ? PAL.ink
      : arc.added
        ? PAL.success
        : PAL.ink;
    drawDirectedArc(ctx, fromNode, toNode, {
      weight: arc.weight,
      curveOffset,
      color: arcColor,
      badgeBg: PAL.surface,
      accentWeight: PAL.danger,
      dashed: arc.added && !examMode,
      examMode,
      arcSegments: g.arcSegments,
    });
  }

  for (const p of view.net.places) {
    const node = nodeMap.get(p.id);
    const count = view.marking[p.id] ?? 0;
    const focused = hintFocus === p.id;
    if (focused && !examMode) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      circle(ctx, node.cx, node.cy, node.r + 6, PAL.mid, PAL.accent, 2);
      ctx.restore();
    }
    const fill = !examMode && (p.role === 'control' || p.role === 'complement')
      ? PAL.ground
      : PAL.surface;
    circle(ctx, node.cx, node.cy, node.r, fill, PAL.ink, examMode ? 2.6 : 3.2);
    drawTokensInPlace(ctx, node.cx, node.cy, node.r, count, PAL.ink);

    const roleName = lang === 'zh-CN' ? p.labelZh : p.labelEn;
    const showRole = !examMode && !phone && roleName && !roleName.startsWith(p.id);
    const caption = showRole ? `${p.id} (${roleName}) [${count}]` : `${p.id} [${count}]`;
    const labelY = node.cy < netBox.y + netBox.h * 0.5 ? node.cy - node.r - 12 : node.cy + node.r + 13;

    if (phone) ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
    else ctx.font = '600 16px "Atkinson Hyperlegible Next", sans-serif';
    const tw = ctx.measureText(caption).width + 8;
    roundBox(ctx, node.cx - tw / 2, labelY - 9, tw, 18, 4, PAL.surface, null);
    ctx.fillStyle = PAL.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption, node.cx, labelY);

    if (view.mode === 'predict-fire') {
      const predVal = view.dialTuple[node.index] ?? 0;
      const bx = node.cx + node.r + 12;
      const by = node.cy - node.r * 0.4;
      roundBox(ctx, bx - 13, by - 11, 26, 22, 6, PAL.night, PAL.ink, 1.5);
      ctx.fillStyle = PAL.onAccent;
      ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
      ctx.fillText(`?${predVal}`, bx, by + 0.5);
    }
  }

  for (const t of view.net.transitions) {
    const node = nodeMap.get(t.id);
    const selected = view.selectedTransitions.includes(t.id) || view.targetTransition === t.id;
    const focused = hintFocus === t.id;
    if ((selected || focused) && !examMode) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      roundBox(ctx, node.cx - node.w / 2 - 5, node.cy - node.h / 2 - 5, node.w + 10, node.h + 10, 6, PAL.success, PAL.success, 2);
      ctx.restore();
    }
    const barFill = selected && !examMode ? PAL.success : PAL.ink;
    roundBox(ctx, node.cx - node.w / 2, node.cy - node.h / 2, node.w, node.h, 3, barFill, PAL.ink, 2);
    if (selected) {
      roundBox(ctx, node.cx - node.w / 2 + 4, node.cy - 4, node.w - 8, 8, 2, PAL.onAccent, null);
    }

    const tCaption = selected ? `${t.id} ✓` : t.id;
    const labelY = node.cy - node.h / 2 - 12;
    if (phone) ctx.font = '600 12px "Atkinson Hyperlegible Next", sans-serif';
    else ctx.font = '600 16px "Atkinson Hyperlegible Next", sans-serif';
    const tw = ctx.measureText(tCaption).width + 8;
    roundBox(ctx, node.cx - tw / 2, labelY - 9, tw, 18, 4, PAL.surface, null);
    ctx.fillStyle = selected && !examMode ? PAL.success : PAL.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tCaption, node.cx, labelY);
  }
}

export function paintSignalsAndCast(ctx, g, { time, age, effect, reduced, examMode, status }) {
  const hb = g.harbourBox || { x: g.x + g.bw - 120, y: g.y + 8, w: 110, h: 48 };

  // 1) Coherent ambient world motion (~1.5%–3.5% movingShare across 5+ cells for A8, suppressed in reduced motion)
  if (!reduced && !examMode) {
    // Gentle harbour tide bands across the board perimeter
    ctx.save();
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 5; i++) {
      const bandW = g.bw * 0.14;
      const offset = ((time * 42 + i * (g.bw / 5)) % Math.max(80, g.bw - bandW));
      const bx = g.x + offset;
      const by = g.y + g.bh - 14 - (i % 2) * 8;
      roundBox(ctx, bx, by, bandW, 6, 3, PAL.mid, null);
    }
    ctx.restore();

    // Animated signal flow pulses gliding along every Petri net directed arc!
    ctx.save();
    ctx.globalAlpha = 0.72;
    for (const [idx, seg] of (g.arcSegments || []).entries()) {
      const u = (time * 0.62 + idx * 0.23) % 1;
      let px, py;
      if (seg.curved) {
        const inv = 1 - u;
        px = inv * inv * seg.start.x + 2 * inv * u * seg.ctrlX + u * u * seg.end.x;
        py = inv * inv * seg.start.y + 2 * inv * u * seg.ctrlY + u * u * seg.end.y;
      } else {
        px = seg.start.x + (seg.end.x - seg.start.x) * u;
        py = seg.start.y + (seg.end.y - seg.start.y) * u;
      }
      circle(ctx, px, py, 4.8, PAL.mid, PAL.surface, 1.2);
    }
    ctx.restore();

    // Harbour window water shimmer
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(hb.x, hb.y, hb.w, hb.h, 11);
    ctx.clip();
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 3; i++) {
      const waveX = hb.x + ((time * 28 + i * 36) % Math.max(40, hb.w));
      const waveY = hb.y + hb.h * (0.64 + (i % 2) * 0.14);
      roundBox(ctx, waveX - 10, waveY, 22, 3, 1.5, PAL.surface, null);
    }
    ctx.restore();
  }

  // 2) Immediate action reaction wave on the clicked Petri net target within 300ms
  if (effect && age < 900 && !reduced) {
    const frac = Math.max(0, age) / 900;
    const target = g.hitTargets.find((n) => effect.id.endsWith(n.id));
    if (target) {
      ctx.save();
      ctx.globalAlpha = 0.85 * (1 - frac);
      const rad = 18 + frac * 34;
      const ringColor = examMode ? PAL.ink : effect.ok ? PAL.success : PAL.danger;
      circle(ctx, target.cx, target.cy, rad, null, ringColor, 3);
      ctx.restore();
    }
  }

  // 3) Harbour Dispatcher actor (unoccluded on #signals canvas for A15, A16, A17 & __GA_LIFE__)
  const compact = g.w < 360 || g.bh < 130;
  const size = compact ? 26 : g.phone ? 34 : 44;
  const cx = hb.x + hb.w - size * 0.55;
  const feet = hb.y + hb.h - 2;
  const acting = Boolean(effect) && age < 750;
  const lifeState = status === 'won'
    ? 'celebrate'
    : status === 'lost'
      ? 'fail'
      : acting
        ? 'react'
        : 'idle';
  const hop = reduced || !acting ? 0 : Math.sin(Math.min(1, age / 300) * Math.PI) * 5;
  const sway = reduced ? 0 : Math.sin(time * 2.4) * 1.6;
  const top = feet - size + 4 - hop;
  const bodyW = size * 0.68;
  const coat = examMode
    ? PAL.surface
    : lifeState === 'fail'
      ? PAL.danger
      : lifeState === 'celebrate'
        ? PAL.success
        : PAL.accent;

  ctx.save();
  ctx.globalAlpha = 0.25;
  roundBox(ctx, cx - size * 0.36, feet - 3, size * 0.72, 4, 2, PAL.ink, null);
  ctx.restore();

  roundBox(ctx, cx - bodyW / 2 + sway * 0.4, top + size * 0.36, bodyW, feet - (top + size * 0.36) - 2, 7, coat, PAL.ink, 2);
  const headR = size * 0.22;
  const headX = cx + sway;
  const headY = top + headR + 3;
  circle(ctx, headX, headY, headR, PAL.surface, PAL.ink, 2);
  roundBox(ctx, headX - headR, headY - headR - 2, headR * 2.1, 5, 2, PAL.ink, null);

  const armAngle = lifeState === 'celebrate' || lifeState === 'react' ? -0.9 : 0.35 + sway * 0.08;
  const armX = cx + bodyW * 0.45 + Math.cos(armAngle) * 11;
  const armY = top + size * 0.48 + Math.sin(armAngle) * 11;
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx + bodyW * 0.35, top + size * 0.48);
  ctx.lineTo(armX, armY);
  ctx.stroke();
  roundBox(ctx, armX - 3, armY - 7, 9, 7, 1.5, examMode ? PAL.ink : PAL.onAccent, PAL.ink, 1.2);

  const face = makeRect(headX - headR, headY - headR, headR * 2, headR * 2);
  const bounds = makeRect(cx - bodyW / 2 - 4, top - 4, bodyW + 16, Math.max(8, feet - (top - 4)));
  return {
    id: 'dispatcher',
    kind: 'actor',
    face,
    height: size,
    bounds,
    root: { x: cx, y: feet },
    contact: { point: { x: cx, y: feet }, surface: { x: cx, y: feet } },
    pose: lifeState,
    lifeState,
  };
}

export function hitTestBoard(g, clientX, clientY) {
  if (!g?.hitTargets) return null;
  for (const node of g.hitTargets) {
    if (node.kind === 'place') {
      if (Math.hypot(clientX - node.cx, clientY - node.cy) <= node.r + 8) return node;
    } else if (node.kind === 'transition') {
      if (
        Math.abs(clientX - node.cx) <= node.w / 2 + 14 &&
        Math.abs(clientY - node.cy) <= node.h / 2 + 10
      ) {
        return node;
      }
    }
  }
  return null;
}

export function actionIconSvg(actionId, selected = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');

  const add = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  };

  if (actionId.startsWith('toggle-')) {
    add('rect', { x: 6, y: 3, width: 5, height: 18, rx: 1.5 });
    if (selected) add('path', { d: 'M14 12l3 3 5-6' });
    else add('path', { d: 'M14 12h7' });
  } else if (actionId.startsWith('fire-')) {
    add('rect', { x: 4, y: 4, width: 4, height: 16, rx: 1 });
    add('path', { d: 'M11 12h9M16 8l4 4-4 4' });
  } else if (actionId.startsWith('dial-')) {
    add('circle', { cx: 12, cy: 12, r: 8 });
    add('circle', { cx: 12, cy: 12, r: 2.5, fill: 'currentColor' });
  } else if (actionId.startsWith('node-')) {
    add('circle', { cx: 12, cy: 12, r: 8 });
    if (selected) add('path', { d: 'M9 9l6 6M15 9l-6 6' });
  } else if (actionId === 'count-cycle') {
    add('path', { d: 'M4 7h16M4 12h16M4 17h10' });
  } else if (actionId.startsWith('part-')) {
    add('circle', { cx: 7, cy: 12, r: 4 });
    add('path', { d: 'M11 12h9M17 9l3 3-3 3' });
  } else if (actionId.startsWith('opt-')) {
    const idx = Number(actionId.slice(4)) || 0;
    add('rect', { x: 3, y: 4, width: 18, height: 16, rx: 4 });
    for (let i = 0; i <= Math.min(idx, 4); i++) {
      add('circle', { cx: 6.5 + i * 2.8, cy: 12, r: 1.1, fill: 'currentColor' });
    }
  } else if (actionId === 'commit') {
    add('path', { d: 'M4 12.5l5 5 11-11' });
  } else if (actionId === 'undo') {
    add('path', { d: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2' });
  } else {
    add('circle', { cx: 12, cy: 12, r: 8 });
    add('path', { d: 'M12 8v4l3 2' });
  }
  return svg;
}
