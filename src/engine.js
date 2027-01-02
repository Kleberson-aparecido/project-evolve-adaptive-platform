'use strict';
/* ECOFRONTEIRA — motor puro, sem DOM/rede.
   Propaga uma decisão por grafo tipado e separa:
   - demonstrável: caminho só com evidência observada/documentada, efeito conhecido e condição satisfeita/conhecida;
   - hipótese: qualquer elo assumido/hipótese, efeito desconhecido ou condição sem dado;
   - bloqueado: condição conhecida e falsa.
   Não prova causalidade: apenas torna explícito o que segue das relações cadastradas. */
(function (root) {
  const EVIDENCE = ['observed', 'documented', 'assumed', 'hypothesis'];
  const EFFECTS = ['increase', 'decrease', 'unknown'];
  const OPERATORS = ['=', '!=', '>', '>=', '<', '<='];

  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function fail(msg) { throw new Error(msg); }

  function validateGraph(graph) {
    if (!isObj(graph)) fail('Grafo deve ser um objeto JSON.');
    if (!Array.isArray(graph.nodes) || graph.nodes.length === 0) fail('Informe ao menos um nó em "nodes".');
    if (!Array.isArray(graph.edges)) fail('Informe "edges" como lista, mesmo que vazia.');
    if (graph.nodes.length > 500) fail('Limite de 500 nós por análise.');
    if (graph.edges.length > 2000) fail('Limite de 2000 arestas por análise.');
    const ids = new Set();
    const nodes = graph.nodes.map((n, i) => {
      if (!isObj(n) || !String(n.id || '').trim()) fail(`Nó ${i + 1}: id obrigatório.`);
      const id = String(n.id).trim();
      if (ids.has(id)) fail(`Nó duplicado: ${id}.`);
      ids.add(id);
      return { id, label: String(n.label || id), type: String(n.type || 'variavel'), description: String(n.description || '') };
    });
    const edgeIds = new Set();
    const edges = graph.edges.map((e, i) => {
      if (!isObj(e)) fail(`Aresta ${i + 1}: deve ser objeto.`);
      const id = String(e.id || `e${i + 1}`);
      if (edgeIds.has(id)) fail(`Aresta duplicada: ${id}.`);
      edgeIds.add(id);
      const from = String(e.from || ''), to = String(e.to || '');
      if (!ids.has(from)) fail(`Aresta ${id}: origem inexistente "${from}".`);
      if (!ids.has(to)) fail(`Aresta ${id}: destino inexistente "${to}".`);
      const effect = e.effect || 'unknown';
      if (!EFFECTS.includes(effect)) fail(`Aresta ${id}: effect deve ser increase, decrease ou unknown.`);
      const evidence = e.evidence || 'hypothesis';
      if (!EVIDENCE.includes(evidence)) fail(`Aresta ${id}: evidence inválida.`);
      const strength = e.strength === undefined ? 0.5 : Number(e.strength);
      if (!Number.isFinite(strength) || strength < 0 || strength > 1) fail(`Aresta ${id}: strength entre 0 e 1.`);
      let condition = null;
      if (e.condition !== undefined && e.condition !== null) {
        if (!isObj(e.condition) || !String(e.condition.variable || '').trim()) fail(`Aresta ${id}: condition.variable obrigatória.`);
        const operator = e.condition.operator || '=';
        if (!OPERATORS.includes(operator)) fail(`Aresta ${id}: operador de condição inválido.`);
        condition = { variable: String(e.condition.variable), operator, value: e.condition.value };
      }
      return { id, from, to, relation: String(e.relation || 'afeta'), effect, evidence, strength, condition, lagDays: Number(e.lagDays || 0), note: String(e.note || '') };
    });
    const facts = isObj(graph.facts) ? { ...graph.facts } : {};
    return { nodes, edges, facts };
  }

  function parseGraphJSON(text) {
    let data;
    try { data = JSON.parse(String(text)); } catch { fail('JSON inválido: confira vírgulas, aspas e chaves.'); }
    return validateGraph(data);
  }

  function conditionState(condition, facts) {
    if (!condition) return 'satisfied';
    if (!Object.prototype.hasOwnProperty.call(facts, condition.variable)) return 'unknown';
    const a = facts[condition.variable], b = condition.value;
    let ok;
    switch (condition.operator) {
      case '=': ok = a === b || String(a) === String(b); break;
      case '!=': ok = !(a === b || String(a) === String(b)); break;
      case '>': ok = Number(a) > Number(b); break;
      case '>=': ok = Number(a) >= Number(b); break;
      case '<': ok = Number(a) < Number(b); break;
      case '<=': ok = Number(a) <= Number(b); break;
      default: ok = false;
    }
    return ok ? 'satisfied' : 'blocked';
  }

  function findCycles(graph) {
    // Tarjan SCC; componente >1 ou auto-laço = ciclo.
    const adj = new Map(graph.nodes.map(n => [n.id, []]));
    graph.edges.forEach(e => adj.get(e.from).push(e.to));
    let index = 0; const stack = [], onStack = new Set(), idx = new Map(), low = new Map(), cycles = [];
    function strong(v) {
      idx.set(v, index); low.set(v, index++); stack.push(v); onStack.add(v);
      for (const w of adj.get(v).slice().sort()) {
        if (!idx.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
        else if (onStack.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
      }
      if (low.get(v) === idx.get(v)) {
        const comp = []; let w;
        do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
        if (comp.length > 1 || adj.get(v).includes(v)) cycles.push(comp.sort());
      }
    }
    graph.nodes.map(n => n.id).sort().forEach(id => { if (!idx.has(id)) strong(id); });
    return cycles;
  }

  function analyzeImpact(input, decision) {
    const graph = validateGraph(input);
    if (!isObj(decision) || !graph.nodes.some(n => n.id === decision.nodeId)) fail('Decisão: nodeId deve ser um nó existente.');
    const direction = decision.direction || 'increase';
    if (!['increase', 'decrease'].includes(direction)) fail('Decisão: direction deve ser increase ou decrease.');
    const magnitude = decision.magnitude === undefined ? 1 : Number(decision.magnitude);
    if (!Number.isFinite(magnitude) || magnitude <= 0 || magnitude > 1) fail('Decisão: magnitude entre 0 e 1.');
    const facts = { ...graph.facts, ...(isObj(decision.facts) ? decision.facts : {}) };
    const byId = new Map(graph.nodes.map(n => [n.id, n]));
    const out = new Map(graph.nodes.map(n => [n.id, []]));
    graph.edges.slice().sort((a, b) => a.id.localeCompare(b.id)).forEach(e => out.get(e.from).push(e));

    const best = new Map(); // nodeId -> impact
    const blocked = [], questions = [], frontierEdges = [];
    const start = { nodeId: decision.nodeId, depth: 0, score: magnitude, sign: direction === 'increase' ? 1 : -1, classification: 'demonstrável', path: [decision.nodeId], edges: [], lagDays: 0 };
    best.set(decision.nodeId, start);
    const queue = [start];
    let explored = 0;
    while (queue.length && explored < 10000) {
      queue.sort((a, b) => b.score - a.score || a.depth - b.depth || a.nodeId.localeCompare(b.nodeId));
      const cur = queue.shift(); explored++;
      for (const e of out.get(cur.nodeId)) {
        const state = conditionState(e.condition, facts);
        if (state === 'blocked') {
          blocked.push({ edgeId: e.id, from: e.from, to: e.to, reason: `Condição falsa: ${e.condition.variable} ${e.condition.operator} ${JSON.stringify(e.condition.value)} (fato: ${JSON.stringify(facts[e.condition.variable])}).` });
          frontierEdges.push({ edgeId: e.id, kind: 'bloqueada', from: e.from, to: e.to });
          continue;
        }
        const weak = ['assumed', 'hypothesis'].includes(e.evidence) || e.effect === 'unknown' || state === 'unknown';
        const classification = (cur.classification === 'demonstrável' && !weak) ? 'demonstrável' : 'hipótese';
        const sign = e.effect === 'unknown' ? 0 : cur.sign * (e.effect === 'increase' ? 1 : -1);
        const score = +(cur.score * e.strength).toFixed(6);
        const candidate = {
          nodeId: e.to, label: byId.get(e.to).label, type: byId.get(e.to).type,
          depth: cur.depth + 1, score, sign,
          direction: sign > 0 ? 'aumenta' : sign < 0 ? 'diminui' : 'direção desconhecida',
          classification, path: [...cur.path, e.to], edges: [...cur.edges, e.id],
          lagDays: cur.lagDays + (Number.isFinite(e.lagDays) ? e.lagDays : 0),
          via: { edgeId: e.id, relation: e.relation, evidence: e.evidence, effect: e.effect, strength: e.strength, conditionState: state }
        };
        if (weak) frontierEdges.push({ edgeId: e.id, kind: 'hipótese', from: e.from, to: e.to });
        if (state === 'unknown') questions.push({ variable: e.condition.variable, edgeId: e.id, question: `Qual é o valor atual de "${e.condition.variable}"? Sem isso, ${byId.get(e.from).label} → ${byId.get(e.to).label} fica como hipótese.` });
        if (['assumed', 'hypothesis'].includes(e.evidence)) questions.push({ variable: null, edgeId: e.id, question: `Que evidência confirma "${byId.get(e.from).label} ${e.relation} ${byId.get(e.to).label}"? Hoje está como ${e.evidence === 'assumed' ? 'pressuposto' : 'hipótese'}.` });
        if (e.effect === 'unknown') questions.push({ variable: null, edgeId: e.id, question: `Quando "${byId.get(e.from).label}" muda, "${byId.get(e.to).label}" aumenta ou diminui?` });
        const prev = best.get(e.to);
        const better = !prev || candidate.score > prev.score + 1e-9 ||
          (Math.abs(candidate.score - prev.score) <= 1e-9 && candidate.classification === 'demonstrável' && prev.classification !== 'demonstrável');
        if (better && !cur.path.includes(e.to)) { best.set(e.to, candidate); queue.push(candidate); }
        else if (prev && e.to !== decision.nodeId) prev.alternatePaths = (prev.alternatePaths || 0) + 1;
      }
    }
    const impacts = [...best.values()].filter(x => x.nodeId !== decision.nodeId)
      .sort((a, b) => a.depth - b.depth || b.score - a.score || a.nodeId.localeCompare(b.nodeId));
    const touched = new Set(graph.edges.flatMap(e => [e.from, e.to]));
    const isolated = graph.nodes.filter(n => !touched.has(n.id)).map(n => n.id);
    const unreachable = graph.nodes.filter(n => n.id !== decision.nodeId && !best.has(n.id)).map(n => n.id);
    const dedupQ = [...new Map(questions.map(q => [q.question, q])).values()];
    return {
      decision: { nodeId: decision.nodeId, label: byId.get(decision.nodeId).label, direction, magnitude },
      impacts,
      demonstrable: impacts.filter(x => x.classification === 'demonstrável'),
      hypotheses: impacts.filter(x => x.classification === 'hipótese'),
      blocked, frontierEdges, questions: dedupQ,
      cycles: findCycles(graph), isolated, unreachable, explored,
      disclaimer: 'Propagação das relações cadastradas; não prova causalidade no mundo real.'
    };
  }

  function compareScenarios(input, scenarios) {
    if (!Array.isArray(scenarios) || scenarios.length === 0) fail('Informe ao menos um cenário.');
    return scenarios.map(s => {
      const r = analyzeImpact(input, s.decision || s);
      return { name: String(s.name || r.decision.label), decision: r.decision, demonstrable: r.demonstrable.length, hypotheses: r.hypotheses.length, blocked: r.blocked.length, questions: r.questions.length, topImpacts: r.impacts.slice(0, 5) };
    });
  }

  const api = { validateGraph, parseGraphJSON, analyzeImpact, compareScenarios, findCycles, conditionState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EcoFronteira = api;
})(typeof window !== 'undefined' ? window : globalThis);
