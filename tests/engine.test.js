'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeImpact, compareScenarios, parseGraphJSON, validateGraph } = require('../src/engine.js');

const base = {
  facts: { bairro: 'centro' },
  nodes: [
    { id: 'taxa', label: 'Taxa de entrega' }, { id: 'pedidos', label: 'Pedidos' },
    { id: 'receita', label: 'Receita' }, { id: 'avaliacao', label: 'Avaliação' },
    { id: 'isolado', label: 'Nó isolado' }
  ],
  edges: [
    { id: 'e1', from: 'taxa', to: 'pedidos', relation: 'reduz', effect: 'decrease', evidence: 'observed', strength: 0.8 },
    { id: 'e2', from: 'pedidos', to: 'receita', relation: 'alimenta', effect: 'increase', evidence: 'documented', strength: 0.9 },
    { id: 'e3', from: 'taxa', to: 'avaliacao', relation: 'pode piorar', effect: 'decrease', evidence: 'hypothesis', strength: 0.4 }
  ]
};

test('propagação direta e indireta demonstrável com sinal e score', () => {
  const r = analyzeImpact(base, { nodeId: 'taxa', direction: 'increase', magnitude: 1 });
  const pedidos = r.demonstrable.find(x => x.nodeId === 'pedidos');
  const receita = r.demonstrable.find(x => x.nodeId === 'receita');
  assert.equal(pedidos.direction, 'diminui'); assert.equal(pedidos.depth, 1); assert.equal(pedidos.score, 0.8);
  assert.equal(receita.direction, 'diminui'); assert.equal(receita.depth, 2); assert.equal(receita.score, 0.72);
  assert.deepEqual(receita.path, ['taxa', 'pedidos', 'receita']);
});

test('hipótese separada de demonstrável e gera pergunta de evidência', () => {
  const r = analyzeImpact(base, { nodeId: 'taxa' });
  assert.ok(r.hypotheses.some(x => x.nodeId === 'avaliacao'));
  assert.ok(!r.demonstrable.some(x => x.nodeId === 'avaliacao'));
  assert.ok(r.questions.some(q => q.edgeId === 'e3'));
});

test('ciclo é detectado e propagação termina', () => {
  const g = { nodes: [{id:'a'},{id:'b'},{id:'c'}], edges: [
    {from:'a',to:'b',effect:'increase',evidence:'observed',strength:1},
    {from:'b',to:'a',effect:'increase',evidence:'observed',strength:1},
    {from:'b',to:'c',effect:'decrease',evidence:'observed',strength:0.5}] };
  const r = analyzeImpact(g, { nodeId: 'a' });
  assert.deepEqual(r.cycles, [['a','b']]);
  assert.ok(r.impacts.some(x => x.nodeId === 'c'));
});

test('nó isolado e inalcançável são listados', () => {
  const r = analyzeImpact(base, { nodeId: 'taxa' });
  assert.deepEqual(r.isolated, ['isolado']);
  assert.ok(r.unreachable.includes('isolado'));
});

test('condicional satisfeita propaga; falsa bloqueia; desconhecida vira hipótese', () => {
  const g = { facts: { aberto: true }, nodes: [{id:'horario'},{id:'vendas'},{id:'custo'},{id:'equipe'}], edges: [
    {id:'c1',from:'horario',to:'vendas',effect:'increase',evidence:'observed',strength:0.7,condition:{variable:'aberto',operator:'=',value:true}},
    {id:'c2',from:'horario',to:'custo',effect:'increase',evidence:'observed',strength:0.6,condition:{variable:'aberto',operator:'=',value:false}},
    {id:'c3',from:'horario',to:'equipe',effect:'increase',evidence:'observed',strength:0.5,condition:{variable:'contratou',operator:'=',value:true}}] };
  const r = analyzeImpact(g, { nodeId: 'horario' });
  assert.ok(r.demonstrable.some(x => x.nodeId === 'vendas'));
  assert.ok(r.blocked.some(x => x.edgeId === 'c2'));
  assert.ok(r.hypotheses.some(x => x.nodeId === 'equipe'));
  assert.ok(r.questions.some(q => q.variable === 'contratou'));
});

test('efeito desconhecido não inventa direção', () => {
  const g = { nodes: [{id:'a'},{id:'b'}], edges: [{from:'a',to:'b',effect:'unknown',evidence:'observed',strength:0.9}] };
  const r = analyzeImpact(g, { nodeId: 'a' });
  assert.equal(r.hypotheses[0].direction, 'direção desconhecida');
  assert.equal(r.hypotheses[0].sign, 0);
});

test('cenários comparáveis resumem demonstráveis e hipóteses', () => {
  const out = compareScenarios(base, [
    { name: 'Subir taxa', decision: { nodeId: 'taxa', direction: 'increase' } },
    { name: 'Baixar taxa', decision: { nodeId: 'taxa', direction: 'decrease' } }
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].demonstrable, 2); assert.equal(out[0].hypotheses, 1);
  assert.equal(out[1].topImpacts[0].direction, 'aumenta');
});

test('entrada inválida é rejeitada com erro claro', () => {
  assert.throws(() => validateGraph({ nodes: [{id:'a'}], edges: [{from:'a',to:'x'}] }), /destino inexistente/);
  assert.throws(() => analyzeImpact(base, { nodeId: 'nada' }), /nodeId/);
  assert.throws(() => parseGraphJSON('{quebrado'), /JSON inválido/);
});

test('importação JSON válida normaliza padrões', () => {
  const g = parseGraphJSON(JSON.stringify({ nodes: [{id:'a',label:'A'}], edges: [] }));
  assert.equal(g.nodes[0].type, 'variavel');
  assert.deepEqual(g.facts, {});
});
