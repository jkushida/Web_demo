"use strict";

// Each token is [surface, dependency, head index, part of speech, bunsetsu index].
const examples = {
  library: {
    topic: "基本：文の骨格",
    question: "「誰が」「どこで」「何を」は、どの語に係るか。",
    variants: [{
      label: "学生が図書館で本を読む。",
      tokens: [
        ["学生", "nsubj", 6, "NOUN", 0], ["が", "case", 0, "ADP", 0],
        ["図書館", "obl", 6, "NOUN", 1], ["で", "case", 2, "ADP", 1],
        ["本", "obj", 6, "NOUN", 2], ["を", "case", 4, "ADP", 2],
        ["読む", "ROOT", 6, "VERB", 3], ["。", "punct", 6, "PUNCT", 3]
      ],
      bunsetsu: ["学生が", "図書館で", "本を", "読む。"],
      roles: [["誰が", "学生", 0], ["どこで", "図書館", 2], ["何を", "本", 4], ["どうする", "読む", 6]]
    }]
  },
  order: {
    topic: "語順：同じ役割を保つ",
    question: "語順を変えても、主語と目的語は変わるか。",
    comparison: "語順は違うが、猫が主語、魚が目的語のまま。",
    variants: [
      {
        label: "猫が魚を食べた。", short: "猫が → 魚を → 食べた。",
        summary: "主語：猫 ／ 目的語：魚",
        tokens: [
          ["猫", "nsubj", 4, "NOUN", 0], ["が", "case", 0, "ADP", 0],
          ["魚", "obj", 4, "NOUN", 1], ["を", "case", 2, "ADP", 1],
          ["食べ", "ROOT", 4, "VERB", 2], ["た", "aux", 4, "AUX", 2],
          ["。", "punct", 4, "PUNCT", 2]
        ],
        bunsetsu: ["猫が", "魚を", "食べた。"],
        roles: [["誰が", "猫", 0], ["何を", "魚", 2], ["どうした", "食べた", 4]]
      },
      {
        label: "魚を猫が食べた。", short: "魚を → 猫が → 食べた。",
        summary: "主語：猫 ／ 目的語：魚",
        tokens: [
          ["魚", "obj", 4, "NOUN", 0], ["を", "case", 0, "ADP", 0],
          ["猫", "nsubj", 4, "NOUN", 1], ["が", "case", 2, "ADP", 1],
          ["食べ", "ROOT", 4, "VERB", 2], ["た", "aux", 4, "AUX", 2],
          ["。", "punct", 4, "PUNCT", 2]
        ],
        bunsetsu: ["魚を", "猫が", "食べた。"],
        roles: [["誰が", "猫", 2], ["何を", "魚", 0], ["どうした", "食べた", 4]]
      }
    ]
  },
  voice: {
    topic: "能動と受け身：主語と行為者",
    question: "受け身になったとき、文法上の主語と実際に呼んだ人は誰か。",
    comparison: "能動文では太郎が主語。受け身では花子が主語となり、太郎は「に」を伴う補足語。",
    variants: [
      {
        label: "太郎が花子を呼んだ。", short: "太郎が → 花子を → 呼んだ。",
        summary: "主語・行為者：太郎 ／ 目的語：花子",
        tokens: [
          ["太郎", "nsubj", 4, "PROPN", 0], ["が", "case", 0, "ADP", 0],
          ["花子", "obj", 4, "PROPN", 1], ["を", "case", 2, "ADP", 1],
          ["呼ん", "ROOT", 4, "VERB", 2], ["だ", "aux", 4, "AUX", 2],
          ["。", "punct", 4, "PUNCT", 2]
        ],
        bunsetsu: ["太郎が", "花子を", "呼んだ。"],
        roles: [["誰が", "太郎", 0], ["何を", "花子", 2], ["どうした", "呼んだ", 4]]
      },
      {
        label: "花子が太郎に呼ばれた。", short: "花子が → 太郎に → 呼ばれた。",
        summary: "文法上の主語：花子 ／ 行為者：太郎",
        tokens: [
          ["花子", "nsubj", 4, "PROPN", 0], ["が", "case", 0, "ADP", 0],
          ["太郎", "obl", 4, "PROPN", 1], ["に", "case", 2, "ADP", 1],
          ["呼ば", "ROOT", 4, "VERB", 2], ["れ", "aux", 4, "AUX", 2],
          ["た", "aux", 4, "AUX", 2], ["。", "punct", 4, "PUNCT", 2]
        ],
        bunsetsu: ["花子が", "太郎に", "呼ばれた。"],
        roles: [["誰が", "花子", 0], ["行為者", "太郎", 2], ["どうした", "呼ばれた", 4]]
      }
    ]
  },
  modifier: {
    topic: "文節：修飾先を追う",
    question: "「白い」が修飾するのは「犬」か「見た」か。",
    variants: [{
      label: "妹が公園で白い犬を見た。",
      tokens: [
        ["妹", "nsubj", 7, "NOUN", 0], ["が", "case", 0, "ADP", 0],
        ["公園", "obl", 7, "NOUN", 1], ["で", "case", 2, "ADP", 1],
        ["白い", "acl", 5, "ADJ", 2], ["犬", "obj", 7, "NOUN", 3],
        ["を", "case", 5, "ADP", 3], ["見", "ROOT", 7, "VERB", 4],
        ["た", "aux", 7, "AUX", 4], ["。", "punct", 7, "PUNCT", 4]
      ],
      bunsetsu: ["妹が", "公園で", "白い", "犬を", "見た。"],
      roles: [["誰が", "妹", 0], ["どこで", "公園", 2], ["何を", "犬", 5], ["どうした", "見た", 7]]
    }]
  }
};

