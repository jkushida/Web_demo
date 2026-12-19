(() => {
  'use strict';
  const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const examples={music:'I like music . You like movies . I enjoy music . You enjoy music .',greeting:'You say goodbye and I say hello . I say hello and you say goodbye .',jp:'私 は 音楽 が 好き 。 君 は 映画 が 好き 。 私 は 映画 も 好き 。'};
  let model,ids=[],history=[],rng=42,busy=false,version=0;
  function random(){rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296;}
  function restart() {
    const seed=Number($('seed').value);
    if(!Number.isInteger(seed)||seed<0||seed>99999){$('error').hidden=false;$('error').textContent='乱数シードは0〜99999の整数。';for(const id of ['train','next-word','ten-words'])$(id).disabled=true;return false;}
    $('error').hidden=true;rng=seed>>>0;ids=[Number($('start').value)];history=[];render();return true;
  }
  function reset() {
    version++;busy=false;model=new RnnlmCore.TinyRnnlm(examples[$('example').value],8);
    $('corpus').textContent=examples[$('example').value];
    $('start').innerHTML=model.vocab.map((word,i)=>`<option value="${i}">${esc(word)}</option>`).join('');
    $('seed').value=42;restart();
  }
  function distribution(){const prediction=model.predictNext(ids);return {...prediction,adjusted:SequenceMath.probabilities(prediction.scores,Number($('temperature').value))};}
  function generate(count) {
    if(busy)return;
    for(let n=0;n<count&&history.length<30;n++) {
      const d=distribution(),mode=$('mode').value,u=mode==='sample'?random():null;
      const chosen=u===null?d.adjusted.indexOf(Math.max(...d.adjusted)):SequenceMath.sample(d.adjusted,u);
      const lower=d.adjusted.slice(0,chosen).reduce((a,b)=>a+b,0);
      history.push({chosen,probability:d.adjusted[chosen],u,lower,upper:lower+d.adjusted[chosen],temperature:Number($('temperature').value),context:ids.map(i=>model.vocab[i]).join(' ')});
      ids.push(chosen);
    }
    render();
  }
  async function train() {
    if(busy||model.epoch>=5000)return;
    const current=++version,steps=Math.min(100,5000-model.epoch);busy=true;render();
    try {
      for(let i=0;i<steps;i+=10){await new Promise(resolve=>setTimeout(resolve,0));if(version!==current)return;model.train(Math.min(10,steps-i),.3);}
      busy=false;restart();
    } catch(error){busy=false;$('error').hidden=false;$('error').textContent=error.message;render();}
  }
  function render() {
    const d=distribution();$('temperature-value').textContent=Number($('temperature').value).toFixed(1);
    $('epoch').textContent=model.epoch;$('loss').textContent=model.forward().loss.toFixed(4);
    $('sentence').innerHTML=ids.map((id,i)=>`<span${i===0?' class="seed"':''}>${esc(model.vocab[id])}</span>`).join('');
    $('probabilities').innerHTML=model.vocab.map((word,k)=>`<div class="prob-row"><span>${esc(word)}</span><div class="track"><div class="fill" style="width:${d.adjusted[k]*100}%"></div></div><span>${(d.adjusted[k]*100).toFixed(2)}%</span></div>`).join('');
    $('distribution-note').textContent=`P(次の語 | ${ids.map(i=>model.vocab[i]).join(' ')})。温度調整後の合計 = ${d.adjusted.reduce((a,b)=>a+b,0).toFixed(4)}。`;
    const last=history.at(-1);
    $('selection').innerHTML=last?`<p>「${esc(last.context)}」の後に<br><b class="value">${esc(model.vocab[last.chosen])}</b> を追加。</p><p>選択時の確率 ${(last.probability*100).toFixed(2)}%、温度 ${last.temperature.toFixed(1)}</p>${last.u===null?'<p>最大の確率を持つ語を選んだ。</p>':`<p>乱数 u = ${last.u.toFixed(6)}</p><p>累積区間 [${last.lower.toFixed(6)}, ${last.upper.toFixed(6)}) に入ったので、この語を選んだ。</p>`}<p class="note">左の分布は、この語を追加した後の「次の選択」の分布。</p>`:'<p>まだ生成していない。左は最初の1語を読んだ後の分布。</p>';
    $('hidden').textContent=`h = [${d.h.map(v=>v.toFixed(3)).join(', ')}]`;
    $('history').innerHTML=history.map((entry,i)=>`<tr><td>${i+1}</td><td>${esc(model.vocab[entry.chosen])}</td><td>${(entry.probability*100).toFixed(2)}%</td><td>${entry.temperature.toFixed(1)}</td></tr>`).join('');
    $('status').textContent=busy?'学習中…':`生成 ${history.length} / 30語。${model.epoch===0?'未学習の重み。':'生成中は重みを固定。'}`;
    for(const id of ['train','next-word','ten-words','restart','start','mode','temperature','seed'])$(id).disabled=busy;
    $('train').disabled=busy||model.epoch>=5000;
    $('next-word').disabled=$('ten-words').disabled=busy||history.length>=30;
  }
  $('train').addEventListener('click',train);$('reset-model').addEventListener('click',reset);$('example').addEventListener('change',reset);
  $('next-word').addEventListener('click',()=>generate(1));$('ten-words').addEventListener('click',()=>generate(10));$('restart').addEventListener('click',restart);
  for(const id of ['start','mode','seed'])$(id).addEventListener('change',restart);
  $('temperature').addEventListener('input',restart);reset();
})();
