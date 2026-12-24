"use strict";
const $ = (id) => document.getElementById(id);
const presets = {
  textbook: "You say goodbye and I say hello.",
  shortEnglish: "You like natural language processing.",
  parallelEnglish: "The cat likes fish. The dog likes bones.",
  japanese: "私 は 猫 が 好き 。 私 は 犬 が 好き 。 君 は 猫 が 好き 。",
  shortJapanese: "私 は 本 を 読む 。 私 は 音楽 を 聴く 。",
  conflict: "you say goodbye you like goodbye you say goodbye you like goodbye",
};
const presetNotes = {
  textbook: "英字は小文字へ変換。ピリオドも1語。",
  shortEnglish: "短い1文から、ターゲットとコンテキストの組を作る。",
  parallelEnglish: "2文に現れる共通の動詞 likes のコンテキストを比べる。",
  japanese: "分かち書き済み。形態素解析は行わない。",
  shortJapanese: "分かち書き済みの2文から、学習例を作る。",
  conflict: "同じターゲットに異なるコンテキストが対応する例。",
};
let state = null;
let session = null;
let busy = false;
let running = false;
let runLimit = 0;
let activeTab = "data";
const fmt = (x, digits = 3) => Number(x).toFixed(digits);
const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icons = () => window.lucide?.createIcons();

function errorMessage(message) {
  $("error").hidden = !message;
  $("error").textContent = message;
}

function syncControls() {
  for (const id of ["step", "reset", "previous", "next", "sample"]) $(id).disabled = !state || busy || running;
  for (const id of ["inference-word"]) $(id).disabled = !state || busy || running;
  $("train").disabled = !state || (busy && !running);
  $("input-form").querySelectorAll("input,button,select,textarea").forEach((el) => el.disabled = busy || running);
  $("rate").disabled = busy || running;
  $("train").innerHTML = running ? '<i data-lucide="pause"></i>停止' : '<i data-lucide="play"></i>連続学習';
  $("status").textContent = running ? "学習中" : busy ? "計算中" : state ? "実験中" : "未接続";
  icons();
}

async function request(path, payload) {
  busy = true;
  syncControls();
  errorMessage("");
  try {
    const result = await window.SkipGramEngine.request(path, {session,...payload});
    if (result.session) session = result.session;
    state = result;
    render();
    return true;
  } catch (error) {
    running = false;
    errorMessage(error.message || "計算に失敗");
    return false;
  } finally {
    busy = false;
    syncControls();
  }
}

async function createExperiment(useCurrent = false) {
  running = false;
  const text = useCurrent && state ? state.text : $("text").value;
  const hidden = useCurrent && state ? state.hidden : Number($("hidden").value);
  // A new vocabulary invalidates any word IDs selected for the previous experiment.
  $("inference-word").innerHTML = "";
  const ok = await request("/api/create", {text, hidden});
  if (ok) {
    $("text").value = text;
    $("hidden").value = String(hidden);
    $("dirty").hidden = true;
    $("query").value = String(Math.min(2, state.vocab.length - 1));
    renderVectors();
  }
}

async function selectExample(index) {
  if (!state || busy || running) return;
  const length = state.targets.length;
  await request("/api/select", {index:(index + length) % length});
}

async function trainLoop() {
  if (!running || !state) return;
  const steps = Math.min(10, runLimit - state.epoch);
  if (steps <= 0) { running = false; syncControls(); return; }
  const ok = await request("/api/train", {steps,rate:Number($("rate").value)});
  if (ok && running) setTimeout(trainLoop, 30);
}

function setTab(name) {
  activeTab = name;
  document.body.dataset.tab = name;
  const tabTitles = {
    data: "学習データ：文章からターゲットとコンテキストを作る",
    network: "ネットワーク図：skip-gramの層のつながりを見る",
    model: "順伝播と損失：ターゲットからコンテキストの確率と損失を求める",
    inference: "予測を試す：学習済みの重みでコンテキストを予測する",
    vectors: "分散表現：W_in の各行を単語ベクトルとして比べる",
  };
  if ($("tab-title") && tabTitles[name]) $("tab-title").textContent = tabTitles[name];
  document.querySelectorAll("[data-tab]").forEach((button) => {
    const selected = button.dataset.tab === name;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    $(`panel-${button.dataset.tab}`).hidden = !selected;
  });
  if (state) { renderModel(); renderInference(); renderVectors(); renderNetwork(); }
}

function render() {
  renderNetwork();
  const s = state;
  $("vocab-size").textContent = s.vocab.length;
  $("sample-count").textContent = s.targets.length;
  $("sample-count-detail").textContent = s.targets.length;
  $("sample-count-formula").textContent = `両端の2語を除く${s.targets.length}語`;
  $("sample-count-reason").textContent = `${s.corpus.length}語のうち、両端の2語を除いた${s.targets.length}語をターゲットにする。`;
  $("hidden-size").textContent = s.hidden;
  $("shape-in").innerHTML = `(<span class="voc">${s.vocab.length}</span>, <span class="hid">${s.hidden}</span>)`;
  $("shape-out").innerHTML = `(<span class="hid">${s.hidden}</span>, <span class="voc">${s.vocab.length}</span>)`;
  $("epoch").textContent = s.epoch.toLocaleString();
  $("mean-loss").textContent = fmt(s.loss,4);
  $("chart-end").textContent = `${s.epoch}回`;
  $("loss-floor").textContent = fmt(s.lossFloor,4);
  $("accuracy").textContent = `確率の上位の語がコンテキストと一致した学習例 ${fmt(s.accuracy * 100,1)}%`;
  const [left,right] = s.contexts[s.selected].map((id) => escapeHTML(s.vocab[id]));
  $("sample-equation").innerHTML = `<span class="role">ターゲット：</span><span class="tgt">${escapeHTML(s.vocab[s.targets[s.selected]])}</span><span class="op arrow">→</span><span class="role">コンテキスト：</span><span class="ctx">${left}</span><span class="op">,</span><span class="ctx">${right}</span>`;
  $("sample").innerHTML = s.targets.map((_,i) => `<option value="${i}">${i+1} / ${s.targets.length}</option>`).join("");
  $("sample").value = s.selected;
  const previousQuery = $("query").value;
  $("query").innerHTML = s.vocab.map((w,i) => `<option value="${i}">${escapeHTML(w)}</option>`).join("");
  if (previousQuery && Number(previousQuery) < s.vocab.length) $("query").value = previousQuery;
  renderData();
  renderModel();
  renderInference();
  renderVectors();
  drawLoss();
}

