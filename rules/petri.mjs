// Pure, deterministic Classical & High-Level Petri Net rules engine.
// Zero side effects, zero wall-clock or Math.random calls, safe for browser & Node VM.

function cloneMarking(net, marking) {
  const out = {};
  if (Array.isArray(marking)) {
    for (let i = 0; i < net.places.length; i++) {
      const v = Number(marking[i] ?? 0);
      if (!Number.isInteger(v) || v < 0) throw new Error(`Invalid token count at index ${i}: ${marking[i]}`);
      out[net.places[i].id] = v;
    }
    return out;
  }
  for (const p of net.places) {
    const v = Number(marking?.[p.id] ?? 0);
    if (!Number.isInteger(v) || v < 0) throw new Error(`Invalid token count for place ${p.id}: ${marking?.[p.id]}`);
    out[p.id] = v;
  }
  return out;
}

function markingToTuple(net, marking) {
  const m = Array.isArray(marking) ? marking : net.places.map((p) => Number(marking?.[p.id] ?? 0));
  return m.slice();
}

function tupleToMarking(net, tuple) {
  if (!Array.isArray(tuple) || tuple.length !== net.places.length) {
    throw new Error(`Expected tuple of length ${net.places.length}, got ${Array.isArray(tuple) ? tuple.length : typeof tuple}`);
  }
  return cloneMarking(net, tuple);
}

function tupleKey(tuple) {
  return '(' + tuple.join(',') + ')';
}

function formatMarkingTuple(net, marking) {
  const tuple = markingToTuple(net, marking);
  const names = net.places.map((p) => p.id).join(',');
  return `(${names}) = (${tuple.join(',')})`;
}

function inputWeights(net, transitionId) {
  const placeIds = new Set(net.places.map((p) => p.id));
  const weights = new Map();
  for (const arc of net.arcs) {
    if (arc.to === transitionId && placeIds.has(arc.from)) {
      const w = arc.weight === undefined ? 1 : Number(arc.weight);
      if (!Number.isInteger(w) || w <= 0) throw new Error(`Invalid arc weight: ${arc.weight}`);
      weights.set(arc.from, (weights.get(arc.from) ?? 0) + w);
    }
  }
  return weights;
}

function outputWeights(net, transitionId) {
  const placeIds = new Set(net.places.map((p) => p.id));
  const weights = new Map();
  for (const arc of net.arcs) {
    if (arc.from === transitionId && placeIds.has(arc.to)) {
      const w = arc.weight === undefined ? 1 : Number(arc.weight);
      if (!Number.isInteger(w) || w <= 0) throw new Error(`Invalid arc weight: ${arc.weight}`);
      weights.set(arc.to, (weights.get(arc.to) ?? 0) + w);
    }
  }
  return weights;
}

function isSourceTransition(net, transitionId) {
  return inputWeights(net, transitionId).size === 0;
}

function isSinkTransition(net, transitionId) {
  return outputWeights(net, transitionId).size === 0;
}

function selfLoopPlaces(net, transitionId) {
  const ins = inputWeights(net, transitionId);
  const outs = outputWeights(net, transitionId);
  const loops = [];
  for (const placeId of ins.keys()) {
    if (outs.has(placeId)) loops.push(placeId);
  }
  return loops;
}

function explainTransitionState(net, marking, transitionId) {
  const m = cloneMarking(net, marking);
  const ins = inputWeights(net, transitionId);
  const outs = outputWeights(net, transitionId);
  const loops = new Set(selfLoopPlaces(net, transitionId));
  const deficits = [];
  for (const [placeId, need] of ins.entries()) {
    const have = m[placeId] ?? 0;
    if (have < need) {
      deficits.push({
        placeId,
        have,
        need,
        isSelfLoop: loops.has(placeId),
        hasSomeTokensButUnderWeight: have > 0 && need > 1,
      });
    }
  }
  if (deficits.length === 0) {
    const ruleId = ins.size === 0 ? 'R4' : loops.size > 0 ? 'R3' : 'R1';
    return { enabled: true, deficits: [], isSource: ins.size === 0, isSink: outs.size === 0, ruleId };
  }
  let ruleId = 'R1';
  if (deficits.some((d) => d.isSelfLoop)) ruleId = 'R3';
  else if (outs.size === 0) ruleId = 'R4';
  return { enabled: false, deficits, isSource: false, isSink: outs.size === 0, ruleId };
}

