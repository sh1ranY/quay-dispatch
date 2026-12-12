// Kernel rules runtime for Quay Dispatch ( Petri Nets).
// Pure functions of state S and kernel tools — shared identically by browser and headless VM.

const ACTION_WAIT = { id: 'wait', type: 'wait', idle: true };

const LEVEL_PRESSURE = [0.10, 0.22, 0.35, 0.46, 0.58, 0.70, 0.82, 0.94];
const STATIC_AUTHORED_STAGES = buildAuthoredStages();

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getStageCount(S) {
  return S.useAuthoredPrefix
    ? STATIC_AUTHORED_STAGES.length + S.customStages.length
    : S.customStages.length;
}

function getStageAt(S, idx = S.stageIndex) {
  if (S.useAuthoredPrefix) {
    if (idx < STATIC_AUTHORED_STAGES.length) return STATIC_AUTHORED_STAGES[idx];
    return S.customStages[idx - STATIC_AUTHORED_STAGES.length];
  }
  return S.customStages[idx];
}

function stageResetFields(stage) {
  return {
    liveMarking: deepClone(stage.marking),
    selectedTransitions: [],
    dialTuple: stage.net.places.map(() => 0),
    selectedNodes: [],
    countGuess: stage.initialCountGuess ?? 5,
    selectedParts: [],
    selectedOptions: [],
    stageHistory: [],
    stageAttempts: 0,
  };
}

function projectStageView(S) {
  const stage = getStageAt(S);
  const totalStages = getStageCount(S);
  let activeNet = stage.net;
  let activeMarking = S.liveMarking;
  if (stage.mode === 'design-net') {
    const built = buildDesignedNetFromView({
      net: stage.net,
      marking: stage.marking,
      parts: stage.parts,
      selectedParts: S.selectedParts,
    });
    activeNet = built.net;
    activeMarking = built.marking;
  }
  const tuple = markingToTuple(activeNet, activeMarking);
  return {
    stageId: stage.id,
    level: stage.level,
    totalLevels: S.totalLevels,
    stageIndex: S.stageIndex,
    totalStages,
    beat: stage.beat,
    mode: stage.mode,
    designKind: stage.designKind || '',
    promptKey: stage.promptKey || '',
    stemEn: stage.stemEn || '',
    stemZh: stage.stemZh || '',
    questionIndex: stage.questionIndex || 0,
    questionTotal: stage.questionTotal || 0,
    sequenceAsk: stage.sequenceAsk ? stage.sequenceAsk.slice() : [],
    preSequence: stage.preSequence ? stage.preSequence.slice() : [],
    targetTransition: stage.targetTransition || '',
    targetTuple: stage.targetTuple ? stage.targetTuple.slice() : [],
    maxDial: stage.maxDial || 4,
    bufferPlaceId: stage.bufferPlaceId || '',
    complementPlaceId: stage.complementPlaceId || '',
    capacity: stage.capacity || 0,
    countRange: stage.countRange ? stage.countRange.slice() : [4, 8],
    net: {
      places: activeNet.places.map((p) => ({
        id: p.id,
        labelEn: p.labelEn || p.id,
        labelZh: p.labelZh || p.id,
        role: p.role || 'place',
        x: Number(p.x ?? 0.5),
        y: Number(p.y ?? 0.5),
      })),
      transitions: activeNet.transitions.map((t) => ({
        id: t.id,
        labelEn: t.labelEn || t.id,
        labelZh: t.labelZh || t.id,
        x: Number(t.x ?? 0.5),
        y: Number(t.y ?? 0.5),
      })),
      arcs: activeNet.arcs.map((a) => ({
        from: a.from,
        to: a.to,
        weight: Number(a.weight ?? 1),
        addedByPart: a.addedByPart || '',
      })),
    },
    baseMarking: deepClone(stage.marking),
    baseTuple: markingToTuple(activeNet, stage.marking),
    marking: deepClone(activeMarking),
    tuple,
    tupleText: formatMarkingTuple(activeNet, activeMarking),
    selectedTransitions: S.selectedTransitions.slice(),
    dialTuple: S.dialTuple.slice(),
    graphNodes: (stage.graphNodes || []).map((g) => ({
      key: g.key,
      tuple: g.tuple.slice(),
    })),
    graphEdges: (stage.graphEdges || []).map((e) => ({
      fromKey: e.fromKey,
      toKey: e.toKey,
      transitionId: e.transitionId,
    })),
    selectedNodes: S.selectedNodes.slice(),
    countGuess: S.countGuess,
    parts: (stage.parts || []).map((p) => ({
      id: p.id,
      kind: p.kind,
      placeId: p.placeId || '',
      tokens: Number(p.tokens ?? 0),
      tokenPairs: p.values
        ? Object.entries(p.values).map(([placeId, tokens]) => ({ placeId, tokens: Number(tokens) }))
        : [],
      arcs: p.arcs
        ? p.arcs.map((a) => ({ from: a.from, to: a.to, weight: Number(a.weight ?? 1) }))
        : p.arc
          ? [{ from: p.arc.from, to: p.arc.to, weight: Number(p.arc.weight ?? 1) }]
          : [],
      labelEn: p.labelEn,
      labelZh: p.labelZh,
    })),
    selectedParts: S.selectedParts.slice(),
    options: (stage.options || []).map((o) => ({
      id: o.id,
      labelEn: o.labelEn,
      labelZh: o.labelZh,
    })),
    selectedOptions: S.selectedOptions.slice(),
    integrity: S.integrity,
    maxIntegrity: S.maxIntegrity,
    stepsLeft: Math.max(0, S.budget - S.spent),
    inspectorClock: S.inspectorClock,
    score: S.score,
    mistakes: S.mistakes,
  };
}

