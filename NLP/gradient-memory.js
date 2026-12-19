(() => {
  'use strict';
  const $=id=>document.getElementById(id), f=x=>x===0?'0':Math.abs(x)<.001||Math.abs(x)>=1000?x.toExponential(3):x.toFixed(4);
  let result,settings;
  function svg(name,attrs,text) {const el=document.createElementNS('http://www.w3.org/2000/svg',name);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(text!==undefined)el.textContent=text;$('gradient-chart').append(el);}
  function chart() {
    const root=$('gradient-chart');root.replaceChildren();
    const width=Math.max(280,root.clientWidth),height=270;root.setAttribute('viewBox',`0 0 ${width} ${height}`);
    const values=[...result.dr.slice(1),...result.dc.slice(1)].filter(v=>v!==0).map(v=>Math.log10(Math.abs(v)));
    let lo=Math.floor(Math.min(-1,...values)),hi=Math.ceil(Math.max(0,...values));if(hi===lo)hi++;
    const x=t=>58+(t-1)/(settings.length-1)*(width-78), y=v=>225-(Math.log10(Math.abs(v))-lo)/(hi-lo)*200;
    for(let i=0;i<=4;i++){const exponent=lo+(hi-lo)*i/4,yy=225-i*50;svg('line',{x1:58,x2:width-20,y1:yy,y2:yy,stroke:'#d7e2e0'});svg('text',{x:52,y:yy+4,'text-anchor':'end',fill:'#576d70'},`10^${exponent.toFixed(1)}`);}
    for(const [key,color] of [['dr','#b55925'],['dc','#087f78']]) {
      let segment=[];
      const draw=()=>{if(segment.length)svg('polyline',{points:segment.join(' '),stroke:color,'stroke-width':2.5,fill:'none'});segment=[];};
      for(let t=1;t<=settings.length;t++){const value=result[key][t];if(value!==0){segment.push(`${x(t)},${y(value)}`);svg('circle',{cx:x(t),cy:y(value),r:1.8,fill:color});}else draw();}draw();
      const t=Number($('time').value);if(result[key][t]!==0)svg('circle',{cx:x(t),cy:y(result[key][t]),r:4,fill:color});
    }
    const t=Number($('time').value);svg('line',{x1:x(t),x2:x(t),y1:20,y2:225,stroke:'#92a5b0','stroke-dasharray':'3 4'});
    svg('text',{x:58,y:247,fill:'#576d70'},'t=1（過去）');svg('text',{x:width-20,y:247,'text-anchor':'end',fill:'#576d70'},`t=${settings.length}（最後）`);
    $('zero-note').textContent=`右端の最後の損失から、左へ逆伝播する。0の勾配：RNN ${result.dr.slice(1).filter(v=>v===0).length}個、LSTM ${result.dc.slice(1).filter(v=>v===0).length}個（図では省略）。`;
  }
  function render() {
    settings=Object.fromEntries(['length','weight','forget','signal'].map(id=>[id,Number($(id).value)]));
    result=SequenceMath.memory(settings);
    $('time').max=settings.length;$('time').value=Math.min(Number($('time').value),settings.length);
    const t=Number($('time').value),next=t+1;
    for(const id of ['length','weight','forget','signal'])$(`${id}-value`).textContent=settings[id];
    $('time-value').textContent=`${t} / ${settings.length}`;
    $('rnn-loss').textContent=f(result.rnnLoss);$('lstm-loss').textContent=f(result.lstmLoss);
    $('rnn-detail').innerHTML=`<p>hₜ = tanh(w hₜ₋₁ + xₜ) = ${f(result.rnn[t])}</p>${t===settings.length?`<p>∂L/∂hT = hT − 0.8</p>`:`<p>∂L/∂hₜ = (∂L/∂hₜ₊₁) × w × (1 − hₜ₊₁²)</p><p>= ${f(result.dr[next])} × ${settings.weight} × ${f(1-result.rnn[next]**2)}</p>`}<p class="value">∂L/∂h${t} = ${f(result.dr[t])}</p>`;
    $('lstm-detail').innerHTML=`<p>cₜ = f cₜ₋₁ + tanh(xₜ) = ${f(result.cell[t])}</p><p>最後の勾配 = (tanh(cT) − 0.8)(1 − tanh²(cT))</p><p>∂L/∂cₜ = ${f(result.dc[settings.length])} × ${t===settings.length?'1（戻る時刻なし）':`${settings.forget}^${settings.length-t}`}</p><p class="value">∂L/∂c${t} = ${f(result.dc[t])}</p>`;
    $('rows').innerHTML=result.rnn.slice(1).map((v,i)=>`<tr${i+1===t?' class="selected"':''}><td>${i+1}</td><td>${f(v)}</td><td>${f(result.cell[i+1])}</td><td>${f(result.dr[i+1])}</td><td>${f(result.dc[i+1])}</td></tr>`).join('');chart();
  }
  for(const id of ['length','weight','forget','signal','time'])$(id).addEventListener('input',render);
  $('preset').addEventListener('change',()=>{const presets={vanish:[20,.65,.95,.5],retain:[30,.65,1,.5],explode:[20,1.5,1,0]};['length','weight','forget','signal'].forEach((id,i)=>$(id).value=presets[$('preset').value][i]);$('time').value=1;render();});
  window.addEventListener('resize',chart);render();
})();