function renderData() {
  const s = state;
  const center = s.selected + 1;
  $("tokens").innerHTML = $("network-tokens").innerHTML = $("model-tokens").innerHTML = s.corpus.map((id,i) => {
    const role = i === center ? "target" : Math.abs(i-center) === 1 ? "context" : "";
    const disabled = i === 0 || i === s.corpus.length-1;
    return `<button class="token ${role}" data-sample="${i-1}" ${disabled?"disabled":""} title="${disabled?`位置${i}。端の語は左右のコンテキストがそろわないので、ターゲットにしない`:`位置${i}の語をターゲットにする`}"><b>${escapeHTML(s.vocab[id])}</b><span>ID ${id}</span></button>`;
  }).join("");
  $("corpus").textContent = `[${s.corpus.join(", ")}]`;
  $("vocab-table").innerHTML = `<table><thead><tr><th>単語</th><th>ID</th><th>出現回数</th></tr></thead><tbody>${s.vocab.map((word,id) => `<tr><td>${escapeHTML(word)}</td><td>${id}</td><td>${s.corpus.filter((v)=>v===id).length}</td></tr>`).join("")}</tbody></table>`;
  $("examples-table").innerHTML = `<table><thead><tr><th>例</th><th>ターゲット（入力）</th><th>コンテキスト左（正解）</th><th>コンテキスト右（正解）</th><th>ID → ID</th></tr></thead><tbody>${s.contexts.map((cs,i) => `<tr class="${i===s.selected?"selected":""}"><td><button class="row-select" data-sample="${i}" aria-label="学習例${i+1}を選択">${i+1}</button></td><td class="target-text">${escapeHTML(s.vocab[s.targets[i]])}</td><td class="context-text">${escapeHTML(s.vocab[cs[0]])}</td><td class="context-text">${escapeHTML(s.vocab[cs[1]])}</td><td><code>${s.targets[i]} → [${cs}]</code></td></tr>`).join("")}</tbody></table>`;
}

function matrixHTML(matrix, rows, columns, highlight = [], plain = false) {
  const maximum = Math.max(0.00001,...matrix.flat().map(Math.abs));
  return `<table class="matrix-table${plain?" plain":""}"><thead><tr><th>語 / 次元</th>${columns.map(c=>`<th>${escapeHTML(c)}</th>`).join("")}</tr></thead><tbody>${matrix.map((row,i)=>`<tr class="${highlight.includes(i)?"highlight":""}"><th>${escapeHTML(rows[i])}</th>${row.map(value=>{
    const alpha = 0.08 + 0.42*Math.abs(value)/maximum;
    const color = value<0?`rgba(190,74,105,${alpha})`:`rgba(36,142,111,${alpha})`;
    return plain ? `<td title="${value}">${fmt(value)}</td>` : `<td style="background:${color}" title="${value}">${fmt(value)}</td>`;
  }).join("")}</tr>`).join("")}</tbody></table>`;
}

function softmaxOf(scores) {
  const maximum = Math.max(...scores);
  const values = scores.map((score) => Math.exp(score - maximum));
  const total = values.reduce((sum, value) => sum + value, 0);
  return values.map((value) => value / total);
}
// 左右のコンテキストの印。同じ語が左右の両方なら「左・右」
function sideMark(id, left, right) {
  return id === left && id === right ? "左・右" : id === left ? "左" : id === right ? "右" : "";
}

function renderModel() {
  if (!state || activeTab !== "model") return;
  const s = state;
  const target = s.targets[s.selected];
  const [left, right] = s.contexts[s.selected];
  $("one-hot").innerHTML = `<div class="hot-row"><span class="hot-label">${escapeHTML(s.vocab[target])}<br><code>t</code></span><div class="hot-cells">${s.oneHot.map((v,j)=>`<span class="hot-cell ${v?"on":""}" title="${escapeHTML(s.vocab[j])} / ID ${j}">${v}</span>`).join("")}</div></div>`;
  $("matrix-shape").textContent = `(${s.vocab.length} × ${s.hidden})`;
  $("lookup-equation").innerHTML = `<code>h = t @ W_in = W_in[${target}]</code>`;
  $("input-matrix").innerHTML = matrixHTML(s.wIn,s.vocab,Array.from({length:s.hidden},(_,i)=>`d${i}`),[target],true);
  $("average-vector").innerHTML = s.h.map((value)=>`<span title="${value}">${fmt(value,4)}</span>`).join("");
  $("probabilities").innerHTML = s.probabilities.map((p,i)=>{
    const mark = sideMark(i,left,right);
    return `<div class="prob-row ${mark?"ctx-answer":""}"><span class="prob-word">${escapeHTML(s.vocab[i])}${mark?`<small class="side-mark">${mark}</small>`:""}</span><div class="bar-track" title="score = ${fmt(s.scores[i],5)}"><div class="bar-fill" style="width:${p*100}%"></div><span class="initial-mark" style="left:${s.initialProbabilities[i]*100}%"></span></div><span class="percent">${fmt(p*100,1)}%</span></div>`;
  }).join("");
  const predicted = s.predictions[s.selected].map((id)=>escapeHTML(s.vocab[id])).join("、");
  $("prediction-result").innerHTML = `確率の高い語 <strong>${predicted}</strong><br>正解　左：${escapeHTML(s.vocab[left])}　右：${escapeHTML(s.vocab[right])} · 確率の合計 ${fmt(s.probabilities.reduce((a,b)=>a+b,0),4)}`;
  $("sample-loss").textContent = fmt(s.sampleLoss,4);
  $("loss-parts").innerHTML = `左：−log p(${escapeHTML(s.vocab[left])}) = ${fmt(s.lossLeft,4)}　右：−log p(${escapeHTML(s.vocab[right])}) = ${fmt(s.lossRight,4)}`
    + (left !== right ? `<br>出力の確率分布は1つだけ。左右が別の語なので p(左) + p(右) ≤ 1 となり、この学習例の損失は 2 × log 2 ≈ 1.386 より小さくならない。` : "");
  $("output-matrix").innerHTML = matrixHTML(s.wOut,Array.from({length:s.hidden},(_,i)=>`d${i}`),s.vocab,[],true);
  const occurrences = s.targets.filter((id)=>id===target).length;
  const around = s.neighbors[target];
  const spread = occurrences > 1 && around.length > 2;
  $("ambiguity").hidden = !spread;
  if (spread) {
    $("ambiguity").textContent = `ターゲット「${s.vocab[target]}」は学習データに${occurrences}回現れ、隣の語は「${around.map(([id])=>s.vocab[id]).join("」「")}」の${around.length}種類。skip-gramは同じ入力から1つの確率分布しか出せないので、学習が進むと確率はこれらの語に分かれる。`;
  }
}

