'use strict';

const examples = {
  main: {
    tokens: ['名桜', '大学', 'は', '沖縄', '県', '名護', '市', 'で', '2026', '年', '4', '月', '1', '日', 'に', '説明会', 'を', '行う', '。'],
    initial: [['名桜大学', 'ORG'], ['沖縄県名護市', 'LOC'], ['2026年4月1日', 'DATE']],
    org: '名桜大学',
  },
  alias: {
    tokens: ['名桜', '大', 'は', '名護', '市', 'で', '2026', '年', '4', '月', '1', '日', 'に', '説明会', 'を', '行う', '。'],
    initial: [['名桜大', 'ORG'], ['名護市', 'LOC'], ['2026年4月1日', 'DATE']],
    org: '名桜大',
  },
};

const labels = { ORG: '組織', LOC: '場所', DATE: '日付' };
const state = { key: 'main', selection: null, anchor: null, priority: 'percent', annotations: {} };
const $ = (id) => document.getElementById(id);

function offsets(tokens) {
  const result = [0];
  for (const token of tokens) result.push(result[result.length - 1] + token.length);
  return result;
}

function initialAnnotations(key) {
  const { tokens, initial } = examples[key];
  const text = tokens.join('');
  const positions = offsets(tokens);
  return initial.map(([surface, label]) => {
    const start = text.indexOf(surface);
    const end = start + surface.length;
    const startToken = positions.indexOf(start);
    const endToken = positions.indexOf(end);
    if (start < 0 || startToken < 0 || endToken < 0) throw new Error(`教材の語境界が不一致: ${surface}`);
    return { start: startToken, end: endToken, label };
  });
}

function current() {
  return { ...examples[state.key], positions: offsets(examples[state.key].tokens), annotations: state.annotations[state.key] };
}

function surface(start, end) {
  return examples[state.key].tokens.slice(start, end).join('');
}

function setFeedback(message = '') { $('feedback').textContent = message; }

function selectRange(start, end) {
  state.selection = { start, end };
  state.anchor = null;
  setFeedback();
  renderSpans();
}

function renderSpans() {
  const { tokens, positions, annotations } = current();
  const container = $('tokens');
  container.replaceChildren();
  tokens.forEach((token, index) => {
    const entity = annotations.find((item) => item.start <= index && index < item.end);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `token${entity ? ` ${entity.label.toLowerCase()}` : ''}${state.selection && state.selection.start <= index && index < state.selection.end ? ' selected' : ''}`;
    button.textContent = token;
    button.title = `${token} [${positions[index]}, ${positions[index + 1]})`;
    button.setAttribute('aria-label', `${token}、文字位置${positions[index]}から${positions[index + 1]}`);
    button.addEventListener('click', () => {
      if (state.anchor === null) {
        state.anchor = index;
        state.selection = { start: index, end: index + 1 };
      } else {
        state.selection = { start: Math.min(state.anchor, index), end: Math.max(state.anchor, index) + 1 };
        state.anchor = null;
      }
      setFeedback();
      renderSpans();
      container.children[index].focus();
    });
    container.append(button);
  });

  const selection = state.selection;
  $('selection').replaceChildren();
  const selectedWord = document.createElement('b');
  const selectedOffsets = document.createElement('small');
  selectedWord.textContent = selection ? surface(selection.start, selection.end) : '未選択';
  selectedOffsets.textContent = selection
    ? `[${positions[selection.start]}, ${positions[selection.end]}) · ${labels[annotations.find((item) => item.start === selection.start && item.end === selection.end)?.label] || 'ラベルなし'}`
    : '範囲を選ぶ';
  $('selection').append(selectedWord, selectedOffsets);

  const rows = $('span-rows');
  rows.replaceChildren();
  if (!annotations.length) {
    const row = rows.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 3;
    cell.className = 'empty';
    cell.textContent = 'ラベルはまだない';
  }
  [...annotations].sort((a, b) => a.start - b.start).forEach((item) => {
    const row = rows.insertRow();
    row.className = `selectable${selection?.start === item.start && selection?.end === item.end ? ' selected' : ''}`;
    row.tabIndex = 0;
    row.setAttribute('aria-label', `${surface(item.start, item.end)}、${labels[item.label]}`);
    const word = row.insertCell();
    word.textContent = surface(item.start, item.end);
    const type = row.insertCell();
    const tag = document.createElement('span');
    tag.className = `tag ${item.label.toLowerCase()}`;
    tag.textContent = `${item.label} ${labels[item.label]}`;
    type.append(tag);
    row.insertCell().textContent = `[${positions[item.start]}, ${positions[item.end]})`;
    row.addEventListener('click', () => selectRange(item.start, item.end));
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectRange(item.start, item.end); }
    });
  });

  const bio = $('bio');
  bio.replaceChildren();
  tokens.forEach((token, index) => {
    const entity = annotations.find((item) => item.start <= index && index < item.end);
    const item = document.createElement('div');
    item.className = `bio-item${entity ? ` ${entity.label.toLowerCase()}` : ''}`;
    const word = document.createElement('b');
    word.textContent = token;
    const tag = document.createElement('small');
    tag.textContent = entity ? `${index === entity.start ? 'B' : 'I'}-${entity.label}` : 'O';
    item.append(word, tag);
    bio.append(item);
  });
  $('sentence-hint').textContent = `原文は${positions[positions.length - 1]}文字。開始位置は含み、終了位置は含まない。`;
}

