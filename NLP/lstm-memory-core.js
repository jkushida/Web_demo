(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LstmMemoryCore = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const examples = {
    long: ['red', 'car', 'moves', 'past', 'the', 'old', 'gate'],
    short: ['red', 'car']
  };
  const recurrentWeight = 0.65;

  function simulate(example, gates) {
    const tokens = examples[example];
    if (!tokens) throw new RangeError('Unknown example');
    for (const name of ['f', 'i', 'o']) {
      if (!Number.isFinite(gates[name]) || gates[name] < 0 || gates[name] > 1) {
        throw new RangeError(`${name} must be between 0 and 1`);
      }
    }

    let rnn = 0;
    let cell = 0;
    const rows = tokens.map((word, index) => {
      const x = index === 0 ? 1 : 0;
      const candidate = Math.tanh(x);
      const previousRnn = rnn;
      const previousCell = cell;
      const retained = gates.f * previousCell;
      const written = gates.i * candidate;
      rnn = Math.tanh(candidate + recurrentWeight * previousRnn);
      cell = retained + written;
      const output = gates.o * Math.tanh(cell);
      return { index, word, x, candidate, previousRnn, rnn, previousCell,
        retained, written, cell, output };
    });
    return { tokens, rows, recurrentWeight };
  }

  return { examples, recurrentWeight, simulate };
});
