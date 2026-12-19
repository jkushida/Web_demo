'use strict';

// Model spans below are transcribed from the saved output of the Week 6 GiNZA notebook.
const examples = {
  campus: {
    tokens: ['名桜', '大学', 'は', '沖縄', '県', '名護', '市', 'で', '2026', '年', '4', '月', '1', '日', 'に', '説明会', 'を', '行う', '。'],
    manual: [['名桜大学', 'ORG'], ['沖縄県名護市', 'LOC'], ['2026年4月1日', 'DATE']],
    model: [['名桜大学', 'Person'], ['沖縄県名護市', 'Province'], ['2026年4月1日', 'Date']],
    note: '日付は両方で見つかる。ルールは大学名・地名を見逃し、保存済みモデル出力は「名桜大学」をPersonと推定した。',
  },
  tomorrow: {
    tokens: ['明日', '、', '名護', '市', 'で', '花火', '大会', 'が', '開かれる', '。'],
    manual: [['明日', 'DATE'], ['名護市', 'LOC']],
    model: [['名護市', 'Province']],
    note: '「明日」は日付を指すが、年月日の形には合わない。この保存済みモデル出力でも「明日」は抽出されていない。',
  },
  contact: {
    tokens: ['問い合わせ', 'は', ' ', 'info@example.ac.jp', '、', '電話', 'は', ' ', '0980-', '51-1000', ' ', 'である', '。'],
    manual: [['info@example.ac.jp', 'MAIL'], ['0980-51-1000', 'TEL']],
    model: [['0980-', 'Age']],
    note: '定型的なメール・電話番号はルールで取り出せる。保存済みモデル出力では電話番号の一部「0980-」をAgeと誤分類した。',
  },
  release: {
    tokens: ['2026', '年', '4', '月', '1', '日', '、', '名桜', '大学', 'は', '観光', '分野', 'の', 'AI', '活用', 'に', 'ついて', '発表', 'した', '。'],
    manual: [['2026年4月1日', 'DATE'], ['名桜大学', 'ORG']],
    model: [['2026年4月1日', 'Date'], ['名桜大学', 'Government']],
    note: '同じ「名桜大学」でも、この文の保存済みモデル出力ではGovernmentと推定した。モデルのラベルは文脈で変わり得る。',
  },
};

const ruleDefinitions = [
  { label: 'URL', name: 'URL', hint: 'http(s)://…', pattern: /https?:\/\/[^\s、。<>「」]+/g },
  { label: 'MAIL', name: 'メール', hint: '名前@ドメイン', pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { label: 'TEL', name: '電話', hint: '数字-数字-4桁', pattern: /\d{2,4}-\d{2,4}-\d{4}/g },
  { label: 'DATE', name: '日付', hint: 'YYYY年M月D日', pattern: /\d{4}年\d{1,2}月\d{1,2}日/g },
  { label: 'PERCENT', name: '割合', hint: '数値%', pattern: /\d+(?:\.\d+)?\s*%/g },
  { label: 'NUMBER', name: '数値', hint: '整数・小数', pattern: /\d+(?:\.\d+)?/g },
];

const state = { example: 'campus', method: 'rule', enabled: new Set(ruleDefinitions.map((rule) => rule.label)) };
const $ = (id) => document.getElementById(id);

function source(example) { return example.tokens.join(''); }

function locate(text, entries) {
  return entries.map(([surface, label]) => {
    const start = text.indexOf(surface);
    if (start < 0) throw new Error(`保存済み例文に表現がない: ${surface}`);
    return { start, end: start + surface.length, label };
  });
}

function ruleMatches(text) {
  const accepted = [];
  for (const rule of ruleDefinitions) {
    if (!state.enabled.has(rule.label)) continue;
    for (const match of text.matchAll(rule.pattern)) {
      const candidate = { start: match.index, end: match.index + match[0].length, label: rule.label };
      if (!accepted.some((item) => candidate.start < item.end && item.start < candidate.end)) accepted.push(candidate);
    }
  }
  return accepted.sort((a, b) => a.start - b.start);
}

function spansFor(example, method) {
  const text = source(example);
  if (method === 'rule') return ruleMatches(text);
  return locate(text, method === 'human' ? example.manual : example.model);
}

function labelClass(label) {
  if (label === 'ORG') return 'org';
  if (label === 'LOC' || label === 'Province') return 'loc';
  if (label === 'DATE' || label === 'Date') return 'date';
  if (label === 'Person' || label === 'Government' || label === 'Age') return 'error';
  return 'contact';
}

function highlightedSentence(target, text, spans) {
  target.replaceChildren();
  let cursor = 0;
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    target.append(document.createTextNode(text.slice(cursor, span.start)));
    const marked = document.createElement('mark');
    marked.className = `highlight ${labelClass(span.label)}`;
    marked.title = `${text.slice(span.start, span.end)}: ${span.label}`;
    marked.textContent = text.slice(span.start, span.end);
    target.append(marked);
    cursor = span.end;
  }
  target.append(document.createTextNode(text.slice(cursor)));
}