function applyLabel(label) {
  const selection = state.selection;
  if (!selection) { setFeedback('範囲を選択してください。'); return; }
  const annotations = state.annotations[state.key];
  const overlap = annotations.find((item) => selection.start < item.end && item.start < selection.end && (item.start !== selection.start || item.end !== selection.end));
  if (overlap) {
    setFeedback(`「${surface(overlap.start, overlap.end)}」と範囲が重なります。既存の行を選んで外してください。`);
    return;
  }
  const existing = annotations.find((item) => item.start === selection.start && item.end === selection.end);
  if (existing) existing.label = label;
  else annotations.push({ ...selection, label });
  state.anchor = null;
  setFeedback();
  renderSpans();
}

function removeLabel() {
  const selection = state.selection;
  if (!selection) { setFeedback('範囲を選択してください。'); return; }
  const annotations = state.annotations[state.key];
  const index = annotations.findIndex((item) => item.start <= selection.start && selection.end <= item.end);
  if (index < 0) { setFeedback('この範囲にはラベルがありません。'); return; }
  annotations.splice(index, 1);
  state.anchor = null;
  setFeedback();
  renderSpans();
}

function renderOverlap() {
  const source = '前年比12.5%増、350000人。';
  const candidates = [
    { text: '12.5%', label: '割合', priority: 'percent' },
    { text: '12.5', label: '数値', priority: 'number' },
    { text: '350000', label: '数値', priority: 'number' },
  ].map((item) => ({ ...item, start: source.indexOf(item.text), end: source.indexOf(item.text) + item.text.length }));
  const ordered = [...candidates].sort((a, b) => (a.priority === state.priority ? -1 : 1) - (b.priority === state.priority ? -1 : 1) || a.start - b.start);
  const accepted = [];
  ordered.forEach((item) => {
    item.accepted = !accepted.some((other) => item.start < other.end && other.start < item.end);
    if (item.accepted) accepted.push(item);
  });
  const preview = $('overlap-source');
  preview.replaceChildren();
  let cursor = 0;
  [...accepted].sort((a, b) => a.start - b.start).forEach((item) => {
    preview.append(document.createTextNode(source.slice(cursor, item.start)));
    const mark = document.createElement('mark');
    mark.className = item.priority;
    mark.textContent = source.slice(item.start, item.end);
    preview.append(mark);
    cursor = item.end;
  });
  preview.append(document.createTextNode(source.slice(cursor)));
  const rows = $('candidate-rows');
  rows.replaceChildren();
  candidates.forEach((item) => {
    const row = rows.insertRow();
    row.insertCell().textContent = item.text;
    row.insertCell().textContent = item.label;
    row.insertCell().textContent = `[${item.start}, ${item.end})`;
    const decision = row.insertCell();
    decision.className = `decision ${item.accepted ? 'accepted' : 'rejected'}`;
    decision.textContent = item.accepted ? '採用' : '除外（重複）';
  });
  $('overlap-summary').textContent = state.priority === 'percent'
    ? '割合を先に採用すると「12.5%」が残り、内側の「12.5」は除外される。「350000」は別の範囲なので採用。'
    : '数値を先に採用すると「12.5」が残り、重なる「12.5%」は除外される。優先順を決めずに同じ文字へ二重にラベルを付けない。';
}

function setTab(name) {
  document.querySelectorAll('[role="tab"]').forEach((tab) => {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
    tab.tabIndex = tab.dataset.tab === name ? 0 : -1;
  });
  document.querySelectorAll('[role="tabpanel"]').forEach((panel) => { panel.hidden = panel.id !== `panel-${name}`; });
}

function init() {
  Object.keys(examples).forEach((key) => { state.annotations[key] = initialAnnotations(key); });
  state.selection = { start: 0, end: 2 };
  renderSpans();
  renderOverlap();
  $('example').addEventListener('change', (event) => {
    state.key = event.target.value;
    state.selection = { start: 0, end: 2 };
    state.anchor = null;
    $('id-surface').textContent = examples[state.key].org;
    setFeedback();
    renderSpans();
  });
  document.querySelectorAll('[data-label]').forEach((button) => button.addEventListener('click', () => applyLabel(button.dataset.label)));
  $('remove').addEventListener('click', removeLabel);
  $('reset').addEventListener('click', () => {
    state.annotations[state.key] = initialAnnotations(state.key);
    state.selection = { start: 0, end: 2 };
    state.anchor = null;
    setFeedback();
    renderSpans();
  });
  document.querySelectorAll('[role="tab"]').forEach((tab) => {
    tab.addEventListener('click', () => setTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      const next = tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      setTab(next.dataset.tab);
      next.focus();
    });
  });
  document.querySelectorAll('[data-priority]').forEach((button) => button.addEventListener('click', () => {
    state.priority = button.dataset.priority;
    document.querySelectorAll('[data-priority]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    renderOverlap();
  }));
  if (window.lucide) lucide.createIcons();
}

window.addEventListener('DOMContentLoaded', init);
