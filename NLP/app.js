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
  shortEnglish: "短い1文から、コンテキストとターゲットの組を作る。",
  parallelEnglish: "2文に現れる共通の動詞 likes のコンテキストを比べる。",
  japanese: "分かち書き済み。形態素解析は行わない。",
  shortJapanese: "分かち書き済みの2文から、学習例を作る。",
  conflict: "同じコンテキストに異なるターゲットが対応する例。",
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
  for (const id of ["inference-left", "inference-right"]) $(id).disabled = !state || busy || running;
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
    const result = await window.CBOWEngine.request(path, {session,...payload});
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
  $("inference-left").innerHTML = "";
  $("inference-right").innerHTML = "";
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
    data: "学習データ：文章からコンテキストとターゲットを作る",
    network: "ネットワーク図：通常CBOWの層のつながりを見る",
    model: "順伝播と損失：コンテキストからターゲットの確率と損失を求める",
    inference: "予測を試す：学習済みの重みでターゲットを予測する",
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
  $("accuracy").textContent = `訓練データ正解率 ${fmt(s.accuracy * 100,1)}%`;
  const [left,right] = s.contexts[s.selected].map((id) => escapeHTML(s.vocab[id]));
  $("sample-equation").innerHTML = `<span class="role">コンテキスト：</span><span class="ctx">${left}</span><span class="op">,</span><span class="ctx">${right}</span><span class="op arrow">→</span><span class="role">ターゲット：</span><span class="tgt">${escapeHTML(s.vocab[s.targets[s.selected]])}</span>`;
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
  $("examples-table").innerHTML = `<table><thead><tr><th>例</th><th>コンテキスト（左）</th><th>コンテキスト（右）</th><th>ターゲット（正解）</th><th>ID → ID</th></tr></thead><tbody>${s.contexts.map((cs,i) => `<tr class="${i===s.selected?"selected":""}"><td><button class="row-select" data-sample="${i}" aria-label="学習例${i+1}を選択">${i+1}</button></td><td>${escapeHTML(s.vocab[cs[0]])}</td><td>${escapeHTML(s.vocab[cs[1]])}</td><td class="target-text">${escapeHTML(s.vocab[s.targets[i]])}</td><td><code>[${cs}] → ${s.targets[i]}</code></td></tr>`).join("")}</tbody></table>`;
}

function matrixHTML(matrix, rows, columns, highlight = [], plain = false) {
  const maximum = Math.max(0.00001,...matrix.flat().map(Math.abs));
  return `<table class="matrix-table${plain?" plain":""}"><thead><tr><th>語 / 次元</th>${columns.map(c=>`<th>${escapeHTML(c)}</th>`).join("")}</tr></thead><tbody>${matrix.map((row,i)=>`<tr class="${highlight.includes(i)?"highlight":""}"><th>${escapeHTML(rows[i])}</th>${row.map(value=>{
    const alpha = 0.08 + 0.42*Math.abs(value)/maximum;
    const color = value<0?`rgba(190,74,105,${alpha})`:`rgba(36,142,111,${alpha})`;
    return plain ? `<td title="${value}">${fmt(value)}</td>` : `<td style="background:${color}" title="${value}">${fmt(value)}</td>`;
  }).join("")}</tr>`).join("")}</tbody></table>`;
}