const meanings = {
  ROOT: "文全体の中心。ほかの語の係り先をたどる出発点。",
  nsubj: "文法上の主語。受け身では、必ずしも動作をした人ではない。",
  obj: "動作の対象となる目的語。",
  obl: "場所・相手など、述語への補足。受け身の「太郎に」はここに入る。",
  acl: "名詞を修飾する語・節。この例では「白い」が「犬」に係る。",
  case: "直前の名詞の役割を示す助詞。助詞自体は名詞に係る。",
  aux: "時制や受け身などを表す助動詞。",
  punct: "句読点。文の中心に係る。"
};
const colors = {nsubj:"#087f78",obj:"#b85718",obl:"#2768a8",acl:"#7653a4",case:"#758688",aux:"#758688",punct:"#758688"};
const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"})[char]);
let exampleId = "library", variantIndex = 0, mode = "bunsetu", selectedToken = 0, hasSelection = false;
let units = [];

function validateExamples() {
  for (const example of Object.values(examples)) for (const variant of example.variants) {
    const {tokens,bunsetsu} = variant;
    if (tokens.filter(token => token[1] === "ROOT").length !== 1) throw new Error("ROOT must be unique");
    for (let i=0; i<tokens.length; i++) {
      const [,dep,head,,group] = tokens[i];
      if (!tokens[head] || !bunsetsu[group] || (dep === "ROOT") !== (head === i)) throw new Error("Invalid dependency data");
    }
    for (let group=0; group<bunsetsu.length; group++) {
      if (tokens.filter((token,i) => token[4] === group && (token[2] === i || tokens[token[2]][4] !== group)).length !== 1) throw new Error("Invalid bunsetsu head");
    }
  }
}

function variant() { return examples[exampleId].variants[variantIndex]; }
function relationClass(dep) { return dep === "nsubj" ? "subject" : dep === "obj" ? "object" : ["obl","acl"].includes(dep) ? "modifier" : dep === "ROOT" ? "root" : "function"; }

