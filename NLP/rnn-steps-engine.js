/* RNN 段階学習：計算エンジン（DOM を使わない）
   例文・単語のベクトル・W_x・W_h・b は第13回スライドと同じ説明用の値。
   式は教科書 common/time_layers.py の RNN・TimeRNN と同じ：h_t = tanh(h_{t-1} W_h + x_t W_x + b) */
(function (root) {
  "use strict";
  const TEXTBOOK_WORDS = ["you", "say", "goodbye", "and", "i", "hello", "."];
  const TEXTBOOK_CORPUS = [0, 1, 2, 3, 4, 1, 5, 6];
  let WORDS = TEXTBOOK_WORDS.slice(), CORPUS = TEXTBOOK_CORPUS.slice(), V = 7;
  const isTextbook = () => CORPUS.length === TEXTBOOK_CORPUS.length && CORPUS.every((v, i) => v === TEXTBOOK_CORPUS[i]) && WORDS.join(" ") === TEXTBOOK_WORDS.join(" ");
  /* 例文を変える：単語の列から語彙（出てきた順に ID を付ける）とコーパスを作る */
  function setTokens(tokens) {
    const ids = {}; WORDS = []; CORPUS = tokens.map((w) => { if (!(w in ids)) { ids[w] = WORDS.length; WORDS.push(w); } return ids[w]; });
    V = WORDS.length;
  }
  const EMB = [[0.2, 0.4, 0.6], [0.8, 0.1, 0.3], [0.4, 0.2, 0.0], [0.5, 0.9, 0.1],
               [0.3, 0.7, 0.2], [0.6, 0.3, 0.8], [0.1, 0.5, 0.4]];
  const WX = [[0.5, -0.3], [0.2, 0.4], [-0.1, 0.6]];
  const WH = [[0.3, -0.2], [0.4, 0.1]];
  const B = [0, 0.1];
  // Affine の初期値（説明用。乱数を √H で割った値を丸めたもの）
  const WA = [[0.04, -0.05, 0.23, 0.04, -0.19, 0.13, 0.46],
              [0.33, -0.25, -0.45, -0.22, 0.01, -0.82, -0.08]];

  const clone = (m) => m.map((r) => (Array.isArray(r) ? r.slice() : r));
  const zeros = (n) => new Array(n).fill(0);
  const zeros2 = (r, c) => Array.from({ length: r }, () => zeros(c));
  const vecMat = (v, M) => M[0].map((_, j) => v.reduce((s, vi, i) => s + vi * M[i][j], 0));
  const matVecT = (M, v) => M.map((row) => row.reduce((s, mij, j) => s + mij * v[j], 0)); // M v（v は列の次元）
  const add = (...vs) => vs[0].map((_, i) => vs.reduce((s, v) => s + v[i], 0));

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randn(rand) {
    let u = 0, v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* H=2：スライドの値。H=4：乱数（シード固定）を √(前の層のノード数) で割った値 */
  /* 教科書の例文以外：単語のベクトルは 0〜1 の小数第1位の乱数（シード固定） */
  /* D：単語の分散表現の次元数（基本は 3）。D=3 以外は乱数（シード固定）の表を作る */
  function initParams(H, D = 3) {
    const tb = isTextbook();
    if (H === 2 && D === 3 && tb) return { H: 2, D: 3, E: clone(EMB), Wx: clone(WX), Wh: clone(WH), b: B.slice(), Wa: clone(WA), ba: zeros(7), fromSlide: true };
    const rand = mulberry32(20261218);
    const g = (r, c, n) => Array.from({ length: r }, () => Array.from({ length: c }, () => randn(rand) / Math.sqrt(n)));
    const E = tb && D === 3 ? clone(EMB) : Array.from({ length: V }, () => Array.from({ length: D }, () => Math.round(rand() * 10) / 10));
    return { H, D, E, Wx: g(D, H, D), Wh: g(H, H, H), b: zeros(H), Wa: g(H, V, H), ba: zeros(V), fromSlide: false };
  }

  function softmax(s) {
    const m = Math.max(...s);
    const e = s.map((v) => Math.exp(v - m));
    const z = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / z);
  }

  /* 1時刻分の RNN レイヤ（順伝播）。途中の値も返す */
  function rnnStep(P, x, hPrev) {
    const hW = vecMat(hPrev, P.Wh);
    const xW = vecMat(x, P.Wx);
    const pre = add(hW, xW, P.b);
    const h = pre.map(Math.tanh);
    return { x, hPrev, hW, xW, pre, h };
  }

  /* 文全体の順伝播（Time RNN → Time Affine → Time Softmax） */
  function forward(P) {
    const xs = CORPUS.slice(0, -1), ts = CORPUS.slice(1), T = xs.length;
    let h = zeros(P.H);
    const steps = [];
    let L = 0;
    for (let t = 0; t < T; t++) {
      const st = rnnStep(P, P.E[xs[t]], h);
      h = st.h;
      st.scores = add(vecMat(h, P.Wa), P.ba);
      st.probs = softmax(st.scores);
      st.input = xs[t]; st.target = ts[t];
      st.loss = -Math.log(st.probs[ts[t]]);
      L += st.loss;
      steps.push(st);
    }
    const meanLoss = L / T;
    return { steps, T, meanLoss, perplexity: Math.exp(meanLoss) };
  }

  /* BPTT：時刻 T−1 から 0 へ。各時刻の dh = 上（Affine）からの勾配 ＋ 右（次の時刻）からの勾配 */
  function backward(P, F) {
    const T = F.T, H = P.H;
    const Vn = P.Wa[0].length;
    const G = { E: zeros2(P.E.length, P.E[0].length), Wx: zeros2(P.E[0].length, H), Wh: zeros2(H, H), b: zeros(H), Wa: zeros2(H, Vn), ba: zeros(Vn) };
    let dhNext = zeros(H);
    const flow = new Array(T);
    for (let t = T - 1; t >= 0; t--) {
      const st = F.steps[t];
      const ds = st.probs.map((p, k) => (p - (k === st.target ? 1 : 0)) / T);
      for (let i = 0; i < H; i++) for (let k = 0; k < Vn; k++) G.Wa[i][k] += st.h[i] * ds[k];
      for (let k = 0; k < Vn; k++) G.ba[k] += ds[k];
      const dhUp = matVecT(P.Wa, ds);
      const dhRight = dhNext.slice();
      const dh = add(dhUp, dhRight);
      const dt = dh.map((v, i) => v * (1 - st.h[i] * st.h[i]));
      for (let i = 0; i < H; i++) G.b[i] += dt[i];
      for (let i = 0; i < H; i++) for (let j = 0; j < H; j++) G.Wh[i][j] += st.hPrev[i] * dt[j];
      for (let i = 0; i < st.x.length; i++) for (let j = 0; j < H; j++) G.Wx[i][j] += st.x[i] * dt[j];
      const dx = matVecT(P.Wx, dt);
      for (let i = 0; i < st.x.length; i++) G.E[st.input][i] += dx[i];
      dhNext = matVecT(P.Wh, dt);
      flow[t] = { dhUp, dhRight, dh, dt, dhPrev: dhNext.slice() };
    }
    return { G, flow };
  }

  function sgd(P, G, lr) {
    const upd = (M, D) => { for (let i = 0; i < M.length; i++) { if (Array.isArray(M[i])) for (let j = 0; j < M[i].length; j++) M[i][j] -= lr * D[i][j]; else M[i] -= lr * D[i]; } };
    upd(P.E, G.E); upd(P.Wx, G.Wx); upd(P.Wh, G.Wh); upd(P.b, G.b); upd(P.Wa, G.Wa); upd(P.ba, G.ba);
  }

  function trainStep(P, lr) {
    const F = forward(P);
    const { G } = backward(P, F);
    sgd(P, G, lr);
    return F;
  }

  const api = { get WORDS() { return WORDS; }, get CORPUS() { return CORPUS; }, get V() { return V; }, setTokens, isTextbook, initParams, forward, backward, trainStep, rnnStep, softmax };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RNNSteps = api;
})(typeof window !== "undefined" ? window : globalThis);
