"use strict";

(() => {
  const sessions = new Map();
  let nextSession = 1;

  const zeros = (rows, columns) => Array.from({length: rows}, () => Array(columns).fill(0));
  const copyMatrix = matrix => matrix.map(row => row.slice());
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
  const softmax = scores => {
    const maximum = Math.max(...scores);
    const values = scores.map(score => Math.exp(score - maximum));
    const total = values.reduce((sum, value) => sum + value, 0);
    return values.map(value => value / total);
  };

  function seededNormal(seed = 1) {
    let state = seed >>> 0;
    let spare = null;
    const uniform = () => {
      state += 0x6d2b79f5;
      let value = state;
      value = Math.imul(value ^ value >>> 15, value | 1);
      value ^= value + Math.imul(value ^ value >>> 7, value | 61);
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
    return () => {
      if (spare !== null) { const value = spare; spare = null; return value; }
      const radius = Math.sqrt(-2 * Math.log(Math.max(uniform(), 1e-12)));
      const angle = 2 * Math.PI * uniform();
      spare = radius * Math.sin(angle);
      return radius * Math.cos(angle);
    };
  }

  class Experiment {
    constructor(text, hidden) {
      if (typeof text !== "string" || text.length > 4000) throw new Error("文章は4000文字以内で入力");
      if (![2, 3, 5, 8].includes(hidden)) throw new Error("中間層のニューロン数は2・3・5・8から選択");
      this.text = text.trim().replace(/\s+/g, " ");
      if (!this.text) throw new Error("文章を入力");
      const tokens = this.text.toLowerCase().replace(/\./g, " .").split(/\s+/).filter(Boolean);
      this.vocab = [...new Set(tokens)];
      if (tokens.length < 3 || tokens.length > 160) throw new Error("3〜160語の文章を入力。日本語は語の間を空白で区切る");
      if (this.vocab.length < 2 || this.vocab.length > 24) throw new Error("語彙数は2〜24語。短い例文で比較");
      if (this.vocab.some(word => word.length > 24)) throw new Error("1語は24文字以内。日本語は分かち書きで入力");

      const wordToId = new Map(this.vocab.map((word, id) => [word, id]));
      this.corpus = tokens.map(word => wordToId.get(word));
      this.contexts = [];
      this.targets = [];
      for (let index = 1; index < this.corpus.length - 1; index += 1) {
        this.contexts.push([this.corpus[index - 1], this.corpus[index + 1]]);
        this.targets.push(this.corpus[index]);
      }

      this.hidden = hidden;
      const normal = seededNormal(1);
      this.wIn = Array.from({length: this.vocab.length}, () => Array.from({length: hidden}, () => normal() * 0.01));
      this.wOut = Array.from({length: hidden}, () => Array.from({length: this.vocab.length}, () => normal() * 0.01));
      this.initialIn = copyMatrix(this.wIn);
      this.initialOut = copyMatrix(this.wOut);
      this.epoch = 0;
      this.selected = 0;
      const first = this.forward();
      this.initialProbabilities = first.probabilities.map(row => row.slice());
      this.history = [[0, first.loss]];
    }

    forward() {
      // skip-gram：中間層はターゲット1語の W_in の行そのもの（平均しない）
      const h = this.targets.map(target => this.wIn[target].slice());
      const scores = h.map(row => this.vocab.map((_, word) => this.wOut.reduce((sum, weights, dimension) => sum + row[dimension] * weights[word], 0)));
      const probabilities = scores.map(softmax);
      // 損失は左右2つのコンテキストの交差エントロピーの和。全学習例で平均する
      const loss = probabilities.reduce((sum, row, index) => sum - Math.log(row[this.contexts[index][0]] + 1e-7) - Math.log(row[this.contexts[index][1]] + 1e-7), 0) / this.targets.length;
      return {h, scores, probabilities, loss};
    }

    gradients(forward) {
      const gradIn = zeros(this.vocab.length, this.hidden);
      const gradOut = zeros(this.hidden, this.vocab.length);
      const batchSize = this.targets.length;
      this.contexts.forEach(([left, right], sample) => {
        const target = this.targets[sample];
        // dL/ds = (p - 左のone-hot) + (p - 右のone-hot)
        const dScore = forward.probabilities[sample].map((value, word) => (2 * value - Number(word === left) - Number(word === right)) / batchSize);
        for (let dimension = 0; dimension < this.hidden; dimension += 1) {
          for (let word = 0; word < this.vocab.length; word += 1) gradOut[dimension][word] += forward.h[sample][dimension] * dScore[word];
          gradIn[target][dimension] += dot(dScore, this.wOut[dimension]);
        }
      });
      return {gradIn, gradOut};
    }

    train(steps, rate) {
      if (!Number.isInteger(steps) || steps < 1 || steps > 100) throw new Error("1回の更新数は1〜100");
      if (!Number.isFinite(rate) || rate < 0.01 || rate > 2) throw new Error("学習率は0.01〜2");
      if (this.epoch + steps > 10000) throw new Error("学習上限10000回。初期化して再実験");
      for (let step = 0; step < steps; step += 1) {
        const gradients = this.gradients(this.forward());
        for (let word = 0; word < this.vocab.length; word += 1) {
          for (let dimension = 0; dimension < this.hidden; dimension += 1) this.wIn[word][dimension] -= rate * gradients.gradIn[word][dimension];
        }
        for (let dimension = 0; dimension < this.hidden; dimension += 1) {
          for (let word = 0; word < this.vocab.length; word += 1) this.wOut[dimension][word] -= rate * gradients.gradOut[dimension][word];
        }
        this.epoch += 1;
        this.history.push([this.epoch, this.forward().loss]);
      }
    }

    snapshot() {
      const forward = this.forward();
      const gradients = this.gradients(forward);
      const selected = this.selected;
      const [left, right] = this.contexts[selected];
      const target = this.targets[selected];
      // 学習データで、各ターゲットの隣（左右）に現れた語の回数
      const neighborCounts = this.vocab.map(() => new Map());
      this.contexts.forEach((context, index) => context.forEach(word => {
        const counts = neighborCounts[this.targets[index]];
        counts.set(word, (counts.get(word) || 0) + 1);
      }));
      const neighbors = neighborCounts.map(counts => [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]));
      // この文章での平均損失の下限：各ターゲットの予測確率が、隣に現れた語の回数の割合と一致したときの値
      const totals = neighborCounts.map(counts => [...counts.values()].reduce((sum, value) => sum + value, 0));
      const lossFloor = this.contexts.reduce((sum, context, index) => {
        const word = this.targets[index];
        return sum - context.reduce((part, id) => part + Math.log(neighborCounts[word].get(id) / totals[word]), 0);
      }, 0) / this.targets.length;
      // 予測：確率の高い順に、正解の語数（左右が同じ語なら1語、別なら2語）だけ取る
      const ranked = forward.probabilities.map(row => row.map((_, id) => id).sort((a, b) => row[b] - row[a]));
      const predictions = ranked.map((order, index) => order.slice(0, new Set(this.contexts[index]).size));
      const correct = predictions.filter((prediction, index) => {
        const answer = new Set(this.contexts[index]);
        return prediction.every(id => answer.has(id));
      }).length;
      const stride = Math.max(1, Math.floor(this.history.length / 500));
      const history = this.history.filter((_, index) => index % stride === 0);
      if (history.at(-1)[0] !== this.epoch) history.push(this.history.at(-1));
      const gradientNorm = Math.sqrt(gradients.gradIn.flat().reduce((sum, value) => sum + value * value, 0));
      const lossLeft = -Math.log(forward.probabilities[selected][left] + 1e-7);
      const lossRight = -Math.log(forward.probabilities[selected][right] + 1e-7);
      return {
        text: this.text, vocab: this.vocab, corpus: this.corpus, contexts: this.contexts, targets: this.targets,
        selected, hidden: this.hidden, epoch: this.epoch, wIn: this.wIn, wOut: this.wOut,
        initialIn: this.initialIn, initialOut: this.initialOut,
        oneHot: this.vocab.map((_, word) => Number(word === target)),
        h: forward.h[selected], scores: forward.scores[selected],
        probabilities: forward.probabilities[selected], initialProbabilities: this.initialProbabilities[selected],
        predictions, loss: forward.loss, lossFloor, neighbors,
        lossLeft, lossRight, sampleLoss: lossLeft + lossRight,
        accuracy: correct / this.targets.length,
        history, gradientNorm,
      };
    }
  }

  window.SkipGramEngine = {
    async request(path, payload) {
      if (path === "/api/create") {
        const experiment = new Experiment(payload.text, payload.hidden ?? 3);
        const session = String(nextSession++);
        sessions.set(session, experiment);
        return {session, ...experiment.snapshot()};
      }
      const experiment = sessions.get(payload.session);
      if (!experiment) throw new Error("実験が終了した。文章を適用して再開");
      if (path === "/api/train") experiment.train(payload.steps, Number(payload.rate));
      else if (path === "/api/select") {
        if (!Number.isInteger(payload.index) || payload.index < 0 || payload.index >= experiment.targets.length) throw new Error("学習例を選択");
        experiment.selected = payload.index;
      } else throw new Error("未対応の操作");
      return experiment.snapshot();
    },
  };
})();