function renderComparison() {
  const example = examples[state.example];
  const text = source(example);
  const rows = $('method-rows');
  rows.replaceChildren();
  const methods = [
    { id: 'rule', name: 'ルール', sub: '実際に照合' },
    { id: 'human', name: '人手', sub: '教材用の判断' },
    { id: 'model', name: 'GiNZA', sub: '保存済み出力' },
  ];
  methods.forEach((method) => {
    const spans = spansFor(example, method.id);
    const row = document.createElement('button');
    row.className = 'method-row';
    row.type = 'button';
    row.dataset.method = method.id;
    row.setAttribute('aria-pressed', String(state.method === method.id));
    const name = document.createElement('span');
    name.className = 'method-name';
    name.textContent = method.name;
    const sub = document.createElement('small');
    sub.textContent = method.sub;
    name.append(sub);
    const sentence = document.createElement('span');
    sentence.className = 'method-sentence';
    highlightedSentence(sentence, text, spans);
    const count = document.createElement('span');
    count.className = 'method-count';
    count.textContent = `${spans.length}件`;
    row.append(name, sentence, count);
    row.addEventListener('click', () => { state.method = method.id; renderComparison(); });
    rows.append(row);
  });
  $('source-length').textContent = `${text.length}文字`;
  $('case-note').textContent = example.note;
  renderDetails(example);
}

function tokenOffsets(tokens) {
  const result = [0];
  for (const token of tokens) result.push(result[result.length - 1] + token.length);
  return result;
}

function renderDetails(example) {
  const text = source(example);
  const spans = spansFor(example, state.method);
  const titles = { rule: 'ルールが見つけた範囲', human: '人が付けた範囲', model: 'GiNZAが推定した範囲' };
  $('detail-title').textContent = titles[state.method];
  $('detail-count').textContent = `${spans.length}件`;
  const rows = $('span-rows');
  rows.replaceChildren();
  if (!spans.length) {
    const row = rows.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 3;
    cell.className = 'empty';
    cell.textContent = '該当する範囲はない';
  }
  spans.forEach((span) => {
    const row = rows.insertRow();
    row.insertCell().textContent = text.slice(span.start, span.end);
    const label = document.createElement('span');
    label.className = `tag ${labelClass(span.label)}`;
    label.textContent = span.label;
    row.insertCell().append(label);
    row.insertCell().textContent = `[${span.start}, ${span.end})`;
  });
  const usedRules = state.method === 'rule'
    ? [...new Set(spans.map((span) => span.label))].map((label) => {
      const rule = ruleDefinitions.find((item) => item.label === label);
      return `${rule.name}: ${rule.hint}`;
    })
    : [];
  $('detail-reason').textContent = {
    rule: usedRules.length
      ? `一致した形: ${usedRules.join(' / ')}。先に採用した範囲と重なる候補は追加しない。`
      : '有効な文字パターンに一致する範囲はない。',
    human: '講義で使う判断基準に沿って人が付けた例。主文以外の人手欄は、このページで補った例。',
    model: '第6回ノートに保存された ja_ginza の出力。現在ブラウザ上でモデルを実行しているわけではない。',
  }[state.method];

  const positions = [...new Set([...tokenOffsets(example.tokens), ...spans.flatMap((span) => [span.start, span.end])])].sort((a, b) => a - b);
  if (positions.at(-1) !== text.length) throw new Error('語区切りと例文の文字数が一致しない');
  const bio = $('bio');
  bio.replaceChildren();
  positions.slice(0, -1).forEach((_, index) => {
    const start = positions[index];
    const end = positions[index + 1];
    const token = text.slice(start, end);
    const span = spans.find((item) => item.start <= start && end <= item.end);
    const item = document.createElement('div');
    item.className = `bio-item${span ? ` ${labelClass(span.label)}` : ''}`;
    const word = document.createElement('b');
    word.textContent = token === ' ' ? '空白' : token;
    const tag = document.createElement('small');
    tag.textContent = span ? `${start === span.start ? 'B' : 'I'}-${span.label}` : 'O';
    item.append(word, tag);
    bio.append(item);
  });
}

function renderRuleControls() {
  const holder = $('rule-controls');
  ruleDefinitions.forEach((rule) => {
    const label = document.createElement('label');
    label.title = rule.hint;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = rule.label;
    input.checked = true;
    input.addEventListener('change', () => {
      if (input.checked) state.enabled.add(rule.label);
      else state.enabled.delete(rule.label);
      renderComparison();
    });
    const name = document.createElement('span');
    name.textContent = rule.name;
    const hint = document.createElement('small');
    hint.textContent = rule.label;
    label.append(input, name, hint);
    holder.append(label);
  });
}

function init() {
  for (const example of Object.values(examples)) {
    const positions = tokenOffsets(example.tokens);
    for (const entries of [example.manual, example.model]) {
      for (const span of locate(source(example), entries)) {
        if (!positions.includes(span.start) || !positions.includes(span.end)) throw new Error(`BIO用の語境界が不一致: ${source(example).slice(span.start, span.end)}`);
      }
    }
  }
  renderRuleControls();
  renderComparison();
  $('example').addEventListener('change', (event) => { state.example = event.target.value; renderComparison(); });
  $('reset-rules').addEventListener('click', () => {
    state.enabled = new Set(ruleDefinitions.map((rule) => rule.label));
    $('rule-controls').querySelectorAll('input').forEach((input) => { input.checked = true; });
    renderComparison();
  });
  if (window.lucide) lucide.createIcons();
}

window.addEventListener('DOMContentLoaded', init);