function syncPublicFields(S) {
  const stage = getStageAt(S);
  S.level = stage.level;
  S.pressure = LEVEL_PRESSURE[Math.min(LEVEL_PRESSURE.length - 1, stage.level)] ?? 0.5;
  S.net = {
    places: stage.net.places.map((p) => p.id),
    transitions: stage.net.transitions.map((t) => t.id),
  };
}

function createEpisodeState(customStages, { useAuthoredPrefix = false, integrity = 5, budget = 90, totalLevels = 8 } = {}) {
  const first = useAuthoredPrefix ? STATIC_AUTHORED_STAGES[0] : customStages[0];
  const S = {
    useAuthoredPrefix,
    customStages,
    stageIndex: 0,
    totalLevels,
    level: first.level,
    integrity,
    maxIntegrity: integrity,
    budget,
    spent: 0,
    inspectorClock: 90,
    score: 0,
    mistakes: 0,
    uncertified: 0,
    outcome: 'playing',
    lastAction: '',
    lastRuleOk: true,
    violatedRule: '',
    feedbackKey: 'feedback_welcome',
    feedbackVars: {},
    stepReward: 0,
    stepTags: [],
    events: ['ready'],
    ...stageResetFields(first),
  };
  syncPublicFields(S);
  return S;
}

function pushUndoSnapshot(S) {
  S.stageHistory.push({
    liveMarking: { ...S.liveMarking },
    selectedTransitions: S.selectedTransitions.slice(),
    dialTuple: S.dialTuple.slice(),
    selectedNodes: S.selectedNodes.slice(),
    countGuess: S.countGuess,
    selectedParts: S.selectedParts.slice(),
    selectedOptions: S.selectedOptions.slice(),
  });
  if (S.stageHistory.length > 6) S.stageHistory.shift();
}

function advanceStage(S, bonusPoints = 100) {
  S.score += bonusPoints;
  S.lastRuleOk = true;
  S.violatedRule = '';
  const totalStages = getStageCount(S);
  if (S.stageIndex + 1 >= totalStages) {
    S.outcome = S.uncertified > 0 ? 'lost' : 'won';
    S.feedbackKey = S.outcome === 'won' ? 'feedback_shift_won' : 'feedback_shift_uncertified';
    S.events = [S.outcome];
    S.stepReward += S.outcome === 'won' ? 1 : -1;
    syncPublicFields(S);
    return;
  }
  S.stageIndex += 1;
  const next = getStageAt(S);
  Object.assign(S, stageResetFields(next));
  S.feedbackKey = 'feedback_stage_clear';
  S.feedbackVars = { level: next.level + 1 };
  S.events = ['advance'];
  S.stepReward += 0.15;
  syncPublicFields(S);
}

function recordRuleViolation(S, ruleId, feedbackKey, feedbackVars = {}) {
  const stage = getStageAt(S);
  S.mistakes += 1;
  S.stageAttempts += 1;
  S.lastRuleOk = false;
  S.violatedRule = ruleId;
  S.feedbackKey = feedbackKey;
  S.feedbackVars = { rule: ruleId, ...feedbackVars };
  S.events = ['violation'];
  S.stepReward -= 0.2;

  // In Level 1 (the opening teach beat) in full 8-level campaign mode, protect first-beat
  // survival (>= 85%) by cushioning integrity at 1 and advancing as uncertified after 4 slips.
  const isOpeningTeach = S.totalLevels === 8 && stage.level === 0;
  if (isOpeningTeach) {
    S.integrity = Math.max(1, S.integrity - 1);
    if (S.stageAttempts >= 4) {
      S.uncertified += 1;
      advanceStage(S, 0);
      S.lastRuleOk = false;
      S.violatedRule = ruleId;
      S.feedbackKey = feedbackKey;
      S.feedbackVars = { rule: ruleId, ...feedbackVars };
      return;
    }
  } else {
    S.integrity = Math.max(0, S.integrity - 1);
    if (S.integrity <= 0) {
      S.outcome = 'lost';
      S.events = ['lost'];
      S.stepReward -= 1;
    }
  }
  syncPublicFields(S);
}

function status(S) {
  return S.outcome;
}