function isEnabled(net, marking, transitionId) {
  const exists = net.transitions.some((t) => t.id === transitionId);
  if (!exists) throw new Error(`Unknown transition: ${transitionId}`);
  return explainTransitionState(net, marking, transitionId).enabled;
}

function enabledTransitions(net, marking) {
  const m = cloneMarking(net, marking);
  return net.transitions.filter((t) => isEnabled(net, m, t.id)).map((t) => t.id);
}

function fireTransition(net, marking, transitionId) {
  const exists = net.transitions.some((t) => t.id === transitionId);
  if (!exists) throw new Error(`Unknown transition: ${transitionId}`);
  const m = cloneMarking(net, marking);
  const check = explainTransitionState(net, m, transitionId);
  if (!check.enabled) {
    return {
      ok: false,
      ruleId: 'R2',
      underlyingRuleId: check.ruleId,
      deficits: check.deficits,
      marking: m,
      tuple: markingToTuple(net, m),
    };
  }
  const ins = inputWeights(net, transitionId);
  const outs = outputWeights(net, transitionId);
  const next = { ...m };
  const consumed = {};
  const produced = {};
  // R2 & R3: consume input arc weights first, then produce output arc weights atomically.
  for (const [placeId, w] of ins.entries()) {
    next[placeId] -= w;
    consumed[placeId] = w;
  }
  for (const [placeId, w] of outs.entries()) {
    next[placeId] += w;
    produced[placeId] = w;
  }
  return {
    ok: true,
    transitionId,
    marking: next,
    tuple: markingToTuple(net, next),
    consumed,
    produced,
  };
}

function fireSequence(net, initialMarking, sequence) {
  let current = cloneMarking(net, initialMarking);
  const history = [{ step: 0, transitionId: null, marking: { ...current }, tuple: markingToTuple(net, current) }];
  for (let i = 0; i < sequence.length; i++) {
    const tId = sequence[i];
    const res = fireTransition(net, current, tId);
    if (!res.ok) {
      return {
        ok: false,
        failedStep: i,
        transitionId: tId,
        ruleId: res.ruleId,
        underlyingRuleId: res.underlyingRuleId,
        deficits: res.deficits,
        marking: current,
        tuple: markingToTuple(net, current),
        history,
      };
    }
    current = res.marking;
    history.push({ step: i + 1, transitionId: tId, marking: { ...current }, tuple: res.tuple });
  }
  return {
    ok: true,
    marking: current,
    tuple: markingToTuple(net, current),
    history,
  };
}

// R5: Two enabled transitions sharing an input place are in conflict —
// even when the shared place holds 2 or more tokens!
function detectConflicts(net, marking) {
  const m = cloneMarking(net, marking);
  const enabled = enabledTransitions(net, m);
  const conflicts = [];
  for (let i = 0; i < enabled.length; i++) {
    const tA = enabled[i];
    const inA = inputWeights(net, tA);
    for (let j = i + 1; j < enabled.length; j++) {
      const tB = enabled[j];
      const inB = inputWeights(net, tB);
      const sharedPlaces = [];
      for (const pId of inA.keys()) {
        if (inB.has(pId)) sharedPlaces.push(pId);
      }
      if (sharedPlaces.length > 0) {
        const afterA = fireTransition(net, m, tA);
        const afterB = fireTransition(net, m, tB);
        conflicts.push({
          transitions: [tA, tB],
          sharedPlaces,
          outcomes: [
            { fired: tA, tuple: afterA.tuple, marking: afterA.marking },
            { fired: tB, tuple: afterB.tuple, marking: afterB.marking },
          ],
        });
      }
    }
  }
  return conflicts;
}

