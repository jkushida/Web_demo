(() => {
  'use strict';

  const { simulate } = LstmMemoryCore;
  const byId = (id) => document.getElementById(id);
  const svgNS = 'http://www.w3.org/2000/svg';
  const colors = { rnn: '#bb6220', cell: '#087f78', output: '#2667a7' };
  const defaults = { forget: '0.95', input: '1', output: '1' };
  let selected = 6;

  function fixed(value) { return value.toFixed(3); }
  function gates() {
    return { f: Number(byId('forget').value), i: Number(byId('input').value), o: Number(byId('output').value) };
  }
  function svgElement(name, attributes, content) {
    const element = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (content !== undefined) element.textContent = content;
    return element;
  }
  function moveTo(index) {
    const tokenFocused = document.activeElement?.classList.contains('token');
    const rowFocused = document.activeElement?.parentElement?.id === 'state-rows';
    selected = index;
    render();
    if (tokenFocused) byId('timeline').children[selected].focus({ preventScroll: true });
    if (rowFocused) byId('state-rows').children[selected].focus({ preventScroll: true });
  }
  function renderTimeline(model) {
    const timeline = byId('timeline');
    timeline.replaceChildren();
    model.rows.forEach((row) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `token${row.index === 0 ? ' signal' : ''}${row.index < selected ? ' past' : ''}${row.index === selected ? ' selected' : ''}`;
      button.setAttribute('aria-pressed', String(row.index === selected));
      button.setAttribute('aria-label', `${row.index + 1}語目 ${row.word} の計算を表示`);
      button.textContent = row.word;
      const hint = document.createElement('small');
      hint.textContent = row.index === 0 ? '赤の手掛かり' : `${row.index + 1}語目`;
      button.append(hint);
      button.addEventListener('click', () => moveTo(row.index));
      timeline.append(button);
    });
    byId('step-count').textContent = `${selected + 1} / ${model.rows.length}`;
    byId('previous').disabled = selected === 0;
    byId('next').disabled = selected === model.rows.length - 1;
    const current = timeline.children[selected];
    if (current.offsetLeft < timeline.scrollLeft || current.offsetLeft + current.offsetWidth > timeline.scrollLeft + timeline.clientWidth) {
      timeline.scrollLeft = current.offsetLeft - (timeline.clientWidth - current.offsetWidth) / 2;
    }
  }
  function renderChart(rows) {
    const svg = byId('trace');
    svg.replaceChildren();
    const chartWidth = Math.max(280, svg.clientWidth);
    svg.setAttribute('viewBox', `0 0 ${chartWidth} 250`);
    const left = 38, right = chartWidth - 18, top = 18, bottom = 205;
    const x = (index) => left + (right - left) * index / (rows.length - 1);
    const y = (value) => bottom - Math.max(0, Math.min(1, value)) * (bottom - top);
    for (const value of [0, 0.5, 1]) {
      const yy = y(value);
      svg.append(svgElement('line', { x1: left, x2: right, y1: yy, y2: yy, stroke: '#dce7e4', 'stroke-width': 1 }));
      svg.append(svgElement('text', { x: left - 9, y: yy + 4, 'text-anchor': 'end', fill: '#647779', 'font-size': 12 }, value.toFixed(1)));
    }
    svg.append(svgElement('line', { x1: x(selected), x2: x(selected), y1: top, y2: bottom, stroke: '#8ca4b7', 'stroke-dasharray': '4 4', 'stroke-width': 1.5 }));
    for (const [key, color] of [['rnn', colors.rnn], ['cell', colors.cell], ['output', colors.output]]) {
      const points = rows.map((row) => `${x(row.index)},${y(row[key])}`);
      svg.append(svgElement('polyline', { points: points.join(' '), fill: 'none', stroke: color,
        'stroke-width': key === 'cell' ? 2.5 : 3, 'stroke-dasharray': key === 'cell' ? '7 5' : '' }));
      svg.append(svgElement('circle', { cx: x(selected), cy: y(rows[selected][key]), r: 5, fill: color, stroke: '#fff', 'stroke-width': 1.5 }));
    }
    rows.forEach((row) => {
      svg.append(svgElement('text', { x: x(row.index), y: 224, 'text-anchor': 'middle', fill: '#53666a', 'font-size': 12 }, String(row.index + 1)));
    });
    svg.append(svgElement('text', { x: (left + right) / 2, y: 246, 'text-anchor': 'middle', fill: '#53666a', 'font-size': 12 }, '読む語の位置'));
  }
  function renderCalculation(row, currentGates) {
    byId('detail-heading').textContent = `${row.word} を読んだ後`;
    byId('detail-step').textContent = `${row.index + 1}語目`;
    byId('feature-value').textContent = String(row.x);
    byId('feature-note').textContent = row.x === 1 ? 'red の色の手掛かり' : 'この語には色の手掛かりなし';
    byId('candidate-value').textContent = fixed(row.candidate);
    byId('rnn-calculation').textContent = `= tanh(${fixed(row.candidate)} + 0.65 × ${fixed(row.previousRnn)})`;
    byId('rnn-result').textContent = `h = ${fixed(row.rnn)}`;
    byId('cell-calculation').textContent = `= ${currentGates.f.toFixed(2)} × ${fixed(row.previousCell)} + ${currentGates.i.toFixed(2)} × ${fixed(row.candidate)} = ${fixed(row.retained)} + ${fixed(row.written)}`;
    byId('lstm-calculation').textContent = `= ${currentGates.o.toFixed(2)} × tanh(${fixed(row.cell)})`;
    byId('cell-result').textContent = `c = ${fixed(row.cell)}`;
    byId('lstm-result').textContent = `h = ${fixed(row.output)}`;
    let explanation = byId('step-explanation');
    if (!explanation) {
      explanation = document.createElement('p');
      explanation.id = 'step-explanation';
      byId('cell-result').parentElement.after(explanation);
    }
    explanation.textContent = `前の記憶 ${fixed(row.previousCell)} のうち ${Math.round(currentGates.f * 100)}%（${fixed(row.retained)}）を残し、候補 ${fixed(row.candidate)} の ${Math.round(currentGates.i * 100)}%（${fixed(row.written)}）を加える。合計 ${fixed(row.cell)} が次へ渡す記憶 c。そこから tanh を通した値の ${Math.round(currentGates.o * 100)}% を、今回の出力 h = ${fixed(row.output)} として取り出す。`;
  }
  function renderTable(rows) {
    const body = byId('state-rows');
    body.replaceChildren();
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      if (row.index === selected) tr.className = 'selected';
      tr.tabIndex = 0;
      tr.setAttribute('aria-selected', String(row.index === selected));
      for (const value of [`${row.index + 1}. ${row.word}`, row.x, fixed(row.rnn), fixed(row.cell), fixed(row.output)]) {
        const td = document.createElement('td');
        td.textContent = String(value);
        tr.append(td);
      }
      tr.addEventListener('click', () => moveTo(row.index));
      tr.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); moveTo(row.index); }
      });
      body.append(tr);
    });
  }
  function render() {
    const currentGates = gates();
    const model = simulate(byId('example').value, currentGates);
    selected = Math.max(0, Math.min(selected, model.rows.length - 1));
    for (const [key, id] of [['f', 'forget'], ['i', 'input'], ['o', 'output']]) {
      byId(`${id}-value`).textContent = currentGates[key].toFixed(2);
    }
    renderTimeline(model);
    renderChart(model.rows);
    renderCalculation(model.rows[selected], currentGates);
    renderTable(model.rows);
  }
  byId('example').addEventListener('change', () => {
    selected = LstmMemoryCore.examples[byId('example').value].length - 1;
    render();
  });
  for (const id of ['forget', 'input', 'output']) byId(id).addEventListener('input', render);
  byId('previous').addEventListener('click', () => moveTo(selected - 1));
  byId('next').addEventListener('click', () => moveTo(selected + 1));
  byId('reset').addEventListener('click', () => {
    for (const [id, value] of Object.entries(defaults)) byId(id).value = value;
    render();
  });
  render();
  window.addEventListener('resize', render);
  if (typeof lucide !== 'undefined') lucide.createIcons();
})();