function actions(S) {
  if (S.outcome !== 'playing') return [];
  const stage = getStageAt(S);
  const list = [];

  if (stage.mode === 'select-enabled') {
    for (const t of stage.net.transitions) {
      list.push({ id: `toggle-${t.id}`, type: 'toggle', target: t.id });
    }
    // Keep opening legal action count <= 4 on turn 0 before first toggle!
    const isVeryFirstTurn = S.stageIndex === 0 && S.selectedTransitions.length === 0 && S.stageHistory.length === 0;
    if (!isVeryFirstTurn) {
      list.push({ id: 'commit', type: 'commit' });
    }
  } else if (stage.mode === 'fire-target') {
    for (const t of stage.net.transitions) {
      list.push({ id: `fire-${t.id}`, type: 'fire', target: t.id });
    }
  } else if (stage.mode === 'predict-fire') {
    for (const p of stage.net.places) {
      list.push({ id: `dial-${p.id}`, type: 'dial', target: p.id });
    }
    for (const t of stage.net.transitions) {
      list.push({ id: `fire-${t.id}`, type: 'fire', target: t.id });
    }
  } else if (stage.mode === 'reachability-audit') {
    for (let i = 0; i < stage.graphNodes.length; i++) {
      list.push({ id: `node-${i}`, type: 'node', index: i });
    }
    list.push({ id: 'count-cycle', type: 'count' });
    list.push({ id: 'commit', type: 'commit' });
  } else if (stage.mode === 'design-net') {
    for (const p of stage.parts) {
      list.push({ id: p.id, type: 'part' });
    }
    list.push({ id: 'commit', type: 'commit' });
  } else if (stage.mode === 'multi-choice') {
    for (const o of stage.options) {
      list.push({ id: o.id, type: 'opt' });
    }
    list.push({ id: 'commit', type: 'commit' });
  } else if (stage.mode === 'single-choice' || stage.mode === 'inspector-mcq') {
    for (const o of stage.options) {
      list.push({ id: o.id, type: 'opt' });
    }
  }

  if (S.stageHistory.length > 0) {
    list.push({ id: 'undo', type: 'undo' });
  }
  list.push(ACTION_WAIT);
  return list;
}

function stageSubProgress(S) {
  const stage = getStageAt(S);

  if (stage.mode === 'select-enabled') {
    const truth = new Set(enabledTransitions(stage.net, S.liveMarking));
    let good = 0;
    let bad = 0;
    for (const t of stage.net.transitions) {
      const sel = S.selectedTransitions.includes(t.id);
      if (sel === truth.has(t.id)) good++;
      else bad++;
    }
    return (good / Math.max(1, stage.net.transitions.length + 1)) * (bad === 0 ? 1 : 0.7);
  }

  if (stage.mode === 'fire-target') {
    const wantKey = tupleKey(stage.targetTuple);
    const curKey = tupleKey(markingToTuple(stage.net, S.liveMarking));
    if (curKey === wantKey) return 0.99;
    // BFS distance to targetTuple
    const q = [{ m: S.liveMarking, d: 0 }];
    const seen = new Set([curKey]);
    let head = 0;
    while (head < q.length && seen.size < 120) {
      const cur = q[head++];
      for (const tId of enabledTransitions(stage.net, cur.m)) {
        const f = fireTransition(stage.net, cur.m, tId);
        const k = tupleKey(f.tuple);
        if (k === wantKey) return Math.max(0.1, 0.9 - (cur.d + 1) * 0.16);
        if (!seen.has(k)) {
          seen.add(k);
          q.push({ m: f.marking, d: cur.d + 1 });
        }
      }
    }
    return 0.02; // Deadlocked trap branch!
  }

  if (stage.mode === 'predict-fire') {
    const fired = fireTransition(stage.net, S.liveMarking, stage.targetTransition);
    const cap = stage.maxDial + 1;
    let totalSteps = 0;
    for (let i = 0; i < fired.tuple.length; i++) {
      const cur = S.dialTuple[i];
      const want = fired.tuple[i];
      const dist = (want - cur + cap) % cap;
      totalSteps += dist;
    }
    return Math.max(0.05, 0.9 - totalSteps * 0.09);
  }

  if (stage.mode === 'reachability-audit') {
    const [lo, hi] = stage.countRange;
    const span = hi - lo + 1;
    const trueCount = stage.graphNodes.length;
    let match = 0;
    for (let i = 0; i < stage.graphNodes.length; i++) {
      if (S.selectedNodes.includes(i) === stage.graphNodes[i].isDeadlock) match++;
    }
    const countDist = (trueCount - S.countGuess + span) % span;
    return (match * 0.12) + Math.max(0, 0.2 - countDist * 0.05);
  }

  if (stage.mode === 'design-net') {
    const next = solvePublicObservation(projectStageView(S));
    if (next.move === 'commit') return 0.92;
    return Math.min(0.8, S.selectedParts.length * 0.22);
  }

  if (stage.mode === 'multi-choice') {
    let score = 0;
    for (const o of stage.options) {
      const sel = S.selectedOptions.includes(o.id);
      if (sel === o.correct) score += 0.2;
    }
    return score;
  }

  return 0.1;
}

