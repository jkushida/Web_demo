(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const presets = {
    short: 'I like music .',
    long: 'You say goodbye and I say hello .',
    repeat: 'I like music I like movies .',
    jp: '私 は 音楽 が 好き 。',
  };
  const titles = ['入力から状態と予測を求める', '正解語の確率を損失に変える', '2つの経路から来た勾配を足す', '各時刻の寄与を足し、共有する重みを更新'];
  const leads = [
    'h は次の時刻と、今の次語予測の両方に使われる。初期状態 h₀ = 0。',
    '正解語に割り当てた確率を q とし、−ln(q) を全時刻で平均する。',
    '今の予測から来る勾配（緑）と、未来から戻る勾配（赤）を合流させる。',
    'wₕ は時刻ごとに別の重みではない。全時刻の勾配を足して1回だけ更新する。',
  ];
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Math.abs(n) > 0 && Math.abs(n) < 0.00005 ? n.toExponential(2) : (Math.abs(n) < 1e-14 ? 0 : n).toFixed(4);
  let model, cycle, applied = null, phase = 0, selected = 0;

  function parameters(grad) {
    const rows = [];
    for (const name of ['wh','wx','b','embedding','out','outBias']) {
      const matrix = Array.isArray(model[name][0]);
      model[name].forEach((row, i) => {
        (matrix ? row : [row]).forEach((value, j) => {
          const label = name === 'wh' ? 'wₕ' : name === 'wx' ? 'wₓ' : name === 'b' ? 'b（状態）'
            : name === 'embedding' ? `E[${model.vocab[i]}]` : name === 'out' ? `v[${model.vocab[j]}]` : `b[${model.vocab[i]}]（出力）`;
          rows.push({ label, value, gradient: matrix ? grad[name][i][j] : grad[name][i] });
        });
      });
    }
    return rows;
  }
  function analyze() {
    const forward = model.forward(), trace = [];
    const grad = model.gradients(forward, trace), params = parameters(grad);
    const norm = Math.hypot(...params.map(p => p.gradient));
    return { forward, trace, params, norm, scale: Math.min(1, 5 / Math.max(norm, 1e-12)), epoch: model.epoch,
      wh: model.wh[0][0], wx: model.wx[0][0], b: model.b[0], out: [...model.out[0]] };
  }
  function reset() {
    model = new RnnlmCore.TinyRnnlm(presets[$('example').value], 1);
    cycle = analyze(); applied = null; phase = 0; selected = 0;
    $('corpus').textContent = presets[$('example').value];
    render();
  }
  function svg(name, attrs, text, parent = $('network')) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    if (text !== undefined) node.textContent = text;
    parent.append(node); return node;
  }
  function selectTime(index, focus = false) {
    selected = index; render();
    if (focus) $('network').querySelector(`[data-time="${index}"]`).focus({preventScroll:true});
  }
  function drawNetwork() {
    const root = $('network'), steps = cycle.forward.steps;
    root.replaceChildren();
    root.classList.toggle('backward-phase', phase === 2);
    const width = Math.max($('network-scroll').clientWidth, steps.length * 158 + 30);
    root.style.minWidth = `${steps.length * 158 + 30}px`;
    root.setAttribute('viewBox', `0 0 ${width} 280`);
    const defs = svg('defs', {});
    for (const [id,color] of [['forward','#087f78'],['back','#b53e58']]) {
      const marker = svg('marker', {id, viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:6,markerHeight:6,orient:'auto',markerUnits:'userSpaceOnUse'},undefined,defs);
      svg('path',{d:'M 0 0 L 8 4 L 0 8 Z', fill:color},undefined,marker);
    }
    const xs = steps.map((_,t) => (t + .5) * width / steps.length);
    steps.forEach((step,t) => {
      const x = xs[t], active = t === selected;
      if (t > 0) svg('path',{class:'flow',d:`M ${xs[t-1]+50} 128 H ${x-50}`,stroke:'#087f78','stroke-width':2,fill:'none','marker-end':'url(#forward)'});
      svg('text',{x,y:23,'text-anchor':'middle',fill:'#203035'},`t=${t+1} · ${model.tokens[t]}`);
      svg('path',{class:'flow',d:`M ${x} 33 V 103`,stroke:'#087f78','stroke-width':1.5,'marker-end':'url(#forward)'});
      svg('rect',{x:x-65,y:48,width:130,height:23,fill:'#fcfefd'});
      svg('text',{x,y:64,'text-anchor':'middle',fill:'#576d70'},`x = ${fmt(step.embedding[0])}`);
      svg('path',{class:'flow',d:`M ${x-25} 153 V 218`,stroke:'#087f78','stroke-width':1.5,'marker-end':'url(#forward)'});
      svg('rect',{x:x-58,y:220,width:116,height:48,rx:4,fill:'#f4f8f7',stroke:active?'#2468a4':'#cfddda'});
      svg('text',{x,y:239,'text-anchor':'middle',fill:'#203035'},`正解：${model.vocab[step.target]}`);
      svg('text',{x,y:258,'text-anchor':'middle',fill:'#576d70'},`ℓ${t+1} = ${fmt(step.loss)}`);
    });
    if (phase === 2) {
      const x = xs[selected];
      svg('path',{d:`M ${x+25} 219 V 154`,stroke:'#087f78','stroke-width':3,fill:'none','marker-end':'url(#forward)'});
      if (selected < steps.length-1) svg('path',{d:`M ${xs[selected+1]} 154 V 184 H ${x+8} V 154`,class:'back','marker-end':'url(#back)'});
      if (selected > 0) svg('path',{d:`M ${x} 154 V 200 H ${xs[selected-1]+8} V 154`,class:'back','marker-end':'url(#back)'});
    }
    steps.forEach((step,t) => {
      const node = svg('g',{class:`node${t===selected?' selected':''}`,role:'button',tabindex:0,'data-time':t,'aria-pressed':t===selected,'aria-label':`${t+1}語目 ${model.tokens[t]} の状態と計算`});
      svg('rect',{x:xs[t]-50,y:104,width:100,height:48,rx:4},undefined,node);
      svg('text',{x:xs[t],y:122,'text-anchor':'middle'},`h${t+1}`,node);
      svg('text',{x:xs[t],y:143,'text-anchor':'middle',class:'value'},fmt(step.h[0]),node);
      node.addEventListener('click',()=>selectTime(t,true));
      node.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();selectTime(t,true);}
      });
    });
    const scroll=$('network-scroll'), x=xs[selected];
    if(x-65<scroll.scrollLeft||x+65>scroll.scrollLeft+scroll.clientWidth) scroll.scrollLeft=x-scroll.clientWidth/2;
  }
  function table(headers, rows) {
    return `<div class="table-scroll"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
  function row(cells, active=false) { return `<tr${active?' class="selected"':''}>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`; }
  function timeButton(t) { return `<button data-time="${t}">t=${t+1}</button>`; }
  function probabilities(step, showGradient=false) {
    const g=cycle.trace[selected];
    return table(['候補語','確率 p',...(showGradient?['∂L/∂z']:[])],model.vocab.map((word,k)=>row([
      `${esc(word)}${k===step.target?'（正解）':''}`,fmt(step.probabilities[k]),...(showGradient?[fmt(g.dScore[k])]:[])
    ],k===step.target)));
  }
  function renderDetails() {
    const step=cycle.forward.steps[selected], trace=cycle.trace[selected], T=cycle.forward.steps.length;
    const h=step.h[0], prev=step.previous[0], g=trace.dPreActivation[0];
    let left='', right='';
    if(phase===0) {
      left=`<h3>${esc(model.tokens[selected])} を読んだ後の状態</h3><div class="formula"><p>aₜ = xₜwₓ + hₜ₋₁wₕ + b</p><p class="math">= ${fmt(step.embedding[0])} × ${fmt(cycle.wx)} + ${fmt(prev)} × ${fmt(cycle.wh)} + ${fmt(cycle.b)}</p><p>hₜ = tanh(aₜ) = <b class="value">${fmt(h)}</b></p></div><p>入力 x と前の状態 h を、別々の重みで混ぜる。${selected===0?'最初は前の状態が0なので、wₕの項は0。':'前の時刻の状態が、ここまでの文脈を運ぶ。'}</p>`;
      right=`<h3>次の語の予測</h3>${probabilities(step)}<p class="note">zₖ = hₜvₖ + bₖ、pₖ = exp(zₖ) / Σⱼexp(zⱼ)。全候補の確率の合計は1。</p>`;
    } else if(phase===1) {
      left=`<h3>正解は「${esc(model.vocab[step.target])}」</h3><div class="formula"><p>q = ${fmt(step.probabilities[step.target])}</p><p>ℓ${selected+1} = −ln(q) = <b class="value">${fmt(step.loss)}</b></p><p>L = Σₜ ℓₜ / T = <b>${fmt(cycle.forward.loss)}</b></p></div><p>正解語の確率が1に近づくと、その時刻の損失は0に近づく。全${T}時刻の平均を取り、文章全体の予測を改善する。</p><p class="note">自然対数を使用。確率や損失は、表示前の丸めていない値で計算。</p>`;
      right=`<h3>平均損失の内訳</h3>${table(['時刻','入力 → 正解','損失 ℓ'],cycle.forward.steps.map((s,t)=>row([timeButton(t),`${esc(model.tokens[t])} → ${esc(model.vocab[s.target])}`,fmt(s.loss)],t===selected)))}`;
    } else if(phase===2) {
      left=`<h3>t=${selected+1} の勾配を分解する</h3><div class="formula back-formula"><p class="local">今の予測から：Σₖ vₖ ∂L/∂zₖ = ${fmt(trace.localHidden[0])}</p><p class="future">未来から：${selected===T-1?'0（最後の時刻）':`wₕ δ${selected+2} = ${fmt(trace.futureHidden[0])}`}</p><p>∂L/∂hₜ = ${fmt(trace.localHidden[0])} + (${fmt(trace.futureHidden[0])}) = <b>${fmt(trace.dHidden[0])}</b></p><p>δₜ = (∂L/∂hₜ)(1 − hₜ²) = <b>${fmt(g)}</b></p><p>前の状態へ：wₕ δₜ = <b class="future">${fmt(trace.previousGradient[0])}</b></p><p>wₕへの寄与：hₜ₋₁δₜ = <b>${fmt(trace.whContribution[0][0])}</b></p></div><p>${selected===0?'h₀は固定値0なので、ここからさらに過去へは進まない。wₕへのこの時刻の寄与も0。ただし入力や出力の重みには勾配がある。':'この「前の状態へ」の値が、1時刻前の「未来から」の値になる。'}</p>`;
      right=`<h3>予測からの勾配の出発点</h3><p class="math">∂L/∂zₖ = (pₖ − 正解なら1) / ${T}</p>${probabilities(step,true)}<p class="note">平均損失を使うのでTで割る。正解語のスコアを上げ、他のスコアを下げる方向の勾配になる。</p><details><summary>全時刻の勾配</summary>${table(['時刻','今の予測','未来','δ'],cycle.trace.map((s,t)=>row([timeButton(t),fmt(s.localHidden[0]),fmt(s.futureHidden[0]),fmt(s.dPreActivation[0])],t===selected)))}</details>`;
    } else {
      const p=cycle.params[0], rate=applied?.rate??Number($('rate').value), change=rate*cycle.scale*p.gradient;
      left=`<h3>共有する wₕ の更新${applied?'（実行済み）':'（更新前の計算）'}</h3><div class="formula"><p>∂L/∂wₕ = Σₜ hₜ₋₁δₜ = <b>${fmt(p.gradient)}</b></p><p>wₕ′ = wₕ − η × s × ∂L/∂wₕ</p><p class="math">= ${fmt(p.value)} − ${rate} × ${fmt(cycle.scale)} × (${fmt(p.gradient)})</p><p>= <b class="value">${fmt(p.value-change)}</b></p></div><p>勾配が${p.gradient>=0?'正なので、重みを小さく':'負なので、重みを大きく'}する方向へ更新。ここまでの計算にはすべて更新前の重みを使っている。</p><p class="note">sは勾配クリッピング係数。全パラメータの勾配ノルム ${fmt(cycle.norm)} に対し s = min(1, 5 / ノルム) = ${fmt(cycle.scale)}。</p>${applied?`<p><b>平均損失：${fmt(cycle.forward.loss)} → ${fmt(applied.loss)}</b><br>更新した全パラメータで、同じ語列を再計算した結果。</p>`:''}`;
      right=`<h3>時刻ごとの wₕ への寄与</h3>${table(['時刻','前の状態','δ','積'],cycle.trace.map((s,t)=>row([timeButton(t),fmt(cycle.forward.steps[t].previous[0]),fmt(s.dPreActivation[0]),fmt(s.whContribution[0][0])],t===selected)))}<p>これらの積を足す。δ は既に未来からの影響を含むため、最後の時刻の寄与だけでは不十分。</p><details><summary>全パラメータの更新${applied?'結果':'予定'}</summary>${table(['重み','更新前','勾配','更新後'],cycle.params.map(p=>row([esc(p.label),fmt(p.value),fmt(p.gradient),fmt(p.value-rate*cycle.scale*p.gradient)])))}</details>`;
    }
    $('calculation').innerHTML=left; $('evidence').innerHTML=right;
    $('evidence').querySelectorAll('[data-time]').forEach(button=>button.addEventListener('click',()=>selectTime(Number(button.dataset.time),true)));
  }
  function render() {
    document.querySelectorAll('[role=tab]').forEach((button,i)=>{button.setAttribute('aria-selected',i===phase);button.tabIndex=i===phase?0:-1;});
    $('stage').setAttribute('aria-labelledby',`tab-${phase}`);
    $('stage-title').textContent=titles[phase]; $('lead').textContent=leads[phase];
    document.querySelector('.forward-key').textContent=phase===2?'緑の上向き矢印：今の予測から':'順伝播：左 → 右';
    document.querySelector('.backward-key').textContent=phase===2?'赤の破線：未来から過去へ':'逆伝播：右 → 左';
    $('vocab').textContent=model.vocab.length; $('length').textContent=cycle.forward.steps.length;
    $('epoch').textContent=model.epoch; $('loss').textContent=fmt(applied?.loss??cycle.forward.loss);
    $('time').textContent=`t=${selected+1} / ${cycle.forward.steps.length}`;
    $('previous').disabled=selected===0; $('next').disabled=selected===cycle.forward.steps.length-1;
    $('rate').disabled=!!applied;
    $('status').textContent=applied?'図と計算は更新前を保持。損失の比較は更新後の再計算。':`更新${cycle.epoch}回時点の重みで計算。`;
    const labels=['損失を見る','最後の時刻から逆伝播',selected>0?'1時刻前へ戻る':'勾配を合計する',applied?'次の順伝播へ':'重みを1回更新'];
    $('advance').textContent=labels[phase];
    $('advance').disabled=phase===3&&!applied&&model.epoch>=5000;
    drawNetwork(); renderDetails();
  }
  function setPhase(index) { phase=index;if(phase===2)selected=cycle.forward.steps.length-1;render(); }
  $('advance').addEventListener('click',()=>{
    if(phase<2) { setPhase(phase+1);return; }
    if(phase===2) { if(selected>0)selected--;else phase=3; }
    else if(applied) { cycle=analyze();applied=null;phase=0;selected=0; }
    else { const rate=Number($('rate').value);const next=model.train(1,rate);applied={rate,loss:next.loss}; }
    render();
  });
  document.querySelectorAll('[role=tab]').forEach(button=>button.addEventListener('click',()=>setPhase(Number(button.dataset.phase))));
  document.querySelector('.tabs').addEventListener('keydown',event=>{
    if(!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
    const current=Number(event.target.closest('[role=tab]')?.dataset.phase??phase);
    event.preventDefault();setPhase(event.key==='Home'?0:event.key==='End'?3:(current+(event.key==='ArrowRight'?1:3))%4);$(`tab-${phase}`).focus();
  });
  $('previous').addEventListener('click',()=>selectTime(selected-1));
  $('next').addEventListener('click',()=>selectTime(selected+1));
  $('example').addEventListener('change',reset); $('reset').addEventListener('click',reset); $('rate').addEventListener('change',render);
  window.addEventListener('resize',drawNetwork);
  reset(); if(typeof lucide!=='undefined')lucide.createIcons();
})();