function renderInference() {
  if (!state) return;
  const s = state;
  const select = $("inference-word");
  const chosen = Number(select.value);
  const option = select.options[select.selectedIndex];
  const valid = option && option.textContent === `${s.vocab[chosen]}（ID ${chosen}）`;
  const wordId = valid ? chosen : s.targets[s.selected];
  select.innerHTML = s.vocab.map((word, id) => `<option value="${id}" ${id === wordId ? "selected" : ""}>${escapeHTML(word)}（ID ${id}）</option>`).join("");
  // 選択はボタンで行う（select は値の保持用に残し、画面では隠す）
  $("inference-word-buttons").innerHTML = s.vocab.map((word, id) => `<button type="button" class="token ${id === wordId ? "target" : ""}" data-inf-id="${id}" aria-pressed="${id === wordId}"><b>${escapeHTML(word)}</b><span>ID ${id}</span></button>`).join("");

  const hidden = s.wIn[wordId];
  const scores = s.vocab.map((_, id) => hidden.reduce((sum, value, dimension) => sum + value * s.wOut[dimension][id], 0));
  const probabilities = softmaxOf(scores);
  const around = s.neighbors[wordId];
  const total = around.reduce((sum, [, count]) => sum + count, 0);
  const countOf = new Map(around);
  const order = probabilities.map((_, id) => id).sort((a, b) => probabilities[b] - probabilities[a]);
  $("inference-equation").innerHTML = `<span class="role">ターゲット：</span><span class="tgt">${escapeHTML(s.vocab[wordId])}</span>`;
  $("inference-hidden").innerHTML = hidden.map((value) => `<span title="${value}">${fmt(value, 4)}</span>`).join("");
  $("inference-probabilities").innerHTML = probabilities.map((probability, id) => `<div class="prob-row ${countOf.has(id) ? "ctx-answer" : ""}"><span class="prob-word">${escapeHTML(s.vocab[id])}${countOf.has(id) ? `<small class="side-mark">隣に${countOf.get(id)}回</small>` : ""}</span><div class="bar-track" title="score = ${fmt(scores[id], 5)}"><div class="bar-fill" style="width:${probability * 100}%"></div>${countOf.has(id) ? `<span class="initial-mark" style="left:${countOf.get(id) / total * 100}%"></span>` : ""}</div><span class="percent">${fmt(probability * 100, 1)}%</span></div>`).join("");
  $("inference-result").innerHTML = `確率の高い順：${order.slice(0, 3).map((id) => `<strong>${escapeHTML(s.vocab[id])}</strong> <span>${fmt(probabilities[id] * 100, 1)}%</span>`).join("　")}`;

  const note = $("window-note");
  if (total) {
    note.innerHTML = `学習データで「${escapeHTML(s.vocab[wordId])}」の隣（左右）に現れた語：${around.map(([id, count]) => `「${escapeHTML(s.vocab[id])}」${count}回`).join("、")}（合計${total}回）。学習が進むと、予測確率はこの回数の割合（${around.map(([id, count]) => `${escapeHTML(s.vocab[id])} ${count}/${total}`).join("、")}）に近づく。縦線がその割合。`;
  } else {
    note.innerHTML = `「${escapeHTML(s.vocab[wordId])}」は文章の端にだけ現れるので、ターゲットとして学習していない。W_in のこの行は初期値のままで、予測確率に意味はない。`;
  }
  note.hidden = false;
}

function renderVectors() {
  if (!state || activeTab !== "vectors") return;
  const s = state;
  const mode = $("vector-mode").value;
  const matrix = mode === "initial" ? s.initialIn : mode === "delta" ? s.wIn.map((row,i)=>row.map((v,j)=>v-s.initialIn[i][j])) : s.wIn;
  const query = Number($("query").value);
  $("vectors-dim-note").innerHTML = `行：単語（W_in の各行）　列 d0〜d${s.hidden-1}：分散表現の次元。<strong>次元の数 ＝ 中間層の数 H ＝ ${s.hidden}</strong>`;
  $("vectors-table").innerHTML = matrixHTML(matrix,s.vocab,Array.from({length:s.hidden},(_,i)=>`d${i}`),[query],true);
  const norm = (vector)=>Math.sqrt(vector.reduce((sum,v)=>sum+v*v,0));
  const q = s.wIn[query];
  const scores = s.wIn.map((row,i)=>({i,value:row.reduce((sum,v,j)=>sum+v*q[j],0)/(norm(q)*norm(row)+1e-12)})).filter(row=>row.i!==query).sort((a,b)=>b.value-a.value);
  $("similarities").innerHTML = scores.slice(0,7).map(row=>`<div class="sim-row"><span>${escapeHTML(s.vocab[row.i])}</span><strong>${row.value>=0?"+":""}${fmt(row.value,4)}</strong></div>`).join("");
}