function progress(S) {
  if (S.outcome === 'won') return 1;
  if (S.outcome === 'lost') return 0;
  return (S.stageIndex + stageSubProgress(S)) / Math.max(1, getStageCount(S));
}

// Honest knowledge tags linking every decision to K1..K10 in design/knowledge.json.
function tags(S, action) {
  const stage = getStageAt(S);
  const { id } = action;
  if (id === 'wait') return ['pace:violate'];

  if (id === 'undo') {
    const solved = solvePublicObservation(projectStageView(S));
    return solved.move === 'undo' ? [stage.primaryRule + ':follow'] : ['pace:violate'];
  }

  if (stage.mode === 'select-enabled') {
    const truth = new Set(enabledTransitions(stage.net, S.liveMarking));
    if (id.startsWith('toggle-')) {
      const tId = id.slice('toggle-'.length);
      const isEn = truth.has(tId);
      const isSelected = S.selectedTransitions.includes(tId);
      const info = explainTransitionState(stage.net, S.liveMarking, tId);
      const ruleTag = info.ruleId === 'R4' ? 'K4' : info.ruleId === 'R3' ? 'K3' : stage.primaryRule;
      // Toggling an enabled transition ON or a disabled transition OFF follows the rule;
      // toggling a disabled transition ON or an enabled transition OFF violates it!
      if ((isEn && !isSelected) || (!isEn && isSelected)) return [`${ruleTag}:follow`];
      return [`${ruleTag}:violate`];
    }
    if (id === 'commit') {
      const exact = S.selectedTransitions.length === truth.size &&
        S.selectedTransitions.every((t) => truth.has(t));
      if (exact) return [`${stage.primaryRule}:follow`];
      // Determine specific violated rule on premature/wrong commit
      const wrongPicked = S.selectedTransitions.find((t) => !truth.has(t));
      if (wrongPicked) {
        const info = explainTransitionState(stage.net, S.liveMarking, wrongPicked);
        const k = info.ruleId === 'R4' ? 'K4' : info.ruleId === 'R3' ? 'K3' : 'K1';
        return [`${k}:violate`];
      }
      const missedSource = [...truth].some((t) => !S.selectedTransitions.includes(t) && isSourceTransition(stage.net, t));
      return [missedSource ? 'K4:violate' : `${stage.primaryRule}:violate`];
    }
  }

  if (stage.mode === 'fire-target') {
    if (id.startsWith('fire-')) {
      const tId = id.slice('fire-'.length);
      if (!isEnabled(stage.net, S.liveMarking, tId)) {
        const info = explainTransitionState(stage.net, S.liveMarking, tId);
        const k = isSinkTransition(stage.net, tId) ? 'K4' : info.ruleId === 'R3' ? 'K3' : 'K2';
        return [`${k}:violate`];
      }
      const curView = projectStageView(S);
      const best = solvePublicObservation(curView);
      if (best.move === id) return [`${stage.primaryRule}:follow`];
      // Check if firing tId enters a branch from which targetTuple is unreachable (deadlock trap!)
      const fired = fireTransition(stage.net, S.liveMarking, tId);
      const probe = solvePublicObservation({ ...curView, marking: fired.marking, tuple: fired.tuple });
      if (probe.move === 'undo') return ['K7:violate'];
      return [`${stage.primaryRule}:follow`];
    }
  }

  if (stage.mode === 'predict-fire') {
    const fired = fireTransition(stage.net, S.liveMarking, stage.targetTransition);
    const loops = new Set(selfLoopPlaces(stage.net, stage.targetTransition));
    if (id.startsWith('dial-')) {
      const pId = id.slice('dial-'.length);
      const idx = stage.net.places.findIndex((p) => p.id === pId);
      const isLoop = loops.has(pId);
      const k = isLoop ? 'K3' : stage.primaryRule;
      return S.dialTuple[idx] !== fired.tuple[idx] ? [`${k}:follow`] : [`${k}:violate`];
    }
    if (id.startsWith('fire-')) {
      const tId = id.slice('fire-'.length);
      if (tId !== stage.targetTransition || !isEnabled(stage.net, S.liveMarking, tId)) {
        return ['K2:violate'];
      }
      const exact = S.dialTuple.every((v, i) => v === fired.tuple[i]);
      if (exact) return [`${stage.primaryRule}:follow`];
      // If self-loop place prediction is wrong, tag K3:violate!
      const loopWrong = stage.net.places.some((p, i) => loops.has(p.id) && S.dialTuple[i] !== fired.tuple[i]);
      if (loopWrong) return ['K3:violate'];
      return [`${stage.primaryRule}:violate`];
    }
  }

  if (stage.mode === 'reachability-audit') {
    if (id.startsWith('node-')) {
      const idx = Number(id.slice('node-'.length));
      const isDl = stage.graphNodes[idx].isDeadlock;
      const sel = S.selectedNodes.includes(idx);
      return (isDl && !sel) || (!isDl && sel) ? ['K7:follow'] : ['K7:violate'];
    }
    if (id === 'count-cycle') {
      return S.countGuess !== stage.graphNodes.length ? ['K7:follow'] : ['K7:violate'];
    }
    if (id === 'commit') {
      const dlOk = stage.graphNodes.every((n, i) => S.selectedNodes.includes(i) === n.isDeadlock);
      const cntOk = S.countGuess === stage.graphNodes.length;
      return dlOk && cntOk ? ['K7:follow'] : ['K7:violate'];
    }
  }

  if (stage.mode === 'design-net') {
    const k = stage.designKind === 'bounded-buffer' ? 'K8' : 'K9';
    const curView = projectStageView(S);
    const next = solvePublicObservation(curView);
    if (id === 'commit') {
      const check = evaluateDesignSelection(curView, S.selectedParts);
      return check.ok ? [`${k}:follow`] : [`${k}:violate`];
    }
    if (next.move === id) return [`${k}:follow`];
    // Any distractor part not in winning design is a rule misconception
    if (['part-1', 'part-4'].includes(id) || (stage.designKind === 'fairness' && id === 'part-3')) {
      return [`${k}:violate`];
    }
    // Toggling off an already-correct part violates the design rule
    return [`${k}:violate`];
  }

  if (stage.mode === 'multi-choice') {
    if (id.startsWith('opt-')) {
      const opt = stage.options.find((o) => o.id === id);
      const sel = S.selectedOptions.includes(id);
      return (opt.correct && !sel) || (!opt.correct && sel) ? ['K5:follow'] : ['K5:violate'];
    }
    if (id === 'commit') {
      const ok = stage.options.every((o) => S.selectedOptions.includes(o.id) === o.correct);
      return ok ? ['K5:follow'] : ['K5:violate'];
    }
  }

  if (stage.mode === 'single-choice' || stage.mode === 'inspector-mcq') {
    const opt = stage.options.find((o) => o.id === id);
    if (opt) {
      return opt.correct ? [`${stage.primaryRule}:follow`] : [`${stage.primaryRule}:violate`];
    }
  }

  return [];
}

