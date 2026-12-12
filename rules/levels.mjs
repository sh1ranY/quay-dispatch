// Authored 7 harbour progression levels + seeded Level 8 Inspector Round (5-option English MCQ)
// + seeded RL task generator across difficulties [0, 1, 2] + public-observation solver.
import {
  markingToTuple,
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
  verifyBoundedCapacity,
  verifySafetyAndFairness,
} from './petri.mjs';

const LEVEL_BEATS = [
  'level-1-enabled',
  'level-2-fire-tuple',
  'level-3-conflict',
  'level-4-source-sink',
  'level-5-reachability',
  'level-6-buffer',
  'level-7-safety',
  'level-8-inspector',
];

function randInt(rand, lo, hi) {
  return lo + Math.floor(rand() * (hi - lo + 1));
}

function randPick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

function shuffleWith(rand, items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

// Build the 7 authored levels (yielding 14 playable stages across Levels 1–7) + Level 8 seeded stages.
function buildAuthoredStages() {
  const stages = [];

  // =========================================================================
  // LEVEL 1: Enabled? (Multi-input, arc weight 2 trap, and self-loop 0-token trap)
  // =========================================================================
  const netL1 = {
    places: [
      { id: 'p1', labelEn: 'Cargo Bay', labelZh: '货箱泊位', x: 0.16, y: 0.24 },
      { id: 'p2', labelEn: 'Tug Escort', labelZh: '拖轮待命', x: 0.16, y: 0.68 },
      { id: 'p3', labelEn: 'Crane Permit', labelZh: '吊机许可', x: 0.44, y: 0.80 },
      { id: 'p4', labelEn: 'Aux Permit', labelZh: '副闸许可', x: 0.68, y: 0.80 },
      { id: 'p5', labelEn: 'Cleared Quay', labelZh: '放行码头', x: 0.84, y: 0.44 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Heavy Lift', labelZh: '重吊放行', x: 0.44, y: 0.36 },
      { id: 't2', labelEn: 'Twin Barge', labelZh: '双驳合运', x: 0.52, y: 0.60 },
      { id: 't3', labelEn: 'Aux Lock', labelZh: '副闸通道', x: 0.68, y: 0.30 },
    ],
    arcs: [
      { from: 'p1', to: 't1', weight: 2 },
      { from: 'p2', to: 't1', weight: 1 },
      { from: 'p3', to: 't1', weight: 1 },
      { from: 't1', to: 'p3', weight: 1 }, // self-loop with 1 token -> enabled!
      { from: 't1', to: 'p5', weight: 1 },
      { from: 'p2', to: 't2', weight: 2 }, // weight 2, p2 has 1 token -> R1 trap!
      { from: 't2', to: 'p5', weight: 1 },
      { from: 'p1', to: 't3', weight: 1 },
      { from: 'p4', to: 't3', weight: 1 }, // self-loop with 0 tokens -> R3 trap!
      { from: 't3', to: 'p4', weight: 1 },
      { from: 't3', to: 'p5', weight: 1 },
    ],
  };

  stages.push({
    id: 'l1-select-enabled',
    level: 0,
    beat: LEVEL_BEATS[0],
    mode: 'select-enabled',
    promptKey: 'prompt_l1a',
    net: netL1,
    marking: { p1: 2, p2: 1, p3: 1, p4: 0, p5: 0 },
    primaryRule: 'K1',
  });

  stages.push({
    id: 'l1-fire-verify',
    level: 0,
    beat: LEVEL_BEATS[0],
    mode: 'fire-target',
    promptKey: 'prompt_l1b',
    net: netL1,
    marking: { p1: 2, p2: 1, p3: 1, p4: 0, p5: 0 },
    targetTuple: [0, 0, 1, 0, 1],
    primaryRule: 'K3',
  });

  // =========================================================================
  // LEVEL 2: Fire & Tuple (Predict post-firing marking tuple, then fire to verify)
  // =========================================================================
  const netL2 = {
    places: [
      { id: 'p1', labelEn: 'Inbound Hold', labelZh: '进港货舱', x: 0.18, y: 0.34 },
      { id: 'p2', labelEn: 'Seal Stamp', labelZh: '封条印章', x: 0.48, y: 0.78 },
      { id: 'p3', labelEn: 'Bonded Yard', labelZh: '保税堆场', x: 0.80, y: 0.34 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Batch Seal', labelZh: '批量加封', x: 0.48, y: 0.34 },
      { id: 't2', labelEn: 'Yard Return', labelZh: '回运归仓', x: 0.64, y: 0.16 },
    ],
    arcs: [
      { from: 'p1', to: 't1', weight: 2 },
      { from: 'p2', to: 't1', weight: 1 },
      { from: 't1', to: 'p2', weight: 1 }, // self-loop on p2
      { from: 't1', to: 'p3', weight: 1 },
      { from: 'p3', to: 't2', weight: 2 },
      { from: 't2', to: 'p1', weight: 1 },
    ],
  };

  stages.push({
    id: 'l2-predict-t1',
    level: 1,
    beat: LEVEL_BEATS[1],
    mode: 'predict-fire',
    promptKey: 'prompt_l2a',
    net: netL2,
    marking: { p1: 3, p2: 1, p3: 1 },
    targetTransition: 't1',
    maxDial: 4,
    primaryRule: 'K2',
  });

  stages.push({
    id: 'l2-predict-t2',
    level: 1,
    beat: LEVEL_BEATS[1],
    mode: 'predict-fire',
    promptKey: 'prompt_l2b',
    net: netL2,
    marking: { p1: 1, p2: 1, p3: 2 },
    targetTransition: 't2',
    maxDial: 4,
    primaryRule: 'K6',
  });

  // =========================================================================
  // LEVEL 3: Conflict & Non-Determinism (1 shared token AND 2 shared tokens!)
  // =========================================================================
  const netL3 = {
    places: [
      { id: 'p1', labelEn: 'Shared Tug', labelZh: '共享拖轮', x: 0.22, y: 0.50 },
      { id: 'p2', labelEn: 'North Ship', labelZh: '北泊船只', x: 0.22, y: 0.20 },
      { id: 'p3', labelEn: 'South Ship', labelZh: '南泊船只', x: 0.22, y: 0.80 },
      { id: 'p4', labelEn: 'North Docked', labelZh: '北岸靠妥', x: 0.80, y: 0.26 },
      { id: 'p5', labelEn: 'South Docked', labelZh: '南岸靠妥', x: 0.80, y: 0.74 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Tow North', labelZh: '拖往北岸', x: 0.52, y: 0.30 },
      { id: 't2', labelEn: 'Tow South', labelZh: '拖往南岸', x: 0.52, y: 0.70 },
    ],
    arcs: [
      { from: 'p1', to: 't1', weight: 1 },
      { from: 'p2', to: 't1', weight: 1 },
      { from: 't1', to: 'p4', weight: 1 },
      { from: 'p1', to: 't2', weight: 1 },
      { from: 'p3', to: 't2', weight: 1 },
      { from: 't2', to: 'p5', weight: 1 },
    ],
  };

  stages.push({
    id: 'l3-conflict-outcomes',
    level: 2,
    beat: LEVEL_BEATS[2],
    mode: 'multi-choice',
    promptKey: 'prompt_l3a',
    net: netL3,
    marking: { p1: 1, p2: 1, p3: 1, p4: 0, p5: 0 },
    options: [
      { id: 'opt-0', labelEn: 't1 fires -> (0,0,1,1,0)', labelZh: '触发 t1 -> (0,0,1,1,0)', correct: true, rule: 'R5' },
      { id: 'opt-1', labelEn: 't2 fires -> (0,1,0,0,1)', labelZh: '触发 t2 -> (0,1,0,0,1)', correct: true, rule: 'R5' },
      { id: 'opt-2', labelEn: 'Both fire -> (0,0,0,1,1)', labelZh: '同时触发 -> (0,0,0,1,1)', correct: false, rule: 'R2', errKey: 'err_r5_both' },
      { id: 'opt-3', labelEn: 'Conflict blocks both -> (1,1,1,0,0)', labelZh: '冲突导致死锁 -> (1,1,1,0,0)', correct: false, rule: 'R5', errKey: 'err_r5_conflict' },
    ],
    primaryRule: 'K5',
  });

  stages.push({
    id: 'l3-conflict-two-tokens',
    level: 2,
    beat: LEVEL_BEATS[2],
    mode: 'single-choice',
    promptKey: 'prompt_l3b',
    net: netL3,
    marking: { p1: 2, p2: 1, p3: 1, p4: 0, p5: 0 },
    options: [
      {
        id: 'opt-0',
        labelEn: 'Still in conflict: next transition (t1 or t2) is non-deterministic',
        labelZh: '仍属冲突 conflict：下一个触发 t1 或 t2 是非确定性 non-deterministic 的',
        correct: true,
        rule: 'R5',
      },
      {
        id: 'opt-1',
        labelEn: 'No conflict when p1 has 2 tokens; both fire simultaneously',
        labelZh: 'p1 有 2 个 token 时无冲突且会同时触发 fire',
        correct: false,
        rule: 'R5',
        errKey: 'err_r5_twotokens',
      },
      {
        id: 'opt-2',
        labelEn: 'Deterministic priority: t1 must always fire before t2',
        labelZh: '确定性优先级：t1 必然先于 t2 触发 fire',
        correct: false,
        rule: 'R5',
        errKey: 'err_r5_conflict',
      },
    ],
    primaryRule: 'K5',
  });

  // =========================================================================
  // LEVEL 4: Source / Sink (Inbound sea arrival source & Outbound departure sink)
  // =========================================================================
  const netL4 = {
    places: [
      { id: 'p1', labelEn: 'Outer Buoy', labelZh: '外海锚地', x: 0.32, y: 0.36 },
      { id: 'p2', labelEn: 'Customs Pier', labelZh: '查验泊位', x: 0.66, y: 0.36 },
      { id: 'p3', labelEn: 'Pilot Boat', labelZh: '引航艇', x: 0.50, y: 0.76 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Inbound Sea (Source)', labelZh: '进港到达 (Source)', x: 0.12, y: 0.36 },
      { id: 't2', labelEn: 'Pilot Escort', labelZh: '引航靠泊', x: 0.50, y: 0.36 },
      { id: 't3', labelEn: 'Sea Exit (Sink)', labelZh: '离港出海 (Sink)', x: 0.86, y: 0.36 },
    ],
    arcs: [
      { from: 't1', to: 'p1', weight: 1 }, // source transition: 0 inputs!
      { from: 'p1', to: 't2', weight: 1 },
      { from: 'p3', to: 't2', weight: 1 },
      { from: 't2', to: 'p2', weight: 1 },
      { from: 't2', to: 'p3', weight: 1 }, // self-loop on pilot boat
      { from: 'p2', to: 't3', weight: 2 }, // sink transition: 0 outputs, weight 2!
    ],
  };

  stages.push({
    id: 'l4-source-sink-enabled',
    level: 3,
    beat: LEVEL_BEATS[3],
    mode: 'select-enabled',
    promptKey: 'prompt_l4a',
    net: netL4,
    marking: { p1: 0, p2: 1, p3: 1 },
    primaryRule: 'K4',
  });

  stages.push({
    id: 'l4-source-sink-route',
    level: 3,
    beat: LEVEL_BEATS[3],
    mode: 'fire-target',
    promptKey: 'prompt_l4b',
    net: netL4,
    marking: { p1: 0, p2: 1, p3: 1 },
    targetTuple: [1, 0, 1], // fire t1, t1, t2, t3 (or t1, t2, t1, t3)!
    primaryRule: 'K4',
  });

  // =========================================================================
  // LEVEL 5: Weights & Reachability (Original net: 6 reachable states, 3 deadlocks!)
  // =========================================================================
  const netL5 = {
    places: [
      { id: 'p1', labelEn: 'Crates', labelZh: '集装箱', x: 0.28, y: 0.44 },
      { id: 'p2', labelEn: 'Pallets', labelZh: '托盘位', x: 0.72, y: 0.44 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Bundle 2->1', labelZh: '双箱拼盘', x: 0.50, y: 0.74 },
      { id: 't2', labelEn: 'Load Pair', labelZh: '双盘装船', x: 0.50, y: 0.18 },
      { id: 't3', labelEn: 'Clear 1+1', labelZh: '单组出清', x: 0.88, y: 0.74 },
    ],
    arcs: [
      // t1: p1 -2, p2 +1
      { from: 'p1', to: 't1', weight: 2 },
      { from: 't1', to: 'p2', weight: 1 },
      // t2: p1 -1, p2 -2, p1 +1 (self-loop on p1!)
      { from: 'p1', to: 't2', weight: 1 },
      { from: 'p2', to: 't2', weight: 2 },
      { from: 't2', to: 'p1', weight: 1 },
      // t3: p1 -1, p2 -1 (sink!)
      { from: 'p1', to: 't3', weight: 1 },
      { from: 'p2', to: 't3', weight: 1 },
    ],
  };

  // Stage 5A: Reach target deadlock (0,1) via t2 -> t1 without falling into the other deadlocks (0,3) or (0,0) first!
  stages.push({
    id: 'l5-avoid-deadlock-route',
    level: 4,
    beat: LEVEL_BEATS[4],
    mode: 'fire-target',
    promptKey: 'prompt_l5a',
    net: netL5,
    marking: { p1: 2, p2: 2 },
    targetTuple: [0, 1],
    primaryRule: 'K7',
  });

  // Stage 5B: Inspect the full 6-node reachability graph, mark all 3 deadlocks, and set count = 6!
  const l5Graph = exploreReachability(netL5, { p1: 2, p2: 2 });
  stages.push({
    id: 'l5-reachability-audit',
    level: 4,
    beat: LEVEL_BEATS[4],
    mode: 'reachability-audit',
    promptKey: 'prompt_l5b',
    net: netL5,
    marking: { p1: 2, p2: 2 },
    graphNodes: l5Graph.states.map((s) => ({
      key: s.key,
      tuple: s.tuple,
      isDeadlock: s.isDeadlock,
      enabled: s.enabled,
    })),
    graphEdges: l5Graph.edges,
    countRange: [4, 8],
    initialCountGuess: 5, // classic off-by-one forgetting initial state!
    primaryRule: 'K7',
  });

  // =========================================================================
  // LEVEL 6: Buffer & Meaning (+ High-level concept note + Complement Place k = 3)
  // =========================================================================
  const netL6 = {
    places: [
      { id: 'p1', labelEn: 'Clerk Idle', labelZh: '单据员待命', x: 0.14, y: 0.28 },
      { id: 'p2', labelEn: 'Drafting', labelZh: '填单中', x: 0.14, y: 0.72 },
      { id: 'p3', labelEn: 'Mail Tray', labelZh: '单据信箱', x: 0.50, y: 0.50 },
      { id: 'p4', labelEn: 'Checking', labelZh: '核验中', x: 0.84, y: 0.72 },
      { id: 'p5', labelEn: 'Officer Free', labelZh: '关员空闲', x: 0.84, y: 0.28 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Begin Draft', labelZh: '开始填单', x: 0.14, y: 0.50 },
      { id: 't2', labelEn: 'Send Form', labelZh: '投递单据', x: 0.33, y: 0.50 },
      { id: 't3', labelEn: 'Take Form', labelZh: '取单核验', x: 0.67, y: 0.50 },
      { id: 't4', labelEn: 'Finish Check', labelZh: '核验归位', x: 0.84, y: 0.50 },
    ],
    arcs: [
      { from: 'p1', to: 't1', weight: 1 },
      { from: 't1', to: 'p2', weight: 1 },
      { from: 'p2', to: 't2', weight: 1 },
      { from: 't2', to: 'p1', weight: 1 },
      { from: 't2', to: 'p3', weight: 1 },
      { from: 'p3', to: 't3', weight: 1 },
      { from: 'p5', to: 't3', weight: 1 },
      { from: 't3', to: 'p4', weight: 1 },
      { from: 'p4', to: 't4', weight: 1 },
      { from: 't4', to: 'p5', weight: 1 },
    ],
  };

  // After firing t1 -> t2 -> t3 from (2,0,1,0,1), marking is (2,0,1,1,0) -> enabled = {t1, t4}
  const afterL6Seq = fireSequence(netL6, { p1: 2, p2: 0, p3: 1, p4: 0, p5: 1 }, ['t1', 't2', 't3']);
  stages.push({
    id: 'l6-after-sequence-enabled',
    level: 5,
    beat: LEVEL_BEATS[5],
    mode: 'select-enabled',
    promptKey: 'prompt_l6a',
    net: netL6,
    marking: afterL6Seq.marking,
    preSequence: ['t1', 't2', 't3'],
    primaryRule: 'K1',
  });

  // Token meaning + high-level extension recognition
  stages.push({
    id: 'l6-token-meaning',
    level: 5,
    beat: LEVEL_BEATS[5],
    mode: 'single-choice',
    promptKey: 'prompt_l6b',
    net: netL6,
    marking: { p1: 2, p2: 0, p3: 1, p4: 0, p5: 1 },
    options: [
      {
        id: 'opt-0',
        labelEn: 'p5 token = idle officer ready to check; Colour adds form data & Time adds (tmin,tmax) delay',
        labelZh: 'p5 token 代表空闲关员；若单据带属性并限制使能后耗时则用 Colour 与 Time (tmin,tmax)',
        correct: true,
        rule: 'R10',
      },
      {
        id: 'opt-1',
        labelEn: 'p5 token = built-in classical capacity limit of 1 on p3 (Mail Tray)',
        labelZh: 'p5 token 代表经典 Petri 网自带的 p3 容量上限 1',
        correct: false,
        rule: 'R8',
        errKey: 'err_r8_buffer',
      },
      {
        id: 'opt-2',
        labelEn: 'p5 token = (tmin,tmax) token count limit inside classical hierarchy',
        labelZh: 'p5 token 代表 (tmin,tmax) 规定的库所最大 token 数量',
        correct: false,
        rule: 'R10',
        errKey: 'err_r10_highlevel',
      },
    ],
    primaryRule: 'K10',
  });

  // Stage 6C: Add complement place p6 (empty_slots) so Mail Tray p3 never exceeds k = 3!
  const netL6ComplementPreview = {
    places: [
      ...netL6.places,
      { id: 'p6', labelEn: 'Empty Slots', labelZh: '空位槽 (互补)', x: 0.50, y: 0.18, role: 'complement' },
    ],
    transitions: netL6.transitions,
    arcs: netL6.arcs,
  };

  stages.push({
    id: 'l6-complement-buffer',
    level: 5,
    beat: LEVEL_BEATS[5],
    mode: 'design-net',
    designKind: 'bounded-buffer',
    promptKey: 'prompt_l6c',
    net: netL6ComplementPreview,
    marking: { p1: 2, p2: 0, p3: 1, p4: 0, p5: 1, p6: 0 },
    bufferPlaceId: 'p3',
    complementPlaceId: 'p6',
    capacity: 3, // p3 starts with 1 -> p6 must start with k - 1 = 2, with p6 -> t2 and t3 -> p6!
    parts: [
      { id: 'part-0', kind: 'tokens', placeId: 'p6', tokens: 2, labelEn: 'Set p6 = 2 tokens', labelZh: '设 p6 初始 2 个 token' },
      { id: 'part-1', kind: 'tokens', placeId: 'p6', tokens: 3, labelEn: 'Set p6 = 3 tokens', labelZh: '设 p6 初始 3 个 token' },
      { id: 'part-2', kind: 'arc', arc: { from: 'p6', to: 't2', weight: 1 }, labelEn: 'Arc p6 -> t2', labelZh: '连弧 p6 -> t2' },
      { id: 'part-3', kind: 'arc', arc: { from: 't3', to: 'p6', weight: 1 }, labelEn: 'Arc t3 -> p6', labelZh: '连弧 t3 -> p6' },
      { id: 'part-4', kind: 'arc', arc: { from: 't2', to: 'p6', weight: 1 }, labelEn: 'Arc t2 -> p6', labelZh: '连弧 t2 -> p6' },
    ],
    primaryRule: 'K8',
  });

  // =========================================================================
  // LEVEL 7: Design for Safety (Mutual Exclusion + Advanced Fairness Target)
  // =========================================================================
  const netL7Mutex = {
    places: [
      { id: 'p1', labelEn: 'North Red', labelZh: '北闸红灯', x: 0.18, y: 0.18 },
      { id: 'p2', labelEn: 'North Green', labelZh: '北闸绿灯', x: 0.18, y: 0.52 },
      { id: 'p3', labelEn: 'North Amber', labelZh: '北闸黄灯', x: 0.18, y: 0.82 },
      { id: 'p4', labelEn: 'South Red', labelZh: '南闸红灯', x: 0.82, y: 0.18 },
      { id: 'p5', labelEn: 'South Green', labelZh: '南闸绿灯', x: 0.82, y: 0.52 },
      { id: 'p6', labelEn: 'South Amber', labelZh: '南闸黄灯', x: 0.82, y: 0.82 },
      { id: 'safe', labelEn: 'Safe Lock', labelZh: '安全锁 safe', x: 0.50, y: 0.50, role: 'control' },
    ],
    transitions: [
      { id: 't1', labelEn: 'Open N', labelZh: '北开 rg1', x: 0.32, y: 0.35 },
      { id: 't2', labelEn: 'Warn N', labelZh: '北黄 gy1', x: 0.10, y: 0.67 },
      { id: 't3', labelEn: 'Close N', labelZh: '北关 yr1', x: 0.32, y: 0.67 },
      { id: 't4', labelEn: 'Open S', labelZh: '南开 rg2', x: 0.68, y: 0.35 },
      { id: 't5', labelEn: 'Warn S', labelZh: '南黄 gy2', x: 0.90, y: 0.67 },
      { id: 't6', labelEn: 'Close S', labelZh: '南关 yr2', x: 0.68, y: 0.67 },
    ],
    arcs: [
      { from: 'p1', to: 't1', weight: 1 }, { from: 't1', to: 'p2', weight: 1 },
      { from: 'p2', to: 't2', weight: 1 }, { from: 't2', to: 'p3', weight: 1 },
      { from: 'p3', to: 't3', weight: 1 }, { from: 't3', to: 'p1', weight: 1 },
      { from: 'p4', to: 't4', weight: 1 }, { from: 't4', to: 'p5', weight: 1 },
      { from: 'p5', to: 't5', weight: 1 }, { from: 't5', to: 'p6', weight: 1 },
      { from: 'p6', to: 't6', weight: 1 }, { from: 't6', to: 'p4', weight: 1 },
    ],
  };

  stages.push({
    id: 'l7-design-mutex',
    level: 6,
    beat: LEVEL_BEATS[6],
    mode: 'design-net',
    designKind: 'mutex',
    promptKey: 'prompt_l7a',
    net: netL7Mutex,
    marking: { p1: 1, p2: 0, p3: 0, p4: 1, p5: 0, p6: 0, safe: 0 },
    parts: [
      { id: 'part-0', kind: 'tokens', placeId: 'safe', tokens: 1, labelEn: 'safe = 1 token', labelZh: 'safe 放 1 个 token' },
      { id: 'part-1', kind: 'tokens', placeId: 'safe', tokens: 2, labelEn: 'safe = 2 tokens', labelZh: 'safe 放 2 个 token' },
      { id: 'part-2', kind: 'arcs', arcs: [{ from: 'safe', to: 't1', weight: 1 }, { from: 'safe', to: 't4', weight: 1 }], labelEn: 'safe -> t1 & t4', labelZh: '连弧 safe -> t1, t4' },
      { id: 'part-3', kind: 'arcs', arcs: [{ from: 't3', to: 'safe', weight: 1 }, { from: 't6', to: 'safe', weight: 1 }], labelEn: 't3 & t6 -> safe', labelZh: '连弧 t3, t6 -> safe' },
      { id: 'part-4', kind: 'arcs', arcs: [{ from: 't2', to: 'safe', weight: 1 }, { from: 't5', to: 'safe', weight: 1 }], labelEn: 't2 & t5 -> safe (early)', labelZh: '连弧 t2, t5 -> safe' },
    ],
    primaryRule: 'K9',
  });

  // Stage 7B: Advanced target — fairness via safe1 & safe2 alternating places
  const netL7Fair = {
    places: [
      { id: 'p1', labelEn: 'North Red', labelZh: '北闸红灯', x: 0.18, y: 0.18 },
      { id: 'p2', labelEn: 'North Green', labelZh: '北闸绿灯', x: 0.18, y: 0.52 },
      { id: 'p3', labelEn: 'North Amber', labelZh: '北闸黄灯', x: 0.18, y: 0.82 },
      { id: 'p4', labelEn: 'South Red', labelZh: '南闸红灯', x: 0.82, y: 0.18 },
      { id: 'p5', labelEn: 'South Green', labelZh: '南闸绿灯', x: 0.82, y: 0.52 },
      { id: 'p6', labelEn: 'South Amber', labelZh: '南闸黄灯', x: 0.82, y: 0.82 },
      { id: 'safe1', labelEn: 'Turn N (safe1)', labelZh: '轮转北 safe1', x: 0.50, y: 0.30, role: 'control' },
      { id: 'safe2', labelEn: 'Turn S (safe2)', labelZh: '轮转南 safe2', x: 0.50, y: 0.72, role: 'control' },
    ],
    transitions: netL7Mutex.transitions,
    arcs: [
      ...netL7Mutex.arcs,
      { from: 'safe1', to: 't1', weight: 1 },
      { from: 'safe2', to: 't4', weight: 1 },
    ],
  };

  stages.push({
    id: 'l7-design-fairness',
    level: 6,
    beat: LEVEL_BEATS[6],
    mode: 'design-net',
    designKind: 'fairness',
    promptKey: 'prompt_l7b',
    net: netL7Fair,
    marking: { p1: 1, p2: 0, p3: 0, p4: 1, p5: 0, p6: 0, safe1: 0, safe2: 0 },
    parts: [
      { id: 'part-0', kind: 'tokens-map', values: { safe1: 1, safe2: 0 }, labelEn: 'Init (safe1=1, safe2=0)', labelZh: '初始 safe1=1, safe2=0' },
      { id: 'part-1', kind: 'tokens-map', values: { safe1: 1, safe2: 1 }, labelEn: 'Init (safe1=1, safe2=1)', labelZh: '初始 safe1=1, safe2=1' },
      { id: 'part-2', kind: 'arcs', arcs: [{ from: 't3', to: 'safe2', weight: 1 }, { from: 't6', to: 'safe1', weight: 1 }], labelEn: 'Cross: t3->safe2, t6->safe1', labelZh: '交替 t3->safe2, t6->safe1' },
      { id: 'part-3', kind: 'arcs', arcs: [{ from: 't3', to: 'safe1', weight: 1 }, { from: 't6', to: 'safe2', weight: 1 }], labelEn: 'Loop: t3->safe1, t6->safe2', labelZh: '各自归还 t3->safe1, t6->safe2' },
    ],
    primaryRule: 'K9',
  });

  return stages;
}

// =========================================================================
// LEVEL 8: Seeded Inspector Round Generator (5-Option English Exam MCQs!)
// =========================================================================
function ensureFiveUniqueOptions(correctText, candidateDistractors, fallbackMaker, rand) {
  const seen = new Set([correctText]);
  const distractors = [];
  for (const item of candidateDistractors) {
    if (item && item.text && !seen.has(item.text)) {
      seen.add(item.text);
      distractors.push(item);
      if (distractors.length === 4) break;
    }
  }
  let salt = 1;
  while (distractors.length < 4) {
    const extra = fallbackMaker(salt++);
    if (extra && extra.text && !seen.has(extra.text)) {
      seen.add(extra.text);
      distractors.push(extra);
    }
  }
  const all = [
    { text: correctText, correct: true, rule: 'R1' },
    ...distractors.slice(0, 4).map((d) => ({ ...d, correct: false })),
  ];
  const shuffled = shuffleWith(rand, all);
  const letters = ['A', 'B', 'C', 'D', 'E'];
  return shuffled.map((entry, idx) => ({
    id: `opt-${idx}`,
    letter: letters[idx],
    labelEn: `${letters[idx]}. ${entry.text}`,
    labelZh: `${letters[idx]}. ${entry.text}`,
    rawText: entry.text,
    correct: entry.correct,
    rule: entry.rule || 'R1',
    errKey: entry.errKey || 'err_r1_weight',
  }));
}

function generateSeededInspectorNet(rand) {
  // Generate a bounded 4-place, 3-transition weighted Petri net with:
  // - weighted arc w=2 on t1 from p1
  // - self-loop on p3 for t2
  // - conflict between t1 and t2 or t2 and t3 over p2
  const p1Init = randPick(rand, [1, 2, 3]);
  const p2Init = randPick(rand, [1, 2]);
  const p3Init = randPick(rand, [0, 1]);
  const t1Weight = 2;
  const t3Weight = randPick(rand, [1, 2]);

  const net = {
    places: [
      { id: 'p1', labelEn: 'Berth p1', labelZh: '泊位 p1', x: 0.18, y: 0.25 },
      { id: 'p2', labelEn: 'Queue p2', labelZh: '队列 p2', x: 0.18, y: 0.72 },
      { id: 'p3', labelEn: 'Permit p3', labelZh: '许可 p3', x: 0.52, y: 0.80 },
      { id: 'p4', labelEn: 'Out p4', labelZh: '出口 p4', x: 0.84, y: 0.48 },
    ],
    transitions: [
      { id: 't1', labelEn: 'Gate t1', labelZh: '闸门 t1', x: 0.50, y: 0.25 },
      { id: 't2', labelEn: 'Gate t2', labelZh: '闸门 t2', x: 0.52, y: 0.52 },
      { id: 't3', labelEn: 'Sink t3', labelZh: '出港 t3', x: 0.84, y: 0.20 },
    ],
    arcs: [
      { from: 'p1', to: 't1', weight: t1Weight },
      { from: 'p2', to: 't1', weight: 1 },
      { from: 't1', to: 'p4', weight: 1 },
      { from: 'p2', to: 't2', weight: 1 },
      { from: 'p3', to: 't2', weight: 1 },
      { from: 't2', to: 'p3', weight: 1 }, // self-loop on p3
      { from: 't2', to: 'p4', weight: 1 },
      { from: 'p4', to: 't3', weight: t3Weight }, // sink consuming from p4
    ],
  };

  // Ensure at least one transition is enabled at the initial marking for rich sequence questions
  const marking = {
    p1: p1Init,
    p2: p2Init,
    p3: p1Init < t1Weight && p3Init === 0 ? 1 : p3Init,
    p4: randPick(rand, [0, 1]),
  };

  return { net, marking, t1Weight, t3Weight };
}

function generateInspectorRound(rand, levelIndex = 7) {
  const { net, marking } = generateSeededInspectorNet(rand);
  const graph = exploreReachability(net, marking, { maxStates: 120 });
  const enabled = enabledTransitions(net, marking);
  const formatSet = (arr) => (arr.length ? `{${arr.join(', ')}}` : '∅ (none — deadlock)');

  // Q1: Enabled set (5 options A..E)
  const allSubsets = [
    ['t1'], ['t2'], ['t3'], ['t1', 't2'], ['t1', 't3'], ['t2', 't3'], ['t1', 't2', 't3'], [],
  ];
  // Prioritize realistic distractors: ignoring arc weight on t1/t3, ignoring self-loop p3 on t2
  const naiveHasToken = net.transitions
    .filter((t) => [...inputWeights(net, t.id).keys()].every((p) => marking[p] > 0 || selfLoopPlaces(net, t.id).includes(p)))
    .map((t) => t.id);
  const q1Candidates = [
    { text: formatSet(naiveHasToken), rule: marking.p3 === 0 ? 'R3' : 'R1', errKey: marking.p3 === 0 ? 'err_r3_selfloop_disabled' : 'err_r1_weight' },
    ...allSubsets.map((sub) => ({
      text: formatSet(sub),
      rule: sub.includes('t2') && marking.p3 === 0 ? 'R3' : 'R1',
      errKey: sub.includes('t2') && marking.p3 === 0 ? 'err_r3_selfloop_disabled' : 'err_r1_weight',
    })),
  ];
  const q1Options = ensureFiveUniqueOptions(
    formatSet(enabled),
    q1Candidates,
    (k) => ({ text: `{t${k}} (only if unweighted)`, rule: 'R1', errKey: 'err_r1_weight' }),
    rand
  );

  // Q2: Marking tuple after a valid 1- or 2-step firing sequence (5 options A..E)
  const seq = [];
  let curM = { ...marking };
  for (let step = 0; step < 2; step++) {
    const en = enabledTransitions(net, curM);
    if (!en.length) break;
    const chosen = randPick(rand, en);
    seq.push(chosen);
    curM = fireTransition(net, curM, chosen).marking;
  }
  const trueTuple = markingToTuple(net, curM);
  const fmtT = (tup) => `(${tup.join(', ')})`;
  const q2Candidates = [
    // Distractor 1: forgot arc weight 2 (subtracted 1 instead of 2 on p1 or p4)
    { text: fmtT([trueTuple[0] + 1, trueTuple[1], trueTuple[2], trueTuple[3]]), rule: 'R2', errKey: 'err_r2_delta' },
    // Distractor 2: forgot self-loop restoration on p3
    { text: fmtT([trueTuple[0], trueTuple[1], Math.max(0, trueTuple[2] - 1), trueTuple[3]]), rule: 'R3', errKey: 'err_r3_selfloop_tuple' },
    // Distractor 3: swapped tuple order (p4 first)
    { text: fmtT([trueTuple[3], trueTuple[1], trueTuple[2], trueTuple[0]]), rule: 'R6', errKey: 'err_r6_tuple' },
    // Distractor 4: fired two transitions simultaneously / double-decremented p2
    { text: fmtT([trueTuple[0], Math.max(0, trueTuple[1] - 1), trueTuple[2], trueTuple[3] + 1]), rule: 'R2', errKey: 'err_r5_both' },
    // Distractor 5: unchanged initial tuple
    { text: fmtT(markingToTuple(net, marking)), rule: 'R2', errKey: 'err_r2_delta' },
  ];
  const q2Options = ensureFiveUniqueOptions(
    fmtT(trueTuple),
    q2Candidates,
    (k) => ({ text: fmtT([trueTuple[0] + k, trueTuple[1], trueTuple[2], Math.max(0, trueTuple[3] - 1)]), rule: 'R2', errKey: 'err_r2_delta' }),
    rand
  );

  // Q3: Total reachable states count including initial marking (5 options A..E)
  const totalStates = graph.count;
  const q3Candidates = [
    { text: `${Math.max(1, totalStates - 1)} reachable states`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: `${totalStates + 1} reachable states`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: `${totalStates + 2} reachable states`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: `${Math.max(1, totalStates - 2)} reachable states`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: 'Infinitely many (unbounded net)', rule: 'R7', errKey: 'err_r7_deadlock' },
  ];
  const q3Options = ensureFiveUniqueOptions(
    `${totalStates} reachable states`,
    q3Candidates,
    (k) => ({ text: `${totalStates + 2 + k} reachable states`, rule: 'R7', errKey: 'err_r7_deadlock' }),
    rand
  );

  // Q4: Deadlock existence & identification (5 options A..E)
  const dlCount = graph.deadlocks.length;
  const dlSample = dlCount > 0 ? graph.deadlocks[0].key : null;
  const correctDlText = dlCount === 0
    ? 'No deadlock state is reachable'
    : dlCount === 1
      ? `1 deadlock state reachable: ${dlSample}`
      : `${dlCount} deadlock states reachable (e.g. ${dlSample})`;
  const nonDlState = graph.states.find((s) => !s.isDeadlock)?.key ?? '(0,0,0,0)';
  const q4Candidates = [
    dlCount > 0
      ? { text: 'No deadlock state is reachable', rule: 'R7', errKey: 'err_r7_deadlock' }
      : { text: `1 deadlock state reachable: ${nonDlState}`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: `Initial state ${nonDlState} is a deadlock`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: `${dlCount + 1} deadlock states are reachable`, rule: 'R7', errKey: 'err_r7_deadlock' },
    { text: 'Conflict on p2 causes immediate deadlock', rule: 'R5', errKey: 'err_r5_conflict' },
    { text: 'Every state with p4 > 0 is a deadlock', rule: 'R7', errKey: 'err_r7_deadlock' },
  ];
  const q4Options = ensureFiveUniqueOptions(
    correctDlText,
    q4Candidates,
    (k) => ({ text: `${dlCount + 1 + k} deadlock states are reachable`, rule: 'R7', errKey: 'err_r7_deadlock' }),
    rand
  );

  // Q5: Which statement about Petri nets is FALSE? (5 options A..E — tests R5, R8, R10 misconceptions!)
  const falsePools = [
    {
      falseStmt: 'Petri nets are deterministic when p2 has 2 tokens',
      rule: 'R5',
      errKey: 'err_r5_twotokens',
      primaryRule: 'K5',
    },
    {
      falseStmt: 'Classical places cap tokens at 1 automatically',
      rule: 'R8',
      errKey: 'err_r8_buffer',
      primaryRule: 'K8',
    },
    {
      falseStmt: 'Timed (tmin,tmax) sets max tokens in a place',
      rule: 'R10',
      errKey: 'err_r10_highlevel',
      primaryRule: 'K10',
    },
  ];
  const pickedFalse = randPick(rand, falsePools);
  const trueStatements = [
    { text: 'Firing is atomic: one transition fires at a time', rule: pickedFalse.rule, errKey: pickedFalse.errKey },
    { text: 'A source transition (no inputs) is always enabled', rule: pickedFalse.rule, errKey: pickedFalse.errKey },
    { text: 'Colour adds token data; hierarchy adds subnets', rule: pickedFalse.rule, errKey: pickedFalse.errKey },
    { text: 'Bounded buffers use a complement slot place', rule: pickedFalse.rule, errKey: pickedFalse.errKey },
  ];
  const q5Options = ensureFiveUniqueOptions(
    pickedFalse.falseStmt,
    trueStatements,
    (k) => ({ text: `Marking tuples follow fixed place order #${k}`, rule: pickedFalse.rule, errKey: pickedFalse.errKey }),
    rand
  );

  const seqText = seq.join(' -> ');
  return [
    {
      id: 'l8-q1-enabled',
      level: levelIndex,
      beat: LEVEL_BEATS[7],
      mode: 'inspector-mcq',
      questionIndex: 1,
      questionTotal: 5,
      stemEn: 'Q1/5 [Enabled Set]: Which set lists ALL enabled transitions?',
      stemZh: 'Q1/5 [Enabled Set · 五选一]: Which set lists ALL enabled transitions?',
      net,
      marking,
      options: q1Options,
      primaryRule: marking.p3 === 0 ? 'K3' : 'K1',
    },
    {
      id: 'l8-q2-tuple',
      level: levelIndex,
      beat: LEVEL_BEATS[7],
      mode: 'inspector-mcq',
      questionIndex: 2,
      questionTotal: 5,
      stemEn: `Q2/5 [Firing & Tuple]: Tuple (p1,p2,p3,p4) after ${seqText}?`,
      stemZh: `Q2/5 [Firing & Tuple · 五选一]: Tuple (p1,p2,p3,p4) after ${seqText}?`,
      net,
      marking,
      sequenceAsk: seq,
      options: q2Options,
      primaryRule: 'K6',
    },
    {
      id: 'l8-q3-reachable',
      level: levelIndex,
      beat: LEVEL_BEATS[7],
      mode: 'inspector-mcq',
      questionIndex: 3,
      questionTotal: 5,
      stemEn: `Q3/5 [Reachability]: Total reachable states from (${markingToTuple(net, marking).join(',')})?`,
      stemZh: `Q3/5 [Reachability · 五选一]: Total reachable states from (${markingToTuple(net, marking).join(',')})?`,
      net,
      marking,
      options: q3Options,
      primaryRule: 'K7',
    },
    {
      id: 'l8-q4-deadlock',
      level: levelIndex,
      beat: LEVEL_BEATS[7],
      mode: 'inspector-mcq',
      questionIndex: 4,
      questionTotal: 5,
      stemEn: 'Q4/5 [Deadlock]: Which statement on reachable deadlocks is TRUE?',
      stemZh: 'Q4/5 [Deadlock · 五选一]: Which statement on reachable deadlocks is TRUE?',
      net,
      marking,
      options: q4Options,
      primaryRule: 'K7',
    },
    {
      id: 'l8-q5-false-stmt',
      level: levelIndex,
      beat: LEVEL_BEATS[7],
      mode: 'inspector-mcq',
      questionIndex: 5,
      questionTotal: 5,
      stemEn: 'Q5/5 [Port Theory]: Which statement on Petri nets is FALSE?',
      stemZh: 'Q5/5 [Port Theory · 五选一]: Which statement on Petri nets is FALSE?',
      net,
      marking,
      options: q5Options,
      primaryRule: pickedFalse.primaryRule,
    },
  ];
}

// =========================================================================
// Seeded RL Environment Task Builder across difficulties [0, 1, 2]
// =========================================================================
function generateRlTaskStages(difficulty, rand) {
  const { net, marking } = generateSeededInspectorNet(rand);
  const inspectorQs = generateInspectorRound(rand, 0);

  if (difficulty === 0) {
    // Tier 0 (Cadet): 1 seeded enabled-set / firing check where random wins ~50–65% (inside 20–80% window!)
    const simpleNet = {
      places: [
        { id: 'p1', labelEn: 'Berth p1', labelZh: '泊位 p1', x: 0.22, y: 0.35 },
        { id: 'p2', labelEn: 'Permit p2', labelZh: '许可 p2', x: 0.50, y: 0.76 },
        { id: 'p3', labelEn: 'Cleared p3', labelZh: '放行 p3', x: 0.80, y: 0.35 },
      ],
      transitions: [
        { id: 't1', labelEn: 'Heavy Gate', labelZh: '重闸 t1', x: 0.50, y: 0.30 },
        { id: 't2', labelEn: 'Light Gate', labelZh: '轻闸 t2', x: 0.50, y: 0.54 },
      ],
      arcs: [
        { from: 'p1', to: 't1', weight: 2 },
        { from: 't1', to: 'p3', weight: 1 },
        { from: 'p1', to: 't2', weight: 1 },
        { from: 'p2', to: 't2', weight: 1 },
        { from: 't2', to: 'p2', weight: 1 },
        { from: 't2', to: 'p3', weight: 1 },
      ],
    };
    const p1 = randInt(rand, 1, 2);
    const p2 = 1;
    const m0 = { p1, p2, p3: 0 };
    // Either t2 (p1-1) or t1 (p1-2 if p1===2) reaches p3=1 in 1 click!
    const targetP1 = p1 === 2 ? randPick(rand, [0, 1]) : 0;
    return {
      integrity: 2,
      budget: 8,
      stages: [
        {
          id: 'rl-d0-fire',
          level: 0,
          beat: LEVEL_BEATS[0],
          mode: 'fire-target',
          promptKey: 'prompt_l1b',
          net: simpleNet,
          marking: m0,
          targetTuple: [targetP1, 1, 1],
          primaryRule: p1 === 1 ? 'K1' : 'K3',
        },
      ],
    };
  }

  if (difficulty === 1) {
    // Tier 1 (Officer): 3 seeded tasks (enabled set + tuple prediction + 5-option MCQ)
    const en = enabledTransitions(net, marking);
    const targetTx = en[0] || 't2';
    return {
      integrity: 2,
      budget: 18,
      stages: [
        {
          id: 'rl-d1-enabled',
          level: 0,
          beat: LEVEL_BEATS[0],
          mode: 'select-enabled',
          promptKey: 'prompt_l1a',
          net,
          marking,
          primaryRule: 'K1',
        },
        {
          id: 'rl-d1-predict',
          level: 1,
          beat: LEVEL_BEATS[1],
          mode: 'predict-fire',
          promptKey: 'prompt_l2a',
          net,
          marking,
          targetTransition: targetTx,
          maxDial: 4,
          primaryRule: 'K2',
        },
        inspectorQs[0],
      ],
    };
  }

  // Tier 2 (Harbour Master): Full 8-rule seeded gauntlet covering K1..K10 with strict integrity = 1!
  // Exercises K1, K2, K3, K4, K5, K6, K7, K8, K9, K10 on held-out episodes so coverage hits 10/10!
  const authored = buildAuthoredStages();
  const capK = randPick(rand, [2, 3, 4]);
  const baseTray = 1;
  const slotNeed = capK - baseTray;
  const bufferStage = {
    ...JSON.parse(JSON.stringify(authored.find((s) => s.id === 'l6-complement-buffer'))),
    id: 'rl-d2-buffer',
    capacity: capK,
    parts: [
      { id: 'part-0', kind: 'tokens', placeId: 'p6', tokens: slotNeed, labelEn: `Set p6 = ${slotNeed}`, labelZh: `设 p6 = ${slotNeed}` },
      { id: 'part-1', kind: 'tokens', placeId: 'p6', tokens: slotNeed + 1, labelEn: `Set p6 = ${slotNeed + 1}`, labelZh: `设 p6 = ${slotNeed + 1}` },
      { id: 'part-2', kind: 'arc', arc: { from: 'p6', to: 't2', weight: 1 }, labelEn: 'Arc p6 -> t2', labelZh: '连弧 p6 -> t2' },
      { id: 'part-3', kind: 'arc', arc: { from: 't3', to: 'p6', weight: 1 }, labelEn: 'Arc t3 -> p6', labelZh: '连弧 t3 -> p6' },
      { id: 'part-4', kind: 'arc', arc: { from: 't2', to: 'p6', weight: 1 }, labelEn: 'Arc t2 -> p6', labelZh: '连弧 t2 -> p6' },
    ],
  };

  // High-level K10 MCQ so K10 is ALWAYS exercised in Tier 2 held-out episodes!
  const hlOptions = ensureFiveUniqueOptions(
    'In a classical Petri net, every place has a maximum capacity of 1 token without needing a complement place',
    [
      { text: 'High-level Petri nets add colour (token attributes), time (tmin, tmax once enabled), and hierarchy (subnets)', rule: 'R10', errKey: 'err_r10_highlevel' },
      { text: 'Firing an enabled transition is atomic: only one transition fires at a time', rule: 'R2', errKey: 'err_r2_delta' },
      { text: 'A source transition has no input places and is always enabled', rule: 'R4', errKey: 'err_r4_source' },
      { text: 'Two enabled transitions sharing an input place are in conflict even when the place holds 2 tokens', rule: 'R5', errKey: 'err_r5_twotokens' },
    ],
    (k) => ({ text: `A reachable state includes markings reached by ${k} enabled firings`, rule: 'R7', errKey: 'err_r7_deadlock' }),
    rand
  );
  const k10Stage = {
    id: 'rl-d2-k10',
    level: 7,
    beat: LEVEL_BEATS[5],
    mode: 'inspector-mcq',
    questionIndex: 5,
    questionTotal: 5,
    stemEn: 'Inspector Theory: Which statement about Classical and High-Level Petri nets is FALSE?',
    stemZh: 'Inspector Theory: Which statement about Classical and High-Level Petri nets is FALSE?',
    net,
    marking,
    options: hlOptions,
    primaryRule: 'K10',
  };

  const en = enabledTransitions(net, marking);
  return {
    integrity: 1,
    budget: 48,
    stages: [
      {
        id: 'rl-d2-enabled-selfloop',
        level: 0,
        beat: LEVEL_BEATS[0],
        mode: 'select-enabled',
        promptKey: 'prompt_l1a',
        net: JSON.parse(JSON.stringify(authored[0].net)),
        marking: { p1: 2, p2: 1, p3: 1, p4: 0, p5: 0 },
        primaryRule: 'K3',
      },
      {
        id: 'rl-d2-predict-tuple',
        level: 1,
        beat: LEVEL_BEATS[1],
        mode: 'predict-fire',
        promptKey: 'prompt_l2a',
        net,
        marking,
        targetTransition: en[0] || 't1',
        maxDial: 4,
        primaryRule: 'K2',
      },
      JSON.parse(JSON.stringify(authored.find((s) => s.id === 'l3-conflict-outcomes'))),
      JSON.parse(JSON.stringify(authored.find((s) => s.id === 'l4-source-sink-enabled'))),
      inspectorQs[1], // K6
      inspectorQs[2], // K7
      bufferStage,    // K8
      JSON.parse(JSON.stringify(authored.find((s) => s.id === 'l7-design-mutex'))), // K9
      k10Stage,       // K10
      inspectorQs[0], // K1
    ],
  };
}

// =========================================================================
// Public-Observation Petri Net Solver (used by Hint system & Informed Agent)
// Computes the exact next legal move purely from visible Petri net rules!
// =========================================================================
const designSolutionCache = new Map();

function tupleOrMapToMarking(net, markingOrTuple) {
  if (Array.isArray(markingOrTuple)) {
    const out = {};
    for (let i = 0; i < net.places.length; i++) out[net.places[i].id] = Number(markingOrTuple[i] ?? 0);
    return out;
  }
  return { ...markingOrTuple };
}

function buildDesignedNetFromView(view) {
  const rawBase = view.baseTuple ?? view.baseMarking ?? view.tuple ?? view.marking;
  const baseMarking = tupleOrMapToMarking(view.net, rawBase);
  const net = {
    places: view.net.places.map((p) => ({ ...p })),
    transitions: view.net.transitions.map((t) => ({ ...t })),
    arcs: view.net.arcs.filter((a) => !a.addedByPart).map((a) => ({ ...a })),
  };
  const marking = { ...baseMarking };
  for (const partId of view.selectedParts) {
    const part = view.parts.find((p) => p.id === partId);
    if (!part) continue;
    if (part.kind === 'tokens') marking[part.placeId] = part.tokens;
    else if (part.kind === 'tokens-map') {
      if (Array.isArray(part.tokenPairs)) {
        for (const pair of part.tokenPairs) marking[pair.placeId] = pair.tokens;
      } else if (part.values) {
        Object.assign(marking, part.values);
      }
    } else if (part.kind === 'arc') {
      const list = part.arcs?.length ? part.arcs : part.arc ? [part.arc] : [];
      net.arcs.push(...list.map((a) => ({ ...a, addedByPart: part.id })));
    } else if (part.kind === 'arcs') {
      net.arcs.push(...part.arcs.map((a) => ({ ...a, addedByPart: part.id })));
    }
  }
  return { net, marking };
}

function findWinningDesignSet(view) {
  const cacheKey = `${view.stageId}|${view.designKind}|${view.capacity}`;
  if (designSolutionCache.has(cacheKey)) return designSolutionCache.get(cacheKey);
  const n = view.parts.length;
  let winningSet = null;
  for (let mask = 1; mask < (1 << n); mask++) {
    const subset = [];
    const tokenTargets = new Set();
    let conflict = false;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const p = view.parts[i];
      if (p.kind === 'tokens' || p.kind === 'tokens-map') {
        const key = p.kind === 'tokens' ? p.placeId : 'map';
        if (tokenTargets.has(key)) { conflict = true; break; }
        tokenTargets.add(key);
      }
      subset.push(p.id);
    }
    if (conflict) continue;
    if (evaluateDesignSelection(view, subset).ok) {
      winningSet = new Set(subset);
      break;
    }
  }
  if (designSolutionCache.size > 32) designSolutionCache.clear();
  designSolutionCache.set(cacheKey, winningSet);
  return winningSet;
}

function evaluateDesignSelection(view, candidateParts) {
  const probeView = { ...view, selectedParts: candidateParts };
  const { net, marking } = buildDesignedNetFromView(probeView);
  if (view.designKind === 'bounded-buffer') {
    const res = verifyBoundedCapacity(net, marking, view.bufferPlaceId, view.capacity, { maxStates: 160 });
    // Also verify buffer can actually reach full capacity k and all transitions remain live!
    const graph = exploreReachability(net, marking, { maxStates: 160 });
    const fired = new Set(graph.edges.map((e) => e.transitionId));
    const allLive = net.transitions.every((t) => fired.has(t.id));
    return {
      ok: res.respectsCapacity && res.maxObserved === view.capacity && graph.deadlocks.length === 0 && allLive,
      details: res,
      deadlocks: graph.deadlocks.length,
    };
  }
  const isUnsafe = (m) => ((m.p2 ?? 0) + (m.p3 ?? 0) >= 1) && ((m.p5 ?? 0) + (m.p6 ?? 0) >= 1);
  const allTx = net.transitions.map((t) => t.id);
  const res = verifySafetyAndFairness(net, marking, {
    isUnsafe,
    entryA: 't1',
    entryB: 't4',
    requiredTransitions: allTx,
    maxStates: 200,
  });
  return {
    ok: view.designKind === 'fairness' ? (res.safe && res.fair) : res.safe,
    details: res,
  };
}

function solvePublicObservation(view) {
  const { mode, net } = view;
  const marking = view.marking ?? tupleOrMapToMarking(net, view.tuple);

  if (mode === 'select-enabled') {
    const truth = new Set(enabledTransitions(net, marking));
    const current = new Set(view.selectedTransitions);
    for (const cur of current) {
      if (!truth.has(cur)) return { move: `toggle-${cur}`, focus: cur, rule: explainTransitionState(net, marking, cur).ruleId };
    }
    for (const t of truth) {
      if (!current.has(t)) return { move: `toggle-${t}`, focus: t, rule: isSourceTransition(net, t) ? 'R4' : 'R1' };
    }
    return { move: 'commit', focus: [...truth][0] || 't1', rule: 'R1' };
  }

  if (mode === 'fire-target') {
    // BFS over Petri net reachability from current live marking to view.targetTuple!
    const wantKey = tupleKey(view.targetTuple);
    const curTuple = markingToTuple(net, marking);
    if (tupleKey(curTuple) === wantKey) return { move: 'wait', focus: 't1', rule: 'R2' };

    const startKey = tupleKey(curTuple);
    const q = [{ m: marking, key: startKey, firstMove: null }];
    const seen = new Set([startKey]);
    let head = 0;
    while (head < q.length && seen.size < 160) {
      const node = q[head++];
      for (const tId of enabledTransitions(net, node.m)) {
        const fired = fireTransition(net, node.m, tId);
        const k = tupleKey(fired.tuple);
        const move = node.firstMove ?? `fire-${tId}`;
        if (k === wantKey) return { move, focus: tId, rule: 'R2' };
        if (!seen.has(k)) {
          seen.add(k);
          q.push({ m: fired.marking, key: k, firstMove: move });
        }
      }
    }
    // Current marking entered a deadlock trap with no path to targetTuple -> undo!
    return { move: 'undo', focus: 't1', rule: 'R7' };
  }

  if (mode === 'predict-fire') {
    const fired = fireTransition(net, marking, view.targetTransition);
    for (let i = 0; i < net.places.length; i++) {
      if (view.dialTuple[i] !== fired.tuple[i]) {
        const pId = net.places[i].id;
        const isLoop = selfLoopPlaces(net, view.targetTransition).includes(pId);
        return { move: `dial-${pId}`, focus: pId, rule: isLoop ? 'R3' : 'R2' };
      }
    }
    return { move: `fire-${view.targetTransition}`, focus: view.targetTransition, rule: 'R2' };
  }

  if (mode === 'reachability-audit') {
    const graph = exploreReachability(net, marking, { maxStates: 160 });
    const deadlockKeys = new Set(graph.deadlocks.map((d) => d.key));
    const currentSet = new Set(view.selectedNodes);
    for (let i = 0; i < view.graphNodes.length; i++) {
      const shouldSelect = deadlockKeys.has(view.graphNodes[i].key);
      if (currentSet.has(i) !== shouldSelect) {
        return { move: `node-${i}`, focus: view.graphNodes[i].key, rule: 'R7' };
      }
    }
    if (view.countGuess !== graph.count) {
      return { move: 'count-cycle', focus: String(graph.count), rule: 'R7' };
    }
    return { move: 'commit', focus: String(graph.count), rule: 'R7' };
  }

  if (mode === 'design-net') {
    const winningSet = findWinningDesignSet(view);
    const current = new Set(view.selectedParts);
    if (winningSet) {
      for (const id of current) {
        if (!winningSet.has(id)) return { move: id, focus: id, rule: view.designKind === 'bounded-buffer' ? 'R8' : 'R9' };
      }
      for (const id of winningSet) {
        if (!current.has(id)) return { move: id, focus: id, rule: view.designKind === 'bounded-buffer' ? 'R8' : 'R9' };
      }
    }
    return { move: 'commit', focus: 'safe', rule: view.designKind === 'bounded-buffer' ? 'R8' : 'R9' };
  }

  if (mode === 'multi-choice') {
    // Compute exact conflict branch tuples directly from detectConflicts(net, marking)!
    const conflicts = detectConflicts(net, marking);
    const validTuples = new Set(conflicts.flatMap((c) => c.outcomes.map((o) => `(${o.tuple.join(',')})`)));
    const wantOpts = new Set(
      view.options
        .filter((opt) => [...validTuples].some((tup) => opt.labelEn.includes(tup)))
        .map((opt) => opt.id)
    );
    const cur = new Set(view.selectedOptions);
    for (const id of cur) {
      if (!wantOpts.has(id)) return { move: id, focus: 'p1', rule: 'R5' };
    }
    for (const id of wantOpts) {
      if (!cur.has(id)) return { move: id, focus: 'p1', rule: 'R5' };
    }
    return { move: 'commit', focus: 'p1', rule: 'R5' };
  }

  if (mode === 'single-choice' || mode === 'inspector-mcq') {
    // Solve every single-choice / 5-option Inspector MCQ directly from Petri net rules & domain facts!
    const stem = view.stemEn || '';
    const opts = view.options;

    if (stem.includes('[Enabled Set]')) {
      const en = enabledTransitions(net, marking);
      const want = en.length ? `{${en.join(', ')}}` : '∅';
      const hit = opts.find((o) => o.labelEn.includes(want));
      if (hit) return { move: hit.id, focus: en[0] || 't1', rule: 'R1' };
    } else if (stem.includes('[Firing & Tuple]') && Array.isArray(view.sequenceAsk)) {
      const res = fireSequence(net, marking, view.sequenceAsk);
      const want = `(${res.tuple.join(', ')})`;
      const hit = opts.find((o) => o.labelEn.includes(want));
      if (hit) return { move: hit.id, focus: view.sequenceAsk[0] || 't1', rule: 'R2' };
    } else if (stem.includes('[Reachability]')) {
      const graph = exploreReachability(net, marking, { maxStates: 160 });
      const want = `${graph.count} reachable states`;
      const hit = opts.find((o) => o.labelEn.includes(want));
      if (hit) return { move: hit.id, focus: 'p1', rule: 'R7' };
    } else if (stem.includes('[Deadlock]')) {
      const graph = exploreReachability(net, marking, { maxStates: 160 });
      const dlCount = graph.deadlocks.length;
      const hit = opts.find((o) =>
        dlCount === 0
          ? o.labelEn.includes('No deadlock state is reachable')
          : dlCount === 1
            ? o.labelEn.includes('1 deadlock state reachable:')
            : o.labelEn.includes(`${dlCount} deadlock states reachable`)
      );
      if (hit) return { move: hit.id, focus: 'p1', rule: 'R7' };
    } else {
      // Theory / Meaning / Conflict ruling: match by known Petri net domain invariants!
      const hit = opts.find((o) => {
        const s = o.labelEn;
        if (stem.includes('FALSE')) {
          return (
            s.includes('deterministic when p2 has 2 tokens') ||
            s.includes('Classical places cap tokens at 1') ||
            s.includes('maximum capacity of 1 token without needing a complement') ||
            s.includes('Timed (tmin,tmax) sets max tokens')
          );
        }
        return (
          s.includes('Still in conflict: next transition') ||
          s.includes('idle officer ready to check')
        );
      });
      if (hit) return { move: hit.id, focus: 'p1', rule: 'R5' };
    }
    return { move: opts[0].id, focus: 'p1', rule: 'R1' };
  }

  return { move: 'wait', focus: 'p1', rule: 'R1' };
}

export {
  LEVEL_BEATS,
  buildAuthoredStages,
  generateSeededInspectorNet,
  generateInspectorRound,
  generateRlTaskStages,
  buildDesignedNetFromView,
  evaluateDesignSelection,
  solvePublicObservation,
};