function drawLoss() {
  if (!state) return;
  const canvas = $("loss-chart");
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width*ratio);
  canvas.height = Math.round(height*ratio);
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio,ratio);
  const max = Math.max(0.1,...state.history.map(pair=>pair[1]))*1.08;
  ctx.strokeStyle = "#dde4df";
  ctx.lineWidth = 1;
  [0,0.5,1].forEach(f=>{ctx.beginPath();ctx.moveTo(0,8+f*(height-16));ctx.lineTo(width,8+f*(height-16));ctx.stroke();});
  // この文章での平均損失の下限（点線）
  const floorY = height-8-state.lossFloor/max*(height-16);
  ctx.save();ctx.setLineDash([4,3]);ctx.strokeStyle = "#087d79";ctx.beginPath();ctx.moveTo(0,floorY);ctx.lineTo(width,floorY);ctx.stroke();ctx.restore();
  ctx.strokeStyle = "#b83f58";
  ctx.lineWidth = 2;
  ctx.beginPath();
  state.history.forEach(([epoch,loss],i)=>{
    const x = 2 + epoch/Math.max(1,state.epoch)*(width-4);
    const y = height-8-loss/max*(height-16);
    if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  });
  ctx.stroke();
  const last = state.history[state.history.length-1];
  ctx.fillStyle = "#b83f58";
  ctx.beginPath();ctx.arc(2+last[0]/Math.max(1,state.epoch)*(width-4),height-8-last[1]/max*(height-16),3,0,Math.PI*2);ctx.fill();
  canvas.setAttribute("aria-label",`平均損失: 初期 ${fmt(state.history[0][1],4)}、${state.epoch}回更新後 ${fmt(state.loss,4)}、この文章での下限 ${fmt(state.lossFloor,4)}`);
}

