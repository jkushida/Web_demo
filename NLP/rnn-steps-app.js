/* RNN 段階学習：画面（rnn-steps-engine.js の計算を表示する） */
(function () {
  "use strict";
  const R = window.RNNSteps;
  let W = R.WORDS, C = R.CORPUS, T = C.length - 1, V = R.V;
  /* 同じ入力の語で、次の語（正解）が違う2つの時刻（RNN が前の文脈を使う例）。なければ null */
  let PAIR = null;
  function findPair() {
    for (let a = 0; a < T; a++) for (let b = a + 1; b < T; b++) if (C[a] === C[b] && C[a + 1] !== C[b + 1]) return [a, b];
    return null;
  }
  const PRESETS = {
    textbook: { label: "第13回スライドの英文", text: "You say goodbye and I say hello." },
    like: { label: "英文：like が2回", text: "I like cats and you like dogs." },
    the: { label: "英文：2つの文", text: "The cat sat. The dog ran." },
    japanese: { label: "日本語（分かち書き）", text: "私 は 犬 が 好き 、 姉 は 猫 が 好き 。" },
    short: { label: "短い英文（3語）", text: "I drink coffee." },
  };
  const MAXTOK = 12;
  function tokenize(text) {
    return text.toLowerCase().replace(/([.,!?。、！？])/g, " $1 ").split(/\s+/).filter(Boolean);
  }
  function applyCorpus(text) {
    const toks = tokenize(text);
    if (toks.length < 3 || toks.length > MAXTOK) return `単語は3〜${MAXTOK}語にする（今は${toks.length}語）。`;
    R.setTokens(toks);
    W = R.WORDS; C = R.CORPUS; T = C.length - 1; V = R.V; PAIR = findPair();
    S.t = 0; S.H = Number($("hidden").value); S.D = Number($("wdim").value);
    $("vocab-mini").innerHTML = W.map((w, i) => `<span><b>${i}</b>${esc(w)}</span>`).join("");
    $("corpus-note").innerHTML = `入力 xs は最後の語を除く${T}語、正解 ts は1語ずらした${T}語。数字は単語 ID（語彙の番号）。語彙数 V ＝ ${V}。`;
    reset();
    return "";
  }
  const $ = (id) => document.getElementById(id);
  const TABS = ["data", "cell", "time", "lm", "train"];
  const S = { H: 2, D: 3, P: R.initParams(2, 3), tab: "data", t: 0, mode: "fwd", layer: 4, epoch: 0, hist: [], ppl0: null, running: false, playTimer: null, visited: {} };

  const fmt = (v, d = 3) => { const z = (0).toFixed(d); const s = Math.abs(v).toFixed(d); return (v < 0 && s !== z ? "−" : "") + s; };
  /* 0.5 や −0.3 のような切りのよい値は短く、それ以外は小数第3位まで */
  const num = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? String(parseFloat(v.toFixed(2))).replace("-", "−") : fmt(v, 3));
  const parf = (v) => (v < 0 ? `(${fmt(v)})` : fmt(v));
  const par = (v) => (v < 0 ? `(${num(v)})` : num(v));
  const vec = (v, d = 3) => "[" + v.map((x) => fmt(x, d)).join(", ") + "]";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  /* ---------- 数式：TeX を MathJax で SVG にする（HTML の中でも、図の中でも同じ見た目） ---------- */
  const TEXC = new Map();
  const texGet = (src) => {
    if (!TEXC.has(src)) {
      if (TEXC.size > 2500) TEXC.clear();   // 学習中は数値入りの式が増え続けるので、ためすぎない
      let r = null;
      try { const sv = window.MathJax.tex2svg(src, { display: false }).querySelector("svg"); r = { vb: sv.getAttribute("viewBox").split(/\s+/).map(Number), inner: sv.innerHTML }; } catch (e) { r = null; }
      TEXC.set(src, r);
    }
    return TEXC.get(src);
  };
  const tn = (v) => String(v).replace(/−/g, "-");   // 数式の中では半角のマイナスを使う
  const tex = (src) => { const r = texGet(src); if (!r) return esc(src); const [, y, w, h] = r.vb; return `<svg class="tex" xmlns="http://www.w3.org/2000/svg" viewBox="${r.vb.join(" ")}" style="width:${(w / 1000).toFixed(3)}em;height:${(h / 1000).toFixed(3)}em;vertical-align:${(-(y + h) / 1000).toFixed(3)}em" role="img" aria-label="${esc(src)}">${r.inner}</svg>`; };
  /* 図（SVG）の中に置く数式。y は文字のベースライン */
  const texS = (x, y, src, o = {}) => {
    const r = texGet(src), size = o.size || 15, anchor = o.anchor || "middle";
    if (!r) return `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${o.fill || "#202b2d"}">${esc(src)}</text>`;
    const [, vy, w, h] = r.vb, pw = w / 1000 * size, ph = h / 1000 * size, x0 = anchor === "middle" ? x - pw / 2 : anchor === "end" ? x - pw : x;
    return `<svg x="${x0.toFixed(2)}" y="${(y + vy / 1000 * size).toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" viewBox="${r.vb.join(" ")}" overflow="visible" style="color:${o.fill || "#202b2d"}">${r.inner}</svg>`;
  };
  /* 文の中の $...$ を数式にする */
  const tx = (html) => String(html).replace(/\$([^$]+)\$/g, (m, a) => tex(a.replace(/&amp;/g, "&")));
  const texDom = (root) => {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    while (tw.nextNode()) if (/\$[^$]+\$/.test(tw.currentNode.nodeValue) && !tw.currentNode.parentElement.closest("script,style,textarea,input,select")) list.push(tw.currentNode);
    list.forEach((n) => { const sp = document.createElement("span"); sp.innerHTML = tx(esc(n.nodeValue)); n.replaceWith(...sp.childNodes); });
  };
  const COL = { teal: "#087d79", gold: "#c98a12", red: "#b83f58", gray: "#9aa8a4", blue: "#4f93ba", ink: "#202b2d", xb: "#2a6fb0" };

  let F = null, BW = null;
  function recompute() { F = R.forward(S.P); BW = R.backward(S.P, F); if (S.ppl0 === null) S.ppl0 = F.perplexity; }

  /* ---------- SVG の共通部品（定義は1か所だけ：非表示の SVG の中の定義は参照できないため） ---------- */
  const DEFS_SRC = `<defs>
    <linearGradient id="gCap" x1="0" x2="1"><stop offset="0" stop-color="#f6d27a"/><stop offset=".45" stop-color="#fff6d6"/><stop offset="1" stop-color="#e2a93a"/></linearGradient>
    <linearGradient id="gBlk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff9ea"/><stop offset="1" stop-color="#f6e3b8"/></linearGradient>
    <linearGradient id="gAff" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f5fb" stop-opacity=".95"/><stop offset="1" stop-color="#b9dcef" stop-opacity=".75"/></linearGradient>
    <linearGradient id="gSoft" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3ecfc"/><stop offset="1" stop-color="#cdb8ee"/></linearGradient>
    <linearGradient id="gEmb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef8e6"/><stop offset="1" stop-color="#c4e3ad"/></linearGradient>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    ${Object.entries(COL).map(([n, c]) => `<marker id="ar-${n}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join("")}
    <marker id="ar-gray-s" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${COL.gray}"/></marker>
  </defs>`;
  function installDefs() {
    const d = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    d.setAttribute("width", "0"); d.setAttribute("height", "0"); d.setAttribute("aria-hidden", "true");
    d.style.position = "absolute"; d.innerHTML = DEFS_SRC; document.body.prepend(d);
  }
  const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 14}" fill="${o.fill || "#202b2d"}" text-anchor="${o.anchor || "middle"}" font-weight="${o.bold ? 700 : 500}"${o.italic ? ' font-style="italic"' : ""}${o.halo ? ' class="halo"' : ""}>${s}</text>`;
  const arrow = (x1, y1, x2, y2, c = "teal", w = 2.5) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${COL[c]}" stroke-width="${w}" marker-end="url(#ar-${c})"/>`;
  const capsule = (cx, cy, w, h) => `<g filter="url(#glow)"><rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="url(#gCap)" stroke="#c98a12" stroke-width="2"/></g>`;
  const hLabel = (x, y, t, size = 20) => texS(x, y, `\\vh_{${t}}`, { size, fill: "#6b4a00" });
  /* 値を色で表すマス：橙＝正、青＝負、濃いほど絶対値が大きい */
  const heat = (v, max = 1) => { const a = (Math.min(1, Math.abs(v) / max) * 0.8).toFixed(3); return v >= 0 ? `rgba(229,138,0,${a})` : `rgba(59,127,196,${a})`; };
  function cells(xc, y, vals, max, d, wTotal = 124, h = 24) {
    const w = wTotal / vals.length, x0 = xc - wTotal / 2;
    return vals.map((v, i) => `<rect x="${x0 + i * w}" y="${y}" width="${w - 2}" height="${h}" rx="3" fill="#fff"/><rect x="${x0 + i * w}" y="${y}" width="${w - 2}" height="${h}" rx="3" fill="${heat(v, max)}" stroke="#b9c4bf"/>` + txt(x0 + i * w + (w - 2) / 2, y + h / 2 + 4.5, fmt(v, d), { size: vals.length > 2 ? 10.5 : 13, bold: true })).join("");
  }

  /* ---------- 全体図（今どこ） ---------- */
  const MAP_TITLE = {
    data: "全体図：⓪で作るのは、いちばん下の<b>入力 xs</b> と、いちばん上の<b>正解 ts</b>。",
    cell: "全体図：①で見るのは、色の付いた <b>RNN の箱1つ</b>。下の単語を押すと時刻が変わる。",
    time: "②で見るのは、<b>RNN を横につないだ部分</b>（全時刻）。時刻は右の矢印で変える。",
    lm: "③で見るのは、選んだ時刻の<b>縦の1列</b>（4つの層）。時刻は右の矢印で変える。",
    train: "全体図：④では、<b>全部の時刻・全部の層</b>を使い、出した確率を正解 ts と比べる。",
  };
  function drawMap() {
    const x0 = 122, cw = Math.min(140, (1104 - x0) / T), bw = Math.min(100, cw - 14), bh = 22, cx = (i) => x0 + i * cw + cw / 2;
    const fsW = (w) => Math.min(15, (bw - 6) / Math.max(1, w.length) * 1.9);
    // 下から上へ：入力 xs → Embedding → RNN → Affine → Softmax（→ 正解 ts と比べる）
    const LNO = { emb: 1, rnn: 2, aff: 3, soft: 4 }, LNAME = { emb: "Embedding", rnn: "RNN", aff: "Affine", soft: "Softmax" };
    const rows = [["soft", "Softmax", 48, "url(#gSoft)", "#7d5fb5"], ["aff", "Affine", 100, "#cfe7f4", "#4f93ba"], ["rnn", "RNN", 152, "url(#gBlk)", "#c98a12"], ["emb", "Embedding", 204, "url(#gEmb)", "#5e9a3c"]];
    const wy = 256, wh = 38;
    const on = (kind, i) => {
      switch (S.tab) {
        case "data": return kind === "word" || kind === "target";
        case "cell": return (kind === "rnn" || kind === "word" || kind === "target") && i === S.t;
        case "time": return kind === "rnn" || kind === "word";
        case "lm": return i === S.t;
        default: return true;
      }
    };
    const op = (b) => (b ? 1 : 0.42);
    const up = (x, y1, y2, a) => `<g opacity="${op(a)}"><line x1="${x}" y1="${y1}" x2="${x}" y2="${y2 + 2}" stroke="${COL.gray}" stroke-width="2" marker-end="url(#ar-gray-s)"/></g>`;
    const hTag = (x, y, i, anchor) => texS(x, y, `\\vh_{${i}}`, { size: 13, anchor, fill: COL.teal });
    const D = 128;   // 上に足した「確率の棒グラフ」の分だけ、全体を下げる
    let s = `<g transform="translate(0,${D})">`, topTags = "", valAt = -9;   // 値つきのラベルは、ほかの列より手前に描く
    // 左の列の後ろに、下から上への大きな矢印（入力 → … → 正解 の向き）
    s += `<polygon points="10,232 10,88 0,88 62,44 124,88 114,88 114,232" fill="#e6f0f5" opacity=".7"/>`;
    s += txt(20, 18 - D, "正解 ts", { anchor: "start", size: 12, bold: true, fill: COL.red });
    s += txt(20, -62, "出力：", { anchor: "start", size: 12, bold: true, fill: "#627170" }) + txt(20, -46, `${V}語の確率`, { anchor: "start", size: 12, bold: true, fill: "#627170" });
    const DOES = { soft: `スコア → ${V}語の確率`, aff: `h → ${V}語のスコア`, rnn: "前の h と x → h", emb: "単語 ID → 分散表現 x" };   // 各層がすること
    rows.forEach(([kind, name, y]) => { s += txt(18, y + 11, name, { anchor: "start", size: 12, bold: true, fill: "#4b5856" }) + txt(18, y + 25, DOES[kind], { anchor: "start", size: 9.6, fill: "#4b5856" }); });
    s += txt(20, wy + 24, "入力 xs", { anchor: "start", size: 12, bold: true, fill: COL.teal });
    // 左端：流れの向き
    for (let i = 0; i < T; i++) {
      const sel = i === S.t;
      s += `<g data-t="${i}">`;
      if (sel && S.tab !== "train" && S.tab !== "time") s += `<rect x="${cx(i) - cw / 2 + 4}" y="${2 - D}" width="${cw - 8}" height="${wy + wh + 4 + D}" rx="6" fill="#e5f3ef" opacity=".7"/>`;
      s += `<rect x="${cx(i) - cw / 2}" y="${-D}" width="${cw}" height="${wy + wh + 8 + D}" fill="transparent"/>`;
      s += `<g opacity="${op(on("target", i))}">` + txt(cx(i), 18 - D, esc(W[C[i + 1]]), { size: Math.min(13.5, fsW(W[C[i + 1]])), bold: true, fill: COL.red }) + `</g>`;
      const colOn = sel && S.tab === "cell";   // ①：選んだ時刻の列は、値の流れを全部見せる（強調の太枠は RNN だけ）
      rows.forEach(([kind, , y, fill, stroke]) => {
        const a = on(kind, i);
        // 層の箱を押すと、③「4つの層」のその層の計算の説明へ移る
        const go = S.tab === "cell" || S.tab === "train" ? ` data-golayer="${LNO[kind]}"` : "";
        s += `<g${go}><g opacity="${op(a || colOn)}"><rect class="${go ? "gobox" : ""}" x="${cx(i) - bw / 2}" y="${y}" width="${bw}" height="${bh}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${a && S.tab !== "train" && S.tab !== "data" ? 2.4 : 1.2}"/>${go ? `<title>押すと、③「4つの層」の ${LNAME[kind]} 層の計算の説明へ</title>` : ""}</g>`;
        // 選んだ時刻の箱の中に、その層の重みを書く（どの層がどの重みを持つか）
        if (sel && S.tab !== "train" && S.tab !== "time" && cw >= 120) {
          const WT = { soft: null, aff: "\\Wa,\\ \\ba", rnn: "\\Wx,\\ \\Wh,\\ \\vb", emb: "\\mathbf{W_e}" };
          const JP = { soft: "重みなし" };
          s += WT[kind] ? texS(cx(i), y + bh / 2 + 4.5, WT[kind], { size: 13 }) : txt(cx(i), y + bh / 2 + 4.5, JP[kind], { size: 11.5, fill: "#4b5856" });
        }
        s += `</g>`;
      });
      // いちばん上：Softmax の出力（語彙の全単語の確率）。軸と単語の名前つき。赤が正解の語
      {
        const pr = F.steps[i].probs, tg = F.steps[i].target, a = on("soft", i) || on("target", i), hh = 52, yb = -28;
        const xl = cx(i) - bw / 2 + 2, w1 = (bw - 4) / V, fs = Math.max(8, Math.min(10, w1 * 1.1));
        let bars = `<path d="M${xl - 3},${yb - hh - 8} V${yb} H${cx(i) + bw / 2 + 2}" fill="none" stroke="#202b2d" stroke-width="1.2"/><path d="M${xl - 6},${yb - hh - 4} l3,-6 l3,6 z" fill="#202b2d"/>`;
        pr.forEach((pv, k) => {
          const bx = xl + k * w1, hgt = Math.max(1, pv * hh), ans = k === tg;
          bars += `<rect x="${bx + 0.5}" y="${yb - hgt}" width="${Math.max(1, w1 - 2)}" height="${hgt}" fill="${ans ? COL.red : "#c9d1ce"}" stroke="${ans ? "#8d2e43" : "#8b9794"}" stroke-width=".6"><title>${esc(W[k])}：${fmt(pv, 2)}</title></rect>`;
          bars += `<text x="${bx + w1 / 2 - 0.5}" y="${yb + 4}" style="writing-mode:vertical-rl" font-size="${[...W[k]].length >= 6 ? (fs * 0.84).toFixed(1) : fs}" fill="${ans ? COL.red : "#4b5856"}" font-weight="${ans ? 700 : 500}">${esc(W[k])}</text>`;
        });
        s += `<g opacity="${op(a)}">${bars}</g>` + up(cx(i), rows[0][2] - 1, 22, (a && on("soft", i)) || colOn);
      }
      // 下から上への矢印
      s += up(cx(i), wy - 1, rows[3][2] + bh, (on("word", i) && on("emb", i)) || colOn);
      for (let k = 3; k > 0; k--) s += up(cx(i), rows[k][2] - 1, rows[k - 1][2] + bh, (on(rows[k][0], i) && on(rows[k - 1][0], i)) || colOn);
      // 矢印の横に、そこを流れるデータを書く。選んだ時刻は具体的な値も出す（ID → x → h → スコア → 確率）
      {
        const showV = sel && S.tab !== "train" && S.tab !== "time" && cw >= 120, st = F.steps[i], selOn = sel && S.tab !== "train" && S.tab !== "time";
        const left = showV && cx(i) + 190 > 1106, vv = (v, d) => `[${v.map((q) => tn(fmt(q, d))).join(",\\,")}]`;
        const tag = (y, src, a, jp, fill) => {
          const r = texGet(src), size = 12.5, tw = src ? (r ? r.vb[2] / 1000 * size : 30) : 0, w = tw + (jp ? [...jp].reduce((q, c) => q + (c.charCodeAt(0) < 128 ? 6.2 : 11), 0) + 3 : 0), x = left ? cx(i) - 7 - w : cx(i) + 7;
          return `<g opacity="${op(a)}" pointer-events="none">` + (showV ? `<rect x="${x - 3}" y="${y - 12}" width="${w + 6}" height="17" rx="3" fill="#fff" opacity=".96"/>` : "") + (src ? texS(x, y, src, { size, anchor: "start", fill }) : "") + (jp ? `<text x="${x + tw + (src ? 3 : 0)}" y="${y}" font-size="11" fill="#4b5856">${jp}</text>` : "") + `</g>`;
        };
        const tags = [];
        if (showV) tags.push(tag(wy - 9, "", true, `単語 ID ${st.input}`));
        tags.push(tag(rows[3][2] - 9, `\\vx_{${i}}` + (showV ? `=${vv(st.x, 1)}` : ""), (on("emb", i) && on("rnn", i)) || selOn, "", COL.xb));
        tags.push(tag(rows[2][2] - 9, `\\vh_{${i}}` + (showV ? `=${vv(st.h, 2)}` : ""), (on("rnn", i) && on("aff", i)) || (S.tab === "cell" && i === S.t), "", COL.teal));
        if (showV) tags.push(tag(rows[1][2] - 9, `\\mathbf{s}_{${i}}`, true, `：${V}語のスコア`));
        if (showV) tags.push(tag(rows[0][2] - 9, `\\mathbf{y}_{${i}}`, true, `：${V}語の確率`));
        if (showV) { topTags += tags.join(""); valAt = left ? i - 1 : i; } else s += tags.join("");
      }
      const aw = on("word", i);
      s += `<g opacity="${op(aw)}"><rect class="wordbtn" x="${cx(i) - bw / 2}" y="${wy}" width="${bw}" height="${wh}" rx="6" fill="${sel ? COL.teal : "#fff"}" stroke="${COL.teal}" stroke-width="1.8"/>` + txt(cx(i), wy + 13, `時刻 ${i}`, { size: 10, fill: sel ? "#e5f3ef" : "#627170" }) + txt(cx(i), wy + 31, esc(W[C[i]]), { size: fsW(W[C[i]]), bold: true, fill: sel ? "#fff" : COL.teal }) + `</g>`;
      s += `</g>`;
      // RNN の横のつながり（h を次の時刻へ）
      const ry = rows[2][2] + bh / 2;
      const inOn = S.tab === "time" || S.tab === "train" || ((S.tab === "cell" || S.tab === "lm") && i === S.t);
      const outOn = S.tab === "time" || S.tab === "train" || ((S.tab === "cell" || S.tab === "lm") && i === S.t);
      const xa = i === 0 ? cx(0) - bw / 2 - 18 : cx(i - 1) + bw / 2;
      if (i > 0) s += `<g opacity="${op(inOn || ((S.tab === "lm" || S.tab === "cell") && i - 1 === S.t))}">` + arrow(xa, ry, cx(i) - bw / 2 - 1, ry, "teal", 1.8) + (cw - bw >= 30 && valAt !== i - 1 ? hTag((xa + cx(i) - bw / 2) / 2 - 2, ry - 6, i - 1, "middle") : "") + `</g>`;
      if (i === T - 1) s += `<g opacity="${op(outOn)}">` + arrow(cx(i) + bw / 2, ry, cx(i) + bw / 2 + 18, ry, "teal", 1.8) + `</g>`;
    }
    $("fig-map").innerHTML = s + topTags + `</g>`;
    $("map-title").innerHTML = MAP_TITLE[S.tab];
    $("time-info").innerHTML = `時刻 ${S.t}：入力 <span class="in">${esc(W[C[S.t]])}</span> → 正解 <span class="ans">${esc(W[C[S.t + 1]])}</span>`;
  }

  /* ---------- ⓪ の最初の図：言語モデルがすること ---------- */
  function drawGoal() {
    const st = F.steps[S.t];
    let s = "";
    // 左：それまでの単語（コンテキスト）
    s += `<rect x="8" y="30" width="400" height="160" rx="10" fill="#fff" stroke="#9aa8a4" stroke-width="1.5"/>`;
    s += `<rect x="24" y="16" width="190" height="28" rx="14" fill="${COL.teal}"/>` + txt(119, 35, "入力：それまでの単語", { size: 14, bold: true, fill: "#fff" });
    const gs = Math.min(55, 376 / T), gw = gs - 5, bx = (i) => 22 + i * gs;
    for (let i = 0; i < T; i++) {
      const used = i <= S.t;
      s += `<g data-t="${i}" opacity="${used ? 1 : 0.25}">`;
      s += txt(bx(i) + gw / 2, 82, gs < 45 ? String(i) : `時刻 ${i}`, { size: 10.5, fill: "#627170" });
      s += `<rect x="${bx(i)}" y="90" width="${gw}" height="34" rx="6" fill="${i === S.t ? "#e5f3ef" : "#f7f9f7"}" stroke="${COL.teal}" stroke-width="${i === S.t ? 2.4 : 1.3}"/>` + txt(bx(i) + gw / 2, 112, esc(W[C[i]]), { size: Math.min(13, (gw - 4) / Math.max(1, W[C[i]].length) * 1.5), bold: true, fill: COL.teal });
      if (i < T - 1) s += `<line x1="${bx(i) + gw}" y1="107" x2="${bx(i) + gs}" y2="107" stroke="#9aa8a4" stroke-width="1.5"/>`;
      s += `</g>`;
    }
    s += txt(208, 160, `時刻 ${S.t} までの ${S.t + 1} 語を、順に読む`, { size: 13, fill: "#627170", bold: true });
    s += arrow(410, 110, 452, 110, "teal", 3);
    // 中央：言語モデル
    s += `<rect x="456" y="40" width="200" height="140" rx="14" fill="#1f5f8b" stroke="#16476a" stroke-width="3"/>`;
    s += `<rect x="466" y="50" width="180" height="120" rx="10" fill="none" stroke="#6fa8d0" stroke-width="1.2" stroke-dasharray="4 4"/>`;
    s += txt(556, 112, "RNN", { size: 34, bold: true, fill: "#fff" });
    s += txt(556, 154, "中のしくみは①〜③", { size: 12.5, fill: "#d6e9f6" });
    s += arrow(658, 110, 700, 110, "blue", 3);
    // 右：次の語の確率
    s += `<rect x="704" y="30" width="408" height="160" rx="10" fill="#fff" stroke="#9aa8a4" stroke-width="1.5"/>`;
    const ctx = C.slice(0, S.t + 1).map((id) => W[id]).join(" ");
    s += `<rect x="718" y="16" width="300" height="28" rx="14" fill="${COL.blue}"/>` + txt(868, 35, "出力：次の語の確率", { size: 14, bold: true, fill: "#fff" });
    const order = st.probs.map((p, k) => [p, k]).sort((a, b) => b[0] - a[0]).slice(0, 4);
    order.forEach(([p, k], r) => {
      const y = 62 + r * 30, ans = k === st.target, top = r === 0;
      s += txt(800, y + 16, esc(W[k]), { anchor: "end", size: 14, bold: true, fill: ans ? COL.red : "#202b2d" });
      s += `<rect x="808" y="${y}" width="${Math.max(2, p * 200)}" height="22" rx="3" fill="${top ? COL.red : "#9aa8a4"}" stroke="${ans ? "#202b2d" : "none"}" stroke-width="2"/>`;
      s += txt(816 + p * 200, y + 16, (p * 100).toFixed(1) + "%" + (ans ? "（正解）" : ""), { anchor: "start", size: 13, bold: true, fill: ans ? COL.red : "#202b2d" });
    });
    s += txt(1100, 186, `上位4語。${V}語の合計は 100%`, { anchor: "end", size: 11.5, fill: "#627170" });
    s += `<text x="908" y="218" font-size="14" text-anchor="middle" fill="#202b2d" font-family="Times New Roman,serif">P( w | ${esc(ctx)} )</text>`;
    s += txt(908, 238, "w：次の語の候補。| の右：それまでの単語（条件）", { size: 11.5, fill: "#627170" });
    $("fig-goal").innerHTML = s;
    $("goal-note").innerHTML = S.epoch === 0
      ? `今は<b>学習前</b>なので、${V}語の確率はどれも 1/${V}（約 ${Math.round(100 / V)}%）に近い。④で学習すると、正解「${esc(W[st.target])}」の確率が上がる。左の入力の単語を押すと、読む単語の数が変わる。`
      : `重みを ${S.epoch} 回更新したあとの確率。正解「${esc(W[st.target])}」は ${(st.probs[st.target] * 100).toFixed(1)}%。`;
  }

  /* ---------- ⓪ 学習データ ---------- */
  function drawData() {
    drawGoal();
    const toks = C.map((id) => W[id]);
    $("d-tokens").textContent = JSON.stringify(toks).replace(/,/g, ", ");
    $("d-corpus").textContent = "[" + C.join(", ") + "]";
    const n = C.length, x0 = 110, cw = Math.min(118, (1112 - x0) / n), dw = Math.min(88, cw - 8), cx = (i) => x0 + i * cw + cw / 2;
    const fz = (w, mx) => Math.min(mx, (dw - 6) / Math.max(1, w.length) * 1.9);
    let s = "";
    s += txt(16, 24, "文", { anchor: "start", size: 15, bold: true, fill: "#627170" });
    s += txt(16, 64, "corpus", { anchor: "start", size: 15, bold: true, fill: "#627170" });
    s += txt(16, 122, "xs（入力）", { anchor: "start", size: 15, bold: true, fill: COL.teal });
    s += txt(16, 176, "ts（正解）", { anchor: "start", size: 15, bold: true, fill: COL.red });
    for (let i = 0; i < n; i++) {
      s += txt(cx(i), 24, esc(toks[i]), { size: fz(toks[i], 17), bold: true });
      s += arrow(cx(i), 30, cx(i), 44, "gray", 1.5);
      s += `<rect x="${cx(i) - dw / 2}" y="46" width="${dw}" height="28" rx="6" fill="#fff" stroke="#9aa8a4" stroke-width="1.5"/>` + txt(cx(i), 65, String(C[i]), { size: 16, bold: true });
    }
    for (let t = 0; t < n - 1; t++) {
      const sel = t === S.t;
      s += `<path d="M${cx(t) + 26},136 C${cx(t) + 56},146 ${cx(t + 1) - 56},146 ${cx(t + 1) - 26},153" fill="none" stroke="${sel ? "#202b2d" : "#9aa8a4"}" stroke-width="${sel ? 2.6 : 1.5}" marker-end="url(#ar-${sel ? "ink" : "gray"})"/>`;
      s += `<g data-t="${t}"><rect x="${cx(t) - dw / 2}" y="102" width="${dw}" height="34" rx="6" fill="${sel ? COL.teal : "#e5f3ef"}" stroke="${COL.teal}" stroke-width="1.5"/>` + txt(cx(t), 119, esc(W[C[t]]), { size: fz(W[C[t]], 15), bold: true, fill: sel ? "#fff" : COL.teal }) + txt(cx(t), 131, `ID ${C[t]}`, { size: 10.5, fill: sel ? "#fff" : COL.teal }) + `</g>`;
      s += `<rect x="${cx(t + 1) - dw / 2}" y="156" width="${dw}" height="34" rx="6" fill="${sel ? COL.red : "#fff0f1"}" stroke="${COL.red}" stroke-width="1.5"/>` + txt(cx(t + 1), 173, esc(W[C[t + 1]]), { size: fz(W[C[t + 1]], 15), bold: true, fill: sel ? "#fff" : COL.red }) + txt(cx(t + 1), 185, `ID ${C[t + 1]}`, { size: 10.5, fill: sel ? "#fff" : COL.red });
    }
    s += `<line x1="${x0 + 10}" y1="94" x2="${x0 + (n - 1) * cw - 10}" y2="94" stroke="${COL.teal}" stroke-width="2"/>` + txt(x0 + 14, 89, "corpus[:-1]（最後の語を除く）", { anchor: "start", size: 13, fill: COL.teal, bold: true });
    s += `<line x1="${x0 + cw + 10}" y1="198" x2="${x0 + n * cw - 10}" y2="198" stroke="${COL.red}" stroke-width="2"/>` + txt(x0 + cw + 14, 214, "corpus[1:]（最初の語を除く）", { anchor: "start", size: 13, fill: COL.red, bold: true });
    s += txt(cx(n - 1), 117, cw < 100 ? "入力に" : "入力にしない", { size: 12.5, fill: "#9aa8a4" }) + (cw < 100 ? txt(cx(n - 1), 131, "しない", { size: 12.5, fill: "#9aa8a4" }) : "");
    s += txt(cx(0), 171, cw < 100 ? "正解に" : "正解にしない", { size: 12.5, fill: "#9aa8a4" }) + (cw < 100 ? txt(cx(0), 185, "しない", { size: 12.5, fill: "#9aa8a4" }) : "");
    $("fig-data").innerHTML = s;
    $("data-shape").innerHTML = `<b>データの形：</b>xs と ts はどちらも、長さ T ＝ ${T} の単語 ID の列。この例文は1文だけなので、形は（データの数 N, 時刻の数 T）＝ (1, ${T})。`;
    $("calc-data").innerHTML = `<thead><tr><th>時刻 t</th><th>入力 xs[t]</th><th>正解 ts[t]（次の語）</th></tr></thead><tbody>${C.slice(0, -1).map((id, t) => `<tr class="${t === S.t ? "result" : ""}"><td>${t}</td><td>${esc(W[id])}（ID ${id}）</td><td style="color:var(--red);font-weight:600">${esc(W[C[t + 1]])}（ID ${C[t + 1]}）</td></tr>`).join("")}</tbody>`;
  }

  /* ---------- ① の最初の図：ループする RNN と、展開した図 ---------- */
  function drawLoop() {
    const st = F.steps[S.t];
    let s = "";
    const circ = (x, y, r, fill, stroke, label, sub, ink) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>` + texS(x, y + 6, `\\mathbf{${label}}_{${sub}}`, { size: r > 21 ? 18 : 16, fill: ink || stroke });
    // 左：ループする RNN（実体は1つ）
    s += `<rect x="10" y="10" width="330" height="300" rx="10" fill="#e5f3ef" opacity=".6"/>`;
    s += txt(175, 34, "実際にあるのは、この RNN 1つだけ", { size: 15, bold: true, fill: COL.teal });
    s += `<rect x="105" y="140" width="140" height="62" rx="8" fill="url(#gBlk)" stroke="${COL.teal}" stroke-width="4"/>` + txt(175, 170, "RNN", { size: 20, bold: true }) + txt(175, 191, "重み：全時刻で共通", { size: 11.5, fill: "#8c6511" });
    s += arrow(175, 138, 175, 100, "gold", 2.5);
    s += circ(175, 76, 23, "#fff3d6", "#8c6511", "h", "t");
    s += txt(205, 72, `出力 ${vec(st.h, 2)}`, { anchor: "start", size: 12, bold: true, fill: "#8c6511", halo: true });
    s += arrow(175, 262, 175, 206, "xb", 2.5);
    s += circ(175, 268, 21, COL.xb, COL.xb, "x", "t", "#fff");
    s += txt(203, 264, `今の単語：${esc(W[C[S.t]])}`, { anchor: "start", size: 13, bold: true, fill: COL.xb, halo: true });
    s += txt(203, 282, `x はその単語のベクトル`, { anchor: "start", size: 11.5, bold: true, fill: COL.xb, halo: true });
    s += txt(203, 298, `（分散表現）${vec(st.x, 1)}`, { anchor: "start", size: 11.5, fill: COL.xb, halo: true });
    s += `<path d="M175,127 H272 V171 H249" fill="none" stroke="${COL.teal}" stroke-width="2.5" marker-end="url(#ar-teal)"/><circle cx="175" cy="127" r="4" fill="${COL.teal}"/>`;
    s += txt(186, 120, "2つに分かれる（同じ値）", { anchor: "start", size: 11.5, bold: true, fill: "#202b2d" });
    s += txt(280, 152, "自分自身に", { anchor: "start", size: 11.5, bold: true, fill: COL.teal });
    s += txt(280, 168, "戻る", { anchor: "start", size: 11.5, bold: true, fill: COL.teal });
    s += txt(20, 150, `時刻 ${S.t}`, { anchor: "start", size: 22, bold: true, fill: COL.teal });
    s += txt(18, 284, "ループで戻ってくる", { anchor: "start", size: 11.5, bold: true, fill: COL.teal }) + texS(126, 284, `\\vh_{${S.t - 1}}`, { anchor: "start", size: 13, fill: COL.teal });
    s += txt(18, 300, S.t === 0 ? "＝ 0（最初の時刻なので）" : `＝ ${vec(st.hPrev, 2)}（時刻${S.t - 1}の出力）`, { anchor: "start", size: 11.5, fill: COL.teal });
    s += txt(372, 172, "＝", { size: 32, bold: true, fill: "#627170" });
    // 右：同じ RNN を時刻ごとに写して並べた図
    const x0 = 420, step = T > 1 ? Math.min(100, (1110 - 44 - x0 - 58) / (T - 1)) : 100, bw = Math.min(58, step * 0.6), mid = x0 + ((T - 1) * step + bw) / 2;
    s += txt(mid, 30, "左の1つの RNN を、時刻ごとに写して横に並べた図", { size: 15, bold: true, fill: "#627170" });
    s += txt(mid, 50, `${T}個の別のモデルではない（点線の箱は、ほかの時刻の同じ RNN）`, { size: 12.5, fill: COL.red, bold: true });
    for (let i = 0; i < T; i++) {
      const x = x0 + i * step, xc = x + bw / 2, sel = i === S.t;
      s += `<g data-t="${i}" opacity="${sel ? 1 : 0.6}">`;
      s += `<rect x="${x}" y="144" width="${bw}" height="54" rx="8" fill="${sel ? "url(#gBlk)" : "#fffdf6"}" stroke="${sel ? COL.teal : "#c98a12"}" stroke-width="${sel ? 4 : 1.6}"${sel ? "" : ' stroke-dasharray="6 4"'}/>`;
      s += txt(xc, 176, "RNN", { size: bw < 50 ? 12 : 14, bold: true, fill: sel ? "#202b2d" : "#8c6511" });
      s += arrow(xc, 142, xc, 104, "gold", 2);
      s += circ(xc, 84, 19, "#fff3d6", "#8c6511", "h", i);
      s += arrow(xc, 246, xc, 202, "xb", 2);
      s += circ(xc, 264, 19, sel ? COL.xb : "#e8f0f8", COL.xb, "x", i, sel ? "#fff" : COL.xb);
      s += txt(xc, 300, esc(W[C[i]]), { size: Math.min(13.5, step / Math.max(1, W[C[i]].length) * 1.7), bold: true, fill: COL.xb });
      s += `</g>`;
      s += `<line x1="${xc}" y1="320" x2="${xc}" y2="328" stroke="#627170" stroke-width="1.5"/>` + txt(xc, 342, `t=${i}`, { size: 12, bold: sel, fill: sel ? COL.teal : "#627170" });
      // 出力 h の矢印から分かれて、右（次の時刻の RNN）へ渡す（左の図のループを横に伸ばしたもの）
      const vx = i < T - 1 ? x + bw + (step - bw) / 2 : x + bw + 14;
      s += `<circle cx="${xc}" cy="128" r="3.5" fill="${COL.teal}"/>`;
      if (sel && i < T - 1) s += txt(xc + 6, 122, `時刻${i + 1}へ`, { anchor: "start", size: 10.5, bold: true, fill: COL.teal, halo: true });
      if (i < T - 1) s += `<path d="M${xc},128 H${vx} V171 H${x + step - 3}" fill="none" stroke="${COL.teal}" stroke-width="2" marker-end="url(#ar-teal)"/>`;
      else s += `<path d="M${xc},128 H${vx + 10}" fill="none" stroke="${COL.teal}" stroke-width="2" marker-end="url(#ar-teal)"/>` + texS(vx + 16, 132, `\\vh_{${i}}`, { anchor: "start", size: 13, fill: COL.teal });
    }
    s += arrow(x0, 324, x0 + (T - 1) * step + bw, 324, "gray", 1.5) + txt(x0 + (T - 1) * step + bw, 316, "時間", { anchor: "end", size: 12, fill: "#627170", bold: true });
    s += `<text x="14" y="368" font-size="13" fill="#202b2d">・<tspan fill="${COL.teal}" font-weight="700">→ 緑の矢印</tspan>：出力 h から分かれて、次の時刻の RNN へ渡す（左の図のループを横に伸ばしたもの）</text>`;
    s += `<text x="14" y="389" font-size="13" fill="#202b2d">・<tspan fill="${COL.xb}" font-weight="700">↑ 下の青の矢印</tspan>：その時刻の単語の分散表現 x を入れる</text>`;
    s += `<text x="14" y="410" font-size="13" fill="#202b2d">・<tspan fill="#8c6511" font-weight="700">↑ 上の h</tspan>：その時刻の RNN の出力（隠れ状態）。その時刻までに読んだ単語をまとめた値で、上の層（③の Affine・Softmax）へ送り、次の語の予測に使う</text>`;
    $("fig-loop").innerHTML = s;
    $("cell-t-label").textContent = `${S.t}「${W[C[S.t]]}」`;
  }

  /* ---------- ① RNN レイヤ（1時刻） ---------- */
  function embTable(sel) {
    return `<thead><tr><th>単語（ID）</th>${S.P.E[0].map((_, i) => `<th>${i + 1}つ目</th>`).join("")}</tr></thead><tbody>${S.P.E.map((row, id) => `<tr class="${id === sel ? "on" : ""}"><td>${esc(W[id])}（${id}）${id === sel ? "　← この行が x" : ""}</td>${row.map((v) => `<td>${num(v)}</td>`).join("")}</tr>`).join("")}</tbody>`;
  }
  function drawCell() {
    drawLoop();
    const st = F.steps[S.t], w = W[st.input], P = S.P;
    const tl = S.t === 0 ? "−1" : String(S.t - 1), tlx = S.t - 1;
    const fd = 2, fs = S.H === 2 ? 0 : 2;
    let s = "";
    s += arrow(20, 300, 221, 300, "teal", 3);
    s += `<g data-link="hprev">`;
    s += txt(24, 280, "前の隠れ状態", { anchor: "start", size: 19, bold: true, fill: COL.teal }) + texS(146, 280, `\\vh_{${tlx}}`, { anchor: "start", size: 20, fill: COL.teal });
    s += txt(24, 328, vec(st.hPrev, fd), { anchor: "start", size: 18 - fs, fill: COL.teal, bold: true });
    s += txt(24, 350, S.t === 0 ? "最初の時刻なので 0" : `時刻 ${S.t - 1}「${esc(W[C[S.t - 1]])}」の出力`, { anchor: "start", size: 16, fill: "#627170" });
    s += `</g>`;
    // 重みを掛ける場所：前の h には W_h、x には W_x を掛けて箱に入る（右の行列 W_h・W_x と対応）
    s += `<g data-link="wh">` + texS(192, 324, "\\times\\Wh", { size: 20, fill: "#8c6511" }) + `</g>`;
    s += `<g data-link="wx">` + texS(348, 412, "\\times\\Wx", { anchor: "end", size: 20, fill: "#8c6511" }) + `</g>`;
    s += `<g>`;
    s += `<rect x="225" y="236" width="270" height="128" rx="14" fill="url(#gBlk)" stroke="#c98a12" stroke-width="2.5"/>`;
    s += txt(360, 276, "RNN", { size: 26, bold: true });
    s += texS(360, 318, `\\tanh(\\vh_{${tlx}}\\Wh+\\vx_{${S.t}}\\Wx+\\vb)`, { size: 19 });
    s += txt(360, 348, "重みはどの時刻も同じ", { size: 17, fill: "#627170" });
    s += `</g>`;
    s += `<rect x="280" y="484" width="160" height="42" rx="8" fill="#fff" stroke="${COL.xb}" stroke-width="2"/>` + txt(360, 512, `${esc(w)}（ID ${st.input}）`, { size: 19, bold: true, fill: COL.xb });
    s += arrow(360, 482, 360, 368, "xb", 3);
    // ID → 分散表現 の過程：Embedding 層が表 W_e の ID 番目の行を取り出す
    s += txt(374, 448, "Embedding 層：下の表から", { anchor: "start", size: 16.5, fill: "#5d4320", bold: true });
    s += txt(374, 468, `ID ${st.input} の行を取り出す`, { anchor: "start", size: 16.5, fill: "#5d4320" });
    s += `<g data-link="x">`;
    s += txt(374, 398, "単語の分散表現", { anchor: "start", size: 18, fill: COL.xb, bold: true }) + texS(506, 398, `\\vx_{${S.t}}`, { anchor: "start", size: 19, fill: COL.xb });
    s += txt(374, 421, vec(st.x, 1), { anchor: "start", size: 17, fill: COL.xb });
    s += `</g>`;
    // 出力 h：RNN の真上に置き、そこから上（次の層）と右（次の時刻）へ分かれる
    s += arrow(360, 234, 360, 208, "gold", 3);
    s += `<g data-link="h">` + capsule(360, 180, 116, 50) + hLabel(358, 188, S.t, 22) + texS(296, 186, `\\vh_{${S.t}}=[${st.h.map((v) => tn(fmt(v, fd))).join(",\\ ")}]`, { anchor: "end", size: 19 - fs, fill: "#8c6511" }) + `</g>`;
    s += txt(296, 210, "各成分は −1〜1 の範囲（tanh の出力）", { anchor: "end", size: 16.5, fill: "#8c6511", bold: true });
    s += txt(296, 230, "上と右へ、同じ値のコピーを送る", { anchor: "end", size: 16.5, fill: "#627170" });
    s += arrow(360, 154, 360, 76, "gold", 3);
    s += txt(360, 64, "上：次の層へ（予測を作る）", { size: 19, fill: "#8c6511", bold: true });
    s += arrow(418, 180, 604, 180, "gold", 3);
    s += txt(511, 166, "右：次の時刻へ", { size: 19, fill: "#8c6511", bold: true });
    // 左下：tanh のグラフ（箱の中の tanh が、和をどう変えるか）
    {
      const ox = 34, oy = 411, gw = 196, gh = 78, mx = ox + gw / 2, my = oy + gh / 2, kx = gw / 2 / 3, ky = gh / 2 - 8;
      const gx = (v) => mx + Math.max(-3, Math.min(3, v)) * kx, gy = (v) => my - v * ky;
      let g = `<rect x="${ox - 10}" y="${oy - 26}" width="${gw + 20}" height="${gh + 48}" rx="8" fill="#fff" stroke="#d7e0dc"/>`;
      g += texS(ox - 2, oy - 8, "\\tanh", { anchor: "start", size: 14 }) + txt(ox + 36, oy - 8, "：どんな値も −1〜1 に収める", { anchor: "start", size: 11.5, fill: "#627170" });
      g += `<line x1="${ox}" y1="${my}" x2="${ox + gw}" y2="${my}" stroke="#9aa8a4"/><line x1="${mx}" y1="${oy}" x2="${mx}" y2="${oy + gh}" stroke="#9aa8a4"/>`;
      g += `<line x1="${ox}" y1="${gy(1)}" x2="${ox + gw}" y2="${gy(1)}" stroke="#c5d0cc" stroke-dasharray="4 4"/><line x1="${ox}" y1="${gy(-1)}" x2="${ox + gw}" y2="${gy(-1)}" stroke="#c5d0cc" stroke-dasharray="4 4"/>`;
      g += txt(ox + gw - 2, gy(1) - 3, "1", { anchor: "end", size: 10.5, fill: "#627170" }) + txt(ox + gw - 2, gy(-1) + 11, "−1", { anchor: "end", size: 10.5, fill: "#627170" });
      let d = "";
      for (let v = -3; v <= 3.0001; v += 0.1) d += `${d ? "L" : "M"}${gx(v).toFixed(1)},${gy(Math.tanh(v)).toFixed(1)}`;
      g += `<path d="${d}" fill="none" stroke="${COL.teal}" stroke-width="2.2"/>`;
      st.pre.forEach((pv, j) => { const px = gx(pv), py = gy(st.h[j]); g += `<line x1="${px}" y1="${my}" x2="${px}" y2="${py}" stroke="${COL.gold}" stroke-dasharray="3 3"/><circle cx="${px}" cy="${py}" r="4.5" fill="${COL.gold}" stroke="#fff" stroke-width="1.3"><title>${fmt(pv)} → ${fmt(st.h[j])}</title></circle>`; });
      g += txt(ox + gw / 2, oy + gh + 16, "横：入れる値（和）　縦：出力　●：今の値", { size: 10, fill: "#627170" });
      s += g;
    }
    $("fig-cell").innerHTML = s;
    // 対応する部分を囲む破線（マウスを乗せたときだけ見える）
    $("fig-cell").querySelectorAll("g[data-link]").forEach((g) => {
      const b = g.getBBox(), r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      r.setAttribute("x", b.x - 6); r.setAttribute("y", b.y - 6); r.setAttribute("width", b.width + 12); r.setAttribute("height", b.height + 12);
      r.setAttribute("rx", 8); r.setAttribute("class", "ants"); g.appendChild(r);
    });

    $("emb-cell").innerHTML = embTable(st.input);
    // 式の各部分も、図・行列と同じ data-link で対応づける（マウスを乗せると赤い下線）
    { const pc = (k, src) => `<span data-link="${k}">${tex(src)}</span>`, op = (src) => `<span class="op">${tex(src)}</span>`;
      $("cell-formula").innerHTML = pc("h", "\\vh_t") + op("=") + tex("\\tanh(") + pc("hprev", "\\vh_{t-1}") + pc("wh", "\\Wh") + op("+") + pc("x", "\\vx_t") + pc("wx", "\\Wx") + op("+") + pc("b", "\\vb") + tex(")"); }
    $("cell-hdim").innerHTML = `隠れ状態の次元 ${tex(`H=${S.H}`)}<small>${tex("\\vh_t")} は ${S.H} 個の値。<br>入力 ${tex("\\vx_t")} は ${S.D} 個の値（D ＝ ${S.D}）。D と H は左の設定で変えられる</small>`;
    $("calc-cell").innerHTML = `<thead><tr><th>計算</th><th>値</th><th>説明</th></tr></thead><tbody>
      <tr><td>${tex(`\\vh_{${tlx}}\\Wh`)}</td><td class="num">${vec(st.hW)}</td><td>前の時刻の記憶を変換</td></tr>
      <tr><td>${tex(`\\vx_{${S.t}}\\Wx`)}</td><td class="num">${vec(st.xW)}</td><td>今の単語「${esc(w)}」を変換</td></tr>
      <tr><td>${tex("\\vb")}</td><td class="num">${vec(P.b)}</td><td>バイアス</td></tr>
      <tr class="top"><td>3つの和</td><td class="num">${vec(st.pre)}</td><td>${tex("\\tanh")} に入れる値</td></tr>
      <tr class="result"><td>${tex(`\\vh_{${S.t}}=\\tanh`)}(和)</td><td class="num">${vec(st.h)}</td><td>−1〜1 に収まる</td></tr></tbody>`;

    // 行列の形で見る（CBOW実験室と同じ書き方：青＝入力 x の次元、橙＝隠れ状態 h の次元）
    const xd = (t) => `<span class="dx">${t}</span>`, hd = (t) => `<span class="dh">${t}</span>`;
    const hN = Array.from({ length: S.H }, (_, j) => `h[${j}]`), xN = Array.from({ length: S.D }, (_, i) => `x[${i}]`);
    const mat = (name, shape, rows, cols, colCls, cls, foot, link) => `<div class="mx-wrap ${cls}"${link ? ` data-link="${link}"` : ""}><div class="mx-name">${name}<small>（${shape}）</small></div><table class="mx-t"><thead><tr>${cols.map((c) => `<th class="${colCls}">${c}</th>`).join("")}</tr></thead></table><div class="mx"><table class="mx-t">${rows.map((r) => `<tr>${r.map((v) => `<td>${fmt(v, 2)}</td>`).join("")}</tr>`).join("")}</table></div><div class="mx-foot">${foot || ""}</div></div>`;
    const opx = (t) => `<span class="mx-op${t === "×" ? " mul" : t === "＋" ? " plus" : ""}">${t}</span>`;
    $("mat-cell").innerHTML =
      `<div class="mx-all"><div class="mx-row"><div class="mx-line${S.H > 2 || S.D > 3 ? " wide" : ""}">` +
        `<div class="mx-grp">${mat(tex(`\\vh_{${tlx}}`), `1 × ${hd(S.H)}`, [st.hPrev], hN, "dh", "vecin", "前の h", "hprev")}${opx("×")}${mat(tex("\\Wh"), `${hd(S.H)} × ${hd(S.H)}`, P.Wh, hN, "dh", "", `行：前の h<br>列：${hd("新しい h")}`, "wh")}</div>` +
        `<div class="mx-grp">${opx("＋")}${mat(tex(`\\vx_{${S.t}}`), `1 × ${xd(S.D)}`, [st.x], xN, "dx", "vecx", `「${esc(w)}」のベクトル`, "x")}${opx("×")}${mat(tex("\\Wx"), `${xd(S.D)} × ${hd(S.H)}`, P.Wx, hN, "dh", "", `行：${xd("x の次元")}<br>列：${hd("新しい h")}`, "wx")}</div>` +
        `<div class="mx-grp">${opx("＋")}${mat(tex("\\vb"), `1 × ${hd(S.H)}`, [P.b], hN, "dh", "", "バイアス", "b")}</div></div>` +
        `</div><div class="mx-row">` +
        `<div class="mx-grp">${opx("＝")}${mat("和", `1 × ${hd(S.H)}`, [st.pre], hN, "dh", "", "3つの項の和", "")}</div>` +
        `<div class="mx-grp">${opx(`→ ${tex("\\tanh")} →`)}${mat(tex(`\\vh_{${S.t}}`), `1 × ${hd(S.H)}`, [st.h], hN, "dh", "res", "新しい h", "h")}</div>` +
      `</div></div>` +
      `<p class="field-note" style="margin:2px 0 10px">1行の行列（ベクトル）に、重みの行列を右から掛ける。掛ける側の列の数と、重みの行の数が同じ（${hd(S.H)} と ${hd(S.H)}、${xd(S.D)} と ${xd(S.D)}）。どの項も結果は 1 × ${hd(S.H)} になるので、足し合わせられる。表示は小数第2位まで。<br><b>左の図や行列にマウスを乗せると、対応する部分が破線で囲まれる。</b></p>`;

    // 掛け算の中身：どの行（ベクトル）とどの列（重み）を掛けているかを、マウスを乗せると色で示す
    {
      const n3 = (v) => num(Number(v.toFixed(3)));
      const pmH = (id, M, cls) => `<table class="pm">${M.map((r, i) => `<tr>${r.map((v, j) => `<td class="${cls}" data-k="${id}-${i}-${j}" data-hl="${id}-${i}-${j} t-${id}-${i}-${j} v-${id}-${i}">${n3(v)}</td>`).join("")}</tr>`).join("")}</table>`;
      const vecH = (id, v, f) => `<table class="pm"><tr>${v.map((q, i) => `<td class="vk" data-k="v-${id}-${i}">${f(q)}</td>`).join("")}</tr></table>`;
      const block = (id, vname, wname, v, M, out, f, dims) => {
        let o = `<div class="ex-row">${tex(vname)} ＝ ${vecH(id, v, f)}（1×${v.length}）　　${tex(wname)} ＝ ${pmH(id, M, "wk")}（${dims}）</div>`;
        for (let j = 0; j < S.H; j++) {
          const keys = v.map((_, i) => `v-${id}-${i} ${id}-${i}-${j}`).join(" ") + ` r-${id}-${j}`;
          o += `<div class="ex-line" data-hl="${keys}">${tex(vname + wname)} の${j + 1}つ目 ＝ ` +
            v.map((q, i) => `<span class="tk" data-k="t-${id}-${i}-${j}" data-hl="v-${id}-${i} ${id}-${i}-${j} t-${id}-${i}-${j}">${f(q)} × ${par(Number(M[i][j].toFixed(3)))}</span>`).join(" ＋ ") +
            ` ＝ <b>${fmt(out[j])}</b></div>`;
        }
        // 結果：1 × H の行ベクトル（j つ目の式の答えが j 列目に入る）
        o += `<div class="ex-row ex-res">${tex(vname + wname)} ＝ <table class="pm"><tr>${out.map((q, j) => `<td class="rk" data-k="r-${id}-${j}">${fmt(q)}</td>`).join("")}</tr></table>（1×${S.H}）　形：(1×${v.length}) (${dims}) ＝ (1×${S.H})</div>`;
        return o;
      };
      let o = `<div class="ex-hint">式の行にマウスを乗せると、掛けている<b class="c-v">ベクトルの行</b>と<b class="c-w">重みの列</b>に色が付く。</div>`;
      o += block("wx", `\\vx_{${S.t}}`, "\\Wx", st.x, P.Wx, st.xW, num, `${S.D}×${S.H}`);
      o += `<div class="ex-gap"></div>`;
      if (S.t === 0) o += `<div class="ex-row">${tex("\\vh_{-1}\\Wh")}：前の ${tex("\\vh")} がすべて 0 なので、結果もすべて 0</div>`;
      else o += block("wh", `\\vh_{${tlx}}`, "\\Wh", st.hPrev, P.Wh, st.hW, (q) => fmt(q), `${S.H}×${S.H}`);
      o += `<div class="ex-gap"></div>`;
      for (let j = 0; j < S.H; j++) o += `<div class="ex-row">` + tx(esc(`$\\vh_{${S.t}}$ の${j + 1}つ目 ＝ $\\tanh(${tn(fmt(st.hW[j]))}+${tn(parf(st.xW[j]))}+${tn(parf(P.b[j]))})=\\tanh(${tn(fmt(st.pre[j]))})=${tn(fmt(st.h[j]))}$`)) + `</div>`;
      o += `<div class="ex-row ex-note">（表示は小数第3位まで。計算は丸める前の値で行っている）</div>`;
      $("expand-cell-body").innerHTML = o;
    }

    // tanh のグラフ
    const gx = (v) => 210 + v * 70, gy = (v) => 85 - v * 60;
    let g = `<line x1="20" y1="85" x2="400" y2="85" stroke="#9aa8a4"/><line x1="210" y1="12" x2="210" y2="158" stroke="#9aa8a4"/>`;
    g += `<line x1="20" y1="${gy(1)}" x2="400" y2="${gy(1)}" stroke="#d7e0dc" stroke-dasharray="4 4"/><line x1="20" y1="${gy(-1)}" x2="400" y2="${gy(-1)}" stroke="#d7e0dc" stroke-dasharray="4 4"/>`;
    g += txt(398, gy(1) - 4, "1", { anchor: "end", size: 12, fill: "#627170" }) + txt(398, gy(-1) + 14, "−1", { anchor: "end", size: 12, fill: "#627170" }) + txt(398, 100, "tanh に入れる値", { anchor: "end", size: 11.5, fill: "#627170" });
    let d = "";
    for (let v = -2.7; v <= 2.7001; v += 0.1) d += `${d ? "L" : "M"}${gx(v).toFixed(1)},${gy(Math.tanh(v)).toFixed(1)}`;
    g += `<path d="${d}" fill="none" stroke="${COL.teal}" stroke-width="2.5"/>`;
    st.pre.forEach((p, j) => {
      const px = gx(Math.max(-2.7, Math.min(2.7, p))), py = gy(st.h[j]);
      g += `<line x1="${px}" y1="85" x2="${px}" y2="${py}" stroke="${COL.gold}" stroke-dasharray="3 3"/><circle cx="${px}" cy="${py}" r="5.5" fill="${COL.gold}" stroke="#fff" stroke-width="1.5"/>`;
      g += `<circle cx="34" cy="${24 + j * 19}" r="4.5" fill="${COL.gold}"/>` + txt(46, 29 + j * 19, `${fmt(p)} → ${fmt(st.h[j])}`, { anchor: "start", size: 13, bold: true, fill: "#8c6511", halo: true });
    });
    g += txt(46, 29 + S.H * 19, "（和 → h）", { anchor: "start", size: 11.5, fill: "#627170" });
    if ($("fig-tanh")) $("fig-tanh").innerHTML = g;

    $("check-cell").hidden = !PAIR;
    if (PAIR) {
      const [a, b] = PAIR, ha = F.steps[a], hb = F.steps[b];
      $("check-cell-q").innerHTML = `時刻${a}と時刻${b}は、どちらも入力が ${esc(W[C[a]])}。x は同じか。h は同じか。`;
      const before = (t) => (t === 0 ? "文の最初" : `${esc(W[C[t - 1]])} の後`);
      $("check-cell-ans").innerHTML = `x は同じ（どちらも ${vec(ha.x, 1)}）。h は違う（時刻${a}：${vec(ha.h)}、時刻${b}：${vec(hb.h)}）。違いは「前の隠れ状態」から来る。時刻${a}は${before(a)}、時刻${b}は${before(b)}なので、引き継いだ h が違う。`;
    }
    $("cell-note").textContent = S.P.fromSlide && S.epoch === 0 ? "H ＝ 2・学習前の値は、第13回スライドの数値の例と同じ。" : "重みは現在の値（H の選択と学習で変わる）。";
  }

  /* ---------- ② Time RNN ---------- */
  function drawTime() {
    const bwd = S.mode === "bwd", st0 = T > 1 ? Math.min(152, (1060 - 62 - 120) / (T - 1)) : 152, bw = Math.min(120, st0 - 28), bx = (i) => 62 + i * st0, sc = bw / 120;
    const d = S.H === 2 ? 3 : 2;
    const gmax = Math.max(1e-6, ...BW.flow.flatMap((f) => [...f.dhUp, ...f.dhRight].map(Math.abs)));
    let s = "";
    s += txt(560, 26, bwd ? `逆伝播：勾配が右から左へ流れる（時刻${T - 1} → 0）` : `順伝播：h を左から右へ引き継ぐ（時刻0 → ${T - 1}）`, { size: 17, bold: true, fill: bwd ? COL.red : COL.teal });
    for (let i = 0; i < T; i++) {
      const st = F.steps[i], x = bx(i), xc = x + bw / 2;
      const done = bwd ? i >= S.t : i <= S.t, cur = i === S.t;
      const say = !!PAIR && st.input === C[PAIR[0]];
      s += `<g data-t="${i}" opacity="${done ? 1 : 0.28}">`;
      s += `<rect x="${x}" y="150" width="${bw}" height="62" rx="10" fill="url(#gBlk)" stroke="${cur ? (bwd ? COL.red : COL.teal) : "#c98a12"}" stroke-width="${cur ? 4 : 2}"/>`;
      s += txt(xc, 178, "RNN", { size: sc < 0.8 ? 14 : 17, bold: true }) + txt(xc, 200, sc < 0.8 ? `${i}` : `時刻 ${i}`, { size: 12.5, fill: "#627170" });
      s += `<rect x="${x + 4}" y="296" width="${bw - 8}" height="34" rx="6" fill="${say && !bwd ? "#fff3c4" : "#fff"}" stroke="${COL.teal}" stroke-width="1.5"/>` + txt(xc, 318, esc(W[st.input]), { size: Math.min(16, (bw - 12) / Math.max(1, W[st.input].length) * 1.8), bold: true, fill: COL.teal });
      s += arrow(xc, 294, xc, 216, "teal", 2);
      if (!bwd) {
        s += arrow(xc, 148, xc, 108, "gold", 2.5);
        s += hLabel(xc, 66, i, 16);
        s += done ? cells(xc, 76, st.h, 1, d, Math.min(124, bw + 4)) : "";
      } else {
        const f = BW.flow[i];
        s += txt(xc, 62, "上から", { size: 13, bold: true, fill: COL.red });
        s += done ? cells(xc, 70, f.dhUp, gmax, 3, Math.min(124, bw + 4)) : "";
        s += arrow(xc, 100, xc, 146, "red", 2.5);
        if (i < T - 1) s += `<circle cx="${x + bw}" cy="150" r="11" fill="#fff" stroke="${COL.red}" stroke-width="2"/>` + txt(x + bw, 155, "＋", { size: 13, bold: true, fill: COL.red });
      }
      s += `</g>`;
      if (!bwd) {
        if (i === 0) { s += arrow(8, 181, x - 4, 181, "teal", 2.5); s += txt(30, 170, "0", { size: 13, fill: COL.teal, bold: true }); }
        const on = i < S.t;
        if (i < T - 1) s += `<g opacity="${on ? 1 : 0.28}">` + arrow(x + bw + 2, 181, bx(i + 1) - 4, 181, "teal", 2.5) + `</g>`;
        else s += `<g opacity="${done ? 1 : 0.28}">` + arrow(x + bw + 2, 181, Math.min(1112, x + bw + 50), 181, "teal", 2.5) + `</g>`;
      } else if (i < T - 1) {
        const on = i + 1 >= S.t;
        s += `<g opacity="${on ? 1 : 0.28}">` + arrow(bx(i + 1) - 2, 181, x + bw + 4, 181, "red", 2.5) + (on && i >= S.t - 1 ? cells(x + bw + (st0 - bw) / 2, 228, BW.flow[i].dhRight, gmax, 3, Math.min(118, st0 - 8), 20) : "") + `</g>`;
      } else {
        s += txt(Math.min(1114, x + bw + 58), 172, "右から", { anchor: "end", size: 12, bold: true, fill: COL.red }) + txt(Math.min(1114, x + bw + 58), 192, "は 0", { anchor: "end", size: 13, bold: true, fill: COL.red });
      }
    }
    if (!bwd) {
      s += txt(8, 352, `色のマス：h の値（橙＝正、青＝負、濃いほど絶対値が大きい）。${PAIR ? `黄色の入力は、2回出てくる ${esc(W[C[PAIR[0]]])}。` : ""}`, { anchor: "start", size: 12.5, fill: "#627170" });
    } else {
      s += txt(8, 352, "色のマス：勾配（橙＝正、青＝負）。上のマス＝上（Affine）から、横の矢印の下のマス＝右（次の時刻）から。＋：2つを足す。", { anchor: "start", size: 12.5, fill: "#627170" });
    }
    $("fig-time").innerHTML = s;

    if (!bwd) {
      $("calc-time").innerHTML = `<thead><tr><th>時刻</th><th>入力</th><th>隠れ状態 ${tex("\\vh")}</th></tr></thead><tbody>${F.steps.map((st, i) => `<tr class="${i === S.t ? "result" : i > S.t ? "dim" : ""}"><td>${i}</td><td>${esc(W[st.input])}</td><td class="num">${i <= S.t ? vec(st.h) : "—"}</td></tr>`).join("")}</tbody>`;
      const q = Math.min(3, T - 1), used = C.slice(0, q + 1).map((id) => esc(W[id])), rest = C.slice(q + 1, T).map((id) => esc(W[id]));
      $("time-note").innerHTML = `<div class="box-note">Time RNN レイヤは、①の RNN レイヤを <b>${tex(`T=${T}`)} 個</b>つないだもの。${T}個とも<b>同じ重み</b> ${tex("\\Wx")}・${tex("\\Wh")}・${tex("\\vb")} を使う。<br>出力は、${T}時刻分の ${tex("\\vh")} をまとめた ${tex(`${T}\\times H`)}（${tex(`H=${S.H}`)}）の表（左の表）。</div>
        ${PAIR ? `<div class="box-note gold"><b>同じ ${esc(W[C[PAIR[0]]])} でも h は違う。</b>時刻${PAIR[0]}：${vec(F.steps[PAIR[0]].h)}、時刻${PAIR[1]}：${vec(F.steps[PAIR[1]].h)}。前の時刻から引き継いだ h が違うから。</div>` : ""}
        <div class="check"><b>確認：</b>「1ステップ進む」を押して進める。時刻${q}（${used[q]}）の h を計算するのに使われる入力は、どの単語までか。<details><summary>答え</summary><p>${used.join(", ")} の${used.length}語。h は左から順に引き継がれるので、時刻${q}の h にはそれまでの語すべての情報が入る。${rest.length ? `後ろの ${rest.join(", ")} は使われない。` : ""}</p></details></div>`;
    } else {
      $("calc-time").innerHTML = `<thead><tr><th>時刻</th><th>上から（Affine）</th><th>右から（次の時刻）</th><th>足した値</th></tr></thead><tbody>${BW.flow.map((f, i) => `<tr class="${i === S.t ? "answer" : i < S.t ? "dim" : ""}"><td>${i}</td><td class="num">${i >= S.t ? vec(f.dhUp) : "—"}</td><td class="num">${i >= S.t ? vec(f.dhRight) : "—"}</td><td class="num">${i >= S.t ? vec(f.dh) : "—"}</td></tr>`).join("")}</tbody>`;
      $("time-note").innerHTML = `<div class="box-note red"><b>順伝播で h を上と右にコピーした → 逆伝播では、上からの勾配と右からの勾配を足す。</b><br>勾配は「その値を少し変えると、損失がどれだけ変わるか」を表す。</div>
        <div class="box-note">足した値から、${tex("\\Wx")}・${tex("\\Wh")}・${tex("\\vb")} の勾配を各時刻で求め、${T}時刻分を合計して重みを更新する。これが BPTT。勾配が小さいのは、損失が${T}時刻の平均（1/${T} 倍）だから。</div>
        <div class="check"><b>確認：</b>時刻${T - 1}の「右から」が 0 なのはなぜか。<details><summary>答え</summary><p>時刻${T - 1}は最後の時刻で、次の時刻がないから。右へ送った h はどこにも使われていないので、右から戻ってくる勾配もない。</p></details></div>`;
    }
  }

  /* ---------- ③ RNNLM の4つの層 ---------- */
  function drawLM() {
    const st = F.steps[S.t], L = S.layer, P = S.P;
    const cx = 185;
    const g = (n, body) => `<g opacity="${L >= n ? 1 : 0.16}">${body}</g>`;
    const label = (n, y, head, body, color) => txt(420, y, head, { anchor: "start", size: 18.5, bold: true, fill: color }) + (body && L >= n ? txt(420, y + 26, body, { anchor: "start", size: 16.5, fill: "#202b2d" }) : "") + (L === n ? `<rect x="404" y="${y - 17}" width="6" height="${body ? 46 : 22}" fill="${color}"/>` : "");
    let s = "";
    // 4 Softmax
    let b4 = txt(cx - 12, 28, "次の語の確率", { size: 18.5, bold: true }) + texS(cx + 54, 28, `\\mathbf{y}_{${S.t}}`, { anchor: "start", size: 18 });
    const r4 = Math.min(21, 150 / V), r3 = Math.min(17, 119 / V), f4 = Math.min(15.5, r4 * 0.76), f3 = Math.min(14.5, r3 * 0.86);
    if (L >= 4) st.probs.forEach((p, k) => {
      const y = 44 + k * r4, ans = k === st.target;
      b4 += txt(122, y + r4 * 0.57, esc(W[k]), { anchor: "end", size: f4, bold: ans, fill: ans ? COL.red : "#202b2d" });
      b4 += `<rect x="128" y="${y}" width="${Math.max(1.5, p * 150)}" height="${r4 * 0.72}" rx="2" fill="${ans ? COL.red : "#f0b54a"}" stroke="${ans ? "#8d2e43" : "#c98a12"}"/>`;
      b4 += txt(134 + p * 150, y + r4 * 0.57, fmt(p, 2) + (ans ? " 正解" : ""), { anchor: "start", size: Math.min(14.5, f4), bold: ans, fill: ans ? COL.red : "#202b2d" });
    });
    const hb = V * r4 - 4, vb = Math.max(4, (hb - 30) / 2);
    b4 += `<path d="M362,44 q8,0 8,8 v${vb} l7,7 l-7,7 v${vb} q0,8 -8,8" fill="none" stroke="#627170" stroke-width="1.5"/>` + txt(383, 44 + hb / 2 + 4, "合計", { anchor: "start", size: 14.5, fill: "#627170", bold: true }) + txt(383, 44 + hb / 2 + 21, "1", { anchor: "start", size: 12.5, fill: "#627170", bold: true });
    for (let k = -2; k <= 2; k++) b4 += arrow(cx + k * 34, 226, cx + k * 44, 202, "gold", 2);
    b4 += `<polygon points="40,240 72,258 298,258 330,240 330,252 298,270 72,270 40,252" fill="#a98fd6"/><polygon points="40,240 72,222 298,222 330,240 298,258 72,258" fill="url(#gSoft)" stroke="#7d5fb5" stroke-width="2"/>`;
    b4 += txt(cx, 246, "Softmax 層", { size: 17, bold: true, fill: "#6b4a00" });
    b4 += label(4, 236, "4　Softmax 層：スコア → 確率", `どれも 0〜1、${V}語の合計は 1`, "#8c6511");
    b4 += arrow(cx, 300, cx, 274, "blue", 3);
    s += g(4, b4);
    // 3 Affine
    let b3 = "";
    const maxAbs = Math.max(0.5, ...st.scores.map(Math.abs)), z0 = 232, half = 80;
    if (L >= 3) {
      b3 += `<line x1="${z0}" y1="306" x2="${z0}" y2="428" stroke="#9aa8a4" stroke-width="1"/>`;
      st.scores.forEach((v, k) => {
        const y = 308 + k * r3, ans = k === st.target, wv = (v / maxAbs) * half;
        b3 += txt(122, y + r3 * 0.65, esc(W[k]), { anchor: "end", size: f3, bold: ans, fill: ans ? COL.red : "#202b2d" });
        b3 += `<rect x="${Math.min(z0, z0 + wv)}" y="${y}" width="${Math.max(1.5, Math.abs(wv))}" height="${r3 * 0.7}" rx="2" fill="${ans ? "#e7a3b2" : "#9cc9e2"}" stroke="${ans ? COL.red : COL.blue}"/>`;
        b3 += txt(362, y + r3 * 0.65, fmt(v, 2), { anchor: "end", size: f3, fill: ans ? COL.red : "#202b2d", bold: ans });
      });
    }
    b3 += `<polygon points="40,452 92,430 330,430 278,452" fill="url(#gAff)" stroke="#4f93ba" stroke-width="1.8"/><polygon points="278,452 330,430 330,468 278,490" fill="#a9d2e8" fill-opacity=".75" stroke="#4f93ba" stroke-width="1.8"/><rect x="40" y="452" width="238" height="38" fill="#cfe7f4" fill-opacity=".85" stroke="#4f93ba" stroke-width="1.8"/>`;
    b3 += txt(159, 478, "Affine 層", { size: 17, bold: true, fill: "#24607f" });
    b3 += label(3, 356, `3　Affine 層：h → ${V}語のスコア`, "棒：各語のスコア（正なら右、負なら左）", "#24607f");
    b3 += arrow(cx, 537, cx, 494, "gold", 3);
    b3 += txt(cx + 16, 520, "上：予測へ", { anchor: "start", size: 15, bold: true, fill: "#8c6511" });
    s += g(3, b3);
    // 2 RNN
    let b2 = `<polygon points="40,624 80,600 330,600 290,624" fill="url(#gBlk)" stroke="#c98a12" stroke-width="2"/><rect x="40" y="624" width="250" height="28" fill="#f1d59a" stroke="#c98a12" stroke-width="2"/><polygon points="290,624 330,600 330,628 290,652" fill="#e8c27a" stroke="#c98a12" stroke-width="2"/>`;
    b2 += txt(165, 644, "RNN 層", { size: 17, bold: true, fill: "#6b4a00" });
    b2 += capsule(cx, 566, 76, 54) + hLabel(cx - 3, 572, S.t, 21);
    // 前の h は、出力の h ではなく RNN 層（箱）に入る
    b2 += `<path d="M14,604 V638 H37" fill="none" stroke="${COL.teal}" stroke-width="2.5" marker-end="url(#ar-teal)"/>` + txt(4, 594, S.t === 0 ? "前の h（0）" : "前の h", { anchor: "start", size: 15, fill: COL.teal, bold: true });
    b2 += arrow(224, 566, 392, 566, "gold", 3) + txt(306, 556, "右：次の時刻へ", { size: 15.5, bold: true, fill: "#8c6511" });
    b2 += label(2, 588, "2　RNN 層：前の h と x → 新しい h", `h = ${vec(st.h, S.H === 2 ? 3 : 2)}`, "#8c6511");
    b2 += arrow(cx, 668, cx, 656, "teal", 3);
    s += g(2, b2);
    // 1 Embedding
    let b1 = `<polygon points="40,690 80,668 330,668 290,690" fill="url(#gEmb)" stroke="#5e9a3c" stroke-width="2"/><rect x="40" y="690" width="250" height="26" fill="#cfe8bd" stroke="#5e9a3c" stroke-width="2"/><polygon points="290,690 330,668 330,694 290,716" fill="#b3d89a" stroke="#5e9a3c" stroke-width="2"/>`;
    b1 += txt(165, 709, "Embedding 層", { size: 17, bold: true, fill: "#5d4320" });
    b1 += label(1, 694, "1　Embedding 層：単語 ID → ベクトル", `ID ${st.input} の行：x = ${vec(st.x, 1)}`, "#5d4320");
    b1 += arrow(cx, 742, cx, 720, "teal", 3);
    b1 += `<rect x="115" y="744" width="140" height="36" rx="8" fill="#fff" stroke="${COL.teal}" stroke-width="2"/>` + txt(cx, 768, `入力：${esc(W[st.input])}`, { size: 16, bold: true, fill: COL.teal });
    s += g(1, b1);
    // 選んだ段より上は、すぐ上の1段だけ薄く残し、それより上の余白は切る
    const top = { 4: 0, 3: 196, 2: 424, 1: 505 }[L];
    $("fig-lm").setAttribute("viewBox", `0 ${top} 780 ${790 - top}`);
    $("fig-lm").innerHTML = s;
    document.querySelectorAll("#layer-buttons [data-layer]").forEach((b) => b.setAttribute("aria-pressed", Number(b.dataset.layer) === L));

    // 右側：選んだ段の計算
    const best = st.probs.indexOf(Math.max(...st.probs));
    let h = "";
    if (L === 1) {
      h += `<h3 class="sub-h" style="margin-top:0">1　Embedding 層<small>単語 ID の行を取り出すだけ（計算はしない）</small></h3><table class="emb">${embTable(st.input)}</table>
        <div class="box-note">入力「${esc(W[st.input])}」の単語 ID は ${st.input}。表の ${st.input} 番の行 ${vec(st.x, 1)} が、RNN 層への入力 x になる。<br>表の値（${V}語 × ${S.D}次元）も重みで、学習で変わる。</div>`;
    } else if (L === 2) {
      h += `<h3 class="sub-h" style="margin-top:0">2　RNN 層<small>①と同じ計算</small></h3><table class="calc"><tbody>
        <tr><td>前の隠れ状態 ${tex("\\vh")}</td><td class="num">${vec(st.hPrev)}</td></tr>
        <tr><td>今の入力 ${tex("\\vx")}</td><td class="num">${vec(st.x, 1)}</td></tr>
        <tr><td>${tex("\\vh\\Wh+\\vx\\Wx+\\vb")}</td><td class="num">${vec(st.pre)}</td></tr>
        <tr class="result"><td>新しい ${tex("\\vh=\\tanh")}(上の値)</td><td class="num">${vec(st.h)}</td></tr></tbody></table>
        <div class="box-note gold"><b>h は2つに分かれる。</b>上（Affine 層）へ送って予測に使い、同じ値を右（次の時刻）へ送って記憶として引き継ぐ。</div>
        <div class="box-note">h は ${S.H} 個の値。これだけでは「次の語がどれか」は分からない。語彙の${V}語それぞれの点数に変える層が、次の Affine 層。</div>`;
    } else if (L === 3) {
      const n3 = (v) => num(Number(v.toFixed(3)));
      const hv = `<table class="pm"><tr>${st.h.map((q, i) => `<td class="vk" data-k="v-wa-${i}">${fmt(q)}</td>`).join("")}</tr></table>`;
      const waT = `<table class="bm"><tr>${W.map((w) => `<th>${esc(w)}</th>`).join("")}</tr>${P.Wa.map((r, i) => `<tr>${r.map((v, k) => `<td class="wk" data-k="wa-${i}-${k}" data-hl="wa-${i}-${k} v-wa-${i} t-wa-${i}-${k}">${n3(v)}</td>`).join("")}</tr>`).join("")}</table>`;
      const baT = `<table class="bm"><tr>${P.ba.map((v, k) => `<td class="wk" data-k="ba-${k}" data-hl="ba-${k} t-ba-${k}">${n3(v)}</td>`).join("")}</tr></table>`;
      h += `<h3 class="sub-h" style="margin-top:0">3　Affine 層<small>スコア ${tex("\\mathbf{s}=\\vh\\Wa+\\ba")}</small></h3>
        <div class="exm">
        <div class="ex-row">${tex(`\\vh_{${S.t}}`)}（1 × ${S.H}）＝ ${hv}　RNN 層の出力</div>
        <div class="ex-row">${tex("\\Wa")}（${S.H} × ${V}）：1列が1語の重み</div><div class="ex-row">${waT}</div>
        <div class="ex-row">${tex("\\ba")}（1 × ${V}）：語ごとのバイアス</div><div class="ex-row">${baT}</div>
        <div class="ex-hint">下の表の行にマウスを乗せると、掛けている<b class="c-v">h</b> と、<b class="c-w">その語の列（重みとバイアス）</b>に色が付く。</div>
        <table class="calc"><thead><tr><th>語</th><th>計算（h の各値 × その語の列の重み ＋ バイアス）</th><th>スコア</th></tr></thead><tbody>${st.scores.map((v, k) => `<tr class="ex-line ${k === st.target ? "answer" : ""}" data-hl="${st.h.map((_, i) => `v-wa-${i} wa-${i}-${k}`).join(" ")} ba-${k} r-s-${k}"><td>${esc(W[k])}</td><td class="expr">${st.h.map((q, i) => `<span class="tk" data-k="t-wa-${i}-${k}" data-hl="v-wa-${i} wa-${i}-${k} t-wa-${i}-${k}">${fmt(q)}×${par(Number(P.Wa[i][k].toFixed(3)))}</span>`).join(" ＋ ")} ＋ <span class="tk" data-k="t-ba-${k}" data-hl="ba-${k} t-ba-${k}">${par(Number(P.ba[k].toFixed(3)))}</span></td><td class="num">${fmt(v, 3)}</td></tr>`).join("")}</tbody></table>
        <div class="ex-row ex-res">${tex(`\\mathbf{s}_{${S.t}}`)} ＝ <table class="pm"><tr>${st.scores.map((q, k) => `<td class="rk" data-k="r-s-${k}">${fmt(q, 2)}</td>`).join("")}</tr></table>（1×${V}）　形：(1×${S.H}) (${S.H}×${V}) ＝ (1×${V})</div>
        </div>
        <div class="box-note"><b>Affine 層が要る理由：</b>h は ${S.H} 個の値（−1〜1）。語彙は ${V} 語。h に重みを掛けて、<b>語彙の数だけのスコア</b>に変える。スコアが大きい語ほど「次に来そう」。</div>
        <div class="box-note red">スコアはまだ確率ではない。負の値もあり、合計も 1 にならない。確率に直すのが、次の Softmax 層。</div>`;
    } else {
      const ex = st.scores.map(Math.exp), sum = ex.reduce((a, b) => a + b, 0);
      h += `<h3 class="sub-h" style="margin-top:0">4　Softmax 層<small>確率 ＝ ${tex("e^{s}")} ÷（${V}語分の ${tex("e^{s}")} の合計）。${tex("s")} はスコア</small></h3><table class="calc"><thead><tr><th>語</th><th>スコア</th><th>${tex("e^{s}")}</th><th>確率</th></tr></thead><tbody>${st.scores.map((v, k) => `<tr class="${k === st.target ? "answer" : k === best ? "result" : ""}"><td>${esc(W[k])}${k === st.target ? "（正解）" : ""}</td><td class="num">${fmt(v, 3)}</td><td class="num">${fmt(ex[k], 3)}</td><td class="num">${fmt(st.probs[k], 3)}</td></tr>`).join("")}</tbody><tfoot><tr><td>合計</td><td></td><td class="num">${fmt(sum, 3)}</td><td class="num">${fmt(st.probs.reduce((a, b) => a + b, 0), 3)}</td></tr></tfoot></table>
        <div class="box-note gold"><b>${tex("e^{s}")} にする理由：</b>負のスコアも正の値になり、スコアが大きい語ほど大きくなる。合計で割るので、${V}語の確率の合計は 1。</div>
        <div class="box-note red"><b>正解「${esc(W[st.target])}」の確率は ${fmt(st.probs[st.target], 3)}。</b>損失 ＝ ${tex(`-\\log ${tn(fmt(st.probs[st.target], 3))}=${tn(fmt(st.loss, 3))}`)}。確率が 1 に近いほど損失は 0 に近い。${S.epoch === 0 ? `学習前なので、どの語も ${tex(`1/${V}\\approx${fmt(1 / V, 3)}`)} に近い。` : ""}</div>
        ${PAIR ? `<div class="check"><b>確認：</b>時刻${PAIR[0]}と時刻${PAIR[1]}（どちらも ${esc(W[C[PAIR[0]]])}）で、確率の棒を見比べる。④で学習する前と後で、どう変わるか。<details><summary>答え</summary><p>学習前は、どちらも ${V}語がほぼ同じ確率（1/${V} に近い）。学習が進むと、時刻${PAIR[0]}は ${esc(W[C[PAIR[0] + 1]])}、時刻${PAIR[1]}は ${esc(W[C[PAIR[1] + 1]])} の確率が高くなる（区別できるかは H と初期値による。④で確かめる）。入力は同じ ${esc(W[C[PAIR[0]]])} でも、前から引き継いだ h が違うから。</p></details></div>` : ""}`;
    }
    $("lm-side").innerHTML = h;
  }

  /* ---------- ④ 学習と評価 ---------- */
  function drawTrain() {
    $("epoch2").textContent = S.epoch;
    $("loss-main").textContent = fmt(F.meanLoss, 3);
    $("ppl-main").textContent = fmt(F.perplexity, 3);
    $("ppl-0").textContent = fmt(S.ppl0, 3);
    $("l-line").innerHTML = `${tex("L")} ＝ (${F.steps.map((st) => fmt(st.loss, 3)).join(" ＋ ")}) ÷ ${T} ＝ ${fmt(F.meanLoss, 3)}　→　パープレキシティ ＝ ${tex(`e^{L}=e^{${tn(fmt(F.meanLoss, 3))}}=${tn(fmt(F.perplexity, 3))}`)}`;
    const head = `<thead><tr><th>時刻：入力 → 正解</th>${W.map((w) => `<th>${esc(w)}</th>`).join("")}<th>損失 ${tex("-\\log")}(正解の確率)</th></tr></thead>`;
    const body = F.steps.map((st, i) => `<tr class="${PAIR && st.input === C[PAIR[0]] ? "say" : ""}"><th>${i}：${esc(W[st.input])} → ${esc(W[st.target])}</th>${st.probs.map((p, k) => `<td class="${k === st.target ? "ans" : ""}" style="background:rgba(8,125,121,${(p * 0.85).toFixed(3)});color:${p > 0.55 ? "#fff" : "#202b2d"}">${fmt(p, 2)}</td>`).join("")}<td class="loss">${fmt(st.loss, 3)}</td></tr>`).join("");
    $("heat").innerHTML = head + `<tbody>${body}</tbody>`;
    const rw = PAIR ? esc(W[C[PAIR[0]]]) : "";
    let note = `<div class="box-note"><b>表の読み方：</b>1行が1時刻。数値は③の Softmax の出力（次の語の確率）で、赤枠が正解の語。${PAIR ? `黄色の行は、入力が ${rw} の時刻。` : ""}<br><b>パープレキシティ</b>は「次の語の候補が何個に絞れたか」の目安。学習前は語彙数 ${V} に近く（どの語も同じくらい）、全部当たれば 1。</div>`;
    if (PAIR) {
      const [a, b] = PAIR, ga = C[a + 1], gb = C[b + 1], pa = F.steps[a].probs, pb = F.steps[b].probs;
      note += `<div class="box-note gold"><b>2つの ${rw} の行を比べる：</b>時刻${a}（正解 ${esc(W[ga])}）は ${esc(W[ga])} ${fmt(pa[ga], 2)}・${esc(W[gb])} ${fmt(pa[gb], 2)}。時刻${b}（正解 ${esc(W[gb])}）は ${esc(W[ga])} ${fmt(pb[ga], 2)}・${esc(W[gb])} ${fmt(pb[gb], 2)}。</div>`;
      const stuck = S.epoch >= 300 && Math.abs(pa[ga] - pa[gb]) < 0.1 && Math.abs(pb[ga] - pb[gb]) < 0.1;
      if (stuck) note += `<div class="box-note red"><b>2つの ${rw} を区別できていない。</b>${esc(W[ga])} と ${esc(W[gb])} に約 0.5 ずつ配っている。この H ＝ ${S.H} の初期値では、時刻${a}と時刻${b}の h を十分に違う値にできなかった。${R.isTextbook() ? `このときのパープレキシティの下限は ${tex("2^{2/7}\\approx1.219")}（2つの時刻で確率 0.5、残りの5時刻で確率 1）。` : ""}左の「隠れ状態の次元 H」を 4 に変えて学習し直すと区別できることが多い。</div>`;
      else if (pa[ga] > 0.8 && pb[gb] > 0.8) note += `<div class="box-note"><b>2つの ${rw} を区別できた。</b>入力は同じ ${rw} でも、前の時刻から引き継いだ h が違うので、次に別の語を当てている。①〜③に戻ると、学習後の h と確率を確かめられる。</div>`;
      note += `<div class="check"><b>確認：</b>H ＝ 2 と H ＝ 4 で、それぞれ 1000回ほど学習する。パープレキシティと、2つの ${rw} の行はどう違うか。<details><summary>答え</summary><p>${R.isTextbook() ? "H ＝ 2（スライドの初期値、学習率 0.5）では、パープレキシティは 1.2〜1.3 で止まり、2つの say で goodbye と hello が約 0.5 ずつになる。H ＝ 4 では約 1.0 まで下がり、時刻1は goodbye、時刻5は hello を当てる。" : "結果は例文と初期値によって変わる。表の2行で、正解の語の確率が 1 に近づくかを確かめる。"}隠れ状態の次元が大きいほど、文脈の違いを h に残しやすい。</p></details></div>`;
    }
    $("train-note").innerHTML = note;
  }

  /* ---------- 共通 ---------- */
  const NAMES = { data: "⓪ 目標と学習データ", cell: "① RNN レイヤ", time: "② Time RNN", lm: "③ 4つの層", train: "④ 学習と評価" };
  const TITLES_F = () => ({
    data: ["⓪ 言語モデルの目標と、学習データ", "言語モデルは、それまでの単語から「次の語の確率」を出す。まず目標を確かめ、次にその学習データ（入力と正解の組）を作る。", "文を単語 ID の列にして1語ずらすと、入力と正解の組ができる。"],
    cell: ["① RNN レイヤ：1つの RNN を、時刻ごとにくり返し使う", "", "RNN は1つで、重み $\\Wx$・$\\Wh$・$\\vb$ はどの時刻も同じ値。その1つが、今の単語の分散表現 $\\vx$ と、1つ前の隠れ状態 $\\vh$ から新しい $\\vh$ を作る。$\\vh$ は上と右へ分かれる。"],
    time: [`② Time RNN：${T}時刻をつないで文全体を処理する`, "①の箱を時刻の数だけ横につなぐ。「1ステップ進む」で、値が流れる順番を確かめる。", "順伝播では h を左から右へ引き継ぐ。逆伝播では勾配を右から左へ流し、上からの勾配と足す。"],
    lm: ["③ RNNLM：4つの層で次の語の確率を出す", "選んだ時刻の縦1列を見る。上のボタンで、下の層から1段ずつ値を確かめる。右側に、その段の計算が出る。", `単語 → ベクトル（Embedding）→ h（RNN）→ ${V}語のスコア（Affine）→ 確率（Softmax）。`],
    train: ["④ 学習と評価：損失とパープレキシティ", `${T}時刻すべての「次の語の確率」を表に並べる。「100回更新」や「連続学習」で、表の変化を見る。`, "学習すると、正解の語の確率が上がり、損失が下がり、パープレキシティが 1 に近づく。"],
  });
  function drawChart() {
    const cv = $("ppl-chart"), dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 220, h = cv.clientHeight || 110;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext("2d"); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    const hs = S.hist, ymax = Math.max(3, V + 0.5), ymin = 1;
    g.lineWidth = 1;
    [1, Math.round((1 + V) / 2), V].forEach((v) => { const y = h - ((v - ymin) / (ymax - ymin)) * (h - 8) - 4; g.strokeStyle = "#d7e0dc"; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillStyle = "#627170"; g.font = "10px sans-serif"; g.fillText(String(v), 2, y - 2); });
    if (hs.length > 1) {
      g.strokeStyle = "#b83f58"; g.lineWidth = 2; g.beginPath();
      hs.forEach((v, i) => { const x = (i / (hs.length - 1)) * (w - 4) + 2; const y = h - ((Math.min(v, ymax) - ymin) / (ymax - ymin)) * (h - 8) - 4; i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    }
    $("chart-end").textContent = `${S.epoch}回`;
  }
  function icons() { if (window.lucide) window.lucide.createIcons(); }
  function render() {
    recompute();
    document.querySelectorAll(".dval").forEach((e) => { e.textContent = S.D; });
    if (S.hist.length === 0) S.hist.push(F.perplexity);
    S.visited[S.tab] = true;
    const TITLES = TITLES_F();
    $("tab-title").innerHTML = TITLES[S.tab][0] + (S.epoch > 0 ? `<span class="trained-badge">${S.epoch}回学習後の重み</span>` : "");
    $("tab-lead").textContent = TITLES[S.tab][1]; $("tab-lead").hidden = !TITLES[S.tab][1];
    $("tab-goal").innerHTML = `<b>ここで分かること：</b>${tx(TITLES[S.tab][2])}`;
    document.querySelectorAll("[data-tab]").forEach((b) => { const on = b.dataset.tab === S.tab; b.setAttribute("aria-selected", on); b.setAttribute("aria-current", on); b.classList.toggle("visited", !!S.visited[b.dataset.tab] && !on); b.tabIndex = on ? 0 : -1; $(`panel-${b.dataset.tab}`).hidden = !on; });
    const mw = document.querySelector(".map-wrap");
    mw.hidden = S.tab === "data";   // ⓪ では全体図を出さない（層はまだ説明していないため）
    mw.classList.toggle("head-only", S.tab === "lm" || S.tab === "time");   // ②③ は下に専用の図があるので、全体図は出さず時刻の切り替えだけ残す
    // ① では「RNN は1つだけ」の図を先に見せ、全体図はその説明の下に置く
    if (S.tab === "cell") $("panel-cell").querySelector(".box-note").after(mw); else $("panel-data").before(mw);
    drawMap();
    ({ data: drawData, cell: drawCell, time: drawTime, lm: drawLM, train: drawTrain })[S.tab]();
    const i = TABS.indexOf(S.tab);
    $("pg-prev").style.visibility = i > 0 ? "visible" : "hidden";
    $("pg-next").style.visibility = i < TABS.length - 1 ? "visible" : "hidden";
    $("pg-prev").innerHTML = i > 0 ? `<i data-lucide="arrow-left"></i>前の段階：${NAMES[TABS[i - 1]]}` : "";
    $("pg-next").innerHTML = i < TABS.length - 1 ? `次の段階：${NAMES[TABS[i + 1]]}<i data-lucide="arrow-right"></i>` : "";
    $("epoch").textContent = S.epoch;
    $("ppl-side").textContent = fmt(F.perplexity, 3);
    drawChart();
    ["train", "trainb"].forEach((id) => { $(id).innerHTML = S.running ? '<i data-lucide="pause"></i>停止' : '<i data-lucide="play"></i>連続学習'; });
    $("cell-prev").disabled = S.t <= 0; $("cell-next").disabled = S.t >= T - 1;
    { const bw = S.mode === "bwd"; $("step-fwd").disabled = bw ? S.t <= 0 : S.t >= T - 1; $("step-back").disabled = bw ? S.t >= T - 1 : S.t <= 0; }
    $("status").textContent = S.running ? "学習中" : "準備完了";
    icons();
  }
  function setTab(t, scroll) { stopPlay(); S.tab = t; if (t === "time") S.t = S.mode === "bwd" ? T - 1 : 0; if (t === "lm") S.layer = 4; render(); if (scroll) document.querySelector("main").scrollIntoView({ block: "start" }); }
  function reset() { S.running = false; S.P = R.initParams(S.H, S.D); S.epoch = 0; S.hist = []; S.ppl0 = null; render(); }
  function train(n) { for (let i = 0; i < n && S.epoch < 3000; i++) { R.trainStep(S.P, Number($("rate").value)); S.epoch++; if (S.epoch % 5 === 0) S.hist.push(R.forward(S.P).perplexity); } }
  function loop() { if (!S.running) return; train(40); if (S.epoch >= 3000) S.running = false; render(); if (S.running) setTimeout(loop, 66); }   // 描画は1秒に約15回に抑える（重い図を毎フレーム作り直さない）
  function toggleTrain() { if (S.running) { S.running = false; render(); } else { S.running = true; loop(); } }
  function stopPlay() { if (S.playTimer) { clearInterval(S.playTimer); S.playTimer = null; } }
  function play() {
    if (S.playTimer) { stopPlay(); render(); return; }
    S.t = S.mode === "bwd" ? T - 1 : 0;
    S.playTimer = setInterval(() => {
      const nt = S.mode === "bwd" ? S.t - 1 : S.t + 1;
      if (nt < 0 || nt >= T) { stopPlay(); render(); return; }
      S.t = nt; render();
    }, 1200);
    render();
  }

  const boot = () => {
    texDom(document.body);
    installDefs();
    $("preset").innerHTML = Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("") + `<option value="custom">自由入力</option>`;
    $("text").value = PRESETS.textbook.text;
    $("preset").onchange = () => { const v = PRESETS[$("preset").value]; if (v) { $("text").value = v.text; $("corpus-err").textContent = applyCorpus(v.text); } };
    $("text").oninput = () => { $("preset").value = "custom"; };
    $("apply").onclick = () => { $("corpus-err").textContent = applyCorpus($("text").value); };
    document.addEventListener("click", (e) => {
      const tb = e.target.closest("[data-tab]"); if (tb) { setTab(tb.dataset.tab); return; }
      const ly = e.target.closest("[data-layer]"); if (ly) { S.layer = Number(ly.dataset.layer); render(); return; }
      const gl = e.target.closest("[data-golayer]");
      if (gl) { const col = gl.closest("[data-t]"); stopPlay(); if (col) S.t = Number(col.dataset.t); S.tab = "lm"; S.layer = Number(gl.dataset.golayer); render(); $("layer-buttons").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
      const tt = e.target.closest("[data-t]"); if (tt) { stopPlay(); S.t = Number(tt.dataset.t); render(); }
    });
    const pc = $("panel-cell"), link = (e, on) => { const g = e.target.closest("[data-link]"); if (g) pc.querySelectorAll(`[data-link="${g.dataset.link}"]`).forEach((n) => n.classList.toggle("linked", on)); };
    // 掛け算の中身（①）と Affine 層（③）：乗せた行・項に対応するセルに色を付ける（外側＝行と列、いちばん内側＝その1組）
    const exAttach = (ex) => {
      const exClear = () => ex.querySelectorAll(".hl,.hl2").forEach((n) => n.classList.remove("hl", "hl2"));
      ex.addEventListener("mouseover", (e) => {
        exClear();
        const chain = []; for (let n = e.target; n && n !== ex; n = n.parentElement) if (n.dataset && n.dataset.hl) chain.push(n);
        chain.reverse().forEach((n, idx) => { const inner = idx === chain.length - 1 && !n.classList.contains("ex-line"); n.classList.add("hl"); n.dataset.hl.split(" ").forEach((k) => ex.querySelectorAll(`[data-k="${k}"]`).forEach((c) => c.classList.add(inner ? "hl2" : "hl"))); });
      });
      ex.addEventListener("mouseleave", exClear);
    };
    exAttach($("expand-cell-body")); exAttach($("lm-side"));
    pc.addEventListener("mouseover", (e) => link(e, true)); pc.addEventListener("mouseout", (e) => link(e, false));
    $("prev").onclick = () => { stopPlay(); S.t = (S.t + T - 1) % T; render(); };
    $("next").onclick = () => { stopPlay(); S.t = (S.t + 1) % T; render(); };
    $("pg-prev").onclick = () => setTab(TABS[Math.max(0, TABS.indexOf(S.tab) - 1)], true);
    $("pg-next").onclick = () => setTab(TABS[Math.min(TABS.length - 1, TABS.indexOf(S.tab) + 1)], true);
    const setMode = (m) => { stopPlay(); S.mode = m; S.t = m === "bwd" ? T - 1 : 0; $("mode-fwd").setAttribute("aria-pressed", m === "fwd"); $("mode-bwd").setAttribute("aria-pressed", m === "bwd"); render(); };
    $("mode-fwd").onclick = () => setMode("fwd");
    $("mode-bwd").onclick = () => setMode("bwd");
    // ②：自分で1ステップずつ動かす。順伝播は左→右、逆伝播は右→左が「進む」向き
    const stepTime = (d) => { const dir = S.mode === "bwd" ? -d : d; S.t = Math.max(0, Math.min(T - 1, S.t + dir)); render(); };
    $("step-fwd").onclick = () => stepTime(1);
    $("step-back").onclick = () => stepTime(-1);
    $("cell-prev").onclick = () => { stopPlay(); S.t = Math.max(0, S.t - 1); render(); };
    $("cell-next").onclick = () => { stopPlay(); S.t = Math.min(T - 1, S.t + 1); render(); };
    $("hidden").onchange = () => { S.H = Number($("hidden").value); $("expand-cell").open = S.H === 2; reset(); };
    $("wdim").onchange = () => { S.D = Number($("wdim").value); reset(); };
    $("reset").onclick = reset; $("resetb").onclick = reset;
    $("rate").oninput = () => { $("rate-value").textContent = Number($("rate").value).toFixed(2); };
    $("step1").onclick = $("step1b").onclick = () => { S.running = false; train(1); S.hist.push(R.forward(S.P).perplexity); render(); };
    $("step100").onclick = $("step100b").onclick = () => { S.running = false; train(100); render(); };
    $("train").onclick = $("trainb").onclick = toggleTrain;
    document.querySelector(".tabs-route").addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const tabs = [...document.querySelectorAll(".tabs-route [data-tab]")]; let i = tabs.findIndex((b) => b.dataset.tab === S.tab);
      i = (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length; e.preventDefault(); setTab(tabs[i].dataset.tab); tabs[i].focus();
    });
    window.addEventListener("resize", drawChart);
    applyCorpus(PRESETS.textbook.text);
  };
  document.addEventListener("DOMContentLoaded", () => {
    const pr = window.MathJax && window.MathJax.startup && window.MathJax.startup.promise;
    if (pr) pr.then(boot, boot); else boot();
  });
})();
