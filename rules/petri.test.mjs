import test from 'node:test';
import assert from 'node:assert/strict';
import {
  markingToTuple,
  tupleToMarking,
  formatMarkingTuple,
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
} from './petri.mjs';

// Public fixtures use a miniature sorting quay. Each edge is [from, to, weight].
function net(places, transitions, edges) {
  const nodes = ids => ids.map(id => ({id}));
  return {places: nodes(places), transitions: nodes(transitions),
    arcs: edges.map(([from,to,weight = 1]) => ({from,to,weight}))};
}

const loading = net(['yard','barge'], ['lift'], [
  ['yard','lift',3], ['lift','barge']
]);

test('Two batches of three crates leave a single reachable terminal marking', () => {
  const g = exploreReachability(loading, [7,0]);
  assert.equal(g.count, 3);
  assert.deepEqual(g.deadlocks.map(d => d.key), ['(1,2)']);
});

test('A crane permit is required and returned in the same firing', () => {
  const n = net(['permit','queue'], ['haul'], [
    ['permit','haul'], ['haul','permit'], ['queue','haul']
  ]);
  assert.deepEqual(selfLoopPlaces(n,'haul'), ['permit']);
  assert.equal(isEnabled(n,[0,4],'haul'), false);
  assert.deepEqual(fireTransition(n,[1,4],'haul').tuple,[1,3]);
});

test('Parallel input weights add up and a failed lift leaves cargo in place', () => {
  const n = net(['yard','barge'],['lift'],[
    ['yard','lift',2],['yard','lift'],['lift','barge']
  ]);
  for (let i=0; i<=8; i++) {
    const a = fireTransition(n,[i,1],'lift');
    assert.equal(a.ok,i>=3);
    assert.deepEqual(a.tuple,fireTransition(loading,[i,1],'lift').tuple);
  }
});

const dock = net(['moored'], ['arrive','depart'], [
  ['arrive','moored'], ['moored','depart']
]);

test('An empty dock has no departures', () => {
  assert.ok(isSourceTransition(dock,'arrive'));
  assert.ok(isSinkTransition(dock,'depart'));
  assert.deepEqual(enabledTransitions(dock,[0]), ['arrive']);
  assert.deepEqual(fireSequence(dock,[0],['arrive','depart','arrive']).tuple,[1]);
});

test('Passing a single tug between piers forces alternating service', () => {
  const n = net(['west','east'],['toWest','toEast'],[
    ['west','toEast'],['toEast','east'],['east','toWest'],['toWest','west']
  ]);
  const check = m => verifySafetyAndFairness(n,m,{
    isUnsafe: state => state.west>0 && state.east>0,
    entryA:'toEast', entryB:'toWest', requiredTransitions:['toEast','toWest']
  });
  assert.ok(check([1,0]).fair);
  assert.equal(check([1,1]).safe,false);
});

test('A tug assigned to either berth creates two possible outcomes', () => {
  const n = net(['free','A','B'],['dockA','dockB'],[
    ['free','dockA'],['free','dockB'],['dockA','A'],['dockB','B']
  ]);
  const [c] = detectConflicts(n,[1,0,0]);
  assert.deepEqual(c.sharedPlaces,['free']);
  assert.deepEqual(c.outcomes.map(o => o.tuple),[[0,1,0],[0,0,1]]);
});

test('One vessel already occupies a berth when the terminal opens', () => {
  const b = addComplementPlace(dock,[1],{bufferPlaceId:'moored',capacity:3});
  assert.deepEqual(markingToTuple(b.net,b.marking), [1,2]);
  const c = verifyBoundedCapacity(b.net,b.marking,'moored',3);
  assert.ok(c.respectsCapacity);
  assert.equal(c.maxObserved,3);
  assert.equal(c.stateCount,4);
});

test('Reject invalid cargo counts and missing tuple coordinates', () => {
  assert.throws(() => tupleToMarking(loading, [2]));
  for (const bad of [-1, 1.5, NaN]) assert.throws(() => tupleToMarking(loading, [bad,1]));
});

