'use strict';

(function (root) {
  const zeros = (rows, columns) => Array.from({ length: rows }, () => Array(columns).fill(0));
  const vector = (length) => Array(length).fill(0);
  const dot = (left, right) => left.reduce((sum, value, index) => sum + value * right[index], 0);

  function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state += 0x6d2b79f5;
      let value = state;
      value = Math.imul(value ^ value >>> 15, value | 1);
      value ^= value + Math.imul(value ^ value >>> 7, value | 61);
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
  }

  function softmax(scores) {
    const maximum = Math.max(...scores);
    const values = scores.map((score) => Math.exp(score - maximum));
    const total = values.reduce((sum, value) => sum + value, 0);
    return values.map((value) => value / total);
  }

  function tokenize(text) {
    if (typeof text !== 'string' || text.length > 400) throw new Error('文章は400文字以内');
    return text.trim().toLowerCase().replace(/\./g, ' . ').split(/\s+/).filter(Boolean);
  }

  class TinyRnnlm {
    constructor(text, hidden = 5) {
      const tokens = tokenize(text);
      if (tokens.length < 4 || tokens.length > 32) throw new Error('4〜32語の短文を指定');
      this.vocab = [...new Set(tokens)];
      if (this.vocab.length < 2 || this.vocab.length > 16) throw new Error('語彙数は2〜16語');
      this.tokens = tokens;
      this.ids = tokens.map((token) => this.vocab.indexOf(token));
      this.hidden = hidden;
      this.epoch = 0;
      const random = seededRandom(17);
      const weight = (rows, columns) => Array.from({ length: rows }, () => Array.from({ length: columns }, () => (random() * 2 - 1) * Math.sqrt(6 / (rows + columns))));
      this.embedding = weight(this.vocab.length, hidden);
      this.wx = weight(hidden, hidden);
      this.wh = weight(hidden, hidden);
      this.b = vector(hidden);
      this.out = weight(hidden, this.vocab.length);
      this.outBias = vector(this.vocab.length);
      this.history = [[0, this.forward().loss]];
    }

    step(input, previous) {
      if (!Number.isInteger(input) || input < 0 || input >= this.vocab.length) throw new RangeError('Unknown token ID');
      if (previous.length !== this.hidden) throw new RangeError('Hidden-state shape mismatch');
      const embedding = this.embedding[input];
      const h = this.b.map((bias, column) => {
        let sum = bias;
        for (let row = 0; row < this.hidden; row += 1) sum += embedding[row] * this.wx[row][column] + previous[row] * this.wh[row][column];
        return Math.tanh(sum);
      });
      const scores = this.outBias.map((bias, word) => {
        let sum = bias;
        for (let row = 0; row < this.hidden; row += 1) sum += h[row] * this.out[row][word];
        return sum;
      });
      const probabilities = softmax(scores);
      return { input, embedding: [...embedding], previous: [...previous], h, scores, probabilities };
    }

    predictNext(ids) {
      if (!Array.isArray(ids) || !ids.length) throw new RangeError('At least one input token required');
      let previous = vector(this.hidden), result;
      for (const input of ids) { result = this.step(input, previous); previous = result.h; }
      return result;
    }

    forward() {
      const steps = [];
      let previous = vector(this.hidden);
      let loss = 0;
      for (let t = 0; t < this.ids.length - 1; t += 1) {
        const target = this.ids[t + 1];
        const result = this.step(this.ids[t], previous);
        const { probabilities, h } = result;
        const stepLoss = -Math.log(Math.max(probabilities[target], 1e-12));
        loss += stepLoss;
        steps.push({ ...result, target, loss: stepLoss });
        previous = h;
      }
      return { steps, loss: loss / steps.length };
    }

    gradients(forward, trace = null) {
      const vocab = this.vocab.length;
      const hidden = this.hidden;
      const grad = {
        embedding: zeros(vocab, hidden), wx: zeros(hidden, hidden), wh: zeros(hidden, hidden),
        b: vector(hidden), out: zeros(hidden, vocab), outBias: vector(vocab),
      };
      let nextHidden = vector(hidden);
      for (let t = forward.steps.length - 1; t >= 0; t -= 1) {
        const step = forward.steps[t];
        const dScore = step.probabilities.map((value, word) => (value - Number(word === step.target)) / forward.steps.length);
        for (let word = 0; word < vocab; word += 1) grad.outBias[word] += dScore[word];
        const localHidden = this.out.map((row) => dot(row, dScore));
        const dHidden = nextHidden.map((value, row) => value + localHidden[row]);
        for (let row = 0; row < hidden; row += 1) {
          for (let word = 0; word < vocab; word += 1) grad.out[row][word] += step.h[row] * dScore[word];
        }
        const dPreActivation = dHidden.map((value, row) => value * (1 - step.h[row] ** 2));
        const previousGradient = vector(hidden);
        for (let column = 0; column < hidden; column += 1) grad.b[column] += dPreActivation[column];
        for (let row = 0; row < hidden; row += 1) {
          for (let column = 0; column < hidden; column += 1) {
            grad.wx[row][column] += step.embedding[row] * dPreActivation[column];
            grad.wh[row][column] += step.previous[row] * dPreActivation[column];
            grad.embedding[step.input][row] += this.wx[row][column] * dPreActivation[column];
            previousGradient[row] += this.wh[row][column] * dPreActivation[column];
          }
        }
        // Optional teaching trace; the gradient calculation and return shape stay unchanged.
        if (trace) trace[t] = {
          t, dScore: [...dScore], localHidden, futureHidden: [...nextHidden],
          dHidden, dPreActivation, previousGradient: [...previousGradient],
          whContribution: step.previous.map(value => dPreActivation.map(delta => value * delta)),
        };
        nextHidden = previousGradient;
      }
      return grad;
    }

    train(iterations, rate = 0.5) {
      if (!Number.isInteger(iterations) || iterations < 1 || iterations > 100) throw new Error('1回の更新数は1〜100');
      if (!Number.isFinite(rate) || rate <= 0 || rate > 2) throw new Error('学習率は0〜2');
      if (this.epoch + iterations > 5000) throw new Error('学習上限5000回');
      for (let step = 0; step < iterations; step += 1) {
        const grad = this.gradients(this.forward());
        const matrices = [grad.embedding, grad.wx, grad.wh, grad.out];
        const vectors = [grad.b, grad.outBias];
        const squared = matrices.flat(2).concat(vectors.flat()).reduce((sum, value) => sum + value * value, 0);
        const scale = Math.min(1, 5 / Math.max(Math.sqrt(squared), 1e-12));
        for (const name of ['embedding', 'wx', 'wh', 'out']) {
          this[name].forEach((row, i) => row.forEach((_, j) => { row[j] -= rate * scale * grad[name][i][j]; }));
        }
        for (const name of ['b', 'outBias']) this[name].forEach((_, i) => { this[name][i] -= rate * scale * grad[name][i]; });
        this.epoch += 1;
        this.history.push([this.epoch, this.forward().loss]);
      }
      return this.forward();
    }
  }

  const api = { TinyRnnlm, tokenize, softmax };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RnnlmCore = api;
})(globalThis);
