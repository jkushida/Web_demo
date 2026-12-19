(function(root) {
  'use strict';
  function probabilities(scores, temperature=1) {
    if(!Number.isFinite(temperature)||temperature<=0)throw new RangeError('Temperature must be positive');
    const max=Math.max(...scores);
    if(!Number.isFinite(max))throw new RangeError('At least one finite score required');
    const values=scores.map(x=>Math.exp((x-max)/temperature));
    const sum=values.reduce((a,b)=>a+b,0);
    return values.map(x=>x/sum);
  }
  function sample(distribution, random) {
    let cumulative=0;
    for(let i=0;i<distribution.length;i++) {
      cumulative+=distribution[i];
      if(random<cumulative)return i;
    }
    return distribution.length-1;
  }
  function attention(query, keys, values, {scaled=true, last=keys.length-1}={}) {
    const divisor=scaled?Math.sqrt(query.length):1;
    const scores=keys.map((key,i)=>i>last?-Infinity:key.reduce((sum,v,j)=>sum+v*query[j],0)/divisor);
    const weights=probabilities(scores);
    const contributions=values.map((value,i)=>value.map(v=>v*weights[i]));
    const context=values[0].map((_,j)=>contributions.reduce((sum,row)=>sum+row[j],0));
    return {scores,weights,contributions,context,divisor};
  }
  function memory({length=20,weight=.65,forget=.95,signal=.5,target=.8}) {
    const rnn=[0],cell=[0];
    for(let t=1;t<=length;t++) {
      const input=t===1?signal:0;
      rnn.push(Math.tanh(weight*rnn[t-1]+input));
      cell.push(forget*cell[t-1]+Math.tanh(input));
    }
    const output=Math.tanh(cell[length]);
    const dr=Array(length+1).fill(0),dc=Array(length+1).fill(0);
    dr[length]=rnn[length]-target;
    dc[length]=(output-target)*(1-output**2);
    for(let t=length;t>=1;t--) {
      dr[t-1]=dr[t]*weight*(1-rnn[t]**2);
      dc[t-1]=dc[t]*forget;
    }
    return {rnn,cell,dr,dc,output,rnnLoss:.5*(rnn[length]-target)**2,lstmLoss:.5*(output-target)**2};
  }
  const api={probabilities,sample,attention,memory};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SequenceMath=api;
})(globalThis);