test('Attributes, transit times and nested terminals use different extensions', () => {
  for (const [k,id] of [['colour','colour'],['tmin-tmax','time'],['subnet-dfd','hierarchy']])
    assert.equal(classifyHighLevelFeature(k).id,id);
});

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
  buildAuthoredStages,
  generateInspectorRound,
  generateRlTaskStages,
  solvePublicObservation,
} from './levels.mjs';

function makeSeededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadKernelVm() {
  const kernelSrc = readFileSync(new URL('../game/ga-kernel.js', import.meta.url), 'utf8');
  const rulesSrc = readFileSync(new URL('../game/rules.js', import.meta.url), 'utf8');
  const ctx = { window: {} };
  runInNewContext(kernelSrc + '\n' + rulesSrc, ctx);
  return ctx.window.GAKernel(ctx.window.GAME_RULES);
}

test('Level 5 original weighted net: 6 reachable states and 3 deadlocks from (2,2)', () => {
  const l5Stage = buildAuthoredStages().find((s) => s.id === 'l5-reachability-audit');
  const graph = exploreReachability(l5Stage.net, l5Stage.marking);
  assert.equal(graph.count, 6);
  assert.equal(graph.deadlocks.length, 3);
  assert.deepEqual(
    new Set(graph.deadlocks.map((d) => d.key)),
    new Set(['(0,3)', '(0,1)', '(0,0)'])
  );
});

test('Level 8 Inspector Round generator: across 200 seeds, every question has EXACTLY 5 unique English options and 1 correct answer', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rand = makeSeededRand(seed * 9973 + 19);
    const questions = generateInspectorRound(rand, 7);
    assert.equal(questions.length, 5);
    for (const q of questions) {
      assert.equal(q.options.length, 5, `Seed ${seed} ${q.id} must have 5 options`);
      const texts = q.options.map((o) => o.rawText);
      assert.equal(new Set(texts).size, 5, `Seed ${seed} ${q.id} options must be distinct: ${JSON.stringify(texts)}`);
      const correctOpts = q.options.filter((o) => o.correct);
      assert.equal(correctOpts.length, 1, `Seed ${seed} ${q.id} must have 1 correct option`);

      // Verify public-observation solver selects the exact right option without seeing .correct!
      const publicView = {
        mode: q.mode,
        stemEn: q.stemEn,
        sequenceAsk: q.sequenceAsk || [],
        net: q.net,
        marking: q.marking,
        options: q.options.map(({ id, labelEn, labelZh }) => ({ id, labelEn, labelZh })),
      };
      const solved = solvePublicObservation(publicView);
      assert.equal(solved.move, correctOpts[0].id, `Seed ${seed} ${q.id} solver mismatch`);
    }
  }
});

test('Full 8-level campaign in VM: opening has <= 4 legal actions, undo works, mistakes report R-rules, and solver wins 100%', () => {
  const kernel = loadKernelVm();
  const { api, def } = kernel;

  for (const seed of [1, 7, 17, 42, 108]) {
    api.reset(seed);
    const openActions = api.legalActions();
    assert.ok(openActions.length <= 4, `Opening actions must be <= 4, got ${openActions.length}`);
    assert.equal(openActions.filter((a) => a.idle).length, 1);

    // Test undo on first toggle
    api.step('toggle-t2');
    assert.ok(api.legalActions().some((a) => a.id === 'undo'));
    api.step('undo');
    assert.deepEqual(JSON.parse(JSON.stringify(api.state())).selectedTransitions, []);

    // Test wrong commit explains R1
    api.step('toggle-t2');
    api.step('commit');
    assert.equal(api.state().lastRuleOk, false);
    assert.equal(api.state().violatedRule, 'R1');
    api.step('undo');

    // Now run public-observation solver all the way to victory across all 8 levels!
    let steps = 0;
    while (api.status() === 'playing' && steps < 120) {
      const obs = def.env.observe(kernel.S);
      const { move } = solvePublicObservation(obs);
      const ok = api.step(move);
      assert.equal(ok, true, `Seed ${seed} step ${steps}: solver move ${move} rejected`);
      steps++;
    }
    assert.equal(api.status(), 'won', `Seed ${seed} should win`);
    assert.ok(steps >= 20, `Win steps (${steps}) must be >= 20`);
  }
});