function getUnits() {
  const data = variant();
  if (mode === "word") return data.tokens.map((token,i) => ({label:token[0],dep:token[1],head:token[2],pos:token[3],token:i,tokens:[i]}));
  return data.bunsetsu.map((label,group) => {
    const indices = data.tokens.map((token,i) => token[4] === group ? i : -1).filter(i => i !== -1);
    const tokenIndex = indices.find(i => data.tokens[i][2] === i || data.tokens[data.tokens[i][2]][4] !== group);
    const token = data.tokens[tokenIndex];
    return {label,dep:token[1],head:data.tokens[token[2]][4],pos:token[3],token:tokenIndex,tokens:indices};
  });
}

function selectedUnit() { return Math.max(0,units.findIndex(unit => unit.tokens.includes(selectedToken))); }
function selectUnit(index) { selectedToken = units[index].token; hasSelection = true; renderSelection(); }
function nodeWidth() { return mode === "word" ? (innerWidth <= 690 ? 65 : 78) : innerWidth <= 690 ? (units.length >= 5 ? 60 : 75) : 110; }
function sizeDiagram() {
  const width = nodeWidth(), gap = innerWidth <= 690 ? 5 : 12;
  $("diagram-inner").style.width = `${Math.max($( "diagram-inner").parentElement.clientWidth,units.length*(width+gap)+30)}px`;
  $("nodes").style.setProperty("--node-width",`${width}px`);
}

function render() {
  const example = examples[exampleId], data = variant();
  units = getUnits();
  $("topic").textContent = example.topic;
  $("sentence").textContent = data.label;
  $("question").textContent = example.question;
  $("variants").hidden = example.variants.length === 1;
  $("variants").innerHTML = example.variants.length > 1 ? example.variants.map((item,i) => `<button type="button" data-variant="${i}" aria-pressed="${i===variantIndex}">文 ${i+1}</button>`).join("") : "";
  document.querySelectorAll("[data-mode]").forEach(button => button.setAttribute("aria-pressed",String(button.dataset.mode === mode)));
  $("unit-count").textContent = `${units.length}${mode === "word" ? "語" : "文節"}`;
  $("table-heading").textContent = mode === "word" ? "語ごとの関係" : "文節ごとの関係";
  $("unit-heading").textContent = mode === "word" ? "語" : "文節";
  sizeDiagram();
  $("nodes").innerHTML = units.map((unit,i) => `<button type="button" class="unit ${relationClass(unit.dep)}" data-unit="${i}" aria-label="${esc(unit.label)}、${esc(unit.dep)}、係り先 ${esc(unit.dep === "ROOT" ? "文の中心" : units[unit.head].label)}"><b>${esc(unit.label)}</b><small>${esc(mode === "word" ? unit.pos : unit.dep)}</small></button>`).join("");
  $("relations").innerHTML = units.map((unit,i) => `<tr data-unit="${i}"><th scope="row"><button type="button" class="row-select" data-unit="${i}">${esc(unit.label)}</button></th><td>${esc(unit.dep)}</td><td>${esc(unit.dep === "ROOT" ? "文の中心" : units[unit.head].label)}</td></tr>`).join("");
  $("roles").innerHTML = data.roles.map(([label,value,token]) => `<button type="button" data-token="${token}"><b>${esc(label)}</b> ${esc(value)}</button>`).join("");
  $("comparison").hidden = !example.comparison;
  if (example.comparison) {
    $("comparison-note").textContent = example.comparison;
    $("comparison-rows").innerHTML = example.variants.map((item,i) => `<div class="${i===variantIndex ? "current" : ""}"><b>文 ${i+1}：${esc(item.short)}</b><span>${esc(item.summary)}</span></div>`).join("");
  }
  renderSelection();
  requestAnimationFrame(drawArcs);
}

function renderSelection() {
  const index = selectedUnit(), unit = units[index], head = unit.dep === "ROOT" ? null : units[unit.head];
  document.querySelectorAll(".unit,.table-section tr").forEach(element => element.classList.toggle("selected",Number(element.dataset.unit) === index));
  $("relation-title").textContent = head ? `${unit.label} → ${head.label}  (${unit.dep})` : `${unit.label}  (ROOT)`;
  $("relation-text").textContent = meanings[unit.dep];
  drawArcs();
}