function renderModel() {
  if (!state || activeTab !== "model") return;
  const s = state;
  const selectedIds = s.contexts[s.selected];
  $("one-hot").innerHTML = s.oneHot.map((row,i)=>`<div class="hot-row"><span class="hot-label">${escapeHTML(s.vocab[selectedIds[i]])}<br><code>c${i}</code></span><div class="hot-cells">${row.map((v,j)=>`<span class="hot-cell ${v?"on":""}" title="${escapeHTML(s.vocab[j])} / ID ${j}">${v}</span>`).join("")}</div></div>`).join("");
  $("matrix-shape").textContent = `(${s.vocab.length} × ${s.hidden})`;
  $("lookup-equation").innerHTML = selectedIds.map((id,i)=>`<code>h${i} = c${i} @ W_in = W_in[${id}]</code>`).join("");
  $("input-matrix").innerHTML = matrixHTML(s.wIn,s.vocab,Array.from({length:s.hidden},(_,i)=>`d${i}`),selectedIds,true);
  $("average-vector").innerHTML = s.h.map((value)=>`<span title="${value}">${fmt(value,4)}</span>`).join("");
  const target = s.targets[s.selected];
  $("probabilities").innerHTML = s.probabilities.map((p,i)=>`<div class="prob-row ${i===target?"answer":""}"><span class="prob-word">${escapeHTML(s.vocab[i])}${i===target?" *":""}</span><div class="bar-track" title="score = ${fmt(s.scores[i],5)}"><div class="bar-fill" style="width:${p*100}%"></div><span class="initial-mark" style="left:${s.initialProbabilities[i]*100}%"></span></div><span class="percent">${fmt(p*100,1)}%</span></div>`).join("");
  const predicted = s.predictions[s.selected];
  $("prediction-result").innerHTML = `予測 <strong>${escapeHTML(s.vocab[predicted])}</strong><br>正解 * ${escapeHTML(s.vocab[target])} · 確率の合計 ${fmt(s.probabilities.reduce((a,b)=>a+b,0),4)}`;
  $("sample-loss").textContent = fmt(s.sampleLoss,4);
  $("output-matrix").innerHTML = matrixHTML(s.wOut,Array.from({length:s.hidden},(_,i)=>`d${i}`),s.vocab,[],true);
  const group = s.ambiguous.find((indices)=>indices.includes(s.selected));
  $("ambiguity").hidden = !group;
  if (group) {
    const targets = [...new Set(group.map(i=>s.vocab[s.targets[i]]))];
    $("ambiguity").textContent = `同じコンテキストの組に、異なる正解「${targets.join("」「")}」がある。平均を取るCBOWは左右の順序を区別せず、これらには同じ予測確率を出す。`;
  }
}

