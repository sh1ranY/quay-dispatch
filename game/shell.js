// Browser view shell for Quay Dispatch ( Petri Nets).
import {
  computeBoardLayout,
  paintPetriBoard,
  paintSignalsAndCast,
  hitTestBoard,
  actionIconSvg,
} from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const playTime = window.GAPlayTime ?? (() => performance.now());
const $ = (sel) => document.querySelector(sel);

const ui = Object.fromEntries([
  'stage', 'bench', 'signals', 'top-band', 'bottom-band', 'mast', 'settings', 'exam-view',
  'locale', 'sound', 'pause', 'tuple-bar', 'stats', 'stage-prompt', 'news', 'hint-note',
  'objects', 'workbar', 'operation', 'hint', 'board-description', 'end', 'end-title',
  'end-cause', 'tally', 'restart', 'new-layout', 'menu', 'resume', 'reset',
].map((id) => [id, $('#' + id)]));

const bgCtx = ui.bench.getContext('2d', { alpha: false });
const fgCtx = ui.signals.getContext('2d');
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { view: rulesView } = kernel.def;
const query = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const copy = {};

let seed = (Number(query.get('seed')) >>> 0) || 1;
let lang = query.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
let examMode = query.get('exam') === '1';
let muted = query.get('sound') !== 'on';
let paused = false;
let hintTier = 0;
let guide = null;
let guideStep = 0;
let layout = null;
let actor = null;
let effect = null;
let poseRevision = 0;
let startClock = 0;
let pauseClock = 0;

window.__GA_ART_STAGE__ = () => ({
  scene: 'quay-petri-dispatch',
  subjects: actor ? [{ ...actor, layer: ui.signals }] : [],
});

window.__GA_LIFE__ = () => ({
  version: 1,
  actors: actor ? [{
    id: actor.id,
    role: 'npc',
    x: actor.root.x,
    y: actor.face.top + 6,
    height: actor.height,
    pose: actor.pose,
    state: actor.lifeState,
    revision: poseRevision,
    action: effect?.id ?? null,
  }] : [],
});

window.__GA__ = G;
window.__GA_READY__ = false;

function t(key, vars = {}) {
  const template = copy[lang]?.[key] ?? copy.en?.[key] ?? key;
  return String(template).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

function actionLabel(action, v) {
  const { id } = action;
  if (id.startsWith('toggle-')) {
    const tId = id.slice('toggle-'.length);
    const on = v.selectedTransitions.includes(tId);
    return t(on ? 'toggleGateOn' : 'toggleGate', { t: tId });
  }
  if (id.startsWith('fire-')) {
    return t('fireGate', { t: id.slice('fire-'.length) });
  }
  if (id.startsWith('dial-')) {
    const pId = id.slice('dial-'.length);
    const idx = v.net.places.findIndex((p) => p.id === pId);
    return t('dialPlace', { p: pId, val: v.dialTuple[idx] ?? 0 });
  }
  if (id.startsWith('node-')) {
    const idx = Number(id.slice('node-'.length));
    const state = v.graphNodes[idx]?.key ?? `s${idx}`;
    const on = v.selectedNodes.includes(idx);
    return t(on ? 'nodeTagOn' : 'nodeTag', { state });
  }
  if (id === 'count-cycle') {
    return t('countBtn', { count: v.countGuess });
  }
  if (id.startsWith('part-')) {
    const part = v.parts.find((p) => p.id === id);
    const label = lang === 'zh-CN' ? part?.labelZh : part?.labelEn;
    const on = v.selectedParts.includes(id);
    return on ? `${label} ✓` : label || id;
  }
  if (id.startsWith('opt-')) {
    const opt = v.options.find((o) => o.id === id);
    const label = lang === 'zh-CN' ? opt?.labelZh : opt?.labelEn;
    const on = v.selectedOptions.includes(id);
    return on ? `${label} ✓` : label || id;
  }
  return t(id);
}

function isActionSelected(action, v) {
  const { id } = action;
  if (id.startsWith('toggle-')) return v.selectedTransitions.includes(id.slice('toggle-'.length));
  if (id.startsWith('node-')) return v.selectedNodes.includes(Number(id.slice('node-'.length)));
  if (id.startsWith('part-')) return v.selectedParts.includes(id);
  if (id.startsWith('opt-')) return v.selectedOptions.includes(id);
  return false;
}

function createActionButton(action, v, isWorldObject) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ga-button' + (isWorldObject ? ' world-act' : ' op-act');
  btn.dataset.gaAction = action.id;
  const selected = isActionSelected(action, v);
  if (selected) btn.dataset.selected = 'true';
  if (action.id === 'commit') btn.dataset.primary = 'true';
  if (action.id === 'wait') btn.title = t('waitIntro');
  if (isWorldObject) {
    btn.dataset.gaWorldObject = action.id;
    btn.setAttribute('aria-describedby', 'board-description');
  }
  btn.append(actionIconSvg(action.id, selected));
  const span = document.createElement('span');
  span.textContent = actionLabel(action, v);
  btn.append(span);
  btn.onclick = () => triggerAction(action.id);
  return btn;
}