function drawArcs() {
  const inner = $("diagram-inner"), nodeElements = [...$("nodes").children];
  if (nodeElements.length !== units.length) return;
  const innerRect = inner.getBoundingClientRect();
  const positions = nodeElements.map(node => {
    const rect = node.getBoundingClientRect();
    return {x:rect.left-innerRect.left+rect.width/2,y:rect.top-innerRect.top+3};
  });
  const defs = Object.entries(colors).map(([dep,color]) => `<marker id="arrow-${dep}" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto"><path d="M0 0 L12 6 L0 12 Z" fill="${color}"/></marker>`).join("");
  const highlighted = selectedUnit(), active = hasSelection && units[highlighted].dep !== "ROOT" ? highlighted : -1;
  const arcs = units.map((unit,i) => {
    if (unit.dep === "ROOT") return "";
    const from = positions[i], to = positions[unit.head], span = Math.abs(i-unit.head);
    const height = Math.min(125,34+span*17+(i%2)*7);
    const d = `M${from.x},${from.y} C${from.x},${from.y-height} ${to.x},${to.y-height} ${to.x},${to.y}`;
    const labelX = (from.x+to.x)/2, labelY = from.y-height*.74;
    const labelWidth = unit.dep.length*7+13;
    const label = innerWidth <= 690 && i !== highlighted ? "" : `<rect x="${labelX-labelWidth/2}" y="${labelY-9}" width="${labelWidth}" height="18" rx="3"/><text x="${labelX}" y="${labelY}">${unit.dep}</text>`;
    return `<g class="arc ${relationClass(unit.dep)} ${active===i ? "selected" : active>=0 ? "dimmed" : ""}" data-unit="${i}" role="button" tabindex="0" aria-label="${esc(unit.label)}から${esc(units[unit.head].label)}へ、${unit.dep}" style="--arc-color:${colors[unit.dep]}"><path class="line" d="${d}" marker-end="url(#arrow-${unit.dep})"/><path class="hit" d="${d}"/>${label}</g>`;
  });
  const selectedArc = active >= 0 ? arcs[active] : "";
  if (active >= 0) arcs[active] = "";
  $("arcs").setAttribute("viewBox",`0 0 ${inner.clientWidth} 205`);
  $("arcs").innerHTML = `<defs>${defs}</defs>${arcs.join("")}${selectedArc}`;
}

$("example").addEventListener("change",event => {exampleId = event.target.value;variantIndex = 0;selectedToken = 0;hasSelection = false;render();});
$("variants").addEventListener("click",event => {const button = event.target.closest("[data-variant]");if (!button) return;variantIndex=Number(button.dataset.variant);selectedToken=0;hasSelection = false;render();});
document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click",() => {mode=button.dataset.mode;render();}));
$("nodes").addEventListener("click",event => {const button=event.target.closest("[data-unit]");if(button) selectUnit(Number(button.dataset.unit));});
$("arcs").addEventListener("click",event => {const arc=event.target.closest("[data-unit]");if(arc) selectUnit(Number(arc.dataset.unit));});
$("arcs").addEventListener("keydown",event => {if (event.key !== "Enter" && event.key !== " ") return;const arc=event.target.closest("[data-unit]");if(arc){event.preventDefault();selectUnit(Number(arc.dataset.unit));}});
$("relations").addEventListener("click",event => {const row=event.target.closest("[data-unit]");if(row) selectUnit(Number(row.dataset.unit));});
$("roles").addEventListener("click",event => {const button=event.target.closest("[data-token]");if(button){selectedToken=Number(button.dataset.token);hasSelection=true;renderSelection();}});
window.addEventListener("resize",() => {if (!units.length) return;sizeDiagram();requestAnimationFrame(drawArcs);});
validateExamples();
render();
if (window.lucide) window.lucide.createIcons();