function renderInference() {
  if (!state) return;
  const s = state;
  const leftSelect = $("inference-left");
  const rightSelect = $("inference-right");
  const fallback = s.contexts[s.selected];
  const selectedId = (select) => {
    const id = Number(select.value);
    const option = select.options[select.selectedIndex];
    return option && option.textContent === `${s.vocab[id]}（ID ${id}）` ? id : NaN;
  };
  const selectedLeft = selectedId(leftSelect);
  const selectedRight = selectedId(rightSelect);
  const leftId = Number.isInteger(selectedLeft) && selectedLeft >= 0 && selectedLeft < s.vocab.length ? selectedLeft : fallback[0];
  const rightId = Number.isInteger(selectedRight) && selectedRight >= 0 && selectedRight < s.vocab.length ? selectedRight : fallback[1];
  const options = (selected) => s.vocab.map((word, id) => `<option value="${id}" ${id === selected ? "selected" : ""}>${escapeHTML(word)}（ID ${id}）</option>`).join("");
  leftSelect.innerHTML = options(leftId);
  rightSelect.innerHTML = options(rightId);
  // 選択はボタンで行う（select は値の保持用に残し、画面では隠す）
  const wordButtons = (side, selected) => s.vocab.map((word, id) => `<button type="button" class="token ${id === selected ? "context" : ""}" data-inf-side="${side}" data-inf-id="${id}" aria-pressed="${id === selected}"><b>${escapeHTML(word)}</b><span>ID ${id}</span></button>`).join("");
  $("inference-left-buttons").innerHTML = wordButtons("left", leftId);
  $("inference-right-buttons").innerHTML = wordButtons("right", rightId);

  const hidden = s.wIn[leftId].map((value, dimension) => (value + s.wIn[rightId][dimension]) / 2);
  const scores = s.vocab.map((_, wordId) => hidden.reduce((sum, value, dimension) => sum + value * s.wOut[dimension][wordId], 0));
  const maximumScore = Math.max(...scores);
  const expScores = scores.map((score) => Math.exp(score - maximumScore));
  const total = expScores.reduce((sum, value) => sum + value, 0);
  const probabilities = expScores.map((value) => value / total);
  const predictedId = probabilities.reduce((best, value, id) => value > probabilities[best] ? id : best, 0);
  $("inference-equation").innerHTML = `<span class="role">コンテキスト：</span><span class="ctx">${escapeHTML(s.vocab[leftId])}</span><span class="op">,</span><span class="ctx">${escapeHTML(s.vocab[rightId])}</span>`;
  $("inference-hidden").innerHTML = hidden.map((value) => `<span title="${value}">${fmt(value, 4)}</span>`).join("");
  $("inference-probabilities").innerHTML = probabilities.map((probability, id) => `<div class="prob-row ${id === predictedId ? "inference-answer" : ""}"><span class="prob-word">${escapeHTML(s.vocab[id])}</span><div class="bar-track" title="score = ${fmt(scores[id], 5)}"><div class="bar-fill" style="width:${probability * 100}%"></div></div><span class="percent">${fmt(probability * 100, 1)}%</span></div>`).join("");
  $("inference-result").innerHTML = `最も確率が高いターゲット: <strong>${escapeHTML(s.vocab[predictedId])}</strong> <span>${fmt(probabilities[predictedId] * 100, 1)}%</span>`;

  const sameInputExamples = s.contexts.map((context, index) => ({context, index})).filter(({context}) => context.slice().sort((a, b) => a - b).join(",") === [leftId, rightId].sort((a, b) => a - b).join(","));
  const differentTargets = [...new Set(sameInputExamples.map(({index}) => s.targets[index]))];
  const note = $("window-note");
  if (differentTargets.length > 1) {
    const targetCounts = differentTargets.map((id) => ({
      id,
      count: sameInputExamples.filter(({index}) => s.targets[index] === id).length,
    }));
    const countSummary = targetCounts.map(({id, count}) => `「${escapeHTML(s.vocab[id])}」${count}回`).join("、");
    const ratioSummary = targetCounts.map(({id, count}) => `「${escapeHTML(s.vocab[id])}」を約${count}/${sameInputExamples.length}`).join("、");
    const conflictDetail = s.text === presets.conflict ? " 前後2語へ広げても、この反復文では <code>like</code> と <code>say</code> のコンテキストがともに <code>[goodbye, you, goodbye, you]</code> になる。前後3語ならこの例では区別できるが、通常CBOWは語順を平均で失うため、一般的な解決策ではない。" : "";
    note.innerHTML = `このコンテキストの組の正解は、学習データ内で${countSummary}。どの文のコンテキストかを示す情報は入力にないため、通常CBOWは同じ入力から1つの確率分布しか出せない。学習が進むと、${ratioSummary}とする1回の予測になる。${conflictDetail}`;
    note.hidden = false;
  } else {
    note.hidden = true;
    note.textContent = "";
  }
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
  canvas.setAttribute("aria-label",`平均損失: 初期 ${fmt(state.history[0][1],4)}、${state.epoch}回更新後 ${fmt(state.loss,4)}`);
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
$("inference-left").addEventListener("change",renderInference);
document.addEventListener("click",(event)=>{
  const button = event.target.closest("[data-inf-side]");
  if (!button || busy || running) return;
  $(`inference-${button.dataset.infSide}`).value = button.dataset.infId;
  renderInference();
});
$("inference-right").addEventListener("change",renderInference);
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
  const row = 38, block = v * row + 20, height = block * 2 + 194;
  const mid = height / 2, leftTop = 65, rightTop = block + 100;
  const outTop = mid - (v - 1) * row / 2;
  const hiddenTop = mid - (h - 1) * row / 2;
  const svg = $("network-svg");
  svg.setAttribute("viewBox", `0 0 1210 ${height}`);
  let parts = [];
  const text = (x,y,value,size=17,color="#233b38",anchor="middle") => parts.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${color}">${escapeHTML(value)}</text>`);
  const line = (x1,y1,x2,y2,color="#bacac6",attrs="") => parts.push(`<line class="edge" ${attrs} x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}"/>`);
  const circle = (x,y,value,active=false,node="",input=false) => {const hid = node.startsWith("h-");parts.push(`<g ${node?`class="net-node${hid?" hid":""}" data-node="${node}" tabindex="0" role="button" aria-label="${node} の計算式"`:""}><circle cx="${x}" cy="${y}" r="18" fill="${hid?"#fff1d9":active?(input?"#d3ece5":"#fbe8ed"):"#eff5f2"}" stroke="${hid?"#b85c00":active?(input?"#087d79":"#bb405f"):"#9ab2a9"}" ${hid||(active&&input)?'stroke-width="2"':""}/>`);text(x,y+5,value,12,hid?"#8a4500":"#233b38");parts.push("</g>");};
  // 重み行列を（ ）付きで描く。大きいときは ⋮ ⋯ で省略し、強調する行・列は必ず残す。
  const pick = (n,max,keep) => {
    if (n <= max) return [...Array(n).keys()];
    let k = max - 1, set;
    do { set = [...new Set([...Array(Math.max(k,0)).keys(),...keep,n-1])].sort((a,b)=>a-b); k--; } while (set.length > max && k >= 0);
    const out = []; set.forEach((x,i) => { if (i && x !== set[i-1]+1) out.push(null); out.push(x); }); return out;
  };
  const matrix = (mid_,cx,cy,M,label,note,rowNames,colNames,hidAxis,hotRows,hotCols,maxR,maxC,hotColor) => {
    const rows = pick(M.length,maxR,hotRows), cols = pick(M[0].length,maxC,hotCols);
    const cw = rowNames ? (cols.length > 3 ? 44 : 52) : (cols.length > 3 ? 37 : 44), rh = 16, lw = rowNames ? 44 : 0, w = cols.length*cw, hh = rows.length*rh, x0 = cx-w/2, y0 = cy-hh/2;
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
  // Lines are behind the node values. Each input branch shares the same W_in.
  [leftTop,rightTop].forEach((top,b)=>{for(let i=0;i<v;i++) for(let j=0;j<h;j++) line(210,top+i*row,490,hiddenTop+j*row,"#bacac6",`data-b="${b}" data-i="${i}" data-j="${j}"`);});
  for(let j=0;j<h;j++) for(let i=0;i<v;i++) line(508,hiddenTop+j*row,750,outTop+i*row,"#bacac6",`data-j="${j}" data-k="${i}"`);
  for(const [branch,top] of [[0,leftTop],[1,rightTop]]) {
    for(let i=0;i<v;i++) {text(163,top+i*row+5,s.vocab[i],15,i===s.contexts[s.selected][branch]?"#087e79":"#53635e","end");circle(192,top+i*row,s.oneHot[branch][i],i===s.contexts[s.selected][branch],"",true);}
  }
  // 入力の列の左に「左の語」「右の語」を付ける
  [[leftTop,"左の語","c₀"],[rightTop,"右の語","c₁"]].forEach(([top,name,sym]) => {
    const yc = top+(v-1)*row/2;
    parts.push(`<path d="M96,${top-16} H90 V${top+(v-1)*row+16} H96" fill="none" stroke="#087d79" stroke-width="1.6"/>`);
    parts.push(`<text x="80" y="${yc-2}" text-anchor="end" font-size="16" font-weight="700" fill="#087d79">${name}</text>`);
    parts.push(`<text x="80" y="${yc+19}" text-anchor="end" font-size="14" fill="#087d79">${sym}</text>`);
    parts.push(`<text x="80" y="${yc+39}" text-anchor="end" font-size="13" fill="#087d79">（1 × <tspan fill="#2a6fb0" font-weight="700">${v}</tspan>）</text>`);
  });
  const vocT = (t) => `<tspan fill="#2a6fb0" font-weight="700">${t}</tspan>`;
  const hidT = (t) => `<tspan fill="#b85c00" font-weight="700">${t}</tspan>`;
  const hNames = Array.from({length:h},(_,j)=>`h[${j}]`);
  [leftTop,rightTop].forEach((top,b) => matrix(`in${b}`,336,top+(v-1)*row/2+(b?40:-34),s.wIn,`W_in（${vocT(v)} × ${hidT(h)}）${b?'<tspan font-size="12" fill="#087d79" font-weight="700">　上と同じ行列</tspan>':""}`,`行：単語　列：${hidT("中間層")}`,null,hNames,"col",[s.contexts[s.selected][b]],[],9,3,"#087d79"));
  matrix("out",660,outTop-44-Math.min(h,8)*8,s.wOut,`W_out（${hidT(h)} × ${vocT(v)}）`,`行：${hidT("中間層")}　列：単語`,hNames,s.vocab,"row",[],[s.targets[s.selected]],8,3,"#bb405f");
  for(let j=0;j<h;j++)circle(490,hiddenTop+j*row,fmt(s.h[j],2),false,`h-${j}`);
  for(let i=0;i<v;i++) {circle(768,outTop+i*row,fmt(s.scores[i],2),false,`s-${i}`);circle(960,outTop+i*row,fmt(s.probabilities[i],3),i===s.targets[s.selected],`p-${i}`);{const isT=i===s.targets[s.selected],bw=Math.max(0,Math.min(1,s.probabilities[i]))*70;parts.push(`<rect x="984" y="${outTop+i*row-8}" width="70" height="16" rx="2" fill="#eef2f0" stroke="#d3ddd9"/><rect x="984" y="${outTop+i*row-8}" width="${bw.toFixed(1)}" height="16" rx="2" fill="${isT?"#bb405f":"#8fb3aa"}"/>`);}parts.push(`<text x="1062" y="${outTop+i*row+5}" text-anchor="start" font-size="15" ${i===s.targets[s.selected]?'fill="#bb405f" font-weight="700"':'fill="#53635e"'}>${escapeHTML(s.vocab[i])}</text>`);circle(1152,outTop+i*row,Number(i===s.targets[s.selected]),i===s.targets[s.selected]);}
  text(864,mid-25,"Softmax",20);text(864,mid+13,"→",36);
  parts.push(`<text x="96" y="${height-52}" text-anchor="start" font-size="17" fill="#233b38">入力層：左右のコンテキスト。<tspan font-weight="700" fill="#087d79">上と下の W_in は同じ行列</tspan>（2つの入力で共有）</text>`);
  parts.push(`<text x="96" y="${height-24}" text-anchor="start" font-size="17" font-weight="700" fill="#087d79">W_in の各行が、その単語の分散表現</text>`);
  text(540,hiddenTop+h*row+15,`中間層 h（1 × ${h}）`,17,"#b85c00");text(540,hiddenTop+h*row+38,"コンテキスト2語の",14,"#b85c00");text(540,hiddenTop+h*row+57,"分散表現の平均",14,"#b85c00");
  parts.push(`<text x="768" y="${outTop+v*row+15}" text-anchor="middle" font-size="17" fill="#233b38">スコア（1 × ${vocT(v)}）</text>`);text(995,outTop+v*row+15,"予測確率（棒の長さ）");text(1152,outTop+v*row+15,"正解ラベル");
  parts.push(`<g class="net-node" data-node="loss" tabindex="0" role="button" aria-label="損失の計算式">`);text(1055,outTop+v*row+65,`交差エントロピー損失 = ${fmt(s.sampleLoss,4)}`,18,"#bb405f");parts.push("</g>");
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
    // 中間層は、丸をまとめて「行の取り出しと平均」として1つの式で示す（成分ごとには分けない）
    const vec = (xs) => hl(`( ${xs.map((x) => fmt(x, 2)).join(", ")} )`, true);
    const hot1 = (id) => v.length <= 12 ? `( ${v.map((_, i) => i === id ? `<b class="tip-one">1</b>` : "0").join(", ")} )` : `( ${tipW(v[id])} の位置だけ 1 )`;
    return `<div class="tip-title"><span class="hid">中間層 h</span>：コンテキスト2語の、W_in の行の平均</div>
      <div class="tip-eq">h = ( c<sub>0</sub> · W_in + c<sub>1</sub> · W_in ) / 2</div>
      <div class="tip-note">c<sub>0</sub>, c<sub>1</sub>：左右のコンテキストの one-hot</div>
      <div class="tip-step"><b>one-hot と行列 W_in の積は、1 の位置の行を取り出す</b>（行列の黄色の行）
        <div class="tip-eq">c<sub>0</sub> · W_in = ${hot1(left)} · W_in = ${hl(`W_in の ${tipW(v[left])} の行`, true)}</div>
        <div class="tip-eq">c<sub>1</sub> · W_in = ${hot1(right)} · W_in = ${hl(`W_in の ${tipW(v[right])} の行`, true)}</div>
      </div>
      <div class="tip-eq">h = ( ${hl(`W_in の ${tipW(v[left])} の行`, true)} + ${hl(`W_in の ${tipW(v[right])} の行`, true)} ) / 2</div>
      <div class="tip-eq">= ( ${vec(s.h0)} + ${vec(s.h1)} ) / 2</div>
      <div class="tip-eq">= <b class="hid">( ${s.h.map((x) => fmt(x, 2)).join(", ")} )</b></div>`;
  }
  if (key.startsWith("s-")) {
    const k = Number(key.slice(2));
    const terms = s.h.map((x, j) => `${tipNum(x, 2)} × ${hl(tipNum(s.wOut[j][k], 2), true)}`).join(" + ");
    const sym = s.h.map((_, j) => `h[${j}] · ${hl(`W_out[${j}, ${tipW(v[k])}]`, true)}`).join(" + ");
    return `<div class="tip-title">スコア s[${tipW(v[k])}]：中間層 h と W_out の ${tipW(v[k])} の列の内積</div>
      <div class="tip-eq">s[${tipW(v[k])}] = Σ<sub>j</sub> h[j] · ${hl(`W_out[j, ${tipW(v[k])}]`)}</div>
      <div class="tip-eq">= ${sym}</div>
      <div class="tip-eq">= ${terms}</div>
      <div class="tip-eq">= <b>${fmt(s.scores[k], 2)}</b></div>
      <div class="tip-note">中間層の ${H} 個すべてから線がつながる（W_out は ${H} × ${v.length}）</div>`;
  }
  if (key.startsWith("p-")) {
    const k = Number(key.slice(2)), m = Math.max(...s.scores);
    const ex = s.scores.map((x) => Math.exp(x - m)), total = ex.reduce((x, y) => x + y, 0);
    return `<div class="tip-title">予測確率 p[${tipW(v[k])}]：スコアを Softmax で確率に直す</div>
      <div class="tip-eq">p[${tipW(v[k])}] = exp(s[${tipW(v[k])}]) / Σ<sub>k'</sub> exp(s[k'])</div>
      <div class="tip-eq">= exp(${fmt(s.scores[k], 2)}) / ( ${s.scores.map((x) => `exp(${fmt(x, 2)})`).join(" + ")} )</div>
      <div class="tip-eq">= <b>${fmt(s.probabilities[k], 4)}</b></div>
      <div class="tip-note">exp で正の値にしてから合計で割るので、${v.length} 語の確率の合計は 1。スコアが大きい語ほど確率が大きい${m > 30 ? "（値が大きいので、計算ではスコアの最大値を引いてから exp を取る）" : ""}</div>${k === t ? `<div class="tip-note tip-answer">この語が正解（${tipW(v[t])}）。学習は、この確率を 1 に近づける</div>` : ""}`;
  }
  if (key === "loss") {
    const p = s.probabilities[t];
    return `<div class="tip-title">交差エントロピー損失：正解の語の確率だけを使う</div>
      <div class="tip-eq">L = − Σ<sub>k</sub> t[k] · log p[k] = − log p[${tipW(v[t])}]</div>
      <div class="tip-note">正解ラベル t は one-hot（${tipW(v[t])} だけ 1）なので、和のうち正解の項だけが残る。log は自然対数</div>
      <div class="tip-eq">= − log ${fmt(p, 4)} = <b>${fmt(s.sampleLoss, 4)}</b></div>
      <div class="tip-note">p が 1 に近いほど L は 0 に近い</div>`;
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
  const [left, right] = state.contexts[state.selected];
  if (key.startsWith("h-")) {
    // 中間層の丸は全部まとめて強調する。取り出す行（左の語・右の語）からの線を濃くし、行列のその行を黄色にする
    svg.querySelectorAll(".net-node.hid").forEach((e) => e.classList.add("on"));
    svg.querySelectorAll(`.edge[data-b="0"][data-i="${left}"], .edge[data-b="1"][data-i="${right}"]`).forEach((e) => e.classList.add("hot"));
    svg.querySelectorAll(`.mcell[data-m="in0"][data-r="${left}"], .mcell[data-m="in1"][data-r="${right}"], .mband[data-m="in0"][data-r="${left}"], .mband[data-m="in1"][data-r="${right}"]`).forEach((e) => e.classList.add("hot"));
  } else if (key.startsWith("s-")) {
    svg.querySelectorAll(`.edge[data-k="${key.slice(2)}"]`).forEach((e) => e.classList.add("hot"));
    svg.querySelectorAll(`.mcell[data-m="out"][data-c="${key.slice(2)}"], .mband[data-m="out"][data-c="${key.slice(2)}"]`).forEach((e) => e.classList.add("hot"));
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
    const all = $("network-svg").querySelectorAll('.net-node[data-node^="s-"]');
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