function triggerAction(id) {
  if (paused || G.status() !== 'playing') return;
  if (G.step(id)) {
    if (!muted) {
      const cue = G.status() === 'won' ? 'won' : kernel.S.lastRuleOk ? 'good' : 'miss';
      playCue(cue, 'triangle');
    }
  }
}

function updateHintBanner(S) {
  const playing = G.status() === 'playing';
  ui.hint.setAttribute('aria-expanded', String(hintTier > 0));
  ui.hint.textContent = t(hintTier === 3 ? 'hintClose' : hintTier > 0 ? 'hintMore' : 'hint');
  if (!hintTier || !playing) {
    ui['hint-note'].hidden = true;
    return null;
  }
  const info = rulesView.hint(S);
  ui['hint-note'].hidden = false;
  if (hintTier === 1) ui['hint-note'].textContent = t('hint_where', info);
  else if (hintTier === 2) ui['hint-note'].textContent = t('hint_rule', info);
  else ui['hint-note'].textContent = t('hint_how', info);
  return info.focus;
}

function drawForeground() {
  if (!layout) return;
  const now = paused ? pauseClock : playTime();
  const age = reduced.matches || !effect ? 2500 : Math.max(0, now - effect.at);
  const time = reduced.matches ? 0 : Math.max(0, (now - startClock) / 1000);
  fgCtx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
  fgCtx.clearRect(0, 0, layout.w, layout.h);
  actor = paintSignalsAndCast(fgCtx, layout, {
    time,
    age,
    effect,
    reduced: reduced.matches,
    examMode,
    status: G.status(),
  });
}