function apply(S, action) {
  if (S.outcome !== 'playing') return;
  const stage = getStageAt(S);
  const { id } = action;
  S.stepReward = 0;
  S.stepTags = tags(S, action);
  S.lastAction = id;
  S.spent += 1;

  if (stage.mode === 'inspector-mcq') {
    S.inspectorClock = Math.max(0, S.inspectorClock - (id === 'wait' ? 10 : 12));
  }

  if (id === 'wait') {
    S.feedbackKey = 'feedback_wait';
    S.feedbackVars = {};
    S.events = ['wait'];
    if (S.spent >= S.budget || (stage.mode === 'inspector-mcq' && S.inspectorClock <= 0)) {
      S.outcome = 'lost';
      S.feedbackKey = 'feedback_timeout';
      S.events = ['lost'];
      S.stepReward -= 1;
    }
    syncPublicFields(S);
    return;
  }

  if (id === 'undo') {
    const prev = S.stageHistory.pop();
    if (prev) {
      Object.assign(S, prev);
      S.lastRuleOk = true;
      S.violatedRule = '';
      S.feedbackKey = 'feedback_undo';
      S.feedbackVars = {};
      S.events = ['undo'];
    }
    if (S.spent >= S.budget) {
      S.outcome = 'lost';
      S.feedbackKey = 'feedback_timeout';
      S.events = ['lost'];
      S.stepReward -= 1;
    }
    syncPublicFields(S);
    return;
  }

  // 1) SELECT-ENABLED MODE (Levels 1A, 4A, 6A, RL)
  if (stage.mode === 'select-enabled') {
    if (id.startsWith('toggle-')) {
      pushUndoSnapshot(S);
      const tId = id.slice('toggle-'.length);
      const idx = S.selectedTransitions.indexOf(tId);
      if (idx >= 0) S.selectedTransitions.splice(idx, 1);
      else S.selectedTransitions.push(tId);
      S.lastRuleOk = true;
      S.feedbackKey = 'feedback_toggled';
      S.feedbackVars = { t: tId };
      S.events = ['toggle'];
    } else if (id === 'commit') {
      const truth = new Set(enabledTransitions(stage.net, S.liveMarking));
      const pickedWrong = S.selectedTransitions.find((t) => !truth.has(t));
      const missed = [...truth].find((t) => !S.selectedTransitions.includes(t));
      if (!pickedWrong && !missed) {
        advanceStage(S, 100);
        return;
      }
      if (pickedWrong) {
        const info = explainTransitionState(stage.net, S.liveMarking, pickedWrong);
        const def = info.deficits[0] || { placeId: 'p1', have: 0, need: 1 };
        if (info.ruleId === 'R3') {
          recordRuleViolation(S, 'R3', 'err_r3_selfloop_disabled', { t: pickedWrong, p: def.placeId });
        } else if (info.isSink) {
          recordRuleViolation(S, 'R4', 'err_r4_sink', { t: pickedWrong, p: def.placeId, need: def.need });
        } else if (def.need > 1) {
          recordRuleViolation(S, 'R1', 'err_r1_weight', { t: pickedWrong, p: def.placeId, need: def.need, have: def.have });
        } else {
          recordRuleViolation(S, 'R1', 'err_r1_empty', { t: pickedWrong, p: def.placeId });
        }
        return;
      }
      if (isSourceTransition(stage.net, missed)) {
        recordRuleViolation(S, 'R4', 'err_r4_source', { t: missed });
      } else {
        recordRuleViolation(S, 'R1', 'err_r1_missed', { t: missed });
      }
      return;
    }
  }

  // 2) FIRE-TARGET MODE (Levels 1B, 4B, 5A, RL)
  else if (stage.mode === 'fire-target' && id.startsWith('fire-')) {
    const tId = id.slice('fire-'.length);
    const res = fireTransition(stage.net, S.liveMarking, tId);
    if (!res.ok) {
      const def = res.deficits[0] || { placeId: 'p1', have: 0, need: 1 };
      if (res.underlyingRuleId === 'R3') {
        recordRuleViolation(S, 'R3', 'err_r3_selfloop_disabled', { t: tId, p: def.placeId });
      } else if (isSinkTransition(stage.net, tId)) {
        recordRuleViolation(S, 'R4', 'err_r4_sink', { t: tId, p: def.placeId, need: def.need });
      } else {
        recordRuleViolation(S, 'R2', 'err_r2_disabled_fire', { t: tId, p: def.placeId });
      }
      return;
    }
    pushUndoSnapshot(S);
    S.liveMarking = res.marking;
    if (tupleKey(res.tuple) === tupleKey(stage.targetTuple)) {
      advanceStage(S, 120);
      return;
    }
    // Check if player fired into a non-target deadlock before reaching targetTuple!
    const nextEn = enabledTransitions(stage.net, S.liveMarking);
    if (nextEn.length === 0) {
      recordRuleViolation(S, 'R7', 'err_r7_wrong_deadlock', {
        state: tupleKey(res.tuple),
        target: tupleKey(stage.targetTuple),
      });
      return;
    }
    S.lastRuleOk = true;
    S.feedbackKey = 'feedback_fired';
    S.feedbackVars = { t: tId, tuple: tupleKey(res.tuple) };
    S.events = ['fire'];
  }

  // 3) PREDICT-FIRE MODE (Levels 2A, 2B, RL)
  else if (stage.mode === 'predict-fire') {
    if (id.startsWith('dial-')) {
      pushUndoSnapshot(S);
      const pId = id.slice('dial-'.length);
      const idx = stage.net.places.findIndex((p) => p.id === pId);
      if (idx >= 0) {
        S.dialTuple[idx] = (S.dialTuple[idx] + 1) % (stage.maxDial + 1);
      }
      S.lastRuleOk = true;
      S.feedbackKey = 'feedback_dialed';
      S.feedbackVars = { p: pId, val: S.dialTuple[idx] };
      S.events = ['dial'];
    } else if (id.startsWith('fire-')) {
      const tId = id.slice('fire-'.length);
      if (!isEnabled(stage.net, S.liveMarking, tId)) {
        const info = explainTransitionState(stage.net, S.liveMarking, tId);
        recordRuleViolation(S, 'R2', 'err_r2_disabled_fire', { t: tId, p: info.deficits[0]?.placeId || 'p1' });
        return;
      }
      if (tId !== stage.targetTransition) {
        recordRuleViolation(S, 'R2', 'err_r2_wrong_gate', { t: stage.targetTransition });
        return;
      }
      const fired = fireTransition(stage.net, S.liveMarking, tId);
      const loops = new Set(selfLoopPlaces(stage.net, tId));
      const mismatchIdx = fired.tuple.findIndex((v, i) => S.dialTuple[i] !== v);
      if (mismatchIdx === -1) {
        S.liveMarking = fired.marking;
        advanceStage(S, 120);
        return;
      }
      const badPlace = stage.net.places[mismatchIdx].id;
      const sortedPred = [...S.dialTuple].sort().join(',');
      const sortedWant = [...fired.tuple].sort().join(',');
      if (loops.has(badPlace)) {
        recordRuleViolation(S, 'R3', 'err_r3_selfloop_tuple', { p: badPlace, t: tId, want: fired.tuple[mismatchIdx] });
      } else if (sortedPred === sortedWant) {
        recordRuleViolation(S, 'R6', 'err_r6_tuple', {
          order: '(' + stage.net.places.map((p) => p.id).join(',') + ')',
          want: tupleKey(fired.tuple),
        });
      } else {
        recordRuleViolation(S, 'R2', 'err_r2_delta', {
          t: tId,
          p: badPlace,
          want: fired.tuple[mismatchIdx],
          got: S.dialTuple[mismatchIdx],
        });
      }
      return;
    }
  }

  // 4) REACHABILITY-AUDIT MODE (Level 5B)
  else if (stage.mode === 'reachability-audit') {
    if (id.startsWith('node-')) {
      pushUndoSnapshot(S);
      const idx = Number(id.slice('node-'.length));
      const pos = S.selectedNodes.indexOf(idx);
      if (pos >= 0) S.selectedNodes.splice(pos, 1);
      else S.selectedNodes.push(idx);
      S.lastRuleOk = true;
      S.feedbackKey = 'feedback_node_toggled';
      S.feedbackVars = { state: stage.graphNodes[idx].key };
      S.events = ['toggle'];
    } else if (id === 'count-cycle') {
      pushUndoSnapshot(S);
      const [lo, hi] = stage.countRange;
      S.countGuess = S.countGuess >= hi ? lo : S.countGuess + 1;
      S.lastRuleOk = true;
      S.feedbackKey = 'feedback_count_set';
      S.feedbackVars = { count: S.countGuess };
      S.events = ['dial'];
    } else if (id === 'commit') {
      const badNode = stage.graphNodes.find((n, i) => S.selectedNodes.includes(i) !== n.isDeadlock);
      if (badNode) {
        recordRuleViolation(S, 'R7', 'err_r7_deadlock', { state: badNode.key });
        return;
      }
      if (S.countGuess !== stage.graphNodes.length) {
        recordRuleViolation(S, 'R7', 'err_r7_count', { want: stage.graphNodes.length, got: S.countGuess });
        return;
      }
      advanceStage(S, 140);
      return;
    }
  }

  // 5) DESIGN-NET MODE (Level 6C complement place, Level 7A mutex, Level 7B fairness)
  else if (stage.mode === 'design-net') {
    if (id.startsWith('part-')) {
      pushUndoSnapshot(S);
      const part = stage.parts.find((p) => p.id === id);
      // Token-initializer parts on the same target are mutually exclusive switches for clean UX!
      if (part && (part.kind === 'tokens' || part.kind === 'tokens-map')) {
        S.selectedParts = S.selectedParts.filter((pid) => {
          if (pid === id) return true;
          const other = stage.parts.find((p) => p.id === pid);
          if (!other) return false;
          if (part.kind === 'tokens' && other.kind === 'tokens' && other.placeId === part.placeId) return false;
          if (part.kind === 'tokens-map' && other.kind === 'tokens-map') return false;
          return true;
        });
      }
      const pos = S.selectedParts.indexOf(id);
      if (pos >= 0) S.selectedParts.splice(pos, 1);
      else S.selectedParts.push(id);
      S.lastRuleOk = true;
      S.feedbackKey = 'feedback_part_toggled';
      S.feedbackVars = { part: part?.labelEn || id };
      S.events = ['wire'];
    } else if (id === 'commit') {
      const evalRes = evaluateDesignSelection(projectStageView(S), S.selectedParts);
      if (evalRes.ok) {
        advanceStage(S, 150);
        return;
      }
      if (stage.designKind === 'bounded-buffer') {
        const wantSlots = stage.capacity - stage.marking[stage.bufferPlaceId];
        recordRuleViolation(S, 'R8', 'err_r8_buffer', { want: wantSlots });
      } else {
        const witness = evalRes.details.unsafeStates?.[0]?.key || '(deadlock/unfair)';
        recordRuleViolation(S, 'R9', 'err_r9_safety', { state: witness });
      }
      return;
    }
  }

  // 6) MULTI-CHOICE MODE (Level 3A conflict branches)
  else if (stage.mode === 'multi-choice') {
    if (id.startsWith('opt-')) {
      pushUndoSnapshot(S);
      const pos = S.selectedOptions.indexOf(id);
      if (pos >= 0) S.selectedOptions.splice(pos, 1);
      else S.selectedOptions.push(id);
      S.lastRuleOk = true;
      S.feedbackKey = 'feedback_option_toggled';
      S.feedbackVars = {};
      S.events = ['toggle'];
    } else if (id === 'commit') {
      const wrongPicked = stage.options.find((o) => S.selectedOptions.includes(o.id) && !o.correct);
      const missed = stage.options.find((o) => o.correct && !S.selectedOptions.includes(o.id));
      if (!wrongPicked && !missed) {
        advanceStage(S, 120);
        return;
      }
      if (wrongPicked) {
        recordRuleViolation(S, wrongPicked.rule || 'R5', wrongPicked.errKey || 'err_r5_conflict', { t1: 't1', t2: 't2', p: 'p1' });
      } else {
        recordRuleViolation(S, 'R5', 'err_r5_conflict', { t1: 't1', t2: 't2', p: 'p1' });
      }
      return;
    }
  }

  // 7) SINGLE-CHOICE & 5-OPTION INSPECTOR MCQ MODE (Levels 3B, 6B, 8 Q1..Q5)
  else if (stage.mode === 'single-choice' || stage.mode === 'inspector-mcq') {
    const opt = stage.options.find((o) => o.id === id);
    if (opt) {
      if (opt.correct) {
        const speedBonus = stage.mode === 'inspector-mcq' ? Math.round(S.inspectorClock * 0.5) : 0;
        advanceStage(S, 110 + speedBonus);
        return;
      }
      recordRuleViolation(S, opt.rule || 'R1', opt.errKey || 'err_r1_weight', {
        t: 't1', t1: 't1', t2: 't2', p: 'p1', need: 2, have: 1,
        want: 2, got: 1, order: '(p1,p2,p3,p4)', state: '(0,0)',
      });
      return;
    }
  }

  if (S.spent >= S.budget || (stage.mode === 'inspector-mcq' && S.inspectorClock <= 0)) {
    S.outcome = 'lost';
    S.feedbackKey = 'feedback_timeout';
    S.events = ['lost'];
    S.stepReward -= 1;
  }
  syncPublicFields(S);
}

