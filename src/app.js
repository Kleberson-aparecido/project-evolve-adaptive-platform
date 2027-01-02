'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const examples = {
    delivery: {
      facts: { entregadorProprio: false, concorrenteBarato: true },
      nodes: [
        {id:'taxa',label:'Taxa de entrega',type:'decisao'},{id:'pedidos',label:'Pedidos',type:'resultado'},
        {id:'receita',label:'Receita',type:'financeiro'},{id:'avaliacao',label:'Avaliação do app',type:'reputacao'},
        {id:'margem',label:'Margem por pedido',type:'financeiro'},{id:'recompra',label:'Recompra',type:'resultado'},
        {id:'clima',label:'Clima',type:'externo'}
      ],
      edges: [
        {id:'d1',from:'taxa',to:'pedidos',relation:'reduz',effect:'decrease',evidence:'observed',strength:.8},
        {id:'d2',from:'pedidos',to:'receita',relation:'alimenta',effect:'increase',evidence:'documented',strength:.9},
        {id:'d3',from:'taxa',to:'margem',relation:'aumenta',effect:'increase',evidence:'documented',strength:.7,condition:{variable:'entregadorProprio',operator:'=',value:false}},
        {id:'d4',from:'taxa',to:'avaliacao',relation:'pode piorar',effect:'decrease',evidence:'hypothesis',strength:.4,condition:{variable:'concorrenteBarato',operator:'=',value:true}},
        {id:'d5',from:'avaliacao',to:'recompra',relation:'influencia',effect:'increase',evidence:'assumed',strength:.6},
        {id:'d6',from:'receita',to:'pedidos',relation:'financia anúncio que traz',effect:'increase',evidence:'assumed',strength:.3}
      ]
    },
    loja: {
      facts: { equipeCompleta: true },
      nodes: [
        {id:'horario',label:'Horário de fechamento',type:'decisao'},{id:'vendasNoite',label:'Vendas da noite',type:'resultado'},
        {id:'custoEquipe',label:'Custo de equipe',type:'financeiro'},{id:'cansaco',label:'Cansaço da equipe',type:'pessoas'},
        {id:'erro',label:'Erros de atendimento',type:'qualidade'},{id:'seguranca',label:'Segurança no retorno',type:'risco'}
      ],
      edges: [
        {id:'l1',from:'horario',to:'vendasNoite',relation:'amplia janela de',effect:'increase',evidence:'observed',strength:.75},
        {id:'l2',from:'horario',to:'custoEquipe',relation:'aumenta',effect:'increase',evidence:'documented',strength:.85,condition:{variable:'equipeCompleta',operator:'=',value:true}},
        {id:'l3',from:'horario',to:'cansaco',relation:'pode aumentar',effect:'increase',evidence:'hypothesis',strength:.5},
        {id:'l4',from:'cansaco',to:'erro',relation:'aumenta',effect:'increase',evidence:'assumed',strength:.55},
        {id:'l5',from:'horario',to:'seguranca',relation:'afeta',effect:'unknown',evidence:'hypothesis',strength:.4}
      ]
    }
  };
  let current = 'delivery';
  function loadExample(name) {
    current = name;
    $('graph').value = JSON.stringify(examples[name], null, 2);
    refreshNodes();
    $('error').textContent = '';
  }
  function refreshNodes() {
    try {
      const g = EcoFronteira.parseGraphJSON($('graph').value);
      const sel = $('node'); sel.replaceChildren();
      g.nodes.forEach(n => { const o = document.createElement('option'); o.value = n.id; o.textContent = n.label; sel.append(o); });
      sel.value = current === 'loja' ? 'horario' : 'taxa';
    } catch { /* erro aparece ao executar */ }
  }
  function li(text) { const el = document.createElement('li'); el.textContent = text; return el; }
  function fill(id, items, empty) {
    const ul = $(id); ul.replaceChildren();
    (items.length ? items : [empty]).forEach(t => ul.append(li(t)));
  }
  function impactText(x, labels) {
    return `${x.label}: ${x.direction} · força ${x.score.toFixed(2)} · profundidade ${x.depth} · caminho ${x.path.map(p => labels[p] || p).join(' → ')}${x.lagDays ? ` · atraso ${x.lagDays}d` : ''}`;
  }
  function draw(result, graph) {
    const svg = $('map'); svg.replaceChildren();
    const labels = Object.fromEntries(graph.nodes.map(n => [n.id, n.label]));
    const levels = new Map([[result.decision.nodeId, 0]]);
    result.impacts.forEach(x => levels.set(x.nodeId, x.depth));
    const byLevel = {};
    [...levels.entries()].forEach(([id, d]) => { (byLevel[d] ||= []).push(id); });
    const maxDepth = Math.max(0, ...Object.keys(byLevel).map(Number));
    const width = 900, height = Math.max(240, 90 * Math.max(...Object.values(byLevel).map(a => a.length)));
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const pos = {};
    Object.entries(byLevel).forEach(([d, ids]) => ids.forEach((id, i) => {
      pos[id] = { x: 90 + (maxDepth ? d * (width - 180) / maxDepth : 0), y: (i + 1) * height / (ids.length + 1) };
    }));
    const NS = 'http://www.w3.org/2000/svg';
    graph.edges.forEach(e => {
      if (!pos[e.from] || !pos[e.to]) return;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', pos[e.from].x); line.setAttribute('y1', pos[e.from].y);
      line.setAttribute('x2', pos[e.to].x); line.setAttribute('y2', pos[e.to].y);
      line.setAttribute('stroke', ['assumed','hypothesis'].includes(e.evidence) ? '#fbbf24' : '#38bdf8');
      line.setAttribute('stroke-dasharray', ['assumed','hypothesis'].includes(e.evidence) ? '6 5' : '');
      line.setAttribute('stroke-width', '2'); svg.append(line);
    });
    Object.entries(pos).forEach(([id, p]) => {
      const impact = result.impacts.find(x => x.nodeId === id);
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); c.setAttribute('r', id === result.decision.nodeId ? 17 : 13);
      c.setAttribute('fill', id === result.decision.nodeId ? '#7c3aed' : impact?.classification === 'hipótese' ? '#92400e' : '#065f46');
      c.setAttribute('stroke', '#e0e7ff'); svg.append(c);
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', p.x); t.setAttribute('y', p.y + 32); t.setAttribute('text-anchor', 'middle');
      t.setAttribute('fill', '#f4f4ff'); t.setAttribute('font-size', '12'); t.textContent = labels[id] || id; svg.append(t);
    });
  }
  function run() {
    $('error').textContent = '';
    try {
      const graph = EcoFronteira.parseGraphJSON($('graph').value);
      const decision = { nodeId: $('node').value, direction: $('direction').value, magnitude: Number($('magnitude').value) };
      const r = EcoFronteira.analyzeImpact(graph, decision);
      const inverse = EcoFronteira.compareScenarios(graph, [{ name: 'Inverso', decision: { ...decision, direction: decision.direction === 'increase' ? 'decrease' : 'increase' } }])[0];
      const labels = Object.fromEntries(graph.nodes.map(n => [n.id, n.label]));
      $('results').hidden = false;
      const summary = $('summary'); summary.replaceChildren();
      [`Demonstráveis: ${r.demonstrable.length}`, `Hipóteses: ${r.hypotheses.length}`, `Bloqueadas: ${r.blocked.length}`, `Perguntas: ${r.questions.length}`, `Ciclos: ${r.cycles.length}`]
        .forEach(t => { const s = document.createElement('span'); s.className = 'chip'; s.textContent = t; summary.append(s); });
      fill('demonstrable', r.demonstrable.map(x => impactText(x, labels)), 'Nenhuma consequência demonstrável neste mapa.');
      fill('hypotheses', r.hypotheses.map(x => impactText(x, labels)), 'Nenhuma hipótese: todos os caminhos têm evidência e condição conhecidas.');
      fill('questions', r.questions.map(q => q.question), 'Nenhum dado faltante identificado.');
      fill('blocked', r.blocked.map(b => `${labels[b.from]} → ${labels[b.to]}: ${b.reason}`), 'Nenhuma relação bloqueada pela condição atual.');
      $('structure').textContent = `Ciclos: ${r.cycles.length ? r.cycles.map(c => c.map(id => labels[id]).join(' ↔ ')).join('; ') : 'nenhum'}. Isolados: ${r.isolated.map(id => labels[id]).join(', ') || 'nenhum'}. Inalcançáveis a partir da decisão: ${r.unreachable.map(id => labels[id]).join(', ') || 'nenhum'}. ${r.disclaimer}`;
      $('inverse').textContent = `Se inverter a decisão: ${inverse.demonstrable} demonstráveis, ${inverse.hypotheses} hipóteses e ${inverse.questions} perguntas. Maior impacto: ${inverse.topImpacts[0] ? impactText(inverse.topImpacts[0], labels) : 'nenhum'}.`;
      draw(r, graph);
    } catch (err) { $('error').textContent = err.message; }
  }
  document.querySelectorAll('[data-example]').forEach(b => b.addEventListener('click', () => { loadExample(b.dataset.example); run(); }));
  $('graph').addEventListener('change', refreshNodes);
  $('magnitude').addEventListener('input', () => $('magVal').textContent = Number($('magnitude').value).toFixed(1));
  $('file').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { $('error').textContent = 'Arquivo acima de 2 MB.'; return; }
    $('graph').value = await f.text(); refreshNodes(); run();
  });
  $('run').addEventListener('click', run);
  loadExample('delivery'); run();
})();