function redraw() {
  const S = kernel.S;
  const v = rulesView.project(S);
  const status = G.status();
  const playing = status === 'playing';
  const won = status === 'won';

  const isChoiceGrid = v.mode === 'inspector-mcq' || v.mode === 'single-choice' || v.mode === 'multi-choice';
  document.body.classList.toggle('mcq-mode', isChoiceGrid);
  document.documentElement.lang = lang;
  document.documentElement.dataset.exam = examMode ? 'on' : 'off';
  document.title = t('title');

  $('.subtitle').textContent = t('subtitle');
  $('#mast h1').textContent = t('title');
  $('.goal').textContent = t('goal');
  ui['exam-view'].textContent = t(examMode ? 'examOn' : 'examOff');
  ui['exam-view'].setAttribute('aria-pressed', String(examMode));
  ui.locale.textContent = t('language');
  ui.sound.textContent = t(muted ? 'sound' : 'mute');
  ui.sound.setAttribute('aria-pressed', String(!muted));
  ui.pause.textContent = t('pause');
  ui.pause.disabled = !playing;
  $('#menu h2').textContent = t('paused');
  ui.resume.textContent = t('resume');
  ui.reset.textContent = t('restart');

  let tupleDisplay = v.tupleText;
  if (v.mode === 'predict-fire') {
    tupleDisplay += ` | ${t('predPrefix')}: (${v.dialTuple.join(',')})`;
  }
  ui['tuple-bar'].textContent = tupleDisplay;

  ui.stats.replaceChildren();
  const badges = [
    t('levelBadge', { level: Math.min(8, v.level + 1), total: v.totalLevels }),
    t('safetyBadge', { cur: v.integrity, max: v.maxIntegrity }),
    t('scoreBadge', { score: v.score }),
  ];
  if (v.mode === 'inspector-mcq') {
    badges.push(t('clockBadge', { sec: v.inspectorClock }));
  }
  for (const text of badges) {
    const chip = document.createElement('span');
    chip.className = 'measure';
    chip.textContent = text;
    ui.stats.append(chip);
  }

  const promptText = v.mode === 'inspector-mcq'
    ? (lang === 'zh-CN' ? v.stemZh : v.stemEn)
    : t(v.promptKey);
  ui['stage-prompt'].textContent = promptText;
  ui['stage-prompt'].hidden = !playing;

  const hintFocus = updateHintBanner(S);
  const showFeedback = playing && !hintTier && S.feedbackKey && S.feedbackKey !== 'feedback_welcome';
  document.body.classList.toggle('rule-error-shown', Boolean(showFeedback && !S.lastRuleOk));
  document.body.classList.toggle('hint-shown', Boolean(hintTier > 0 && playing));
  ui.news.hidden = !showFeedback;
  ui.news.dataset.tone = S.lastRuleOk ? 'success' : 'danger';
  ui.news.textContent = showFeedback ? t(S.feedbackKey, S.feedbackVars) : '';

  ui.objects.replaceChildren();
  ui.operation.replaceChildren();
  ui.objects.classList.toggle('mcq-list', isChoiceGrid);

  if (playing) {
    const legal = G.legalActions();
    for (const act of legal) {
      if (act.id === 'undo' || act.id === 'wait') {
        ui.operation.append(createActionButton(act, v, false));
        if (act.id === 'wait' && S.stageIndex === 0 && S.turn === 0) {
          const waitNote = document.createElement('span');
          waitNote.id = 'wait-note';
          waitNote.textContent = t('waitIntro');
          ui.operation.append(waitNote);
        }
      } else {
        ui.objects.append(createActionButton(act, v, true));
      }
    }
  }

  ui.workbar.hidden = !playing;
  ui.objects.hidden = !playing;
  ui.end.hidden = playing;
  ui.menu.hidden = !paused;

  if (!playing) {
    ui['end-title'].textContent = t(won ? 'win' : 'loss');
    ui['end-cause'].textContent = won
      ? t('winReason')
      : t('lossReason', { rule: S.violatedRule || 'R1' });
    ui.tally.textContent = t('tally', {
      score: S.score,
      level: Math.min(8, v.level + 1),
      mistakes: S.mistakes,
    });
    ui.restart.textContent = t('repeat');
    ui['new-layout'].textContent = t('nextSeed');
  }

  ui['board-description'].textContent = `${t('boardSummary')} ${v.tupleText}`;

  const stageBox = ui.stage.getBoundingClientRect();
  const topBox = ui['top-band'].getBoundingClientRect();
  const bottomBox = ui['bottom-band'].getBoundingClientRect();
  const dpr = devicePixelRatio || 1;
  for (const c of [ui.bench, ui.signals]) {
    const pw = Math.max(1, Math.round(stageBox.width * dpr));
    const ph = Math.max(1, Math.round(stageBox.height * dpr));
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
  }
  const marginX = stageBox.width < 720 ? 10 : 18;
  const openTop = Math.max(64, topBox.bottom - stageBox.top + 8);
  const openBottom = playing
    ? Math.max(openTop + 96, bottomBox.top - stageBox.top - 8)
    : stageBox.height - 16;
  layout = computeBoardLayout(stageBox.width, stageBox.height, {
    left: marginX,
    top: openTop,
    width: stageBox.width - marginX * 2,
    height: openBottom - openTop,
  });
  layout.dpr = dpr;

  bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paintPetriBoard(bgCtx, layout, v, {
    lang,
    examMode,
    status,
    hintFocus,
    turn: S.turn,
    lastRuleOk: S.lastRuleOk,
  });
  drawForeground();
}

