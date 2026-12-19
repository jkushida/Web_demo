'use strict';

const presets = {
  textbook: 'You say goodbye and I say hello.',
  music: 'I like music. You like movies.',
};
const state = { model: null, selected: 1 };
const $ = (id) => document.getElementById(id);
const fmt = (value) => value.toFixed(3);

function createSvg(name, attrs, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderTimeline() {
  const { tokens } = state.model;
  const timeline = $('timeline');
  timeline.replaceChildren();
  tokens.forEach((token, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `token${index === state.selected ? ' selected' : ''}${index < state.selected ? ' past' : ''}${index === state.selected + 1 ? ' target' : ''}`;
    button.disabled = index === tokens.length - 1;
    button.setAttribute('aria-pressed', String(index === state.selected));
    button.setAttribute('aria-label', index === tokens.length - 1 ? `${token}、最後の語` : `位置${index + 1}、${token}、選択`);
    const word = document.createElement('span');
    word.textContent = token;
    const position = document.createElement('small');
    position.textContent = index === state.selected ? '現在の入力' : index === state.selected + 1 ? '次語の正解' : `${index + 1}語目`;
    button.append(word, position);
    if (!button.disabled) button.addEventListener('click', () => { state.selected = index; render(); timeline.children[index].focus({ preventScroll: true }); });
    timeline.append(button);
  });
  const current = timeline.children[state.selected];
  if (current.offsetLeft < timeline.scrollLeft || current.offsetLeft + current.offsetWidth > timeline.scrollLeft + timeline.clientWidth) {
    timeline.scrollLeft = current.offsetLeft - (timeline.clientWidth - current.offsetWidth) / 2;
  }
}

function appendPhrase(target, pieces) {
  target.replaceChildren();
  pieces.forEach(([value, className], index) => {
    if (index) target.append(document.createTextNode(' '));
    const span = document.createElement('span');
    span.className = className || '';
    span.textContent = value;
    target.append(span);
  });
}

function renderComparison(step) {
  const { tokens } = state.model;
  const t = state.selected;
  if (t === 0) {
    $('cbow-pair').textContent = '左右1語の文脈がまだない';
    $('cbow-note').textContent = '通常CBOWの学習例は、左右に語がある位置から作る。';
  } else {
    appendPhrase($('cbow-pair'), [[tokens[t - 1], 'input'], ['＋'], [tokens[t + 1], 'input'], ['→'], [tokens[t], 'answer']]);
    $('cbow-note').textContent = `位置${t + 1}の中央語「${tokens[t]}」が正解。左右の語を平均して予測する。`;
  }
  appendPhrase($('rnn-pair'), [[tokens.slice(0, t + 1).join(' '), 'input'], ['→'], [tokens[t + 1], 'answer']]);
  $('rnn-note').textContent = `現在の入力は「${tokens[t]}」。左から読んだ状態 hₜ から「${tokens[t + 1]}」を予測する。`;
  $('step-label').textContent = `時刻 ${t + 1} / ${state.model.ids.length - 1}`;
  $('step-loss').replaceChildren();
  $('step-loss').append(document.createTextNode(`正解「${tokens[t + 1]}」の確率 ${fmt(step.probabilities[step.target])} ／ 損失 −ln(P) = `));
  const loss = document.createElement('b');
  loss.textContent = fmt(step.loss);
  $('step-loss').append(loss);
}

function renderState(forward) {
  const step = forward.steps[state.selected];
  const values = $('hidden-values');
  values.replaceChildren();
  step.h.forEach((value, index) => {
    const before = document.createElement('span');
    before.textContent = `h${index + 1}  ${fmt(step.previous[index])}`;
    const after = document.createElement('span');
    after.className = 'new';
    after.textContent = `h${index + 1}  ${fmt(value)}`;
    values.append(before, after);
  });
  const tokens = state.model.tokens;
  const currentWord = tokens[state.selected];
  const other = forward.steps.findIndex((item, index) => index !== state.selected && tokens[index] === currentWord);
  if (other < 0) $('repeated-word').textContent = '各時刻で同じ重みを使い、前の状態を次へ渡す。';
  else {
    const distance = Math.hypot(...step.h.map((value, index) => value - forward.steps[other].h[index]));
    $('repeated-word').textContent = `同じ「${currentWord}」でも位置${other + 1}とは前の文脈が違う。状態の距離: ${fmt(distance)}`;
  }
  const probabilityRows = $('probabilities');
  probabilityRows.replaceChildren();
  state.model.vocab.forEach((word, index) => {
    const row = document.createElement('div');
    row.className = `probability${index === step.target ? ' correct' : ''}`;
    const name = document.createElement('span');
    name.className = 'word';
    name.textContent = word;
    const track = document.createElement('span');
    track.className = 'track';
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.style.width = `${step.probabilities[index] * 100}%`;
    track.append(bar);
    const percent = document.createElement('span');
    percent.className = 'value';
    percent.textContent = `${(step.probabilities[index] * 100).toFixed(1)}%`;
    row.append(name, track, percent);
    probabilityRows.append(row);
  });
}

function renderHistory() {
  const chart = $('loss-chart');
  chart.replaceChildren();
  const history = state.model.history;
  const width = Math.max(260, chart.clientWidth), right = width - 12;
  chart.setAttribute('viewBox', `0 0 ${width} 105`);
  const end = history.at(-1)[0];
  const maxLoss = Math.max(0.1, ...history.map(([, loss]) => loss * 1.05));
  chart.append(createSvg('line', { x1: 38, y1: 87, x2: right, y2: 87, stroke: '#aabbb8', 'stroke-width': 1 }));
  chart.append(createSvg('text', { x: 4, y: 14, fill: '#566968', 'font-size': 12 }, fmt(maxLoss)));
  chart.append(createSvg('text', { x: 38, y: 101, fill: '#566968', 'font-size': 12 }, '0'));
  chart.append(createSvg('text', { x: right, y: 101, fill: '#566968', 'font-size': 12, 'text-anchor': 'end' }, `${end}回`));
  const stride = Math.max(1, Math.floor(history.length / 350));
  const sampled = history.filter((_, index) => index % stride === 0);
  if (sampled.at(-1) !== history.at(-1)) sampled.push(history.at(-1));
  const points = sampled.map(([epoch, loss]) => `${38 + (end ? epoch / end : 0) * (right - 38)},${87 - loss / maxLoss * 76}`).join(' ');
  chart.append(createSvg('polyline', { points, fill: 'none', stroke: '#b85b1b', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const [lastEpoch, lastLoss] = history.at(-1);
  chart.append(createSvg('circle', { cx: 38 + (end ? lastEpoch / end : 0) * (right - 38), cy: 87 - lastLoss / maxLoss * 76, r: 4, fill: '#b85b1b' }));
}

function renderTable(forward) {
  const body = $('step-rows');
  body.replaceChildren();
  forward.steps.forEach((step, index) => {
    const row = body.insertRow();
    if (index === state.selected) row.className = 'selected';
    row.tabIndex = 0;
    const predicted = step.probabilities.reduce((best, value, word) => value > step.probabilities[best] ? word : best, 0);
    [String(index + 1), state.model.tokens[index], state.model.tokens[index + 1], state.model.vocab[predicted], `${(step.probabilities[step.target] * 100).toFixed(1)}%`].forEach((value) => { row.insertCell().textContent = value; });
    const choose = () => { state.selected = index; render(); $('step-label').scrollIntoView({ block: 'nearest' }); };
    row.addEventListener('click', choose);
    row.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } });
  });
}

function render() {
  const forward = state.model.forward();
  $('epoch').textContent = `${state.model.epoch}回`;
  $('mean-loss').textContent = fmt(forward.loss);
  $('train-one').disabled = state.model.epoch >= 5000;
  $('train-hundred').disabled = state.model.epoch >= 4901;
  renderTimeline();
  renderComparison(forward.steps[state.selected]);
  renderState(forward);
  renderHistory();
  renderTable(forward);
}

function reset() {
  state.model = new RnnlmCore.TinyRnnlm(presets[$('example').value]);
  state.selected = 1;
  render();
}

function init() {
  $('example').addEventListener('change', reset);
  $('reset').addEventListener('click', reset);
  $('learning-rate').addEventListener('input', () => { $('rate-value').textContent = Number($('learning-rate').value).toFixed(2); });
  for (const [id, count] of [['train-one', 1], ['train-hundred', 100]]) {
    $(id).addEventListener('click', () => { state.model.train(count, Number($('learning-rate').value)); render(); });
  }
  reset();
  window.addEventListener('resize', () => { renderTimeline(); renderHistory(); });
  if (window.lucide) lucide.createIcons();
}

window.addEventListener('DOMContentLoaded', init);