// 3-tier progressive hint generator (Where -> Rule -> Action) without mutating S.
function hintForState(S) {
  const view = projectStageView(S);
  const solved = solvePublicObservation(view);
  return {
    focus: solved.focus || 't1',
    rule: solved.rule || 'R1',
    move: solved.move,
    mode: view.mode,
  };
}

// Public observation for RL agents (strictly zero hidden future stages, zero RNG, zero answer flags!)
function observe(S) {
  const v = projectStageView(S);
  return {
    stageId: v.stageId,
    level: v.level,
    stageIndex: v.stageIndex,
    totalStages: v.totalStages,
    mode: v.mode,
    designKind: v.designKind,
    stemEn: v.stemEn,
    sequenceAsk: v.sequenceAsk,
    targetTransition: v.targetTransition,
    targetTuple: v.targetTuple,
    maxDial: v.maxDial,
    bufferPlaceId: v.bufferPlaceId,
    capacity: v.capacity,
    countRange: v.countRange,
    net: v.net,
    baseTuple: v.baseTuple,
    tuple: v.tuple,
    selectedTransitions: v.selectedTransitions,
    dialTuple: v.dialTuple,
    graphNodes: v.graphNodes,
    selectedNodes: v.selectedNodes,
    countGuess: v.countGuess,
    parts: v.parts,
    selectedParts: v.selectedParts,
    options: v.options,
    selectedOptions: v.selectedOptions,
    integrity: v.integrity,
    stepsLeft: v.stepsLeft,
    score: v.score,
  };
}

