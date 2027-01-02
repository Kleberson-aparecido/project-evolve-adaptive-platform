# ECOFRONTEIRA — Consequências Indiretas de Decisões

> Décimo dos 10 PROJECT 2027 refeitos, reaproveitando o repositório `project-evolve-adaptive-platform`. Construído localmente; publicação somente após aprovação do dono.

## Problema

Decisão pequena — subir taxa de entrega, estender horário da loja — produz efeitos em cadeia. Ferramentas comuns desenham o grafo e tratam toda seta como se fosse fato. O ECOFRONTEIRA propaga a decisão e separa, caminho a caminho:

- **Demonstrável no mapa**: só relações com evidência `observed`/`documented`, efeito conhecido e condição satisfeita/conhecida.
- **Hipótese**: qualquer elo `assumed`/`hypothesis`, efeito `unknown` ou condição sem dado atual.
- **Bloqueada**: condição conhecida e falsa nos `facts` atuais.

Ele também transforma cada lacuna em pergunta concreta: qual dado falta, qual evidência confirma a relação, ou se o efeito aumenta/diminui.

**Não prova causalidade.** A propagação vale dentro das relações cadastradas; relação errada no mapa gera consequência errada, apenas bem classificada.

## Mecanismo

- Grafo direcionado com nós tipados e arestas tipadas: `relation`, `effect` (`increase`/`decrease`/`unknown`), `evidence` (`observed`/`documented`/`assumed`/`hypothesis`), `strength` 0–1, `condition` opcional e `lagDays`.
- Propagação determinística por melhor score: sinal inverte a cada efeito `decrease`; score é produto das forças do caminho; profundidade e caminho completo ficam auditáveis.
- Condições avaliadas contra `facts`: satisfeita propaga, falsa bloqueia e é listada, desconhecida rebaixa o caminho para hipótese e gera pergunta.
- Ciclos detectados por componentes fortemente conectados (Tarjan), sem travar a propagação.
- Nós isolados e inalcançáveis a partir da decisão são listados.
- Comparação de cenários, incluindo decisão inversa, com contagem de demonstráveis/hipóteses/perguntas.
- Fronteira de impacto: arestas onde o caminho vira hipótese ou é bloqueado — é ali que investigar primeiro.

## Parecidos e diferença honesta

Process mining, análise de dependências, modelagem causal e ferramentas como ProcessM já mapeiam relações e propagam impacto. A diferença proposta aqui é a **separação explícita prova/hipótese por caminho**, com perguntas de dados faltantes geradas da própria fronteira, em vez de só desenhar o grafo. Investigação preliminar de anterioridade: não se afirma “nunca criado no mundo”; garantia exigiria busca patentária exaustiva.

## Como rodar

Abra `index.html` direto no navegador, ou:

```bash
npm start
# http://localhost:8000
```

Exemplos prontos: mudar taxa de entrega e mudar horário da loja. O grafo é editável em JSON e importável de arquivo local até 2 MB. Nada sai do navegador.

## Testes

```bash
npm test
```

9 testes cobrindo propagação direta/indireta com sinal e score, separação hipótese × demonstrável, ciclo, nó isolado/inalcançável, condição satisfeita/falsa/desconhecida, efeito desconhecido sem inventar direção, comparação de cenários, entrada inválida e importação JSON.

## Arquitetura

- `src/engine.js` — motor puro sem DOM/rede: validação, condições, Tarjan, propagação, cenários.
- `src/app.js` — interface, exemplos, importação e mapa SVG; renderização com `textContent` (sem injetar HTML do usuário).
- `index.html` + `styles.css` — UI PT-BR premium azul/roxo, responsiva.
- `tests/engine.test.js` — testes automatizados com `node:test`, sem dependências.

## Limites e segurança

- Não descobre relações sozinho nem valida se a evidência declarada é verdadeira.
- Score é heurística declarada de força do caminho, não probabilidade calibrada.
- Sem backend, login, persistência ou colaboração; limites de 500 nós e 2.000 arestas.
- Sem API paga, sem IA fictícia, exemplos com dados fictícios.

## Roadmap

1. Importação CSV de relações e exportação do relatório.
2. Sensibilidade: qual elo, se removido, mais muda a fronteira.
3. Histórico de decisões com resultado observado para promover hipótese a evidência.
