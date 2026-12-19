(() => {
  'use strict';
  const $=id=>document.getElementById(id),f=n=>n===-Infinity?'−∞':n.toFixed(3),v=a=>`[${a.map(f).join(', ')}]`;
  const examples={english:{words:['car','truck','music','song'],keys:[[1,0],[.8,.2],[0,1],[.2,.9]],values:[[2,0],[1.5,.2],[0,2],[.2,1.6]]},japanese:{words:['私','は','音楽','が','好き'],keys:[[1,0],[.1,.1],[0,1],[.2,.1],[.7,.7]],values:[[1.8,0],[.2,.3],[0,1.8],[.3,.2],[1,1]]}};
  let data,selected=0,result,query;
  function init() {data=examples[$('example').value];selected=0;$('query-position').innerHTML=data.words.map((word,i)=>`<option value="${i}">${i+1}. ${word}</option>`).join('');resetQuery();}
  function resetQuery(){data.keys[Number($('query-position').value)].forEach((value,i)=>$(`q${i}`).value=value);render();}
  function svg(name,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',name);for(const[k,value]of Object.entries(attrs))el.setAttribute(k,value);if(text!==undefined)el.textContent=text;$('attention-flow').append(el);}
  function draw(){
    const root=$('attention-flow');root.replaceChildren();const width=Math.max(280,root.clientWidth),compact=width<520;
    const height=compact?data.words.length*68+45:250;root.style.height=`${height}px`;root.setAttribute('viewBox',`0 0 ${width} ${height}`);
    const qx=compact?65:width/2,qy=compact?(height-40)/2:37,qwidth=compact?116:200;
    const positions=data.words.map((_,i)=>compact?{x:width-54,y:12+i*68}:{x:(i+.5)*width/data.words.length,y:170});
    data.words.forEach((word,i)=>{const {x,y}=positions[i],weight=result.weights[i];svg('line',{x1:compact?qx+qwidth/2:qx,y1:compact?qy:qy+25,x2:compact?x-48:x,y2:compact?y+27:y,stroke:i===selected?'#2468a4':'#087f78','stroke-width':.8+7*weight,opacity:weight===0?.12:i===selected?1:.55});});
    svg('rect',{x:qx-qwidth/2,y:qy-25,width:qwidth,height:50,rx:4,fill:'#edf4fb',stroke:'#2468a4'});svg('text',{x:qx,y:qy-4,'text-anchor':'middle',fill:'#203035'},`Query（位置${Number($('query-position').value)+1}）`);svg('text',{x:qx,y:qy+15,'text-anchor':'middle',fill:'#2468a4'},v(query));
    data.words.forEach((word,i)=>{const {x,y}=positions[i];svg('rect',{x:x-48,y,width:96,height:54,rx:4,fill:i===selected?'#edf4fb':'#f2f7f5',stroke:i===selected?'#2468a4':'#a9c6c2'});svg('text',{x,y:y+20,'text-anchor':'middle',fill:'#203035'},`${i+1}. ${word}`);svg('text',{x,y:y+41,'text-anchor':'middle',fill:'#087f78'},`α = ${f(result.weights[i])}`);});
    svg('text',{x:width/2,y:height-8,'text-anchor':'middle',fill:'#576d70'},compact?'線幅＝参照割合 ／ 青＝選択中':'線の太さは参照割合。青は計算欄で確認中の参照先。');
  }
  function select(index,focus=false){selected=index;render();if(focus)$('tokens').children[index].focus({preventScroll:true});}
  function render(){
    query=[Number($('q0').value),Number($('q1').value)];const position=Number($('query-position').value),masked=$('causal').checked;
    result=SequenceMath.attention(query,data.keys,data.values,{scaled:$('scaled').checked,last:masked?position:data.words.length-1});
    query.forEach((n,i)=>$(`q${i}-value`).textContent=n.toFixed(1));
    $('tokens').innerHTML=data.words.map((word,i)=>`<button type="button" data-index="${i}" aria-pressed="${i===selected}">${i+1}. ${word}</button>`).join('');
    $('tokens').querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>select(Number(button.dataset.index),true)));
    $('score-rows').innerHTML=data.words.map((word,i)=>`<tr${i===selected?' class="selected"':''}><td>${i+1}. ${word}</td><td>${v(data.keys[i])}</td><td>${f(result.scores[i])}</td><td>${f(result.weights[i])}</td></tr>`).join('');
    $('value-rows').innerHTML=data.words.map((word,i)=>`<tr${i===selected?' class="selected"':''}><td>${word}</td><td>${v(data.values[i])}</td><td>${v(result.contributions[i])}</td></tr>`).join('');
    $('sum').textContent=`重みの合計 = ${result.weights.reduce((a,b)=>a+b,0).toFixed(6)}。${masked?`位置${position+1}より後はマスク。`:'すべての位置を参照可能。'}`;
    const k=data.keys[selected],s=result.scores[selected];
    $('score-detail').innerHTML=`<p><b>${data.words[selected]} の計算</b></p><p>q·k = ${query[0]} × ${k[0]} + ${query[1]} × ${k[1]} = ${f(query[0]*k[0]+query[1]*k[1])}</p><p>${s===-Infinity?'未来の位置なので、スコアを−∞へ置き換える。':`s = (q·k) / ${$('scaled').checked?'√2':'1'} = ${f(s)}`}</p><p>α = ${f(result.weights[selected])}${s===-Infinity?'（exp(−∞) = 0）':'（全スコアのsoftmax）'}</p>`;
    $('context').textContent=`z = ${v(result.context)}`;
    $('contribution').textContent=`${data.words[selected]} の寄与：${f(result.weights[selected])} × ${v(data.values[selected])} = ${v(result.contributions[selected])}。`;
    draw();
  }
  $('example').addEventListener('change',init);$('query-position').addEventListener('change',resetQuery);$('reset-query').addEventListener('click',resetQuery);
  for(const id of ['q0','q1'])$(id).addEventListener('input',render);
  for(const id of ['scaled','causal'])$(id).addEventListener('change',render);
  window.addEventListener('resize',draw);init();
})();