window.GAME_RULES = {
  init(_seed, { rand }) {
    const inspector = generateInspectorRound(rand, 7);
    return createEpisodeState(inspector, {
      useAuthoredPrefix: true,
      integrity: 5,
      budget: 90,
      totalLevels: 8,
    });
  },
  status,
  actions,
  apply,
  tags,
  phase: (S) => getStageAt(S)?.beat ?? LEVEL_BEATS[0],
  progress,
  view: {
    project: projectStageView,
    hint: hintForState,
    solve: solvePublicObservation,
    enabledTransitions,
    explainTransitionState,
    formatMarkingTuple,
  },
  env: {
    observe,
    reward(S) {
      return Number.isFinite(S.stepReward) ? S.stepReward : 0;
    },
    toText(obs) {
      const places = obs.net.places.map((p, i) => `${p.id}=${obs.tuple[i]}`).join(', ');
      const arcs = obs.net.arcs.map((a) => `${a.from}->${a.to}(w=${a.weight})`).join(', ');
      return `Stage ${obs.stageIndex + 1}/${obs.totalStages} [${obs.mode}]. Places: ${places}. Arcs: ${arcs}. ` +
        `Integrity: ${obs.integrity}, steps left: ${obs.stepsLeft}.`;
    },
    task({ difficulty }, random) {
      return generateRlTaskStages(difficulty, random);
    },
    setup(S, task) {
      const { stages, integrity, budget } = deepClone(task.spec);
      const fresh = createEpisodeState(stages, {
        useAuthoredPrefix: false,
        integrity,
        budget,
        totalLevels: stages.length,
      });
      for (const key of Object.keys(S)) {
        if (!['_rng', 'seed', 'turn', 'log'].includes(key)) delete S[key];
      }
      Object.assign(S, fresh);
    },
    verify(S) {
      const won = S.outcome === 'won';
      const total = getStageCount(S);
      return {
        success: won,
        outcome: won ? 'won' : 'lost',
        score: S.score,
        metrics: {
          clearedStages: won ? total : S.stageIndex,
          totalStages: total,
          mistakes: S.mistakes,
          integrityLeft: S.integrity,
        },
      };
    },
    counterfactual(S) {
      const variant = deepClone(S);
      variant._rng = (variant._rng ^ 0x5a17c3) >>> 0;
      const offset = S.useAuthoredPrefix ? STATIC_AUTHORED_STAGES.length : 0;
      variant.customStages = variant.customStages.map((st, idx) => {
        if (offset + idx <= S.stageIndex) return st;
        const copy = deepClone(st);
        const firstPlace = copy.net?.places?.[0]?.id;
        if (firstPlace && copy.marking) {
          copy.marking[firstPlace] = (copy.marking[firstPlace] ?? 0) + 1;
        }
        return copy;
      });
      return [variant];
    },
  },
};