// R7: Reachable states (including initial marking) & deadlock states.
function exploreReachability(net, initialMarking, { maxStates = 500 } = {}) {
  const startMarking = cloneMarking(net, initialMarking);
  const startTuple = markingToTuple(net, startMarking);
  const startKey = tupleKey(startTuple);

  const visited = new Map();
  const states = [];
  const edges = [];
  const queue = [{ marking: startMarking, tuple: startTuple, key: startKey, depth: 0 }];
  visited.set(startKey, 0);

  let bounded = true;
  let head = 0;
  while (head < queue.length) {
    const node = queue[head++];
    const enabled = enabledTransitions(net, node.marking);
    const stateRecord = {
      index: states.length,
      key: node.key,
      tuple: node.tuple,
      marking: node.marking,
      enabled,
      isDeadlock: enabled.length === 0,
      depth: node.depth,
    };
    states.push(stateRecord);

    for (const tId of enabled) {
      const fired = fireTransition(net, node.marking, tId);
      const nextKey = tupleKey(fired.tuple);
      edges.push({ fromKey: node.key, toKey: nextKey, transitionId: tId });
      if (!visited.has(nextKey)) {
        if (visited.size >= maxStates) {
          bounded = false;
          continue;
        }
        visited.set(nextKey, visited.size);
        queue.push({
          marking: fired.marking,
          tuple: fired.tuple,
          key: nextKey,
          depth: node.depth + 1,
        });
      }
    }
  }

  const deadlocks = states.filter((s) => s.isDeadlock).map((s) => ({
    key: s.key,
    tuple: s.tuple,
    marking: s.marking,
  }));

  return {
    bounded,
    count: states.length,
    states,
    edges,
    deadlocks,
  };
}

// R8: Add a complement place to cap a buffer place at maximum capacity k.
function addComplementPlace(net, initialMarking, {
  bufferPlaceId,
  capacity,
  complementId = 'empty_slots',
  labelEn = 'Empty Slots',
  labelZh = '空位槽',
}) {
  const m = cloneMarking(net, initialMarking);
  if (!Object.hasOwn(m, bufferPlaceId)) throw new Error(`Unknown buffer place: ${bufferPlaceId}`);
  if (!Number.isInteger(capacity) || capacity < m[bufferPlaceId]) {
    throw new Error(`Capacity ${capacity} must be an integer >= initial tokens (${m[bufferPlaceId]})`);
  }
  const places = [...net.places, { id: complementId, labelEn, labelZh, role: 'complement' }];
  const arcs = net.arcs.map((a) => ({ ...a }));
  for (const t of net.transitions) {
    const inW = inputWeights(net, t.id).get(bufferPlaceId) ?? 0;
    const outW = outputWeights(net, t.id).get(bufferPlaceId) ?? 0;
    const delta = outW - inW;
    if (delta > 0) {
      arcs.push({ from: complementId, to: t.id, weight: delta });
    } else if (delta < 0) {
      arcs.push({ from: t.id, to: complementId, weight: -delta });
    }
  }
  const nextNet = {
    ...net,
    places,
    transitions: net.transitions.map((t) => ({ ...t })),
    arcs,
  };
  const nextMarking = { ...m, [complementId]: capacity - m[bufferPlaceId] };
  return { net: nextNet, marking: nextMarking };
}

function verifyBoundedCapacity(net, initialMarking, bufferPlaceId, capacity, { maxStates = 500 } = {}) {
  const graph = exploreReachability(net, initialMarking, { maxStates });
  let maxObserved = 0;
  let violatingState = null;
  for (const s of graph.states) {
    const count = s.marking[bufferPlaceId] ?? 0;
    if (count > maxObserved) maxObserved = count;
    if (!violatingState && count > capacity) violatingState = s;
  }
  return {
    boundedGraph: graph.bounded,
    respectsCapacity: graph.bounded && violatingState === null,
    maxObserved,
    violatingState,
    stateCount: graph.count,
  };
}