test('RL headless tasks across difficulties [0, 1, 2]: counterfactual has zero leak and solver clears every tier', () => {
  const kernel = loadKernelVm();
  const { api, def } = kernel;

  for (const difficulty of [0, 1, 2]) {
    for (let s = 0; s < 10; s++) {
      const seed = 400001 + s;
      const rand = makeSeededRand(seed);
      const spec = def.env.task({ seed, split: 'heldout', difficulty, scenario: 'solo' }, rand);
      api.reset(seed);
      def.env.setup(kernel.S, { seed, split: 'heldout', difficulty, scenario: 'solo', spec });

      // Counterfactual leak check
      const obsBefore = JSON.parse(JSON.stringify(def.env.observe(kernel.S)));
      const legalBefore = api.legalActions();
      const variants = def.env.counterfactual(kernel.S);
      assert.ok(variants.length >= 1);
      assert.deepEqual(JSON.parse(JSON.stringify(def.env.observe(variants[0]))), obsBefore);

      let steps = 0;
      while (api.status() === 'playing' && steps < 80) {
        const obs = def.env.observe(kernel.S);
        const { move } = solvePublicObservation(obs);
        assert.equal(api.step(move), true, `Tier ${difficulty} seed ${seed} move ${move} failed`);
        steps++;
      }
      const verdict = def.env.verify(kernel.S);
      assert.equal(verdict.success, true);
      assert.equal(verdict.outcome, 'won');
      assert.ok(legalBefore.length >= 2);
    }
  }
});

test('Round 1 review regressions: wait vs tutorial.skip naming/intro & Level 5A deadlock definition consistency', () => {
  const en = JSON.parse(readFileSync(new URL('../game/i18n/en.json', import.meta.url), 'utf8'));
  const zh = JSON.parse(readFileSync(new URL('../game/i18n/zh-CN.json', import.meta.url), 'utf8'));

  // 1) Wait action is clearly named and never collides with tutorial.skip
  assert.equal(en.wait, 'Wait one step');
  assert.equal(zh.wait, '等待一步');
  assert.notEqual(en.wait, en['tutorial.skip']);
  assert.notEqual(zh.wait, zh['tutorial.skip']);
  assert.match(en.waitIntro, /marking/i);
  assert.match(zh.waitIntro, /marking/);

  // 2) Level 5A copy explicitly states (0,1) itself is a deadlock while warning against (0,3) and (0,0)
  assert.match(en.prompt_l5a, /\(0,3\)/);
  assert.match(en.prompt_l5a, /\(0,0\)/);
  assert.match(en.prompt_l5a, /\(0,1\) is a deadlock/i);
  assert.match(zh.prompt_l5a, /\(0,3\)/);
  assert.match(zh.prompt_l5a, /\(0,0\)/);
  assert.match(zh.prompt_l5a, /\(0,1\) 本身也是 deadlock/);

  // 3) Firing into (0,3) in Level 5A triggers err_r7_wrong_deadlock with target "(0,1)"
  const kernel = loadKernelVm();
  const { api, def } = kernel;
  api.reset(17);
  while (def.env.observe(kernel.S).stageId !== 'l5-avoid-deadlock-route') {
    const { move } = solvePublicObservation(def.env.observe(kernel.S));
    assert.equal(api.step(move), true);
  }
  assert.equal(api.step('fire-t1'), true);
  assert.equal(api.state().lastRuleOk, false);
  assert.equal(api.state().violatedRule, 'R7');
  assert.equal(api.state().feedbackKey, 'err_r7_wrong_deadlock');
  assert.equal(api.state().feedbackVars.state, '(0,3)');
  assert.equal(api.state().feedbackVars.target, '(0,1)');
});