function restartRun(nextSeed = seed) {
  seed = (nextSeed >>> 0) || 1;
  paused = false;
  hintTier = 0;
  G.reset(seed);
}

kernel.on((event, action) => {
  hintTier = 0;
  if (event === 'step') {
    poseRevision += 1;
    effect = { at: playTime(), ok: kernel.S.lastRuleOk, id: action?.id ?? '' };
  } else {
    effect = null;
    startClock = playTime();
    if (event === 'reset') {
      paused = false;
      guideStep = 0;
    }
  }
  document.body.classList.toggle('past-tutorial', kernel.S.turn > 2);
  redraw();
  if (event === 'reset') guide?.start();
  else if (event === 'step') {
    if (guide?.actionApplied(action.id)) guideStep += 1;
    if (kernel.S.turn > 2 && guideStep < presentation.tutorial.steps.length) guide?.skip();
  }
});

ui.signals.addEventListener('click', (ev) => {
  if (paused || G.status() !== 'playing' || document.documentElement.dataset.gaState === 'ready') return;
  const stageBox = ui.stage.getBoundingClientRect();
  const hit = hitTestBoard(layout, ev.clientX - stageBox.left, ev.clientY - stageBox.top);
  if (!hit) return;
  const legal = new Set(G.legalActions().map((a) => a.id));
  if (hit.kind === 'transition') {
    if (legal.has(`toggle-${hit.id}`)) triggerAction(`toggle-${hit.id}`);
    else if (legal.has(`fire-${hit.id}`)) triggerAction(`fire-${hit.id}`);
  } else if (hit.kind === 'place') {
    if (legal.has(`dial-${hit.id}`)) triggerAction(`dial-${hit.id}`);
  }
});

ui['exam-view'].onclick = () => {
  examMode = !examMode;
  if (examMode) query.set('exam', '1');
  else query.delete('exam');
  history.replaceState(null, '', query.toString() ? '?' + query : location.pathname);
  redraw();
};

ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  redraw();
  guide?.setStrings(copy[lang]);
};

ui.sound.onclick = () => {
  muted = !muted;
  if (!muted) playCue('good', 'triangle');
  redraw();
};

ui.hint.onclick = () => {
  hintTier = (hintTier + 1) % 4;
  redraw();
};

ui.restart.onclick = ui.reset.onclick = () => {
  restartRun(seed);
};

ui['new-layout'].onclick = () => {
  const next = ((seed + 1) >>> 0) || 1;
  query.set('seed', String(next));
  history.replaceState(null, '', '?' + query);
  restartRun(next);
};

window.addEventListener('resize', redraw);
reduced.addEventListener('change', redraw);

function tickFrame() {
  if (!paused && !document.hidden && !reduced.matches) drawForeground();
  requestAnimationFrame(tickFrame);
}

for (const locale of ['en', 'zh-CN']) {
  const res = await fetch(`./i18n/${locale}.json`);
  if (!res.ok) throw new Error(`Failed to load locale ${locale}`);
  copy[locale] = await res.json();
}
restartRun(seed);
guide = createTutorial({
  script: presentation.tutorial,
  strings: copy[lang],
  onReplay: () => restartRun(seed),
});
const tutorialControls = document.querySelector('.ga-tutorial__controls');
if (tutorialControls && ui.settings) {
  ui.settings.append(tutorialControls);
  tutorialControls.addEventListener('click', () => requestAnimationFrame(redraw));
}
redraw();
window.__GA_READY__ = true;
performance.mark('ga:first-playable-frame');
requestAnimationFrame(tickFrame);