// R9: Exhaustive reachability check for mutual exclusion and alternating fairness.
function verifySafetyAndFairness(net, initialMarking, {
  isUnsafe,
  entryA,
  entryB,
  requiredTransitions = [],
  maxStates = 500,
}) {
  const graph = exploreReachability(net, initialMarking, { maxStates });
  const unsafeStates = graph.states.filter((s) => isUnsafe(s.marking));
  const firedTransitions = new Set(graph.edges.map((e) => e.transitionId));
  const allRequiredLive = requiredTransitions.every((tId) => firedTransitions.has(tId));
  const deadlockFree = graph.deadlocks.length === 0;
  const safe = graph.bounded && unsafeStates.length === 0 && deadlockFree && allRequiredLive;

  // Check strict alternation fairness between entryA and entryB:
  // In the reachability graph, track (stateKey, lastEntered: 'none' | 'A' | 'B').
  // If entryA can fire when lastEntered === 'A', or entryB can fire when lastEntered === 'B',
  // then one side can monopolise/repeat without the other entering!
  let repeatViolation = null;
  if (entryA && entryB && graph.bounded) {
    const adj = new Map();
    for (const s of graph.states) adj.set(s.key, []);
    for (const e of graph.edges) adj.get(e.fromKey)?.push(e);

    const startKey = graph.states[0].key;
    const seen = new Set([`${startKey}|none`]);
    const q = [{ key: startKey, last: 'none' }];
    let idx = 0;
    while (idx < q.length && !repeatViolation) {
      const cur = q[idx++];
      for (const edge of adj.get(cur.key) ?? []) {
        let nextLast = cur.last;
        if (edge.transitionId === entryA) {
          if (cur.last === 'A') {
            repeatViolation = { side: 'A', transitionId: entryA, atState: cur.key };
            break;
          }
          nextLast = 'A';
        } else if (edge.transitionId === entryB) {
          if (cur.last === 'B') {
            repeatViolation = { side: 'B', transitionId: entryB, atState: cur.key };
            break;
          }
          nextLast = 'B';
        }
        const tag = `${edge.toKey}|${nextLast}`;
        if (!seen.has(tag)) {
          seen.add(tag);
          q.push({ key: edge.toKey, last: nextLast });
        }
      }
    }
  }

  const fair = safe && Boolean(entryA && entryB) && repeatViolation === null;
  return {
    bounded: graph.bounded,
    stateCount: graph.count,
    deadlockCount: graph.deadlocks.length,
    unsafeStates,
    allRequiredLive,
    safe,
    fair,
    repeatViolation,
  };
}

// R10: High-Level Petri Net concept descriptors.
const HIGH_LEVEL_EXTENSIONS = Object.freeze({
  colour: Object.freeze({
    id: 'colour',
    ruleId: 'R10',
    summaryEn: 'Tokens carry data values (attributes), and transitions specify output token values and optional preconditions.',
    summaryZh: 'Colour（着色扩展）：让 token 携带数据属性值，transition 可指定输出 token 值与前置条件 precondition。',
  }),
  time: Object.freeze({
    id: 'time',
    ruleId: 'R10',
    summaryEn: 'Associates (tmin, tmax) with each transition: the minimum and maximum time it takes to fire once enabled.',
    summaryZh: 'Time（时间扩展）：给每个 transition 配一对 (tmin, tmax)，表示使能 enabled 之后到触发 fire 所需的最短和最长时间。',
  }),
  hierarchy: Object.freeze({
    id: 'hierarchy',
    ruleId: 'R10',
    summaryEn: 'Structures complex nets across abstraction levels using subnets composed of places, transitions, and nested subnets (like DFDs).',
    summaryZh: 'Hierarchy（层次扩展）：用子网 subnet 组织复杂模型的不同抽象层级，作用类似数据流图 DFD。',
  }),
});

function classifyHighLevelFeature(feature) {
  if (feature === 'token-attributes' || feature === 'colour') return HIGH_LEVEL_EXTENSIONS.colour;
  if (feature === 'tmin-tmax' || feature === 'time') return HIGH_LEVEL_EXTENSIONS.time;
  if (feature === 'subnet-dfd' || feature === 'hierarchy') return HIGH_LEVEL_EXTENSIONS.hierarchy;
  return null;
}

export {
  cloneMarking,
  markingToTuple,
  tupleToMarking,
  tupleKey,
  formatMarkingTuple,
  inputWeights,
  outputWeights,
  isSourceTransition,
  isSinkTransition,
  selfLoopPlaces,
  explainTransitionState,
  isEnabled,
  enabledTransitions,
  fireTransition,
  fireSequence,
  detectConflicts,
  exploreReachability,
  addComplementPlace,
  verifyBoundedCapacity,
  verifySafetyAndFairness,
  HIGH_LEVEL_EXTENSIONS,
  classifyHighLevelFeature,
};