$("input-form").addEventListener("submit",(event)=>{event.preventDefault();if(!busy&&!running) createExperiment();});
// フォームの送信が止められる環境（sandbox の iframe など）でも動くように、ボタンのクリックで直接適用する
$("apply").addEventListener("click",()=>{if(!busy&&!running) createExperiment();});
$("preset").addEventListener("change",()=>{
  if (presets[$("preset").value]) $("text").value = presets[$("preset").value];
  $("input-note").textContent = presetNotes[$("preset").value] || "入力した文章から学習例を作る。";
  $("dirty").hidden = false;
});
$("text").addEventListener("input",()=>{$("preset").value="custom";$("dirty").hidden=false;});
$("hidden").addEventListener("change",()=>$("dirty").hidden=false);
$("rate").addEventListener("input",()=>$("rate-value").textContent=fmt($("rate").value,2));
$("reset").addEventListener("click",()=>{if(!busy&&!running) createExperiment(true);});
$("step").addEventListener("click",()=>{if(!busy&&!running) request("/api/train",{steps:1,rate:Number($("rate").value)});});
$("train").addEventListener("click",()=>{
  if (running) {running=false;syncControls();return;}
  if (busy || !state) return;
  running=true;runLimit=Math.min(10000,state.epoch+1000);syncControls();trainLoop();
});
$("previous").addEventListener("click",()=>selectExample(state.selected-1));
$("next").addEventListener("click",()=>selectExample(state.selected+1));
$("sample").addEventListener("change",()=>selectExample(Number($("sample").value)));
document.addEventListener("click",(event)=>{
  const token = event.target.closest("[data-sample]");
  if (token) selectExample(Number(token.dataset.sample));
  const tab = event.target.closest("[data-tab]");
  if (tab) setTab(tab.dataset.tab);

});
$("query").addEventListener("change",renderVectors);
$("vector-mode").addEventListener("change",renderVectors);
$("inference-word").addEventListener("change",renderInference);
document.addEventListener("click",(event)=>{
  const button = event.target.closest("[data-inf-id]");
  if (!button || busy || running) return;
  $("inference-word").value = button.dataset.infId;
  renderInference();
});
document.querySelector(".tabs").addEventListener("keydown",(event)=>{
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
  const tabs=[...document.querySelectorAll("[data-tab]")];
  let index=tabs.findIndex(t=>t.dataset.tab===activeTab);
  index=event.key==="Home"?0:event.key==="End"?tabs.length-1:(index+(event.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
  event.preventDefault();setTab(tabs[index].dataset.tab);tabs[index].focus();
});
window.addEventListener("resize",drawLoss);
$("settings-toggle").addEventListener("click",()=>{
  const open=document.body.classList.toggle("settings-open");
  $("settings-toggle").setAttribute("aria-expanded",String(open));
  drawLoss();
});
icons();
setTab("data");
createExperiment();

function renderNetwork() {
  if (!state) return;
  const s = state, v = s.vocab.length, h = s.hidden;
  const target = s.targets[s.selected], [left, right] = s.contexts[s.selected];
  // 上段に W_in・W_out の行列、その下に 入力 → 中間層 → 出力。出力は教科書の図と同じく2つに分けて描く
  // 上の出力＝左のコンテキスト用、下の出力＝右のコンテキスト用（どちらも同じ W_out を使う）
  const row = 32, pad = Math.min(h,8) * 16 + 110;
  const blockH = (v - 1) * row, blockGap = 106;
  const blocks = [{b:"L", top:pad, ans:left, name:"左"}, {b:"R", top:pad + blockH + blockGap, ans:right, name:"右"}];
  const outBottom = blocks[1].top + blockH;
  const colMid = Math.max((pad + outBottom) / 2, pad + (h - 1) * row / 2);
  const inTop = colMid - (v - 1) * row / 2;
  const hiddenTop = colMid - (h - 1) * row / 2;
  const colBottom = Math.max(outBottom, hiddenTop + (h - 1) * row);
  // 損失の下に置く説明。図の右端に収まらないときは、文字を小さくせずに改行する
  const noteSize = 20, noteStep = 28, noteX = 660, noteMax = 585;
  const notes = [{value:"教師は左右のワンホット 2 つ。出力の分布は左右で共通",color:"#53635e"},{value:"→ 学習が進むと、周辺に出た語の割合に近づく",color:"#53635e"}];
  {
    const widthOf = (t) => [...t].reduce((sum,c) => sum + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0) * noteSize;
    const tg = s.targets[s.selected], cnt = new Map(); let tot = 0;
    s.targets.forEach((t,k) => { if (t === tg) s.contexts[k].forEach((c) => { cnt.set(c,(cnt.get(c)||0)+1); tot++; }); });
    const items = [...cnt.entries()].sort((a,b) => b[1]-a[1]).slice(0,4).map(([c,n]) => `${s.vocab[c]} ${fmt(n/tot,2)}`);
    let current = `「${s.vocab[tg]}」の周辺：`;
    items.forEach((item,i) => {
      const piece = item + (i < items.length-1 ? "、" : cnt.size > 4 ? " …" : "");
      if (i && widthOf(current + piece) > noteMax) { notes.push({value:current,color:"#087d79"}); current = "　" + piece; }
      else current += piece;
    });
    notes.push({value:current,color:"#087d79"});
  }
  const height = Math.max(colBottom + 100, outBottom + 88 + notes.length*noteStep + 14);
  const svg = $("network-svg");
  svg.setAttribute("viewBox", `0 0 1260 ${height}`);
  let parts = [];
  const text = (x,y,value,size=17,color="#233b38",anchor="middle") => parts.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${color}">${escapeHTML(value)}</text>`);
  const line = (x1,y1,x2,y2,color="#bacac6",attrs="") => parts.push(`<line class="edge" ${attrs} x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}"/>`);
  // kind: "tgt"（ターゲット＝入力、赤）・"ctx"（コンテキスト＝正解、緑）・""（その他）
  const circle = (x,y,value,kind="",node="") => {const hid = node.startsWith("h-");parts.push(`<g ${node?`class="net-node${hid?" hid":""}" data-node="${node}" tabindex="0" role="button" aria-label="${node} の計算式"`:""}><circle cx="${x}" cy="${y}" r="15" fill="${hid?"#fff1d9":kind==="tgt"?"#fbe8ed":kind==="ctx"?"#d3ece5":"#eff5f2"}" stroke="${hid?"#b85c00":kind==="tgt"?"#bb405f":kind==="ctx"?"#087d79":"#9ab2a9"}" ${hid||kind?'stroke-width="2"':""}/>`);text(x,y+4,value,11,hid?"#8a4500":"#233b38");parts.push("</g>");};
  // 重み行列を（ ）付きで描く。大きいときは ⋮ ⋯ で省略し、強調する行・列は必ず残す。
  const pick = (n,max,keep) => {
    if (n <= max) return [...Array(n).keys()];
    let k = max - 1, set;
    do { set = [...new Set([...Array(Math.max(k,0)).keys(),...keep,n-1])].sort((a,b)=>a-b); k--; } while (set.length > max && k >= 0);
    const out = []; set.forEach((x,i) => { if (i && x !== set[i-1]+1) out.push(null); out.push(x); }); return out;
  };
  const matrix = (mid_,cx,cy,M,label,note,rowNames,colNames,hidAxis,hotRows,hotCols,maxR,maxC,hotColor) => {
    const rows = pick(M.length,maxR,hotRows), cols = pick(M[0].length,maxC,hotCols);
    const cw = rowNames ? 66 : (cols.length > 3 ? 37 : 44), rh = 16, lw = rowNames ? 44 : 0, w = cols.length*cw, hh = rows.length*rh, x0 = cx-w/2, y0 = cy-hh/2;
    const short = (name) => { const t = String(name); return t.length > 7 ? `${t.slice(0,6)}…` : t; };
    const mono = 'font-family="ui-monospace,SFMono-Regular,Consolas,monospace"';
    parts.push(`<g class="net-matrix"><rect x="${x0-lw-(rowNames?6:16)}" y="${y0-44}" width="${w+lw+(rowNames?20:32)}" height="${hh+66}" rx="6" fill="#fff" fill-opacity=".93"/>`);
    parts.push(`<text x="${cx}" y="${y0-27}" text-anchor="middle" font-size="14" fill="#233b38">${label}</text>`);
    parts.push(`<text x="${cx-lw/2+4}" y="${y0+hh+17}" text-anchor="middle" font-size="12.5" fill="#7c8b86">${note}</text>`);
    parts.push(`<path d="M${x0-2},${y0-2} Q${x0-13},${cy} ${x0-2},${y0+hh+2} M${x0+w+2},${y0-2} Q${x0+w+13},${cy} ${x0+w+2},${y0+hh+2}" fill="none" stroke="#233b38" stroke-width="1.6"/>`);
    // 列の名前（上）と行の名前（左）
    cols.forEach((c,ci) => { if (c !== null) parts.push(`<text x="${x0+ci*cw+cw-5}" y="${y0-8}" text-anchor="end" font-size="12.5" fill="${hotCols.includes(c)?hotColor:hidAxis==="col"?"#b85c00":"#7c8b86"}" ${hotCols.includes(c)?'font-weight="700"':""}>${escapeHTML(short(colNames[c]))}</text>`); });
    if (rowNames) rows.forEach((r,ri) => { if (r !== null) parts.push(`<text x="${x0-15}" y="${y0+ri*rh+12}" text-anchor="end" font-size="12.5" fill="${hotRows.includes(r)?hotColor:hidAxis==="row"?"#b85c00":"#7c8b86"}" ${hotRows.includes(r)?'font-weight="700"':""}>${escapeHTML(short(rowNames[r]))}</text>`); });
    // 強調は行・列ごとに1本の横長（縦長）の帯で囲む。⋯ ⋮ も帯の中に入る
    rows.forEach((r,ri) => { if (r !== null) parts.push(`<rect class="mband" data-m="${mid_}" data-r="${r}" x="${x0+1}" y="${y0+ri*rh}" width="${w-2}" height="${rh}" rx="3"/>`); });
    cols.forEach((c,ci) => { if (c !== null) parts.push(`<rect class="mband" data-m="${mid_}" data-c="${c}" x="${x0+ci*cw+1}" y="${y0}" width="${cw-2}" height="${hh}" rx="3"/>`); });
    rows.forEach((r,ri) => cols.forEach((c,ci) => {
      const hot = (r !== null && hotRows.includes(r)) || (c !== null && hotCols.includes(c));
      const value = r === null ? "⋮" : c === null ? "⋯" : fmt(M[r][c],2);
      if (r !== null && c !== null) parts.push(`<g class="mcell" data-m="${mid_}" data-r="${r}" data-c="${c}"><rect class="cell-bg" x="${x0+ci*cw+1}" y="${y0+ri*rh}" width="${cw-2}" height="${rh}" rx="3"/>`);
      parts.push(`<text x="${r===null||c===null?x0+ci*cw+cw/2:x0+ci*cw+cw-5}" y="${y0+ri*rh+12}" text-anchor="${r===null||c===null?"middle":"end"}" font-size="${!rowNames && cols.length > 3 ? 10 : 12}" ${mono} ${hot?`font-weight="700" fill="${hotColor}"`:'fill="#53635e"'}>${value}</text>`);
      if (r !== null && c !== null) parts.push("</g>");
    }));
    parts.push("</g>");
  };
  // 線は丸の後ろに描く。入力は1本だけ（W_in も1つ）
  for(let i=0;i<v;i++) for(let j=0;j<h;j++) line(207,inTop+i*row,490,hiddenTop+j*row,"#bacac6",`data-i="${i}" data-j="${j}"`);
  blocks.forEach((B) => { for(let j=0;j<h;j++) for(let i=0;i<v;i++) line(505,hiddenTop+j*row,753,B.top+i*row,"#bacac6",`data-j="${j}" data-k="${i}" data-b="${B.b}"`); });
  for(let i=0;i<v;i++) {text(163,inTop+i*row+5,s.vocab[i],15,i===target?"#bb405f":"#53635e","end");circle(192,inTop+i*row,s.oneHot[i],i===target?"tgt":"");}
  // 入力の列の左に「ターゲット」を付ける
  {
    const yc = inTop+(v-1)*row/2;
    parts.push(`<path d="M96,${inTop-16} H90 V${inTop+(v-1)*row+16} H96" fill="none" stroke="#bb405f" stroke-width="1.6"/>`);
    parts.push(`<text x="80" y="${yc-2}" text-anchor="end" font-size="16" font-weight="700" fill="#bb405f">ターゲット</text>`);
    parts.push(`<text x="80" y="${yc+19}" text-anchor="end" font-size="14" fill="#bb405f">t</text>`);
    parts.push(`<text x="80" y="${yc+39}" text-anchor="end" font-size="13" fill="#bb405f">（1 × <tspan fill="#2a6fb0" font-weight="700">${v}</tspan>）</text>`);
  }
  const vocT = (t) => `<tspan fill="#2a6fb0" font-weight="700">${t}</tspan>`;
  const hidT = (t) => `<tspan fill="#b85c00" font-weight="700">${t}</tspan>`;
  const hNames = Array.from({length:h},(_,j)=>`h[${j}]`);
  const shownIn = Math.min(v,9), shownOut = Math.min(h,8);
  matrix("in",336,Math.min(inTop,hiddenTop)-50-shownIn*8,s.wIn,`W_in（${vocT(v)} × ${hidT(h)}）`,`行：単語　列：${hidT("中間層")}`,null,hNames,"col",[target],[],9,3,"#bb405f");
  matrix("out",700,pad-50-shownOut*8,s.wOut,`W_out（${hidT(h)} × ${vocT(v)}）`,`行：${hidT("中間層")}　列：単語`,hNames,s.vocab,"row",[],[...new Set([left,right])],8,left===right?3:4,"#087d79");
  for(let j=0;j<h;j++)circle(490,hiddenTop+j*row,fmt(s.h[j],2),"",`h-${j}`);
  blocks.forEach((B) => {
    const mid = B.top + blockH / 2, below = B.top + blockH + 34, ans = B.ans;
    for(let i=0;i<v;i++) {
      const isC = i===ans, y = B.top+i*row;
      circle(768,y,fmt(s.scores[i],2),"",`s-${i}-${B.b}`);
      circle(960,y,fmt(s.probabilities[i],3),isC?"ctx":"",`p-${i}-${B.b}`);
      const bw = Math.max(0,Math.min(1,s.probabilities[i]))*70;
      parts.push(`<rect x="984" y="${y-7}" width="70" height="14" rx="2" fill="#eef2f0" stroke="#d3ddd9"/><rect x="984" y="${y-7}" width="${bw.toFixed(1)}" height="14" rx="2" fill="${isC?"#087d79":"#b9c6c1"}"/>`);
      parts.push(`<text x="1062" y="${y+5}" text-anchor="start" font-size="15" ${isC?'fill="#087d79" font-weight="700"':'fill="#53635e"'}>${escapeHTML(s.vocab[i])}</text>`);
      circle(1178,y,Number(isC),isC?"ctx":"");
    }
    text(1178,B.top-24,`${B.name}の語`,15,"#087d79");
    text(864,mid-20,"Softmax",19);text(864,mid+14,"→",32);
    // 線の束の上に W_out の札（上下とも同じ行列）
    { const wx = 672, wy = (hiddenTop + (h-1)*row/2 + mid) / 2;
      parts.push(`<rect x="${wx-36}" y="${wy-16}" width="72" height="24" rx="4" fill="#fff" stroke="#087d79" stroke-width="1.2"/>`);text(wx,wy+1,"W_out",15,"#087d79"); }
    parts.push(`<text x="768" y="${below}" text-anchor="middle" font-size="17" fill="#233b38">スコア（1 × ${vocT(v)}）</text>`);text(995,below,"予測確率（棒の長さ）");text(1178,below,"正解ラベル");
    parts.push(`<g class="net-node" data-node="loss-${B.b}" tabindex="0" role="button" aria-label="${B.name}の損失の計算式">`);
    parts.push(`<text x="1040" y="${below+26}" text-anchor="middle" font-size="16" fill="#bb405f">${B.name}の損失 = − log p[${escapeHTML(s.vocab[ans])}] = ${fmt(B.b==="L"?s.lossLeft:s.lossRight,3)}</text></g>`);
  });
  text(540,hiddenTop+h*row+15,`中間層 h（1 × ${h}）`,17,"#b85c00");text(540,hiddenTop+h*row+38,"ターゲットの",14,"#b85c00");text(540,hiddenTop+h*row+57,"分散表現そのもの",14,"#b85c00");
  parts.push(`<g class="net-node" data-node="loss" tabindex="0" role="button" aria-label="損失の計算式">`);text(1040,blocks[1].top+blockH+34+54,`損失 = 左 ${fmt(s.lossLeft,3)} + 右 ${fmt(s.lossRight,3)} = ${fmt(s.sampleLoss,4)}`,18,"#bb405f");parts.push("</g>");
  notes.forEach((n,i) => text(noteX,blocks[1].top+blockH+88+(i+1)*noteStep,n.value,noteSize,n.color,"start"));
  svg.innerHTML = parts.join("");
  refreshNetTip();
}

// ---- ネットワーク図：ノードの計算式をポップアップで表示 ----
// マウスを乗せると表示、クリック（タップ）で固定、もう一度クリック・Esc・図の外をクリックで閉じる。
// 学習中も、固定中の式は毎回の更新に合わせて値を描き直す。
let netTipNode = null, netTipPinned = false;
const netTip = document.createElement("div");
netTip.id = "net-tip"; netTip.className = "net-tip"; netTip.hidden = true; netTip.setAttribute("role", "tooltip");
document.body.appendChild(netTip);
const tipNum = (x, d = 3) => {const v = Number(x); return (v < 0 ? `(${fmt(v, d)})` : fmt(v, d));};
const hl = (t, strong = false) => `<span class="tip-hl${strong ? " strong" : ""}">${t}</span>`;
const tipW = (w) => `<span class="tip-word">${escapeHTML(w)}</span>`;
function netTipHTML(key) {
  const s = state, v = s.vocab, H = s.hidden, [left, right] = s.contexts[s.selected], t = s.targets[s.selected];
  if (key.startsWith("h-")) {
    const hot1 = v.length <= 12 ? `( ${v.map((_, i) => i === t ? `<b class="tip-one">1</b>` : "0").join(", ")} )` : `( ${tipW(v[t])} の位置だけ 1 )`;
    return `<div class="tip-title"><span class="hid">中間層 h</span>：ターゲットの、W_in の行そのもの</div>
      <div class="tip-eq">h = t · W_in</div>
      <div class="tip-note">t：ターゲットの one-hot</div>
      <div class="tip-step"><b>one-hot と行列 W_in の積は、1 の位置の行を取り出す</b>（行列の黄色の行）
        <div class="tip-eq">t · W_in = ${hot1} · W_in</div>
        <div class="tip-eq">= ${hl(`W_in の ${tipW(v[t])} の行`, true)}</div>
      </div>
      <div class="tip-eq">h = <b class="hid">( ${s.h.map((x) => fmt(x, 2)).join(", ")} )</b></div>
      <div class="tip-note">入力は1語だけなので、CBOWのような平均は取らない</div>`;
  }
  if (key.startsWith("s-")) {
    const k = parseInt(key.slice(2), 10);
    const terms = s.h.map((x, j) => `${tipNum(x, 2)} × ${hl(tipNum(s.wOut[j][k], 2), true)}`).join(" + ");
    const sym = s.h.map((_, j) => `h[${j}] · ${hl(`W_out[${j}, ${tipW(v[k])}]`, true)}`).join(" + ");
    return `<div class="tip-title">スコア s[${tipW(v[k])}]：中間層 h と W_out の ${tipW(v[k])} の列の内積</div>
      <div class="tip-eq">s[${tipW(v[k])}] = Σ<sub>j</sub> h[j] · ${hl(`W_out[j, ${tipW(v[k])}]`)}</div>
      <div class="tip-eq">= ${sym}</div>
      <div class="tip-eq">= ${terms}</div>
      <div class="tip-eq">= <b>${fmt(s.scores[k], 2)}</b></div>
      <div class="tip-note">中間層の ${H} 個すべてから線がつながる（W_out は ${H} × ${v.length}）。左用・右用の出力は同じ W_out を使うので、上下のスコアは同じ値</div>`;
  }
  if (key.startsWith("p-")) {
    const k = parseInt(key.slice(2), 10), m = Math.max(...s.scores), side = key.endsWith("-L") ? "左" : "右";
    const mark = k === (side === "左" ? left : right) ? side : "";
    return `<div class="tip-title">予測確率 p[${tipW(v[k])}]：スコアを Softmax で確率に直す</div>
      <div class="tip-eq">p[${tipW(v[k])}] = exp(s[${tipW(v[k])}]) / Σ<sub>k'</sub> exp(s[k'])</div>
      <div class="tip-eq">= exp(${fmt(s.scores[k], 2)}) / ( ${s.scores.map((x) => `exp(${fmt(x, 2)})`).join(" + ")} )</div>
      <div class="tip-eq">= <b>${fmt(s.probabilities[k], 4)}</b></div>
      <div class="tip-note">exp で正の値にしてから合計で割るので、${v.length} 語の確率の合計は 1。スコアが大きい語ほど確率が大きい${m > 30 ? "（値が大きいので、計算ではスコアの最大値を引いてから exp を取る）" : ""}</div>${mark ? `<div class="tip-note tip-answer">この語が正解（${mark}のコンテキスト）。学習は、この確率を大きくする</div>` : ""}`;
  }
  if (key === "loss-L" || key === "loss-R") {
    const side = key === "loss-L" ? "左" : "右", a = side === "左" ? left : right;
    return `<div class="tip-title">${side}の損失：${side}の正解 ${tipW(v[a])} の予測確率から求める交差エントロピー</div>
      <div class="tip-eq">L<sub>${side}</sub> = − log p[${tipW(v[a])}]</div>
      <div class="tip-eq">= − log ${fmt(s.probabilities[a], 4)} = <b>${fmt(side === "左" ? s.lossLeft : s.lossRight, 4)}</b></div>
      <div class="tip-note">log は自然対数。正解の語の確率が 1 に近いほど、損失は 0 に近づく</div>`;
  }
  if (key === "loss") {
    return `<div class="tip-title">損失：左右2つのコンテキストの交差エントロピーの和</div>
      <div class="tip-eq">L = − log p[左の語] − log p[右の語]</div>
      <div class="tip-eq">= − log p[${tipW(v[left])}] − log p[${tipW(v[right])}]</div>
      <div class="tip-eq">= − log ${fmt(s.probabilities[left], 4)} − log ${fmt(s.probabilities[right], 4)}</div>
      <div class="tip-eq">= ${fmt(s.lossLeft, 4)} + ${fmt(s.lossRight, 4)} = <b>${fmt(s.sampleLoss, 4)}</b></div>
      <div class="tip-note">log は自然対数。左の正解と右の正解を、同じ予測確率 p と比べる</div>${left !== right ? `<div class="tip-note">左右が別の語のとき p[左] + p[右] ≤ 1。両方を 1/2 にしたときが最小で、L は 2 × log 2 ≈ 1.386 より小さくならない</div>` : ""}`;
  }
  return "";
}
function netTipEdges(key) {
  const svg = $("network-svg");
  svg.classList.toggle("net-focus", !!key);
  svg.querySelectorAll(".edge.hot").forEach((e) => e.classList.remove("hot"));
  svg.querySelectorAll(".net-node.on").forEach((e) => e.classList.remove("on"));
  svg.querySelectorAll(".mcell.hot,.mcell.soft,.mband.hot").forEach((e) => e.classList.remove("hot","soft"));
  if (!key) return;
  svg.querySelector(`.net-node[data-node="${key}"]`)?.classList.add("on");
  const target = state.targets[state.selected];
  if (key.startsWith("h-")) {
    // 中間層の丸は全部まとめて強調する。取り出す行（ターゲット）からの線を濃くし、行列のその行を黄色にする
    svg.querySelectorAll(".net-node.hid").forEach((e) => e.classList.add("on"));
    svg.querySelectorAll(`.edge[data-i="${target}"]`).forEach((e) => e.classList.add("hot"));
    svg.querySelectorAll(`.mcell[data-m="in"][data-r="${target}"], .mband[data-m="in"][data-r="${target}"]`).forEach((e) => e.classList.add("hot"));
  } else if (key.startsWith("s-")) {
    const k = parseInt(key.slice(2), 10), b = key.slice(-1);
    svg.querySelectorAll(`.edge[data-k="${k}"][data-b="${b}"]`).forEach((e) => e.classList.add("hot"));
    svg.querySelectorAll(`.mcell[data-m="out"][data-c="${k}"], .mband[data-m="out"][data-c="${k}"]`).forEach((e) => e.classList.add("hot"));
  }
}
function placeNetTip() {
  if (!netTipNode) return;
  const node = $("network-svg").querySelector(`.net-node[data-node="${netTipNode}"]`);
  if (!node) return;
  let r = node.getBoundingClientRect();
  if (netTipNode.startsWith("h-")) {
    const all = [...$("network-svg").querySelectorAll(".net-node.hid")].map((e) => e.getBoundingClientRect());
    const top = Math.min(...all.map((q) => q.top)), bottom = Math.max(...all.map((q) => q.bottom));
    r = {left: r.left, right: r.right, top, bottom, width: r.width, height: bottom - top};
  }
  const w = netTip.offsetWidth, h = netTip.offsetHeight, gap = 12;
  let x = r.right + gap, y = r.top + r.height / 2 - h / 2;
  if (netTipNode.startsWith("s-")) {
    // スコアの式は、スコアの列の下に出す（W_out の行列と、中間層からの線を隠さない）
    const all = $("network-svg").querySelectorAll(`.net-node[data-node^="s-"][data-node$="-${netTipNode.slice(-1)}"]`);
    const last = all[all.length - 1].getBoundingClientRect();
    x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    y = last.bottom + 40;
  } else {
    if (x + w > window.innerWidth - 8) x = r.left - gap - w;
    if (x < 8) { x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)); y = r.bottom + gap; }
  }
  y = Math.max(8, Math.min(window.innerHeight - h - 8, y));
  netTip.style.left = `${x}px`; netTip.style.top = `${y}px`;
}
function showNetTip(key, pin = false) {
  if (!state || !key) return;
  netTipNode = key; netTipPinned = pin;
  netTip.innerHTML = netTipHTML(key) + (pin ? `<div class="tip-close">クリックで閉じる</div>` : "");
  netTip.hidden = false; netTipEdges(key); placeNetTip();
}
function hideNetTip() { netTipNode = null; netTipPinned = false; netTip.hidden = true; netTipEdges(null); }
function refreshNetTip() { if (netTipNode && activeTab === "network") showNetTip(netTipNode, netTipPinned); else if (netTipNode) hideNetTip(); }
(() => {
  const svg = $("network-svg");
  const keyOf = (e) => e.target.closest?.(".net-node")?.dataset.node;
  svg.addEventListener("pointerover", (e) => { const k = keyOf(e); if (k && e.pointerType === "mouse" && !netTipPinned) showNetTip(k); });
  svg.addEventListener("pointerout", (e) => { const k = keyOf(e); if (k && e.pointerType === "mouse" && !netTipPinned && !e.relatedTarget?.closest?.(`.net-node[data-node="${k}"]`)) hideNetTip(); });
  svg.addEventListener("click", (e) => { const k = keyOf(e); if (!k) return; e.stopPropagation(); if (netTipPinned && netTipNode === k) hideNetTip(); else showNetTip(k, true); });
  svg.addEventListener("focusin", (e) => { const k = keyOf(e); if (k && !netTipPinned) showNetTip(k); });
  svg.addEventListener("focusout", () => { if (!netTipPinned) hideNetTip(); });
  svg.addEventListener("keydown", (e) => { const k = keyOf(e); if (k && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); if (netTipPinned && netTipNode === k) hideNetTip(); else showNetTip(k, true); } });
  document.addEventListener("click", (e) => { if (netTipPinned && !netTip.contains(e.target)) hideNetTip(); });
  netTip.addEventListener("click", (e) => { e.stopPropagation(); hideNetTip(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideNetTip(); });
  window.addEventListener("scroll", placeNetTip, true);
  window.addEventListener("resize", placeNetTip);
})();
