/* ========================================================
   ORCAMENTO.JS - COTAÇÕES, COMPARAÇÃO E HISTÓRICO
   ARGOS OPS
======================================================== */

// Utilitário para limpar parâmetros de rastreamento e encurtar URLs
async function encurtarUrlAmigavel(urlBruta) {
  const urlSegura = typeof safeHttpUrl === 'function' ? safeHttpUrl(urlBruta) : '';
  if (!urlSegura) return '';

  try {
    const u = new URL(urlSegura);
    const paramsParaRemover = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'ref', 'source', 'tracking_id'];
    paramsParaRemover.forEach(p => u.searchParams.delete(p));
    const urlLimpa = u.toString();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    const resp = await fetch(`https://is.gd/create.php?format=json&url=${encodeURIComponent(urlLimpa)}`, {
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (resp.ok) {
      const data = await resp.json();
      const shortSafe = data && data.shorturl && typeof safeHttpUrl === 'function' ? safeHttpUrl(data.shorturl) : '';
      if (shortSafe) return shortSafe;
    }
  } catch (err) {}

  try {
    const u = new URL(urlSegura);
    const paramsParaRemover = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'ref'];
    paramsParaRemover.forEach(p => u.searchParams.delete(p));
    return u.toString();
  } catch (e) {
    return urlSegura;
  }
}

function extrairDominio(link) {
  if (!link) return '';
  try {
    const safe = typeof safeHttpUrl === 'function' ? safeHttpUrl(link) : '';
    if (!safe) return 'link';
    const u = new URL(safe);
    return u.hostname.replace(/^www\./i, '');
  } catch (e) {
    return 'link';
  }
}

// Helpers de modo de cotação e comparação de preços
function orcModo(o = S.orc) {
  return (o && o.modo === 'pedido_fornecedor') ? 'pedido_fornecedor' : 'comparativo_fornecedores';
}

function orcItemQtd(i) {
  if (!i || i.qtd === undefined || i.qtd === '') return 1;
  return Math.max(0, num(i.qtd));
}

function orcItemValorUnitario(i, modo = orcModo(), qtdTotal = num(S.orc.qtdTotal)) {
  if (!i) return 0;
  if (modo === 'pedido_fornecedor') return num(i.valorUnd);
  if (i.valorUnd !== undefined && i.valorUnd !== '') return num(i.valorUnd);
  if (qtdTotal > 0) return itemPrecoSemFrete(i) / qtdTotal;
  return itemTotal(i);
}

function orcItemSubtotal(i, modo = orcModo()) {
  if (!i) return 0;
  if (modo === 'pedido_fornecedor') return orcItemQtd(i) * num(i.valorUnd);
  return itemTotal(i);
}

function orcTotalReferencia(o = S.orc) {
  const modo = orcModo(o);
  const itens = (o && Array.isArray(o.itens)) ? o.itens : [];
  if (!itens.length) return 0;
  if (modo === 'pedido_fornecedor') {
    return itens.reduce((acc, i) => acc + orcItemSubtotal(i, modo), 0);
  }
  const positivos = itens.map(itemTotal).filter(v => v > 0);
  return positivos.length ? Math.min(...positivos) : Math.min(...itens.map(itemTotal));
}

function orcChaveItem(i, modo = orcModo()) {
  if (!i) return '';
  return norm(modo === 'pedido_fornecedor' ? (i.nome || i.forn || '') : (i.forn || i.nome || ''));
}

function orcCriarBaseComparacao(h) {
  const modo = orcModo(h);
  const qtdTotal = num(h.qtdTotal);
  const itensMap = {};
  (h.itens || []).forEach(i => {
    const k = orcChaveItem(i, modo);
    if (k) itensMap[k] = orcItemValorUnitario(i, modo, qtdTotal);
  });
  return {
    data: h.data || hoje,
    modo,
    total: orcTotalReferencia(h),
    itens: itensMap
  };
}

function orcBadgeComparacaoHtml(i, modo = orcModo(), qtdTotal = num(S.orc.qtdTotal)) {
  if (!cotacaoBaseComparacao || cotacaoBaseComparacao.modo !== modo) return '';
  const chave = orcChaveItem(i, modo);
  if (!chave) return '';

  const mapa = cotacaoBaseComparacao.itens || {};
  if (!Object.prototype.hasOwnProperty.call(mapa, chave)) {
    return '<span class="orc-cmp-badge novo">▪ novo</span>';
  }

  const valorAnt = num(mapa[chave]);
  const valorAtual = orcItemValorUnitario(i, modo, qtdTotal);

  if (Math.abs(valorAtual - valorAnt) < 0.005) {
    return '<span class="orc-cmp-badge igual">= igual</span>';
  }

  const diff = valorAtual - valorAnt;
  const pctRaw = valorAnt > 0 ? Math.abs((diff / valorAnt) * 100) : 100;
  const pctStr = pctRaw < 1 && pctRaw > 0 ? pctRaw.toFixed(1).replace('.', ',') : String(Math.round(pctRaw));

  if (diff > 0) {
    return `<span class="orc-cmp-badge alta">▲ +${pctStr}% (era ${brl(valorAnt)})</span>`;
  }
  return `<span class="orc-cmp-badge baixa">▼ -${pctStr}% (era ${brl(valorAnt)})</span>`;
}

function orcResumoComparacaoInnerHtml(modo = orcModo()) {
  if (!cotacaoBaseComparacao || cotacaoBaseComparacao.modo !== modo) return '';
  const baseTotal = cotacaoBaseComparacao.total || 0;
  const atualTotal = orcTotalReferencia(S.orc);
  const dif = atualTotal - baseTotal;
  const difClass = dif > 0.005 ? 'alta' : (dif < -0.005 ? 'baixa' : 'igual');
  const difSinal = dif > 0.005 ? '+' : (dif < -0.005 ? '-' : '');
  const difFmt = `${difSinal}${brl(Math.abs(dif))}`;

  return `
    <div class="orc-cmp-summary-text">
      <span><span class="ui-glyph" aria-hidden="true">▤</span> Pedido anterior (<b>${br(cotacaoBaseComparacao.data)}</b>): <b>${brl(baseTotal)}</b></span>
      <span class="orc-cmp-arrow">→</span>
      <span>Atual: <b>${brl(atualTotal)}</b></span>
      <span class="orc-cmp-sep">|</span>
      <span>Diferença: <b class="orc-cmp-diff ${difClass}">${difFmt}</b></span>
    </div>
    <button type="button" class="b orc-cmp-clear" data-act="orc_limpar_comparacao" title="Remover referência de comparação">✕ Limpar comparação</button>
  `;
}

function orcTotals() {
  const modo = orcModo();
  const itens = S.orc.itens || [];
  const qtdTotal = num(S.orc.qtdTotal);

  if (modo === 'pedido_fornecedor') {
    let somaPedido = 0;
    itens.forEach(i => {
      const sub = orcItemSubtotal(i, modo);
      somaPedido += sub;
      const elSub = document.getElementById(`os-${i.id}`);
      if (elSub) elSub.textContent = brl(sub);
      const elCmp = document.getElementById(`ocmp-${i.id}`);
      if (elCmp) elCmp.innerHTML = orcBadgeComparacaoHtml(i, modo, qtdTotal);
    });
    const elTotalPedido = document.getElementById('orcPedidoTotal');
    if (elTotalPedido) elTotalPedido.textContent = brl(somaPedido);
  } else {
    itens.forEach(i => {
      const total = itemTotal(i);
      const elTot = document.getElementById(`ot-${i.id}`);
      if (elTot) elTot.textContent = brl(total);

      const elUnd = document.getElementById(`ou-${i.id}`);
      if (elUnd) {
        if (i.valorUnd !== undefined && i.valorUnd !== '') {
          elUnd.textContent = brl(num(i.valorUnd));
        } else if (qtdTotal > 0) {
          elUnd.textContent = brl(itemPrecoSemFrete(i) / qtdTotal);
        } else {
          elUnd.textContent = '—';
        }
      }

      const elCmp = document.getElementById(`ocmp-${i.id}`);
      if (elCmp) elCmp.innerHTML = orcBadgeComparacaoHtml(i, modo, qtdTotal);
    });

    const menorValor = itens.length ? Math.min(...itens.map(itemTotal)) : 0;
    itens.forEach(i => {
      const badgeMenor = document.getElementById(`ob-${i.id}`);
      if (badgeMenor) {
        badgeMenor.style.display = (itemTotal(i) === menorValor && menorValor > 0) ? 'inline-block' : 'none';
      }
    });
  }

  const elResumo = document.getElementById('orcComparacaoResumo');
  if (elResumo) {
    if (cotacaoBaseComparacao && cotacaoBaseComparacao.modo === modo) {
      elResumo.style.display = 'flex';
      elResumo.innerHTML = orcResumoComparacaoInnerHtml(modo);
    } else {
      elResumo.style.display = 'none';
      elResumo.innerHTML = '';
    }
  }

  if (tab === 'orc' && orcSlideAtivo === 0 && typeof montarGraficoRechartsOrc === 'function') {
    montarGraficoRechartsOrc();
  }
}

// ========================================================
// GRÁFICO RECHARTS: HISTÓRICO DE PREÇOS POR FORNECEDOR
// ========================================================
function orcFornecedorAtivoGrafico() {
  if (orcModo() === 'pedido_fornecedor') {
    return (S.orc.fornecedor || '').trim();
  }
  return (orcFornHistorico || '').trim();
}

function orcHistoricoFornecedorDados(fornecedorNome) {
  const fornLimpo = (fornecedorNome || '').trim();
  const fornKey = norm(fornLimpo);
  if (!fornKey) return { fornecedor: '', itens: [] };

  const itensMap = new Map();

  function registrarPonto(nomeBruto, dataIso, preco, origem, tituloCot) {
    const nome = (nomeBruto || '').trim();
    const key = norm(nome);
    if (!key || !(preco > 0)) return;
    if (!itensMap.has(key)) {
      itensMap.set(key, { key, nome, pontos: [] });
    }
    itensMap.get(key).pontos.push({
      data: dataIso || hoje,
      preco: Number(preco.toFixed(2)),
      origem,
      titulo: (tituloCot || '').trim()
    });
  }

  (S.orcHist || []).forEach(h => {
    const hModo = orcModo(h);
    const hQtd = num(h.qtdTotal);
    const hData = h.data || hoje;
    if (hModo === 'pedido_fornecedor') {
      if (norm(h.fornecedor || '') === fornKey) {
        (h.itens || []).forEach(it => {
          const preco = orcItemValorUnitario(it, 'pedido_fornecedor', hQtd);
          registrarPonto(it.nome || it.forn || h.titulo, hData, preco, 'historico', h.titulo);
        });
      }
    } else {
      (h.itens || []).forEach(it => {
        if (norm(it.forn || '') === fornKey) {
          const nomeItem = (h.titulo || '').trim() || (it.nome || '').trim() || 'Item cotado';
          const preco = orcItemValorUnitario(it, 'comparativo_fornecedores', hQtd);
          registrarPonto(nomeItem, hData, preco, 'historico', h.titulo);
        }
      });
    }
  });

  // Inclui a cotação ativa na tela para refletir variações em tempo real
  const aModo = orcModo(S.orc);
  const aQtd = num(S.orc.qtdTotal);
  const aData = S.orc.data || hoje;
  if (aModo === 'pedido_fornecedor') {
    if (norm(S.orc.fornecedor || '') === fornKey) {
      (S.orc.itens || []).forEach(it => {
        const preco = orcItemValorUnitario(it, 'pedido_fornecedor', aQtd);
        registrarPonto(it.nome || it.forn || S.orc.titulo, aData, preco, 'atual', S.orc.titulo);
      });
    }
  } else {
    (S.orc.itens || []).forEach(it => {
      if (norm(it.forn || '') === fornKey) {
        const nomeItem = (S.orc.titulo || '').trim() || (it.nome || '').trim() || 'Item cotado';
        const preco = orcItemValorUnitario(it, 'comparativo_fornecedores', aQtd);
        registrarPonto(nomeItem, aData, preco, 'atual', S.orc.titulo);
      }
    });
  }

  const itens = Array.from(itensMap.values()).map(entry => {
    entry.pontos.sort((a, b) => {
      const cmp = (a.data || '').localeCompare(b.data || '');
      if (cmp !== 0) return cmp;
      if (a.origem === b.origem) return 0;
      return a.origem === 'historico' ? -1 : 1;
    });

    const recentes = entry.pontos.slice(-12);
    const contagemDatas = {};
    const pontosFormatados = recentes.map((p, idx) => {
      const baseLabel = br(p.data);
      contagemDatas[baseLabel] = (contagemDatas[baseLabel] || 0) + 1;
      const label = p.origem === 'atual' && contagemDatas[baseLabel] > 1
        ? `${baseLabel} (Atual)`
        : contagemDatas[baseLabel] > 1
          ? `${baseLabel} #${contagemDatas[baseLabel]}`
          : baseLabel;

      let deltaPct = null;
      if (idx > 0 && recentes[idx - 1].preco > 0) {
        const raw = ((p.preco - recentes[idx - 1].preco) / recentes[idx - 1].preco) * 100;
        deltaPct = (Math.abs(raw) < 1 && raw !== 0) ? Number(raw.toFixed(1)) : Math.round(raw);
      }

      return { ...p, label, deltaPct };
    });

    return {
      key: entry.key,
      nome: entry.nome,
      pontos: pontosFormatados
    };
  });

  itens.sort((a, b) => {
    if (b.pontos.length !== a.pontos.length) return b.pontos.length - a.pontos.length;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return { fornecedor: fornLimpo, itens };
}

function orcSelecionarItemHistorico(dados) {
  if (!dados || !dados.itens.length) return null;
  if (orcItemHistorico) {
    const chave = norm(orcItemHistorico);
    const achado = dados.itens.find(it => it.key === orcItemHistorico || it.key === chave);
    if (achado) return achado;
  }
  return dados.itens[0];
}

function orcMetricasItemHistorico(pontos) {
  if (!pontos || !pontos.length) return null;
  const precos = pontos.map(p => p.preco);
  const ultimo = precos[precos.length - 1];
  const menor = Math.min(...precos);
  const media = precos.reduce((acc, v) => acc + v, 0) / precos.length;
  const primeiro = precos[0];

  let varTexto = '1ª cotação';
  let varCor = 'var(--mu)';
  if (pontos.length > 1 && primeiro > 0) {
    const raw = ((ultimo - primeiro) / primeiro) * 100;
    const pct = (Math.abs(raw) < 1 && raw !== 0) ? Number(raw.toFixed(1)) : Math.round(raw);
    if (pct > 0) {
      varTexto = `▲ +${pct}%`;
      varCor = 'var(--er)';
    } else if (pct < 0) {
      varTexto = `▼ ${pct}%`;
      varCor = 'var(--ok)';
    } else {
      varTexto = '= 0%';
    }
  }
  return { ultimo, menor, media, varTexto, varCor };
}

function orcFooterHistoricoFornecedorHtml(fornecedorNome, permiteFechar = false) {
  const forn = (fornecedorNome || '').trim();
  if (!forn) return '';

  const dados = orcHistoricoFornecedorDados(forn);
  const itemSel = orcSelecionarItemHistorico(dados);
  const metricas = itemSel ? orcMetricasItemHistorico(itemSel.pontos) : null;

  const selectItensHtml = dados.itens.length
    ? `
      <select id="orcFornecedorItemGraf" style="font-size:12.5px; padding:5px 8px; max-width:260px;" title="Selecione o item recorrente para ver o histórico de preços">
        ${dados.itens.map(it => `<option value="${esc(it.key)}" ${itemSel && it.key === itemSel.key ? 'selected' : ''}>${esc(it.nome)} (${it.pontos.length} ${it.pontos.length === 1 ? 'cotação' : 'cotações'})</option>`).join('')}
      </select>
    `
    : '';

  const btnFecharHtml = permiteFechar
    ? `<button class="b" data-act="orc_fechar_hist_forn" style="font-size:11.5px; padding:4px 9px;" title="Ocultar histórico deste fornecedor">✕ Fechar</button>`
    : '';

  const corpoHtml = itemSel && metricas
    ? `
      <div class="orc-recharts-kpis">
        <div class="orc-recharts-kpi">
          <span class="orc-recharts-kpi-label">Último Preço</span>
          <b class="orc-recharts-kpi-val" id="orcRcKpiUltimo">${brl(metricas.ultimo)}</b>
        </div>
        <div class="orc-recharts-kpi">
          <span class="orc-recharts-kpi-label">Menor Histórico</span>
          <b class="orc-recharts-kpi-val" id="orcRcKpiMenor" style="color:var(--ok);">${brl(metricas.menor)}</b>
        </div>
        <div class="orc-recharts-kpi">
          <span class="orc-recharts-kpi-label">Preço Médio</span>
          <b class="orc-recharts-kpi-val" id="orcRcKpiMedia">${brl(metricas.media)}</b>
        </div>
        <div class="orc-recharts-kpi">
          <span class="orc-recharts-kpi-label">Variação no Período</span>
          <b class="orc-recharts-kpi-val" id="orcRcKpiVar" style="color:${metricas.varCor};">${metricas.varTexto}</b>
        </div>
      </div>
      <div id="orcRechartsContainer" class="orc-recharts-box"></div>
      <div class="mu" style="font-size:11.5px; margin-top:8px;">
        ${itemSel.pontos.length === 1
          ? 'Apenas 1 cotação registrada para este item com este fornecedor. Arquive novas cotações para acompanhar a curva de variação.'
          : `Exibindo ${itemSel.pontos.length} cotações recentes de <b>${esc(itemSel.nome)}</b> com <b>${esc(forn)}</b>. Passe o mouse sobre os pontos para ver a variação percentual.`}
      </div>
    `
    : `
      <div class="empty" style="padding:18px 12px;">
        Ainda não há itens com valor registrado para <b>${esc(forn)}</b>. Adicione itens com preço unitário ou arquive cotações para visualizar o gráfico de variação.
      </div>
    `;

  return `
    <div id="orcRechartsCard" class="card orc-recharts-card">
      <div class="orc-recharts-header">
        <div>
          <h2 style="margin-bottom:2px;">Histórico de Preços — ${esc(forn)}</h2>
          <div class="mu" style="font-size:12px;">Variação de preço unitário de itens recorrentes nas últimas cotações</div>
        </div>
        <div class="orc-recharts-controls">
          ${selectItensHtml}
          ${btnFecharHtml}
        </div>
      </div>
      ${corpoHtml}
    </div>
  `;
}

function montarGraficoRechartsOrc() {
  const container = document.getElementById('orcRechartsContainer');
  if (!container) {
    if (window.PriusRecharts && typeof window.PriusRecharts.unmount === 'function') {
      window.PriusRecharts.unmount();
    }
    return;
  }

  const fornAtivo = orcFornecedorAtivoGrafico();
  const dados = orcHistoricoFornecedorDados(fornAtivo);
  const itemSel = orcSelecionarItemHistorico(dados);

  if (!itemSel || !itemSel.pontos.length) {
    if (window.PriusRecharts && typeof window.PriusRecharts.unmount === 'function') {
      window.PriusRecharts.unmount();
    }
    return;
  }

  const metricas = orcMetricasItemHistorico(itemSel.pontos);
  if (metricas) {
    const elUlt = document.getElementById('orcRcKpiUltimo');
    const elMen = document.getElementById('orcRcKpiMenor');
    const elMed = document.getElementById('orcRcKpiMedia');
    const elVar = document.getElementById('orcRcKpiVar');
    if (elUlt) elUlt.textContent = brl(metricas.ultimo);
    if (elMen) elMen.textContent = brl(metricas.menor);
    if (elMed) elMed.textContent = brl(metricas.media);
    if (elVar) {
      elVar.textContent = metricas.varTexto;
      elVar.style.color = metricas.varCor;
    }
  }

  if (!window.PriusRecharts || typeof window.PriusRecharts.renderLineChart !== 'function') {
    container.innerHTML = '<div class="empty" style="padding:70px 12px;">Carregando gráfico de histórico...</div>';
    return;
  }

  const tema = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  window.PriusRecharts.renderLineChart(container, {
    data: itemSel.pontos,
    itemNome: itemSel.nome,
    fornecedorNome: dados.fornecedor,
    media: metricas ? metricas.media : 0,
    tema
  });
}

async function orcXlsx() {
  const modo = orcModo();
  const itens = S.orc.itens || [];
  if (!itens.length) return toast('Adicione itens antes de exportar.');

  const tituloRaw = (S.orc.titulo || (modo === 'pedido_fornecedor' && S.orc.fornecedor ? `Pedido - ${S.orc.fornecedor}` : 'Cotação')).trim();
  const slugTitulo = norm(tituloRaw).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'orcamento';
  const dataCotacao = S.orc.data ? br(S.orc.data) : br(hoje);
  const qtdTotal = num(S.orc.qtdTotal);
  const agora = new Date();
  const geradoEm = `${agora.toLocaleDateString('pt-BR')} às ${pad(agora.getHours())}:${pad(agora.getMinutes())}`;

  if (modo === 'pedido_fornecedor') {
    const fornecedorNome = (S.orc.fornecedor || 'Fornecedor não informado').trim();
    const catTxt = (S.orc.categoria || '').trim();
    const totalPedido = orcTotalReferencia(S.orc);
    if (typeof window.ExcelJS === 'undefined') {
      let csv = '\uFEFFARGOS OPS — PEDIDO DE COMPRA\n\nItem;Quantidade;Unidade;Valor Unitário;Subtotal\n';
      itens.forEach(i => {
        const q = orcItemQtd(i);
        const un = (i.un || 'un').trim();
        const vu = num(i.valorUnd);
        csv += `"${(i.nome || '').replace(/"/g, '""')}";"${q}";"${un.replace(/"/g, '""')}";"${brl(vu)}";"${brl(q * vu)}"\n`;
      });
      csv += `"TOTAL DO PEDIDO";"";"";"";"${brl(totalPedido)}"\n`;
      await salvarArquivo(`pedido-${slugTitulo}-${iso(agora)}.csv`, new TextEncoder().encode(csv), 'text/csv;charset=utf-8;');
      toast('Planilha CSV do pedido exportada com sucesso!');
      return;
    }

    try {
      toast('Gerando planilha do pedido...');
      const wb = new window.ExcelJS.Workbook();
      wb.creator = 'ARGOS OPS';
      wb.created = agora;
      wb.modified = agora;
      const ws = wb.addWorksheet('Pedido Único', {
        views: [{ state: 'frozen', ySplit: 6, showGridLines: false }]
      });

      ws.mergeCells('A1:E1');
      ws.getCell('A1').value = 'ARGOS OPS  •  PEDIDO DE COMPRA (FORNECEDOR ÚNICO)';
      ws.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF121316' } };
      ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      ws.getRow(1).height = 32;

      ws.mergeCells('A2:E2');
      ws.getCell('A2').value = `Fornecedor: ${fornecedorNome}   |   Referência: ${tituloRaw}${catTxt ? `   |   Categoria: ${catTxt}` : ''}   |   Data: ${dataCotacao}   |   Exportado em: ${geradoEm}`;
      ws.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFBBF24' } };
      ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B1E26' } };
      ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      ws.getRow(2).height = 22;

      ws.mergeCells('A3:E3');
      ws.getCell('A3').value = `Link: ${S.orc.link || 'Não informado'}   |   Obs: ${S.orc.obs || '—'}`;
      ws.getCell('A3').font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
      ws.getRow(3).height = 18;
      ws.getRow(4).height = 8;

      const hdr = ws.getRow(5);
      hdr.values = ['Item do Pedido', 'Quantidade', 'Unidade', 'Valor Unitário (R$)', 'Subtotal (R$)'];
      hdr.height = 24;
      hdr.eachCell((cell, col) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : (col === 3 ? 'center' : 'right'), indent: col === 1 ? 1 : 0 };
      });

      const firstRow = 6;
      itens.forEach((i, idx) => {
        const rNum = firstRow + idx;
        const q = orcItemQtd(i);
        const un = (i.un || 'un').trim();
        const vu = num(i.valorUnd);
        const row = ws.getRow(rNum);
        row.values = [i.nome || 'Item', q, un, vu, { formula: `B${rNum}*D${rNum}`, result: q * vu }];
        row.height = 22;
        row.getCell(2).numFmt = '#,##0.##';
        row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
        row.getCell(4).numFmt = '"R$ "#,##0.00';
        row.getCell(5).numFmt = '"R$ "#,##0.00';
        row.getCell(5).font = { name: 'Calibri', size: 10, bold: true };
      });

      const lastRow = firstRow + itens.length - 1;
      const totRow = ws.getRow(lastRow + 1);
      totRow.values = ['TOTAL DO PEDIDO', { formula: `SUM(B${firstRow}:B${lastRow})` }, '', '', { formula: `SUM(E${firstRow}:E${lastRow})`, result: totalPedido }];
      totRow.height = 26;
      totRow.eachCell((cell, col) => {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF065F46' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        if (col === 5) cell.numFmt = '"R$ "#,##0.00';
      });

      ws.columns = [{ width: 40 }, { width: 14 }, { width: 12 }, { width: 20 }, { width: 20 }];
      const buffer = await wb.xlsx.writeBuffer();
      const ok = await salvarArquivo(
        `pedido-${slugTitulo}-${iso(agora)}.xlsx`,
        new Uint8Array(buffer),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      if (ok) toast('Planilha Excel (.xlsx) do pedido exportada!');
    } catch (err) {
      console.error('Erro ao gerar planilha Excel:', err);
      toast('Erro ao gerar a planilha Excel.');
    }
    return;
  }

  // Ordena cópia do menor para o maior total para facilitar comparação executiva
  const ordenados = [...itens].sort((a, b) => itemTotal(a) - itemTotal(b));
  const totaisPositivos = ordenados.map(itemTotal).filter(v => v > 0);
  const menorValor = totaisPositivos.length ? Math.min(...totaisPositivos) : (ordenados.length ? itemTotal(ordenados[0]) : 0);

  if (typeof window.ExcelJS === 'undefined') {
    let csv = '\uFEFFARGOS OPS — MAPA COMPARATIVO DE COTAÇÃO\n\nPosição;Fornecedor;Valor Sem Frete;Frete;Valor Total;Valor Unitário;Status;Link de Compra\n';
    ordenados.forEach((i, idx) => {
      const vTot = itemTotal(i);
      const vUnd = (i.valorUnd !== undefined && i.valorUnd !== '') ? num(i.valorUnd) : (qtdTotal > 0 ? (itemPrecoSemFrete(i) / qtdTotal) : 0);
      csv += `"${idx + 1}º";"${(i.forn || '').replace(/"/g, '""')}";"${brl(itemPrecoSemFrete(i))}";"${brl(itemFrete(i))}";"${brl(vTot)}";"${brl(vUnd)}";"${i.status}";"${(i.link || i.obs || '').replace(/"/g, '""')}"\n`;
    });
    await salvarArquivo(`cotacao-${slugTitulo}-${iso(agora)}.csv`, new TextEncoder().encode(csv), 'text/csv;charset=utf-8;');
    toast('Planilha CSV exportada com sucesso!');
    return;
  }

  try {
    toast('Gerando planilha formatada...');
    const wb = new window.ExcelJS.Workbook();
    wb.creator = 'ARGOS OPS';
    wb.created = agora;
    wb.modified = agora;

    const ws = wb.addWorksheet('Mapa Comparativo', {
      views: [{ state: 'frozen', ySplit: 7, showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
      }
    });

    const FONT_NAME = 'Calibri';
    const C_MIDNIGHT = 'FF121316';
    const C_SLATE_DARK = 'FF1E293B';
    const C_SLATE_SUB = 'FF1B1E26';
    const C_AMBER = 'FFF59E0B';
    const C_AMBER_LIGHT = 'FFFBBF24';
    const C_BORDER = 'FFCBD5E1';
    const C_ZEBRA = 'FFF8FAFC';
    const C_WHITE = 'FFFFFFFF';
    const C_TEXT = 'FF0F172A';
    const C_MUTED = 'FF475569';
    const C_EMERALD_BG = 'FFECFDF5';
    const C_EMERALD_PILL = 'FFD1FAE5';
    const C_EMERALD_TX = 'FF065F46';
    const C_AMBER_BG = 'FFFFFBEB';
    const C_AMBER_PILL = 'FFFEF3C7';
    const C_AMBER_TX = 'FF92400E';
    const C_BLUE_BG = 'FFEFF6FF';
    const C_BLUE_PILL = 'FFDBEAFE';
    const C_BLUE_TX = 'FF1E40AF';
    const C_ROSE_PILL = 'FFFFE4E6';
    const C_ROSE_TX = 'FF9F1239';

    const borderThin = {
      top: { style: 'thin', color: { argb: C_BORDER } },
      left: { style: 'thin', color: { argb: C_BORDER } },
      bottom: { style: 'thin', color: { argb: C_BORDER } },
      right: { style: 'thin', color: { argb: C_BORDER } }
    };

    const STATUS_COLORS = {
      'Aprovado': { bg: C_EMERALD_PILL, tx: C_EMERALD_TX },
      'Entregue': { bg: C_EMERALD_PILL, tx: C_EMERALD_TX },
      'Conferido': { bg: C_EMERALD_PILL, tx: C_EMERALD_TX },
      'Aguardando aprovação': { bg: C_AMBER_PILL, tx: C_AMBER_TX },
      'Orçamento': { bg: C_AMBER_PILL, tx: C_AMBER_TX },
      'Pedido feito': { bg: C_BLUE_PILL, tx: C_BLUE_TX },
      'A caminho': { bg: C_BLUE_PILL, tx: C_BLUE_TX },
      'Com problema': { bg: C_ROSE_PILL, tx: C_ROSE_TX }
    };

    const firstDataRow = 8;
    const lastDataRow = firstDataRow + ordenados.length - 1;

    // --- LINHA 1: BANNER PRINCIPAL ---
    ws.mergeCells('A1:I1');
    const cBanner = ws.getCell('A1');
    cBanner.value = 'ARGOS OPS  •  MAPA COMPARATIVO DE COTAÇÃO';
    cBanner.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: C_WHITE } };
    cBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_MIDNIGHT } };
    cBanner.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 34;

    // --- LINHA 2: SUBTÍTULO COM METADADOS ---
    ws.mergeCells('A2:I2');
    const cSub = ws.getCell('A2');
    const catComp = (S.orc.categoria || '').trim();
    const unComp = (S.orc.unidade || '').trim();
    const qtdDisplay = qtdTotal > 0 ? `${qtdTotal}${unComp ? ' ' + unComp : ''}` : 'Não informada';
    cSub.value = `Objeto: ${tituloRaw}${catComp ? `   |   Categoria: ${catComp}` : ''}   |   Data: ${dataCotacao}   |   Qtd. Itens: ${qtdDisplay}   |   Exportado em: ${geradoEm}`;
    cSub.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: C_AMBER_LIGHT } };
    cSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_SLATE_SUB } };
    cSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    for (let col = 1; col <= 9; col++) {
      ws.getCell(2, col).border = { bottom: { style: 'medium', color: { argb: C_AMBER } } };
    }
    ws.getRow(2).height = 23;

    // --- LINHA 3: ESPAÇADOR ---
    ws.getRow(3).height = 10;

    // --- LINHAS 4-5: CARTÕES DE RESUMO EXECUTIVO (KPIs) ---
    const kpiCards = [
      {
        rangeLabel: 'A4:B4', rangeVal: 'A5:B5',
        label: 'FORNECEDORES COTADOS',
        formula: `COUNTA(B${firstDataRow}:B${lastDataRow})`,
        result: ordenados.length,
        numFmt: '#,##0',
        bg: C_ZEBRA, labelColor: C_MUTED, valColor: C_TEXT
      },
      {
        rangeLabel: 'C4:D4', rangeVal: 'C5:D5',
        label: '★ MELHOR OFERTA (TOTAL)',
        formula: `MIN(E${firstDataRow}:E${lastDataRow})`,
        result: menorValor,
        numFmt: '"R$ "#,##0.00',
        bg: C_EMERALD_BG, labelColor: C_EMERALD_TX, valColor: C_EMERALD_TX
      },
      {
        rangeLabel: 'E4:F4', rangeVal: 'E5:F5',
        label: 'MÉDIA DAS COTAÇÕES',
        formula: `AVERAGE(E${firstDataRow}:E${lastDataRow})`,
        result: ordenados.reduce((s, x) => s + itemTotal(x), 0) / ordenados.length,
        numFmt: '"R$ "#,##0.00',
        bg: C_AMBER_BG, labelColor: C_AMBER_TX, valColor: C_AMBER_TX
      },
      {
        rangeLabel: 'G4:I4', rangeVal: 'G5:I5',
        label: 'ECONOMIA POTENCIAL (MÁX - MÍN)',
        formula: `MAX(E${firstDataRow}:E${lastDataRow})-MIN(E${firstDataRow}:E${lastDataRow})`,
        result: Math.max(...ordenados.map(itemTotal)) - Math.min(...ordenados.map(itemTotal)),
        numFmt: '"R$ "#,##0.00',
        bg: C_BLUE_BG, labelColor: C_BLUE_TX, valColor: C_BLUE_TX
      }
    ];

    ws.getRow(4).height = 18;
    ws.getRow(5).height = 26;
    kpiCards.forEach(k => {
      ws.mergeCells(k.rangeLabel);
      ws.mergeCells(k.rangeVal);
      const lblCell = ws.getCell(k.rangeLabel.split(':')[0]);
      lblCell.value = k.label;
      lblCell.font = { name: FONT_NAME, size: 8.5, bold: true, color: { argb: k.labelColor } };
      lblCell.alignment = { vertical: 'bottom', horizontal: 'center' };

      const valCell = ws.getCell(k.rangeVal.split(':')[0]);
      valCell.value = { formula: k.formula, result: k.result };
      valCell.numFmt = k.numFmt;
      valCell.font = { name: FONT_NAME, size: 13, bold: true, color: { argb: k.valColor } };
      valCell.alignment = { vertical: 'middle', horizontal: 'center' };

      const [startCol, endCol] = k.rangeLabel.split(':').map(ref => ws.getCell(ref).col);
      for (let c = startCol; c <= endCol; c++) {
        const topC = ws.getCell(4, c);
        const botC = ws.getCell(5, c);
        topC.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
        botC.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
        topC.border = {
          top: { style: 'thin', color: { argb: C_BORDER } },
          left: c === startCol ? { style: 'thin', color: { argb: C_BORDER } } : undefined,
          right: c === endCol ? { style: 'thin', color: { argb: C_BORDER } } : undefined
        };
        botC.border = {
          bottom: { style: 'thin', color: { argb: C_BORDER } },
          left: c === startCol ? { style: 'thin', color: { argb: C_BORDER } } : undefined,
          right: c === endCol ? { style: 'thin', color: { argb: C_BORDER } } : undefined
        };
      }
    });

    // --- LINHA 6: ESPAÇADOR ---
    ws.getRow(6).height = 10;

    // --- LINHA 7: CABEÇALHO DA TABELA ---
    const headers = [
      'Posição',
      'Fornecedor',
      'Valor s/ Frete',
      'Frete',
      'Valor Total',
      'Valor Unitário',
      'Dif. vs Melhor',
      'Status',
      'Link / Referência'
    ];
    const headerRow = ws.getRow(7);
    headerRow.height = 28;
    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h;
      cell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: C_WHITE } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_SLATE_DARK } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: (i === 0 || i === 7) ? 'center' : (i >= 2 && i <= 6 ? 'right' : 'left'),
        wrapText: true
      };
      cell.border = {
        top: { style: 'thin', color: { argb: C_SLATE_DARK } },
        bottom: { style: 'medium', color: { argb: C_AMBER } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } }
      };
    });

    ws.autoFilter = {
      from: { row: 7, column: 1 },
      to: { row: lastDataRow, column: 9 }
    };

    // Controle de larguras mínimas para evitar truncamento ("###")
    const colWidths = [11, 26, 16, 13, 17, 16, 16, 22, 30];

    // --- LINHAS DE DADOS ---
    ordenados.forEach((item, idx) => {
      const r = firstDataRow + idx;
      const row = ws.getRow(r);
      row.height = 24;

      const vSemFrete = itemPrecoSemFrete(item);
      const vFrete = itemFrete(item);
      const vTot = vSemFrete + vFrete;
      const hasCustomUnd = item.valorUnd !== undefined && item.valorUnd !== '';
      const vUnd = hasCustomUnd ? num(item.valorUnd) : (qtdTotal > 0 ? (vSemFrete / qtdTotal) : null);
      const ehMenor = (vTot === menorValor && menorValor > 0);
      const diffVal = (menorValor > 0 && vTot > menorValor) ? ((vTot - menorValor) / menorValor) : 0;
      const urlCompra = (item.link || item.obs || '').trim();
      const dom = extrairDominio(urlCompra);
      const statusTexto = item.status || 'Aguardando aprovação';

      const baseBg = ehMenor ? C_EMERALD_BG : (idx % 2 === 1 ? C_ZEBRA : C_WHITE);

      // 1. Posição
      const cPos = row.getCell(1);
      cPos.value = ehMenor ? `★ ${idx + 1}º` : `${idx + 1}º`;
      cPos.alignment = { vertical: 'middle', horizontal: 'center' };
      cPos.font = { name: FONT_NAME, size: 10.5, bold: ehMenor, color: { argb: ehMenor ? C_EMERALD_TX : C_MUTED } };

      // 2. Fornecedor
      const cForn = row.getCell(2);
      const nomeForn = item.forn || 'Fornecedor não informado';
      cForn.value = nomeForn;
      cForn.alignment = { vertical: 'middle', horizontal: 'left' };
      cForn.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: C_TEXT } };
      colWidths[1] = Math.max(colWidths[1], Math.min(42, nomeForn.length + 5));

      // 3. Valor s/ Frete
      const cSemFrete = row.getCell(3);
      cSemFrete.value = vSemFrete;
      cSemFrete.numFmt = '"R$ "#,##0.00';
      cSemFrete.alignment = { vertical: 'middle', horizontal: 'right' };
      cSemFrete.font = { name: FONT_NAME, size: 10.5, color: { argb: C_TEXT } };

      // 4. Frete
      const cFrete = row.getCell(4);
      cFrete.value = vFrete;
      cFrete.numFmt = '"R$ "#,##0.00';
      cFrete.alignment = { vertical: 'middle', horizontal: 'right' };
      cFrete.font = { name: FONT_NAME, size: 10.5, color: { argb: vFrete === 0 ? C_MUTED : C_TEXT } };

      // 5. Valor Total (Fórmula dinâmica)
      const cTot = row.getCell(5);
      cTot.value = { formula: `C${r}+D${r}`, result: vTot };
      cTot.numFmt = '"R$ "#,##0.00';
      cTot.alignment = { vertical: 'middle', horizontal: 'right' };
      cTot.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: ehMenor ? C_EMERALD_TX : C_TEXT } };

      // 6. Valor Unitário
      const cUnd = row.getCell(6);
      if (hasCustomUnd) {
        cUnd.value = vUnd;
        cUnd.numFmt = '"R$ "#,##0.00';
        cUnd.alignment = { vertical: 'middle', horizontal: 'right' };
        cUnd.font = { name: FONT_NAME, size: 10.5, color: { argb: C_TEXT } };
      } else if (qtdTotal > 0) {
        cUnd.value = { formula: `C${r}/${qtdTotal}`, result: vUnd };
        cUnd.numFmt = '"R$ "#,##0.00';
        cUnd.alignment = { vertical: 'middle', horizontal: 'right' };
        cUnd.font = { name: FONT_NAME, size: 10.5, color: { argb: C_TEXT } };
      } else {
        cUnd.value = '—';
        cUnd.alignment = { vertical: 'middle', horizontal: 'right' };
        cUnd.font = { name: FONT_NAME, size: 10.5, color: { argb: C_MUTED } };
      }

      // 7. Diferença percentual vs Melhor Preço (Fórmula dinâmica)
      const cDiff = row.getCell(7);
      cDiff.value = {
        formula: `IF(MIN($E$${firstDataRow}:$E$${lastDataRow})>0,(E${r}-MIN($E$${firstDataRow}:$E$${lastDataRow}))/MIN($E$${firstDataRow}:$E$${lastDataRow}),0)`,
        result: diffVal
      };
      cDiff.numFmt = '+0.0%;-0.0%;"Melhor Preço"';
      cDiff.alignment = { vertical: 'middle', horizontal: 'right' };
      cDiff.font = {
        name: FONT_NAME,
        size: 10,
        bold: ehMenor,
        color: { argb: ehMenor ? C_EMERALD_TX : (diffVal > 0.2 ? C_ROSE_TX : C_AMBER_TX) }
      };

      // 8. Status (Crachá colorido)
      const cStatus = row.getCell(8);
      cStatus.value = statusTexto;
      cStatus.alignment = { vertical: 'middle', horizontal: 'center' };
      const stTheme = STATUS_COLORS[statusTexto] || { bg: baseBg, tx: C_TEXT };
      cStatus.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: stTheme.tx } };

      // 9. Link de Compra / Observação
      const cLink = row.getCell(9);
      const fullUrl = typeof safeHttpUrl === 'function' ? safeHttpUrl(urlCompra) : '';
      if (urlCompra && fullUrl) {
        const label = dom ? `↗ ${dom}` : urlCompra;
        cLink.value = { text: label, hyperlink: fullUrl };
        cLink.font = { name: FONT_NAME, size: 10, underline: true, color: { argb: 'FF2563EB' } };
        colWidths[8] = Math.max(colWidths[8], Math.min(48, label.length + 5));
      } else if (urlCompra) {
        cLink.value = urlCompra;
        cLink.font = { name: FONT_NAME, size: 10, color: { argb: C_MUTED } };
        colWidths[8] = Math.max(colWidths[8], Math.min(48, urlCompra.length + 5));
      } else {
        cLink.value = '—';
        cLink.font = { name: FONT_NAME, size: 10, color: { argb: C_MUTED } };
      }
      cLink.alignment = { vertical: 'middle', horizontal: 'left' };

      // Aplicar preenchimento e bordas da linha
      for (let col = 1; col <= 9; col++) {
        const cell = row.getCell(col);
        cell.border = borderThin;
        if (col !== 8) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stTheme.bg } };
        }
      }
    });

    // --- LINHAS DE RESUMO DA TABELA (MÉDIA & MENOR PREÇO) ---
    const avgRowIdx = lastDataRow + 1;
    const avgRow = ws.getRow(avgRowIdx);
    avgRow.height = 24;
    ws.mergeCells(`A${avgRowIdx}:B${avgRowIdx}`);
    avgRow.getCell(1).value = 'MÉDIA GERAL DOS FORNECEDORES';
    avgRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };

    const avgSemFrete = ordenados.reduce((s, x) => s + itemPrecoSemFrete(x), 0) / ordenados.length;
    const avgFrete = ordenados.reduce((s, x) => s + itemFrete(x), 0) / ordenados.length;
    const avgTotal = ordenados.reduce((s, x) => s + itemTotal(x), 0) / ordenados.length;

    avgRow.getCell(3).value = { formula: `AVERAGE(C${firstDataRow}:C${lastDataRow})`, result: avgSemFrete };
    avgRow.getCell(4).value = { formula: `AVERAGE(D${firstDataRow}:D${lastDataRow})`, result: avgFrete };
    avgRow.getCell(5).value = { formula: `AVERAGE(E${firstDataRow}:E${lastDataRow})`, result: avgTotal };

    for (let col = 1; col <= 9; col++) {
      const cell = avgRow.getCell(col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: C_MUTED } };
      cell.border = {
        top: { style: 'medium', color: { argb: C_BORDER } },
        bottom: { style: 'thin', color: { argb: C_BORDER } },
        left: { style: 'thin', color: { argb: C_BORDER } },
        right: { style: 'thin', color: { argb: C_BORDER } }
      };
      if (col >= 3 && col <= 5) {
        cell.numFmt = '"R$ "#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    }

    const minRowIdx = lastDataRow + 2;
    const minRow = ws.getRow(minRowIdx);
    minRow.height = 25;
    ws.mergeCells(`A${minRowIdx}:B${minRowIdx}`);
    minRow.getCell(1).value = '★ MENOR VALOR ENCONTRADO';
    minRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };

    minRow.getCell(3).value = { formula: `MIN(C${firstDataRow}:C${lastDataRow})`, result: Math.min(...ordenados.map(itemPrecoSemFrete)) };
    minRow.getCell(4).value = { formula: `MIN(D${firstDataRow}:D${lastDataRow})`, result: Math.min(...ordenados.map(itemFrete)) };
    minRow.getCell(5).value = { formula: `MIN(E${firstDataRow}:E${lastDataRow})`, result: menorValor };

    for (let col = 1; col <= 9; col++) {
      const cell = minRow.getCell(col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_EMERALD_BG } };
      cell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: C_EMERALD_TX } };
      cell.border = {
        top: { style: 'thin', color: { argb: C_BORDER } },
        bottom: { style: 'medium', color: { argb: C_EMERALD_TX } },
        left: { style: 'thin', color: { argb: C_BORDER } },
        right: { style: 'thin', color: { argb: C_BORDER } }
      };
      if (col >= 3 && col <= 5) {
        cell.numFmt = '"R$ "#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    }

    // --- OBSERVAÇÕES DA COTAÇÃO (SE HOUVER) ---
    if ((S.orc.obs || '').trim()) {
      const obsRowIdx = minRowIdx + 2;
      ws.mergeCells(`A${obsRowIdx}:I${obsRowIdx}`);
      const cObs = ws.getCell(`A${obsRowIdx}`);
      cObs.value = `Observações: ${S.orc.obs.trim()}`;
      cObs.font = { name: FONT_NAME, size: 10, italic: true, color: { argb: C_MUTED } };
      cObs.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_ZEBRA } };
      cObs.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
      ws.getRow(obsRowIdx).height = 28;
      for (let col = 1; col <= 9; col++) {
        ws.getCell(obsRowIdx, col).border = borderThin;
      }
    }

    // Aplicar larguras calculadas nas colunas
    colWidths.forEach((w, idx) => {
      ws.getColumn(idx + 1).width = w;
    });

    // --- SEGUNDA ABA: HISTÓRICO COMPARATIVO (QUANDO EXISTIR) ---
    const hist = S.orcHist || [];
    if (hist.length > 0) {
      const wsHist = wb.addWorksheet('Histórico de Cotações', {
        views: [{ state: 'frozen', ySplit: 4, showGridLines: false }],
        pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
      });

      wsHist.mergeCells('A1:E1');
      const hTitle = wsHist.getCell('A1');
      hTitle.value = 'ARGOS OPS  •  HISTÓRICO DE COTAÇÕES ARQUIVADAS';
      hTitle.font = { name: FONT_NAME, size: 13, bold: true, color: { argb: C_WHITE } };
      hTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_MIDNIGHT } };
      hTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      wsHist.getRow(1).height = 30;
      for (let c = 1; c <= 5; c++) {
        wsHist.getCell(1, c).border = { bottom: { style: 'medium', color: { argb: C_AMBER } } };
      }

      wsHist.getRow(2).height = 10;

      const histHeaders = ['Data', 'Objeto / Título', 'Fornecedores', 'Melhor Valor', 'Observações'];
      const hHeadRow = wsHist.getRow(4);
      hHeadRow.height = 26;
      histHeaders.forEach((txt, i) => {
        const cell = hHeadRow.getCell(i + 1);
        cell.value = txt;
        cell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: C_WHITE } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_SLATE_DARK } };
        cell.alignment = { vertical: 'middle', horizontal: i === 2 ? 'center' : (i === 3 ? 'right' : 'left') };
        cell.border = { bottom: { style: 'medium', color: { argb: C_AMBER } } };
      });

      hist.forEach((h, idx) => {
        const r = 5 + idx;
        const row = wsHist.getRow(r);
        row.height = 22;
        const vals = (h.itens || []).map(itemTotal);
        const minHist = vals.length ? Math.min(...vals) : 0;
        const bg = idx % 2 === 1 ? C_ZEBRA : C_WHITE;

        row.getCell(1).value = br(h.data || '');
        row.getCell(2).value = h.titulo || 'Sem título';
        row.getCell(3).value = h.qtdItens || (h.itens || []).length;
        row.getCell(4).value = minHist;
        row.getCell(4).numFmt = '"R$ "#,##0.00';
        row.getCell(5).value = h.obs || '—';

        for (let c = 1; c <= 5; c++) {
          const cell = row.getCell(c);
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
          cell.border = borderThin;
          cell.font = {
            name: FONT_NAME,
            size: 10,
            bold: c === 2 || c === 4,
            color: { argb: c === 4 ? C_EMERALD_TX : C_TEXT }
          };
          cell.alignment = { vertical: 'middle', horizontal: c === 3 ? 'center' : (c === 4 ? 'right' : 'left') };
        }
      });

      [14, 34, 15, 18, 36].forEach((w, idx) => {
        wsHist.getColumn(idx + 1).width = w;
      });
    }

    const buffer = await wb.xlsx.writeBuffer();
    const ok = await salvarArquivo(
      `cotacao-${slugTitulo}-${iso(agora)}.xlsx`,
      new Uint8Array(buffer),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    if (ok) toast('Planilha Excel (.xlsx) exportada com sucesso!');
  } catch (err) {
    console.error('Erro ao gerar planilha Excel:', err);
    toast('Erro ao gerar a planilha Excel.');
  }
}

function orcHistObterVisiveis() {
  const termosBusca = typeof getBuscaTermos === 'function' ? getBuscaTermos() : [];
  const termoHistRaw = typeof orcHistBusca === 'string' ? orcHistBusca : '';
  const termosHistBusca = termoHistRaw.trim() ? norm(termoHistRaw).split(/\s+/).filter(Boolean) : [];
  const filtroHist = (typeof orcHistFiltroModo === 'string' && (orcHistFiltroModo === 'comparativo_fornecedores' || orcHistFiltroModo === 'pedido_fornecedor'))
    ? orcHistFiltroModo
    : 'todos';
  const todoHist = Array.isArray(S && S.orcHist) ? S.orcHist : [];
  const qtdComparativo = todoHist.filter(h => orcModo(h) === 'comparativo_fornecedores').length;
  const qtdPedido = todoHist.filter(h => orcModo(h) === 'pedido_fornecedor').length;
  const histPorModo = filtroHist === 'todos' ? todoHist : todoHist.filter(h => orcModo(h) === filtroHist);
  let histExibidos = termosBusca.length
    ? histPorModo.filter(h => {
        const itensStr = (h.itens || []).map(x => `${x.forn || ''} ${x.nome || ''} ${x.obs || ''}`).join(' ');
        return matchBusca(`${h.titulo || ''} ${h.fornecedor || ''} ${h.categoria || ''} ${h.obs || ''} ${h.data || ''} ${itensStr}`, termosBusca);
      })
    : histPorModo;
  if (termosHistBusca.length) {
    histExibidos = histExibidos.filter(h => {
      const fornsStr = (h.itens || []).map(x => x && x.forn ? x.forn : '').filter(Boolean).join(' ');
      return matchBusca(`${h.titulo || ''} ${h.fornecedor || ''} ${fornsStr}`, termosHistBusca);
    });
  }
  return { todoHist, filtroHist, qtdComparativo, qtdPedido, histPorModo, histExibidos, termosBusca, termoHistRaw, termosHistBusca };
}

function orcHistRenderizarSecao(modo = orcModo()) {
  const { todoHist, filtroHist, histExibidos, termosBusca, termoHistRaw, termosHistBusca } = orcHistObterVisiveis();

  if (typeof orcHistSelecionados !== 'undefined' && orcHistSelecionados instanceof Set) {
    const idsValidos = new Set(todoHist.map(h => h && h.id).filter(Boolean));
    [...orcHistSelecionados].forEach(selId => {
      if (!idsValidos.has(selId)) orcHistSelecionados.delete(selId);
    });
  }

  const rotuloFiltro = filtroHist === 'comparativo_fornecedores'
    ? '1 Item / Vários Fornecedores'
    : (filtroHist === 'pedido_fornecedor' ? 'Vários Itens / 1 Fornecedor' : 'Todos os tipos');

  const qtdSelecionados = (typeof orcHistSelecionados !== 'undefined' && orcHistSelecionados instanceof Set)
    ? orcHistSelecionados.size
    : 0;
  const todosVisiveisSelecionados = histExibidos.length > 0 &&
    histExibidos.every(h => typeof orcHistSelecionados !== 'undefined' && orcHistSelecionados.has(h.id));

  const barraSelecaoHtml = qtdSelecionados > 0
    ? `
      <div class="orc-hist-bulk-bar" role="region" aria-label="Exportação de orçamentos selecionados">
        <div class="orc-hist-bulk-info">
          <span class="orc-hist-bulk-count"><b>${qtdSelecionados}</b> orçamento(s) selecionado(s)</span>
          <span class="orc-hist-bulk-sep" aria-hidden="true">·</span>
          <button type="button" class="orc-hist-bulk-link" data-act="orc_hist_sel_todos" ${!histExibidos.length || todosVisiveisSelecionados ? 'disabled' : ''}>Selecionar todos</button>
          <span class="orc-hist-bulk-sep" aria-hidden="true">·</span>
          <button type="button" class="orc-hist-bulk-link" data-act="orc_hist_sel_limpar">Limpar</button>
        </div>
        <button type="button" class="b p orc-hist-export-btn" data-act="orc_hist_exportar_xlsx" title="Exportar orçamentos selecionados em planilha única com abas">
          <span class="ui-glyph" aria-hidden="true">⇩</span> Exportar Planilha (.XLSX)
        </button>
      </div>
    `
    : '';

  const historicoListaCards = histExibidos.map(h => {
    const mHist = orcModo(h);
    const ehPedHist = mHist === 'pedido_fornecedor';
    const combinaModoAtivo = mHist === modo;
    const selecionado = typeof orcHistSelecionados !== 'undefined' && orcHistSelecionados.has(h.id);
    const tituloCard = h.titulo || (ehPedHist ? (h.fornecedor || 'Pedido Único') : 'Cotação');
    const hItens = h.itens || [];
    const totalRef = orcTotalReferencia(h);
    const tagModo = ehPedHist
      ? `<span class="orc-hist-tag pedido">Vários Itens / 1 Fornecedor${h.fornecedor ? ' (' + esc(h.fornecedor) + ')' : ''}</span>`
      : `<span class="orc-hist-tag multi">1 Item / Vários Fornecedores</span>`;
    const badgeModoAtivo = (filtroHist === 'todos' && combinaModoAtivo)
      ? `<span class="orc-hist-match-pill" title="Mesmo formato da cotação aberta na tabela">● Em edição</span>`
      : '';

    const itensListaHtml = hItens.length
      ? `<ul class="orc-hist-itens">
          ${hItens.map(it => {
            if (ehPedHist) {
              const q = orcItemQtd(it);
              const un = (it.un || 'un').trim();
              const vu = num(it.valorUnd);
              return `<li><span>${esc(it.nome || 'Item')} <span class="mu">(${q} ${esc(un)} x ${brl(vu)})</span></span><b>${brl(q * vu)}</b></li>`;
            }
            const tot = itemTotal(it);
            const ehMin = totalRef > 0 && Math.abs(tot - totalRef) < 0.005;
            return `<li><span>${esc(it.forn || it.nome || 'Fornecedor')}${ehMin ? ' <span class="pill o" style="font-size:9.5px; padding:0 5px;">★</span>' : ''}</span><b>${brl(tot)}</b></li>`;
          }).join('')}
        </ul>`
      : '';

    const ehFiltroBusca = termosHistBusca.length > 0;
    return `
      <div class="orc-hist-card ${combinaModoAtivo ? 'modo-ativo' : 'modo-outro'} ${selecionado ? 'is-selected' : ''} ${ehFiltroBusca ? 'is-search-match' : ''}">
        <div class="orc-hist-head">
          <label class="orc-hist-check-wrap" title="${selecionado ? 'Desmarcar orçamento' : 'Selecionar orçamento para exportar em planilha'}">
            <input type="checkbox" class="orc-hist-checkbox" data-act="orc_hist_toggle_sel" data-id="${esc(h.id)}" ${selecionado ? 'checked' : ''} aria-label="Selecionar orçamento ${esc(tituloCard)}">
          </label>
          <div class="orc-hist-meta">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <b>${esc(tituloCard)} — ${br(h.data)}</b>
              ${tagModo}
              ${h.categoria ? `<span class="pill b" style="font-size:10px; padding:1px 7px;">${esc(h.categoria)}</span>` : ''}
              ${badgeModoAtivo}
            </div>
            <span class="mu" style="font-size:12px;">
              ${ehPedHist ? `${hItens.length} item(ns) • Total: ${brl(totalRef)}` : `${hItens.length} fornecedor(es) • Melhor oferta: ${brl(totalRef)}`}
              ${h.obs ? ' • Obs: ' + esc(h.obs) : ''}
            </span>
          </div>
          <div class="orc-hist-actions">
            <button class="b" data-act="orc_carregar_hist" data-id="${esc(h.id)}">Carregar na Tela</button>
            <button class="b danger" data-act="del_orchist" data-id="${esc(h.id)}">Excluir</button>
          </div>
        </div>
        ${itensListaHtml}
      </div>
    `;
  }).join('') || (
    termosHistBusca.length && todoHist.length
      ? `<div class="empty">Nenhum orçamento encontrado para <b>"${esc(termoHistRaw.trim())}"</b>. <button type="button" class="b" data-act="limpar_orc_hist_busca" style="margin-left:8px; font-size:11.5px; padding:3px 9px;">Limpar pesquisa</button></div>`
      : (filtroHist !== 'todos' && todoHist.length
          ? `<div class="empty">Nenhuma cotação arquivada no filtro <b>${rotuloFiltro}</b>. <button type="button" class="b" data-act="orc_set_filtro_hist_modo" data-v="todos" style="margin-left:8px; font-size:11.5px; padding:3px 9px;">Mostrar todos (${todoHist.length})</button></div>`
          : '<div class="empty">Nenhuma cotação arquivada no histórico.</div>')
  );

  const temFiltroAtivo = filtroHist !== 'todos' || termosBusca.length > 0 || termosHistBusca.length > 0;
  const countTxt = `Cotações Arquivadas (${histExibidos.length}${temFiltroAtivo ? ` de ${todoHist.length}` : ''})`;

  return { countTxt, rotuloFiltro, barraSelecaoHtml, historicoListaCards, temBuscaHist: termoHistRaw.trim().length > 0 };
}

function atualizarListaOrcHistDom() {
  const sec = orcHistRenderizarSecao(orcModo());
  const tituloEl = document.getElementById('orcHistCountTitle');
  if (tituloEl) tituloEl.textContent = sec.countTxt;
  const bulkEl = document.getElementById('orcHistBulkSlot');
  if (bulkEl) bulkEl.innerHTML = sec.barraSelecaoHtml;
  const listaEl = document.getElementById('orcHistCardsList');
  if (listaEl) listaEl.innerHTML = sec.historicoListaCards;
  const btnClear = document.getElementById('btnLimparOrcHistBusca');
  if (btnClear) btnClear.style.display = sec.temBuscaHist ? 'inline-flex' : 'none';
}

function orcStatusEhAprovado(status) {
  const n = norm(status || '');
  return n === 'aprovado' || n === 'pedido feito' || n === 'a caminho' || n === 'entregue' || n === 'conferido';
}

function orcStatusGeralHistorico(h) {
  if (!h || typeof h !== 'object') return 'Em análise';
  if (typeof h.status === 'string' && h.status.trim()) return h.status.trim();
  const itens = Array.isArray(h.itens) ? h.itens : [];
  if (itens.some(it => orcStatusEhAprovado(it && it.status))) return 'Aprovado';
  if (itens.some(it => norm((it && it.status) || '') === 'com problema')) return 'Com problema';
  return 'Em análise';
}

function sanitizarNomeAbaExcel(titulo, usadosSet) {
  const usados = usadosSet instanceof Set ? usadosSet : new Set();
  let limpo = String(titulo ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\\\/\?\*\[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '')
    .trim();

  if (!limpo) limpo = 'Orcamento';

  let base = limpo.slice(0, 31).trim().replace(/^'+|'+$/g, '').trim() || 'Orcamento';
  let candidato = base;
  let contador = 2;

  while (usados.has(candidato.toLowerCase())) {
    const sufixo = ` (${contador})`;
    const maxBase = Math.max(1, 31 - sufixo.length);
    const truncado = base.slice(0, maxBase).trim().replace(/'+$/g, '').trim() || 'Orcamento';
    candidato = `${truncado}${sufixo}`;
    contador++;
  }

  usados.add(candidato.toLowerCase());
  return candidato;
}

function montarDadosAbaOrcamentoHist(h) {
  const mHist = orcModo(h);
  const ehPed = mHist === 'pedido_fornecedor';
  const tituloCompleto = (h.titulo || (ehPed ? (h.fornecedor || 'Pedido Único') : 'Orçamento')).trim();
  const dataFmt = h.data
    ? (typeof brFull === 'function' ? brFull(h.data) : br(h.data))
    : (typeof brFull === 'function' ? brFull(hoje) : br(hoje));
  const statusGeral = orcStatusGeralHistorico(h);
  const qtdTotal = num(h.qtdTotal);
  const unGeral = (h.unidade || '').trim();
  const itensBrutos = Array.isArray(h.itens) ? [...h.itens] : [];
  const itensOrdenados = ehPed ? itensBrutos : itensBrutos.sort((a, b) => itemTotal(a) - itemTotal(b));
  const qtdFornecedoresCotados = ehPed
    ? (itensOrdenados.length ? 1 : 0)
    : itensOrdenados.length;
  const metaFornecedoresStr = ehPed
    ? `Fornecedores cotados: ${qtdFornecedoresCotados}${itensOrdenados.length ? ` (${itensOrdenados.length} ${itensOrdenados.length === 1 ? 'item' : 'itens'})` : ''}`
    : `Fornecedores cotados: ${qtdFornecedoresCotados}`;

  // Linhas 1..4 (0-indexed: 0 = Título, 1 = Metadados, 2 = Respiro, 3 = Cabeçalho Tabela)
  const aoa = [
    [tituloCompleto, '', '', '', '', '', '', ''],
    [`Data: ${dataFmt}  |  Status: ${statusGeral}  |  ${metaFornecedoresStr}`, '', '', '', '', '', '', ''],
    [],
    [
      'Fornecedor',
      'Item / Descrição',
      'Qtd.',
      'Valor Unitário',
      'Valor Total',
      'Prazo / Condições',
      'Link de Compra',
      'Status'
    ]
  ];

  const currencyCells = [];
  const linkCells = [];
  const dataRowsMeta = [];

  const totaisPositivos = itensOrdenados.map(it => orcItemSubtotal(it, mHist)).filter(v => v > 0);
  const menorCotado = ehPed
    ? itensOrdenados.reduce((acc, it) => acc + orcItemSubtotal(it, mHist), 0)
    : (totaisPositivos.length ? Math.min(...totaisPositivos) : (itensOrdenados.length ? orcItemSubtotal(itensOrdenados[0], mHist) : 0));

  const temItemAprovado = itensOrdenados.some(it => orcStatusEhAprovado(it && it.status));
  let menorFornecedor = ehPed ? (h.fornecedor || '') : '';
  const aprovadosItens = [];

  itensOrdenados.forEach((it, idx) => {
    const rIdx = aoa.length;
    const rawLink = (it.link || '').trim() || (typeof safeHttpUrl === 'function' && safeHttpUrl(it.obs) ? (it.obs || '').trim() : '') || (ehPed ? (h.link || '').trim() : '');
    const linkSeguro = typeof safeHttpUrl === 'function' ? safeHttpUrl(rawLink) : '';

    let fornecedor = '';
    let itemDesc = '';
    let quantidadeStr = '';
    let valorUnit = 0;
    let valorTotal = 0;
    let prazoCond = '';
    let statusItem = '';
    let isWinner = false;

    if (ehPed) {
      const q = orcItemQtd(it);
      const un = (it.un || unGeral || 'un').trim();
      fornecedor = (h.fornecedor || it.forn || 'Fornecedor único').trim();
      itemDesc = (it.nome || tituloCompleto).trim();
      quantidadeStr = `${q}${un ? ' ' + un : ''}`;
      valorUnit = num(it.valorUnd);
      valorTotal = q * valorUnit;
      const obsLimpa = (it.obs && (!linkSeguro || it.obs.trim() !== rawLink)) ? it.obs.trim() : '';
      prazoCond = [it.prazo, it.condicoes, obsLimpa, h.obs].map(x => String(x || '').trim()).filter(Boolean).join(' • ') || '—';
      const stBruto = (it.status || statusGeral || 'Em análise').trim();
      if (orcStatusEhAprovado(stBruto)) {
        statusItem = `✓ ${stBruto}`;
        isWinner = true;
        aprovadosItens.push({ fornecedor, total: valorTotal });
      } else {
        statusItem = stBruto;
      }
    } else {
      const freteVal = itemFrete(it);
      const qItem = (it.qtd !== undefined && it.qtd !== '') ? num(it.qtd) : (qtdTotal > 0 ? qtdTotal : 1);
      const un = (it.un || unGeral).trim();
      fornecedor = (it.forn || 'Fornecedor não informado').trim();
      itemDesc = (it.nome || tituloCompleto).trim();
      quantidadeStr = `${qItem}${un ? ' ' + un : ''}`;
      valorTotal = itemTotal(it);
      valorUnit = orcItemValorUnitario(it, mHist, qtdTotal);
      const freteTxt = freteVal > 0 ? `Frete: ${brl(freteVal)}` : ((it.frete === 0 || it.frete === '0') ? 'Frete grátis' : '');
      const obsLimpa = (it.obs && (!linkSeguro || it.obs.trim() !== rawLink)) ? it.obs.trim() : '';
      prazoCond = [it.prazo, it.condicoes, freteTxt, obsLimpa, h.obs].map(x => String(x || '').trim()).filter(Boolean).join(' • ') || '—';

      const stBruto = (it.status || 'Aguardando aprovação').trim();
      const ehAprovado = orcStatusEhAprovado(stBruto);
      const ehMenor = menorCotado > 0 && Math.abs(valorTotal - menorCotado) < 0.005;
      if (ehMenor && !menorFornecedor) menorFornecedor = fornecedor;

      if (ehAprovado) {
        statusItem = `✓ ${stBruto} (Vencedor)`;
        isWinner = true;
        aprovadosItens.push({ fornecedor, total: valorTotal });
      } else if (ehMenor) {
        statusItem = `${stBruto} • ★ Menor Valor`;
        if (!temItemAprovado) isWinner = true;
      } else {
        statusItem = stBruto;
      }
    }

    aoa.push([
      fornecedor,
      itemDesc,
      quantidadeStr,
      Number(valorUnit.toFixed(2)),
      Number(valorTotal.toFixed(2)),
      prazoCond,
      linkSeguro || '—',
      statusItem
    ]);

    currencyCells.push({ r: rIdx, c: 3 }, { r: rIdx, c: 4 });
    if (linkSeguro) linkCells.push({ r: rIdx, c: 6, url: linkSeguro });
    dataRowsMeta.push({
      r: rIdx,
      zebraOdd: idx % 2 === 1,
      isWinner,
      hasLink: !!linkSeguro,
      descLen: itemDesc.length,
      condLen: prazoCond.length
    });
  });

  if (!itensOrdenados.length) {
    const rEmpty = aoa.length;
    aoa.push(['—', 'Nenhum fornecedor ou item registrado nesta cotação', '—', 0, 0, h.obs || '—', h.link || '—', statusGeral]);
    currencyCells.push({ r: rEmpty, c: 3 }, { r: rEmpty, c: 4 });
    dataRowsMeta.push({ r: rEmpty, zebraOdd: false, isWinner: false, hasLink: false, descLen: 48, condLen: 10 });
  }

  // Linha de respiro antes do resumo
  const breatherSummaryIdx = aoa.length;
  aoa.push([]);

  const valorAprovadoNum = aprovadosItens.length
    ? Number(aprovadosItens.reduce((acc, x) => acc + x.total, 0).toFixed(2))
    : null;
  const nomesAprovados = [...new Set(aprovadosItens.map(x => x.fornecedor).filter(Boolean))].join(', ');
  const resumoRotulo = nomesAprovados
    ? `RESUMO • Vencedor: ${nomesAprovados}`
    : (menorFornecedor ? `RESUMO • Melhor oferta: ${menorFornecedor}` : 'RESUMO DO ORÇAMENTO');

  // Linha única de Resumo em âmbar suave (#FEF3C7) com Menor Valor Cotado e Valor Aprovado
  const summaryRowIdx = aoa.length;
  aoa.push([
    resumoRotulo,
    '',
    ehPed ? 'Total do Pedido:' : 'Menor Valor Cotado:',
    '',
    Number((menorCotado || 0).toFixed(2)),
    'Valor Aprovado:',
    valorAprovadoNum !== null ? valorAprovadoNum : '—',
    valorAprovadoNum !== null ? '✓ Aprovado' : 'Em análise'
  ]);
  currencyCells.push({ r: summaryRowIdx, c: 4 });
  if (valorAprovadoNum !== null) currencyCells.push({ r: summaryRowIdx, c: 6 });

  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
    { s: { r: summaryRowIdx, c: 0 }, e: { r: summaryRowIdx, c: 1 } },
    { s: { r: summaryRowIdx, c: 2 }, e: { r: summaryRowIdx, c: 3 } }
  ];

  // Largura automática com folga (+5 caracteres, mínimo 14 e máximo 45)
  const cols = Array.from({ length: 8 }, (_, cIdx) => {
    let maior = 0;
    for (let r = 3; r < aoa.length; r++) {
      // Pula células fundidas de resumo onde o texto ocupa 2 colunas (A:B e C:D)
      if (r === summaryRowIdx && (cIdx === 0 || cIdx === 1 || cIdx === 2 || cIdx === 3)) {
        if (cIdx === 0 || cIdx === 2) {
          const valMerged = aoa[r][cIdx];
          if (valMerged != null) {
            const metade = Math.ceil(String(valMerged).length / 2);
            if (metade > maior) maior = metade;
          }
        }
        continue;
      }
      const val = aoa[r][cIdx];
      if (val === null || val === undefined || val === '') continue;
      const txt = typeof val === 'number'
        ? `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : String(val);
      if (txt.length > maior) maior = txt.length;
    }
    const largura = Math.min(45, Math.max(14, maior + 5));
    return { wch: largura };
  });

  // Alturas de linha (!rows)
  const rows = [];
  rows[0] = { hpt: 28 };
  rows[1] = { hpt: 22 };
  rows[2] = { hpt: 12 };
  rows[3] = { hpt: 24 };
  dataRowsMeta.forEach(dm => {
    const linhasDesc = Math.max(1, Math.ceil((dm.descLen || 1) / Math.max(12, cols[1].wch - 3)));
    const linhasCond = Math.max(1, Math.ceil((dm.condLen || 1) / Math.max(12, cols[5].wch - 3)));
    const maxLinhas = Math.min(4, Math.max(linhasDesc, linhasCond));
    rows[dm.r] = { hpt: maxLinhas > 1 ? Math.max(22, maxLinhas * 15 + 6) : 22 };
  });
  rows[breatherSummaryIdx] = { hpt: 12 };
  rows[summaryRowIdx] = { hpt: 26 };

  return {
    aoa,
    cols,
    rows,
    merges,
    currencyCells,
    linkCells,
    dataRowsMeta,
    summaryRowIdx,
    valorAprovadoNum,
    tituloCompleto
  };
}

function aplicarEstiloAbaOrcamentoXlsx(XLSX, ws, dados) {
  const NUM_FMT_BRL = '"R$" #,##0.00';
  const makeBorder = rgb => ({
    top: { style: 'thin', color: { rgb } },
    bottom: { style: 'thin', color: { rgb } },
    left: { style: 'thin', color: { rgb } },
    right: { style: 'thin', color: { rgb } }
  });
  const ensureCell = (r, c) => {
    const ref = XLSX.utils.encode_cell({ r, c });
    if (!ws[ref]) ws[ref] = { t: 's', v: '' };
    return ws[ref];
  };

  ws['!cols'] = dados.cols;
  ws['!rows'] = dados.rows;
  ws['!merges'] = dados.merges;

  // 1. Linha 1 (Título) — Fundo #1E293B, texto branco #FFFFFF, negrito, tamanho 14
  for (let c = 0; c < 8; c++) {
    const cell = ensureCell(0, c);
    cell.s = {
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: 'FFFFFF' } },
      fill: { patternType: 'solid', fgColor: { rgb: '1E293B' } },
      alignment: { horizontal: 'left', vertical: 'center', indent: 1 }
    };
  }

  // 2. Linha 2 (Metadados) — Fundo #F1F5F9, texto grafite #334155, tamanho 10
  for (let c = 0; c < 8; c++) {
    const cell = ensureCell(1, c);
    cell.s = {
      font: { name: 'Calibri', sz: 10, color: { rgb: '334155' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F9' } },
      alignment: { horizontal: 'left', vertical: 'center', indent: 1 },
      border: { bottom: { style: 'thin', color: { rgb: 'CBD5E1' } } }
    };
  }

  // 3. Linha 4 (Cabeçalho da Tabela Comparativa) — Fundo #0F172A, texto branco negrito, bordas #CBD5E1
  const headerBorder = makeBorder('CBD5E1');
  for (let c = 0; c < 8; c++) {
    const cell = ensureCell(3, c);
    const ehCentral = c === 2 || c === 3 || c === 4 || c === 6 || c === 7;
    cell.s = {
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
      fill: { patternType: 'solid', fgColor: { rgb: '0F172A' } },
      alignment: { horizontal: ehCentral ? 'center' : 'left', vertical: 'center' },
      border: headerBorder
    };
  }

  // 4. Linhas de Dados (a partir da Linha 5) — Zebra striping + Destaque do vencedor
  const dataBorder = makeBorder('E2E8F0');
  dados.dataRowsMeta.forEach(dm => {
    const bgHex = dm.isWinner ? 'ECFDF5' : (dm.zebraOdd ? 'F8FAFC' : 'FFFFFF');
    for (let c = 0; c < 8; c++) {
      const cell = ensureCell(dm.r, c);
      let horizontal = 'left';
      if (c === 2 || c === 7) horizontal = 'center';
      else if (c === 3 || c === 4) horizontal = 'right';
      else if (c === 6) horizontal = dm.hasLink ? 'left' : 'center';

      const wrapText = c === 1 || c === 5;
      const isHighlightCol = dm.isWinner && (c === 4 || c === 7);
      const isLinkCell = c === 6 && dm.hasLink;
      const isEmptyLink = c === 6 && !dm.hasLink;

      let fontColor = '1E293B';
      let bold = false;
      let underline = false;

      if (isLinkCell) {
        fontColor = '2563EB';
        underline = true;
      } else if (isEmptyLink) {
        fontColor = '64748B';
      } else if (isHighlightCol) {
        fontColor = '065F46';
        bold = true;
      } else if (dm.isWinner && c === 0) {
        fontColor = '065F46';
        bold = true;
      }

      const style = {
        font: { name: 'Calibri', sz: 10, bold, underline, color: { rgb: fontColor } },
        fill: { patternType: 'solid', fgColor: { rgb: bgHex } },
        alignment: { horizontal, vertical: 'center', wrapText },
        border: dataBorder
      };

      if ((c === 3 || c === 4) && typeof cell.v === 'number') {
        cell.t = 'n';
        cell.z = NUM_FMT_BRL;
        style.numFmt = NUM_FMT_BRL;
      }

      cell.s = style;
    }
  });

  // Links clicáveis (cell.l)
  dados.linkCells.forEach(({ r, c, url }) => {
    const ref = XLSX.utils.encode_cell({ r, c });
    if (ws[ref] && url) {
      ws[ref].l = { Target: url, Tooltip: 'Abrir link de compra' };
    }
  });

  // 5. Linha de Resumo ao Final da Tabela — Fundo âmbar #FEF3C7, texto negrito #78350F
  const summaryBorder = makeBorder('F59E0B');
  for (let c = 0; c < 8; c++) {
    const cell = ensureCell(dados.summaryRowIdx, c);
    let horizontal = 'left';
    if (c === 2 || c === 3 || c === 4 || c === 5) horizontal = 'right';
    else if (c === 6) horizontal = (typeof cell.v === 'number') ? 'right' : 'center';
    else if (c === 7) horizontal = 'center';

    const style = {
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '78350F' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'FEF3C7' } },
      alignment: { horizontal, vertical: 'center' },
      border: summaryBorder
    };

    if ((c === 4 || c === 6) && typeof cell.v === 'number') {
      cell.t = 'n';
      cell.z = NUM_FMT_BRL;
      style.numFmt = NUM_FMT_BRL;
    }

    cell.s = style;
  }
}

async function exportarOrcamentosHistoricoXlsx(idsOpt) {
  const conjunto = idsOpt
    ? new Set(Array.isArray(idsOpt) ? idsOpt : [...idsOpt])
    : (typeof orcHistSelecionados !== 'undefined' && orcHistSelecionados instanceof Set ? orcHistSelecionados : new Set());

  const selecionados = (S.orcHist || []).filter(h => h && conjunto.has(h.id));
  if (!selecionados.length) {
    toast('Selecione ao menos um orçamento no histórico para exportar.');
    return false;
  }

  const dataHojeIso = typeof iso === 'function' ? iso(new Date()) : hoje;
  const nomeArquivo = `Orcamentos_Consolidados_${dataHojeIso}.xlsx`;
  const nomesUsados = new Set();

  if (typeof window !== 'undefined' && window.XLSX && window.XLSX.utils) {
    try {
      toast(`Gerando planilha estilizada com ${selecionados.length} aba(s)...`);
      const XLSX = window.XLSX;
      const wb = XLSX.utils.book_new();
      wb.Props = {
        Title: 'Orçamentos Consolidados — ARGOS OPS',
        Author: 'ARGOS OPS',
        CreatedDate: new Date()
      };

      selecionados.forEach(h => {
        const dados = montarDadosAbaOrcamentoHist(h);
        const nomeAba = sanitizarNomeAbaExcel(dados.tituloCompleto, nomesUsados);
        const ws = XLSX.utils.aoa_to_sheet(dados.aoa);
        aplicarEstiloAbaOrcamentoXlsx(XLSX, ws, dados);
        XLSX.utils.book_append_sheet(wb, ws, nomeAba);
      });

      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const ok = await salvarArquivo(
        nomeArquivo,
        new Uint8Array(wbout),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      if (ok) toast(`✓ Planilha exportada com ${selecionados.length} aba(s)!`);
      return ok;
    } catch (err) {
      console.error('Erro ao exportar planilha consolidada via xlsx-js-style:', err);
      toast('Erro ao gerar a planilha consolidada.');
      return false;
    }
  }

  // Fallback seguro caso xlsx-js-style (CDN) esteja indisponível, utilizando ExcelJS se presente
  if (typeof window !== 'undefined' && window.ExcelJS) {
    try {
      toast(`Gerando planilha com ${selecionados.length} aba(s)...`);
      const wb = new window.ExcelJS.Workbook();
      wb.creator = 'ARGOS OPS';
      wb.created = new Date();
      selecionados.forEach(h => {
        const dados = montarDadosAbaOrcamentoHist(h);
        const nomeAba = sanitizarNomeAbaExcel(dados.tituloCompleto, nomesUsados);
        const ws = wb.addWorksheet(nomeAba);
        dados.aoa.forEach(linha => ws.addRow(linha));
        dados.merges.forEach(m => ws.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1));
        dados.rows.forEach((rInfo, idx) => {
          if (rInfo && rInfo.hpt) ws.getRow(idx + 1).height = rInfo.hpt;
        });
        dados.currencyCells.forEach(({ r, c }) => {
          const cell = ws.getRow(r + 1).getCell(c + 1);
          if (typeof cell.value === 'number') cell.numFmt = '"R$" #,##0.00';
        });
        ws.columns = dados.cols.map(col => ({ width: col.wch }));
      });
      const buffer = await wb.xlsx.writeBuffer();
      const ok = await salvarArquivo(
        nomeArquivo,
        new Uint8Array(buffer),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      if (ok) toast(`✓ Planilha exportada com ${selecionados.length} aba(s)!`);
      return ok;
    } catch (err) {
      console.error('Erro no fallback ExcelJS:', err);
    }
  }

  toast('Biblioteca de exportação (.xlsx) não carregou. Verifique a conexão e tente novamente.');
  return false;
}

function orcCopy() {
  const modo = orcModo();
  const itens = S.orc.itens || [];
  if (!itens.length) return toast('Nada para copiar.');

  if (modo === 'pedido_fornecedor') {
    const forn = S.orc.fornecedor || 'Fornecedor';
    let txt = `*ARGOS OPS • PEDIDO DE COMPRA — ${forn}${S.orc.titulo ? ' (' + S.orc.titulo + ')' : ''} — ${br(S.orc.data || hoje)}*\n`;
    if (S.orc.categoria) txt += `▪ Categoria: ${S.orc.categoria}\n`;
    if (S.orc.link) txt += `↗ Link: ${S.orc.link}\n`;
    if (S.orc.obs) txt += `▪ Obs: ${S.orc.obs}\n`;
    txt += '\n';
    itens.forEach((i, idx) => {
      const q = orcItemQtd(i);
      const un = (i.un || 'un').trim();
      const vu = num(i.valorUnd);
      txt += `${idx + 1}. *${i.nome || 'Item'}* — ${q} ${un} x ${brl(vu)} = *${brl(q * vu)}*\n`;
    });
    txt += `\n*Valor Total do Pedido:* ${brl(orcTotalReferencia(S.orc))}`;
    copy(txt);
    return;
  }

  let txt = `*ARGOS OPS • COTAÇÃO - ${S.orc.titulo || 'Cotação'} (${br(S.orc.data || hoje)})*\n`;
  if (S.orc.categoria) txt += `▪ Categoria: ${S.orc.categoria}\n`;
  if (S.orc.qtdTotal) txt += `▪ Quantidade: ${S.orc.qtdTotal}${S.orc.unidade ? ' ' + S.orc.unidade : ''}\n`;
  txt += '\n';
  itens.forEach((i, idx) => {
    txt += `${idx + 1}. *${i.forn || 'Fornecedor'}*\n`;
    txt += `   • Sem frete: ${brl(itemPrecoSemFrete(i))} | Frete: ${brl(itemFrete(i))}\n`;
    txt += `   • Total: *${brl(itemTotal(i))}* | Status: ${i.status}\n`;
    if (i.link || i.obs) txt += `   • Link: ${i.link || i.obs}\n`;
    txt += '\n';
  });
  copy(txt);
}

function renderSwitchModoOrcamento(modo = orcModo()) {
  const ehPedido = modo === 'pedido_fornecedor';
  return `
    <div class="orc-mode-switcher" role="tablist" aria-label="Tipo de cotação">
      <button type="button" class="orc-mode-btn ${!ehPedido ? 'active' : ''}" data-act="orc_set_modo" data-modo="comparativo_fornecedores" role="tab" aria-selected="${!ehPedido}">
        <span class="orc-mode-title">1 Item • Vários Fornecedores</span>
        <span class="orc-mode-sub">Comparar o mesmo item entre fornecedores e destacar o menor preço</span>
      </button>
      <button type="button" class="orc-mode-btn ${ehPedido ? 'active' : ''}" data-act="orc_set_modo" data-modo="pedido_fornecedor" role="tab" aria-selected="${ehPedido}">
        <span class="orc-mode-title">Vários Itens • 1 Fornecedor</span>
        <span class="orc-mode-sub">Montar lista de compras com vários itens, quantidades e soma do pedido</span>
      </button>
    </div>
  `;
}

function viewOrc() {
  const modo = orcModo();
  modoOrcamentoAtual = modo;
  const ehPedido = modo === 'pedido_fornecedor';
  const termosBusca = typeof getBuscaTermos === 'function' ? getBuscaTermos() : [];
  const itens = S.orc.itens || [];
  const menorValor = !ehPedido && itens.length ? Math.min(...itens.map(itemTotal)) : 0;
  const maiorValor = itens.length ? Math.max(...itens.map(i => orcItemSubtotal(i, modo))) : 0;
  const qtdTotal = num(S.orc.qtdTotal);
  const totalPedidoAtual = ehPedido ? orcTotalReferencia(S.orc) : 0;
  const comparacaoAtiva = !!(cotacaoBaseComparacao && cotacaoBaseComparacao.modo === modo);

  const slideControls = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:8px;">
      <div style="display:flex; gap:6px;">
        <button class="b ${orcSlideAtivo === 0 ? 'p' : ''}" data-act="orc_ir_slide" data-s="0">Tabela de Cotação</button>
        <button class="b ${orcSlideAtivo === 1 ? 'p' : ''}" data-act="orc_ir_slide" data-s="1">Comparativo & Histórico</button>
      </div>
      <div class="slide-nav-group">
        <button class="b arrow-icon-btn nav-prev" data-act="orc_passar_slide" data-dir="-1" ${orcSlideAtivo === 0 ? 'disabled' : ''} title="Tela anterior (Slide 1)" aria-label="Slide anterior">
          ${typeof icoSeta === 'function' ? icoSeta('left', 16) : '◀'}
        </button>
        <span class="slide-nav-count">${orcSlideAtivo + 1} / 2</span>
        <button class="b arrow-icon-btn nav-next" data-act="orc_passar_slide" data-dir="1" ${orcSlideAtivo === 1 ? 'disabled' : ''} title="Próxima tela (Slide 2)" aria-label="Próximo slide">
          ${typeof icoSeta === 'function' ? icoSeta('right', 16) : '▶'}
        </button>
      </div>
    </div>
  `;

  // Seletor reutilizável de Modo de Cotação (exibido em ambas as sub-abas)
  const seletorModoHtml = renderSwitchModoOrcamento(modo);

  const resumoComparacaoHtml = `
    <div id="orcComparacaoResumo" class="orc-cmp-summary" style="display:${comparacaoAtiva ? 'flex' : 'none'};">
      ${comparacaoAtiva ? orcResumoComparacaoInnerHtml(modo) : ''}
    </div>
  `;

  const favFornecedores = typeof getPresetList === 'function' ? getPresetList('orcamentos', 'fornecedores') : [];
  const catOrcList = typeof getPresetList === 'function' ? getPresetList('orcamentos', 'categorias') : [];
  const unOrcList = typeof getPresetList === 'function' ? getPresetList('orcamentos', 'unidades') : [];
  const optPreset = (list, sel, ph, vazio = true) => typeof renderPresetSelectOptions === 'function'
    ? renderPresetSelectOptions(list, sel, ph, vazio)
    : (vazio ? `<option value="">${esc(ph)}</option>` : '') + list.map(v => {
        const val = typeof v === 'string' ? v : (v && v.nome ? v.nome : '');
        return `<option value="${esc(val)}" ${norm(val) === norm(sel) ? 'selected' : ''}>${esc(val)}</option>`;
      }).join('');
  const orcGear = (sub, title) => typeof presetGearBtn === 'function' ? presetGearBtn('orcamentos', sub, '\u2699\uFE0E', title) : '';
  const datalistFornecedores = `
    <datalist id="listaFornecedoresFavoritos">
      ${favFornecedores.map(f => {
        const nomeF = typeof f === 'string' ? f : (f && f.nome ? f.nome : '');
        return `<option value="${esc(nomeF)}"></option>`;
      }).join('')}
    </datalist>
  `;

  let slide1 = '';

  if (ehPedido) {
    // --- MODO: VÁRIOS ITENS • 1 FORNECEDOR ---
    const linkFornecedor = (S.orc.link || '').trim();
    const linkFornecedorSeguro = typeof safeHttpUrl === 'function' ? safeHttpUrl(linkFornecedor) : '';
    const domFornecedor = extrairDominio(linkFornecedorSeguro);
    const unPadraoForm = unOrcList.includes('un') ? 'un' : (unOrcList[0] || 'un');
    const itensExibidos = termosBusca.length
      ? itens.filter(i => matchBusca(`${i.nome || ''} ${i.un || ''} ${i.status || ''} ${S.orc.fornecedor || ''} ${S.orc.titulo || ''} ${S.orc.categoria || ''}`, termosBusca))
      : itens;

    const linhasPedido = itensExibidos.map(i => {
      const sub = orcItemSubtotal(i, modo);
      const cmpHtml = orcBadgeComparacaoHtml(i, modo, qtdTotal);
      const idEsc = esc(i.id);
      return `
        <tr style="border-bottom:1px solid var(--bd);">
          <td style="padding:10px 8px; min-width:210px;">
            <input class="obs" style="margin:0; width:100%;" data-act="orcf" data-id="${idEsc}" data-f="nome" value="${esc(i.nome || '')}" placeholder="Nome do item">
            <div id="ocmp-${idEsc}" class="orc-cmp-slot">${cmpHtml}</div>
          </td>
          <td style="padding:10px 8px; width:100px;">
            <input class="obs" style="margin:0; width:82px; text-align:right;" data-act="orcf" data-id="${idEsc}" data-f="qtd" value="${esc(i.qtd ?? '1')}" placeholder="1">
          </td>
          <td style="padding:10px 8px; width:100px;">
            <select class="obs" style="margin:0; width:88px; padding:4px 6px;" data-act="orcf_sel" data-id="${idEsc}" data-f="un" title="Unidade de medida">
              ${optPreset(unOrcList, i.un || 'un', 'Unid.', false)}
            </select>
          </td>
          <td style="padding:10px 8px; width:130px;">
            <input class="obs" style="margin:0; width:110px; text-align:right;" data-act="orcf" data-id="${idEsc}" data-f="valorUnd" value="${esc(i.valorUnd ?? '')}" placeholder="0,00">
          </td>
          <td style="padding:10px 8px; font-weight:700; text-align:right; font-variant-numeric:tabular-nums;" id="os-${idEsc}">
            ${brl(sub)}
          </td>
          <td style="padding:10px 8px; text-align:right; width:56px;">
            <button class="b danger" data-act="del_orcitem" data-id="${idEsc}" style="font-size:11px; padding:3px 7px;" title="Remover item">✕</button>
          </td>
        </tr>
      `;
    }).join('');

    slide1 = `
      <div style="flex: 0 0 100%; min-width: 100%;">
        ${datalistFornecedores}
        <div class="card" style="margin-bottom:14px;">
          <h2>Tipo e Dados do Pedido</h2>
          ${seletorModoHtml}
          <div class="orc-header-grid" style="margin-top:14px;">
            <div class="field-group">
              <label class="field-label" for="orcFornecedorPresetSelect">Fornecedor Favorito</label>
              <div class="preset-field-wrap">
                <select id="orcFornecedorPresetSelect" title="Selecionar Fornecedor Favorito (preenche nome e link automaticamente)" aria-label="Fornecedor Favorito">
                  <option value="">Fornecedor favorito...</option>
                  ${favFornecedores.map((f, idx) => {
                    const nomeF = typeof f === 'string' ? f : (f && f.nome ? f.nome : '');
                    const linkF = (f && typeof f === 'object' && f.link) ? f.link : '';
                    const sel = norm(S.orc.fornecedor || '') === norm(nomeF);
                    return `<option value="${idx}" ${sel ? 'selected' : ''}>${esc(nomeF)}${linkF ? ' ↗' : ''}</option>`;
                  }).join('')}
                </select>
                ${orcGear('fornecedores', 'Gerenciar Fornecedores Favoritos')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">Fornecedor / Loja</label>
              <input data-orc="fornecedor" list="listaFornecedoresFavoritos" placeholder="Ex: Kalunga, Amazon" value="${esc(S.orc.fornecedor || '')}">
            </div>
            <div class="field-group">
              <label class="field-label">Título / Referência</label>
              <input data-orc="titulo" placeholder="Ex: Material de Escritório" value="${esc(S.orc.titulo || '')}">
            </div>
            <div class="field-group">
              <label class="field-label">Categoria / Centro de Custo</label>
              <div class="preset-field-wrap">
                <select data-orc="categoria" aria-label="Categoria ou Centro de Custo" title="Categoria / Centro de Custo">
                  ${optPreset(catOrcList, S.orc.categoria || '', 'Categoria / Centro de Custo...', true)}
                </select>
                ${orcGear('categorias', 'Gerenciar Categorias / Centros de Custo')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">Data</label>
              <input data-orc="data" type="date" value="${esc(S.orc.data || hoje)}">
            </div>
            <div class="field-group span-2-desktop">
              <label class="field-label" for="orc_linkFornecedor">Link de compra do fornecedor / carrinho</label>
              <div class="input-link-wrapper">
                <input id="orc_linkFornecedor" data-orc="link" placeholder="URL do carrinho ou loja" value="${esc(linkFornecedor)}">
                <button type="button" class="b" data-act="encurtar_link_pedido" title="Encurta o link e limpa parâmetros de rastreio" style="font-size:11.5px; padding:4px 9px;"><span class="ui-glyph" aria-hidden="true">✂\uFE0E</span> Encurtar</button>
                ${linkFornecedorSeguro ? `<a href="${esc(linkFornecedorSeguro)}" target="_blank" rel="noopener noreferrer" class="btn-link-produto" title="${esc(linkFornecedorSeguro)}"><span class="ui-glyph" aria-hidden="true">↗</span> ${esc(domFornecedor)}</a>` : ''}
              </div>
            </div>
            <div class="field-group span-2-desktop">
              <label class="field-label">Observação</label>
              <input data-orc="obs" placeholder="Prazo, frete, forma de pagamento..." value="${esc(S.orc.obs || '')}">
            </div>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <h2>Adicionar Item ao Pedido</h2>
          <form data-form="orc_pedido_item" id="formNovoItemPedido" class="form-grid-compact" style="margin-bottom:0;">
            <div class="field-group span-2-desktop">
              <label class="field-label" for="ped_nomeItem">Nome do item *</label>
              <input name="nome" id="ped_nomeItem" placeholder="Ex: Resma A4, Marcador Quadro, Pilha AA" required>
            </div>
            <div class="field-group">
              <label class="field-label" for="ped_qtdItem">Quantidade *</label>
              <input name="qtd" id="ped_qtdItem" placeholder="Qtd." value="1" required>
            </div>
            <div class="field-group">
              <label class="field-label" for="ped_unItem">Unidade</label>
              <div class="preset-field-wrap">
                <select name="un" id="ped_unItem" aria-label="Unidade de medida" title="Unidade de Medida">
                  ${optPreset(unOrcList, unPadraoForm, 'Unid.', false)}
                </select>
                ${orcGear('unidades', 'Gerenciar Unidades de Medida')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label" for="ped_valorUnd">Valor Unitário (R$) *</label>
              <input name="valorUnd" id="ped_valorUnd" placeholder="0,00" required>
            </div>
            <div class="form-actions-cell">
              <button class="b p" style="white-space:nowrap;">+ Adicionar item</button>
            </div>
          </form>
        </div>

        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
            <h2>Itens do Pedido (${termosBusca.length ? `${itensExibidos.length} de ${itens.length}` : itens.length})</h2>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="b" data-act="orccopy"><span class="ui-glyph" aria-hidden="true">≡</span> Copiar Pedido</button>
              <button class="b" data-act="orcxlsx" title="Exportar lista do pedido em planilha Excel (.xlsx)"><span class="ui-glyph" aria-hidden="true">⇩</span> Exportar Planilha</button>
              <button class="b p" data-act="orcsalvarhist"><span class="ui-glyph" aria-hidden="true">⇩</span> Arquivar no Histórico</button>
              <button class="b danger" data-act="orcnovo"><span class="ui-glyph" aria-hidden="true">✕</span> Limpar</button>
            </div>
          </div>

          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px; text-align:left;">
              <thead>
                <tr style="border-bottom:2px solid var(--bd); color:var(--mu);">
                  <th style="padding:8px;">Nome do Item</th>
                  <th style="padding:8px; text-align:right;">Qtd.</th>
                  <th style="padding:8px;"><span style="display:inline-flex; align-items:center; gap:6px;">Unid. ${orcGear('unidades', 'Gerenciar Unidades de Medida')}</span></th>
                  <th style="padding:8px; text-align:right;">Valor Unitário</th>
                  <th style="padding:8px; text-align:right;">Subtotal</th>
                  <th style="padding:8px; text-align:right;">Ações</th>
                </tr>
              </thead>
              <tbody>
                ${linhasPedido || (termosBusca.length && itens.length
                  ? '<tr><td colspan="6" class="empty">Nenhum item encontrado neste filtro.</td></tr>'
                  : '<tr><td colspan="6" class="empty">Nenhum item adicionado ao pedido ainda. Use o formulário acima para começar.</td></tr>')}
              </tbody>
            </table>
          </div>

          <div class="orc-pedido-total-bar">
            <span class="mu">Valor Total do Pedido (${itens.length} ${itens.length === 1 ? 'item' : 'itens'})</span>
            <b id="orcPedidoTotal" class="orc-pedido-total-val">${brl(totalPedidoAtual)}</b>
          </div>

          ${resumoComparacaoHtml}
        </div>
        ${orcFooterHistoricoFornecedorHtml(S.orc.fornecedor, false)}
      </div>
    `;
  } else {
    // --- MODO: 1 ITEM • VÁRIOS FORNECEDORES (PADRÃO) ---
    const itensExibidos = termosBusca.length
      ? itens.filter(i => matchBusca(`${i.forn || ''} ${i.nome || ''} ${i.obs || ''} ${i.link || ''} ${i.status || ''} ${S.orc.titulo || ''} ${S.orc.categoria || ''}`, termosBusca))
      : itens;
    const tabelaLinhas = itensExibidos.map(i => {
      const vTot = itemTotal(i);
      const vUnd = (i.valorUnd !== undefined && i.valorUnd !== '') ? num(i.valorUnd) : (qtdTotal > 0 ? (itemPrecoSemFrete(i) / qtdTotal) : 0);
      const ehMenor = (vTot === menorValor && menorValor > 0);
      const urlCompra = (i.link || i.obs || '').trim();
      const urlCompraSegura = typeof safeHttpUrl === 'function' ? safeHttpUrl(urlCompra) : '';
      const dom = extrairDominio(urlCompraSegura);
      const cmpHtml = orcBadgeComparacaoHtml(i, modo, qtdTotal);
      const idEsc = esc(i.id);
      const linkHtml = urlCompraSegura
        ? `<a href="${esc(urlCompraSegura)}" target="_blank" rel="noopener noreferrer" class="btn-link-produto" title="${esc(urlCompraSegura)}"><span class="ui-glyph" aria-hidden="true">↗</span> ${esc(dom)}</a>`
        : (urlCompra && !/^\s*(javascript|data|vbscript|file):/i.test(urlCompra)
            ? `<span class="mu" style="font-size:12px;" title="${esc(urlCompra)}">${esc(urlCompra)}</span>`
            : '<span class="mu" style="font-size:12px;">—</span>');

      return `
        <tr style="border-bottom:1px solid var(--bd);">
          <td style="padding:10px 8px; font-weight:600;">
            <div>
              ${esc(i.forn || '—')}
              <span id="ob-${idEsc}" class="pill o" style="font-size:10px; margin-left:4px; display:${ehMenor ? 'inline-block' : 'none'};">★ Menor Preço</span>
            </div>
            <div id="ocmp-${idEsc}" class="orc-cmp-slot">${cmpHtml}</div>
          </td>
          <td style="padding:10px 8px;">
            <input class="obs" style="margin:0; width:100px; text-align:right;" data-act="orcf" data-id="${idEsc}" data-f="precoSemFrete" value="${esc(i.precoSemFrete ?? i.preco ?? '')}">
          </td>
          <td style="padding:10px 8px;">
            <input class="obs" style="margin:0; width:80px; text-align:right;" data-act="orcf" data-id="${idEsc}" data-f="frete" value="${esc(i.frete ?? '')}">
          </td>
          <td style="padding:10px 8px; font-weight:700; text-align:right;" id="ot-${idEsc}">
            ${brl(vTot)}
          </td>
          <td style="padding:10px 8px; text-align:right;" id="ou-${idEsc}">
            ${vUnd > 0 ? brl(vUnd) : '—'}
          </td>
          <td style="padding:10px 8px; text-align:center;">
            ${linkHtml}
          </td>
          <td style="padding:10px 8px;">
            <select data-act="orcs" data-id="${idEsc}" style="font-size:12px; padding:4px 6px;">
              ${ORC_ST.map(st => `<option value="${st}" ${i.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </td>
          <td style="padding:10px 8px; text-align:right; white-space:nowrap;">
            ${i.forn ? `<button class="b ${norm(orcFornHistorico) === norm(i.forn) ? 'p' : ''}" data-act="orc_ver_hist_forn" data-forn="${esc(i.forn)}" style="font-size:11px; padding:3px 7px; margin-right:4px;" title="Ver histórico de preços deste fornecedor"><span class="ui-glyph" aria-hidden="true">◷</span></button>` : ''}
            <button class="b danger" data-act="del_orcitem" data-id="${idEsc}" style="font-size:11px; padding:3px 7px;">✕</button>
          </td>
        </tr>
      `;
    }).join('');

    slide1 = `
      <div style="flex: 0 0 100%; min-width: 100%;">
        ${datalistFornecedores}
        <div class="card" style="margin-bottom:14px;">
          <h2>Tipo e Dados da Cotação</h2>
          ${seletorModoHtml}
          <div class="orc-header-grid" style="margin-top:14px; margin-bottom:0;">
            <div class="field-group span-2-desktop">
              <label class="field-label">Título da Cotação</label>
              <input data-orc="titulo" placeholder="Ex: Folhas A4, Pilhas, Canetas" value="${esc(S.orc.titulo || '')}">
            </div>
            <div class="field-group">
              <label class="field-label">Categoria / Centro de Custo</label>
              <div class="preset-field-wrap">
                <select data-orc="categoria" aria-label="Categoria ou Centro de Custo" title="Categoria / Centro de Custo">
                  ${optPreset(catOrcList, S.orc.categoria || '', 'Categoria / Centro de Custo...', true)}
                </select>
                ${orcGear('categorias', 'Gerenciar Categorias / Centros de Custo')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">Qtd. Total</label>
              <input data-orc="qtdTotal" placeholder="Qtd. Total" value="${esc(S.orc.qtdTotal || '')}" title="Usada para calcular o valor por unidade">
            </div>
            <div class="field-group">
              <label class="field-label">Unidade</label>
              <div class="preset-field-wrap">
                <select data-orc="unidade" aria-label="Unidade de medida" title="Unidade de Medida">
                  ${optPreset(unOrcList, S.orc.unidade || '', 'Unid...', true)}
                </select>
                ${orcGear('unidades', 'Gerenciar Unidades de Medida')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">Data</label>
              <input data-orc="data" type="date" value="${esc(S.orc.data || hoje)}">
            </div>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <h2>Novo Fornecedor</h2>
          <form data-form="orcitem" id="formNovoFornecedor" class="form-grid-compact" style="margin-bottom:0;">
            <div class="field-group">
              <label class="field-label" for="orcComparativoFavSelect">Fornecedor Favorito</label>
              <div class="preset-field-wrap">
                <select id="orcComparativoFavSelect" title="Preencher fornecedor e link favoritos" aria-label="Fornecedor Favorito">
                  <option value="">Favorito...</option>
                  ${favFornecedores.map((f, idx) => {
                    const nomeF = typeof f === 'string' ? f : (f && f.nome ? f.nome : '');
                    const linkF = (f && typeof f === 'object' && f.link) ? f.link : '';
                    return `<option value="${idx}">${esc(nomeF)}${linkF ? ' ↗' : ''}</option>`;
                  }).join('')}
                </select>
                ${orcGear('fornecedores', 'Gerenciar Fornecedores Favoritos')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label" for="cad_fornNome">Nome do Fornecedor / Loja *</label>
              <input name="forn" id="cad_fornNome" list="listaFornecedoresFavoritos" placeholder="Ex: Kalunga, Mercado Livre" required>
            </div>
            <div class="field-group">
              <label class="field-label" for="cad_precoSemFrete">Preço sem frete (R$) *</label>
              <input name="precoSemFrete" id="cad_precoSemFrete" placeholder="0,00" required>
            </div>
            <div class="field-group">
              <label class="field-label">Frete (R$)</label>
              <input name="frete" placeholder="0,00">
            </div>
            <div class="field-group">
              <label class="field-label" for="cad_valorUnd">Valor Unitário</label>
              <input name="valorUnd" id="cad_valorUnd" placeholder="Automático" title="Calculado automaticamente se preenchida a quantidade total">
            </div>
            <div class="field-group span-2-desktop">
              <label class="field-label" for="cad_linkCompra">Link de compra (URL)</label>
              <div class="input-link-wrapper">
                <input name="link" id="cad_linkCompra" placeholder="URL do produto">
                <button type="button" class="b" data-act="encurtar_link_form" title="Encurta o link e limpa parâmetros de rastreio" style="font-size:11.5px; padding:4px 9px;"><span class="ui-glyph" aria-hidden="true">✂\uFE0E</span> Encurtar</button>
              </div>
            </div>
            <div class="form-actions-cell">
              <button class="b p" style="white-space:nowrap;">+ Inserir Fornecedor</button>
            </div>
          </form>
        </div>

        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
            <h2>Tabela de Valores (${termosBusca.length ? `${itensExibidos.length} de ${itens.length}` : itens.length})</h2>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="b" data-act="orccopy"><span class="ui-glyph" aria-hidden="true">≡</span> Copiar Cotação</button>
              <button class="b" data-act="orcxlsx" title="Gerar planilha Excel (.xlsx) formatada com KPIs, fórmulas e destaque do melhor preço"><span class="ui-glyph" aria-hidden="true">⇩</span> Exportar Planilha</button>
              <button class="b p" data-act="orcsalvarhist"><span class="ui-glyph" aria-hidden="true">⇩</span> Arquivar no Histórico</button>
              <button class="b danger" data-act="orcnovo"><span class="ui-glyph" aria-hidden="true">✕</span> Limpar</button>
            </div>
          </div>

          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px; text-align:left;">
              <thead>
                <tr style="border-bottom:2px solid var(--bd); color:var(--mu);">
                  <th style="padding:8px;">Fornecedor</th>
                  <th style="padding:8px; text-align:right;">Sem Frete</th>
                  <th style="padding:8px; text-align:right;">Frete</th>
                  <th style="padding:8px; text-align:right;">Total</th>
                  <th style="padding:8px; text-align:right;">Und.</th>
                  <th style="padding:8px; text-align:center;">Link</th>
                  <th style="padding:8px;">Status</th>
                  <th style="padding:8px; text-align:right;">Ações</th>
                </tr>
              </thead>
              <tbody>
                ${tabelaLinhas || (termosBusca.length && itens.length
                  ? '<tr><td colspan="8" class="empty">Nenhum fornecedor encontrado neste filtro.</td></tr>'
                  : '<tr><td colspan="8" class="empty">Nenhum fornecedor cadastrado nesta cotação.</td></tr>')}
              </tbody>
            </table>
          </div>

          ${resumoComparacaoHtml}
        </div>
        ${orcFornHistorico ? orcFooterHistoricoFornecedorHtml(orcFornHistorico, true) : ''}
      </div>
    `;
  }

  // --- SLIDE 2: Comparativo Gráfico de Barras & Linha do Tempo Histórica ---

  // 1. Gráfico de Barras Comparativo da Cotação/Pedido Atual
  let grafBarrasHtml = '';
  if (itens.length > 0) {
    if (ehPedido) {
      const ordenados = [...itens].sort((a, b) => orcItemSubtotal(b, modo) - orcItemSubtotal(a, modo));
      grafBarrasHtml = ordenados.map(i => {
        const sub = orcItemSubtotal(i, modo);
        const pctLargura = maiorValor > 0 ? Math.max(8, Math.round((sub / maiorValor) * 100)) : 0;
        const pesoPct = totalPedidoAtual > 0 ? Math.round((sub / totalPedidoAtual) * 100) : 0;
        return `
          <div style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; font-size:13px;">
              <div>
                <b>${esc(i.nome || 'Item')}</b>
                <span class="mu" style="font-size:11.5px; margin-left:6px;">(${orcItemQtd(i)} ${esc(i.un || 'un')} x ${brl(num(i.valorUnd))})</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="pill b" style="font-size:10px;">${pesoPct}% do pedido</span>
                <b style="font-variant-numeric: tabular-nums;">${brl(sub)}</b>
              </div>
            </div>
            <div style="width:100%; height:12px; background:var(--bd); border-radius:999px; overflow:hidden;">
              <div style="width:${pctLargura}%; height:100%; background:var(--ac); border-radius:999px; transition:width 0.4s ease;"></div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      const ordenados = [...itens].sort((a, b) => itemTotal(a) - itemTotal(b));
      grafBarrasHtml = ordenados.map(i => {
        const vTot = itemTotal(i);
        const ehMenor = (vTot === menorValor && menorValor > 0);
        const pctLargura = maiorValor > 0 ? Math.max(8, Math.round((vTot / maiorValor) * 100)) : 0;
        const difPct = (menorValor > 0 && vTot > menorValor) 
          ? `+${Math.round(((vTot - menorValor) / menorValor) * 100)}%` 
          : (ehMenor ? '★ Melhor Preço' : '');

        return `
          <div style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; font-size:13px;">
              <div>
                <b>${esc(i.forn || 'Fornecedor')}</b>
                ${ehMenor ? '<span class="pill o" style="font-size:10px; margin-left:6px;">★ Menor Valor</span>' : ''}
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                ${difPct && !ehMenor ? `<span class="pill w" style="font-size:10px;">${difPct}</span>` : ''}
                <b style="font-variant-numeric: tabular-nums;">${brl(vTot)}</b>
              </div>
            </div>
            <div style="width:100%; height:12px; background:var(--bd); border-radius:999px; overflow:hidden;">
              <div style="width:${pctLargura}%; height:100%; background:${ehMenor ? 'var(--ok)' : 'var(--ac)'}; border-radius:999px; transition:width 0.4s ease;"></div>
            </div>
          </div>
        `;
      }).join('');
    }
  } else {
    grafBarrasHtml = `<div class="empty">${ehPedido ? 'Adicione itens ao pedido para visualizar a distribuição de custos.' : 'Adicione fornecedores na tabela para visualizar o gráfico comparativo de preços.'}</div>`;
  }

  // 2. Gráfico e Histórico de Variação por Produto / Título (respeita filtro visual se aplicado)
  const { todoHist, filtroHist, qtdComparativo, qtdPedido, histExibidos } = orcHistObterVisiveis();

  // Remove da seleção IDs de orçamentos que não existem mais no histórico
  if (typeof orcHistSelecionados !== 'undefined' && orcHistSelecionados instanceof Set) {
    const idsValidos = new Set(todoHist.map(h => h && h.id).filter(Boolean));
    [...orcHistSelecionados].forEach(selId => {
      if (!idsValidos.has(selId)) orcHistSelecionados.delete(selId);
    });
  }

  const produtosDisponiveis = [...new Set(histExibidos.map(h => (h.titulo || '').trim()).filter(Boolean))].sort();
  const prodAtivo = (prodFiltroHist && produtosDisponiveis.some(p => norm(p) === norm(prodFiltroHist)))
    ? (produtosDisponiveis.find(p => norm(p) === norm(prodFiltroHist)) || prodFiltroHist)
    : (produtosDisponiveis[0] || '');
  prodFiltroHist = prodAtivo;

  const historicoFiltrado = histExibidos.filter(h => !prodAtivo || norm(h.titulo) === norm(prodAtivo));
  historicoFiltrado.sort((a, b) => (a.data || '').localeCompare(b.data || ''));

  let linhaDoTempoHtml = '';
  if (historicoFiltrado.length > 1) {
    let ultimoRef = null;
    linhaDoTempoHtml = historicoFiltrado.map(h => {
      const mHist = orcModo(h);
      const valRef = orcTotalReferencia(h);
      let varStr = '—';
      let pillClass = 'mu';

      if (ultimoRef !== null && ultimoRef > 0 && valRef > 0) {
        const diff = Math.round(((valRef - ultimoRef) / ultimoRef) * 100);
        if (diff > 0) {
          varStr = `${typeof icoSeta === 'function' ? icoSeta('trend-up', 12) : '▲'} +${diff}%`;
          pillClass = 'e';
        } else if (diff < 0) {
          varStr = `${typeof icoSeta === 'function' ? icoSeta('trend-down', 12) : '▼'} ${diff}%`;
          pillClass = 'o';
        } else {
          varStr = '= 0%';
          pillClass = 'b';
        }
      }
      ultimoRef = valRef;

      const subDesc = mHist === 'pedido_fornecedor'
        ? `${(h.itens || []).length} item(ns) • ${esc(h.fornecedor || 'Pedido único')}`
        : `${h.qtdItens || (h.itens || []).length} fornecedores comparados`;

      return `
        <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 10px; border-bottom:1px solid var(--bd);">
          <div>
            <b>${br(h.data)}</b> — <span class="mu">${esc(h.titulo)}</span>
            <div class="mu" style="font-size:11.5px;">${subDesc}</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="pill ${pillClass}" style="font-size:11px;">${varStr}</span>
            <b style="font-size:14px; font-variant-numeric: tabular-nums;">${brl(valRef)}</b>
          </div>
        </div>
      `;
    }).join('');
  } else if (historicoFiltrado.length === 1) {
    linhaDoTempoHtml = `<div class="empty">Apenas 1 cotação arquivada para "${esc(prodAtivo)}". Arquive novas cotações nos próximos meses para ver a linha do tempo de variação percentual.</div>`;
  } else {
    linhaDoTempoHtml = '<div class="empty">Nenhuma cotação arquivada para comparar variações históricas neste filtro.</div>';
  }

  // 3. Lista Completa de Arquivos (com pesquisa em tempo real por título/fornecedor + filtro de visualização)
  const { countTxt, rotuloFiltro, barraSelecaoHtml, historicoListaCards, temBuscaHist } = orcHistRenderizarSecao(modo);
  const valorBuscaHist = typeof orcHistBusca === 'string' ? orcHistBusca : '';

  const slide2 = `
    <div style="flex: 0 0 100%; min-width: 100%;">
      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h2 style="margin:0;">${ehPedido ? 'Distribuição de Custos do Pedido' : 'Comparativo de Preços dos Fornecedores'}</h2>
            <span class="pill b" style="font-size:11px;">${ehPedido ? 'Vários Itens • 1 Fornecedor' : '1 Item • Vários Fornecedores'}</span>
          </div>
          <button class="b" data-act="orc_ir_slide" data-s="0" style="font-size:12px; padding:5px 10px;" title="Voltar para edição da tabela"><span class="ui-glyph" aria-hidden="true">◂</span> Voltar para Tabela</button>
        </div>
        <div class="mu" style="margin-bottom:12px;">${ehPedido ? `Composição do pedido ativo (${esc(S.orc.fornecedor || S.orc.titulo || 'Pedido atual')}):` : `Gráfico de barras da cotação ativa (${esc(S.orc.titulo || 'Item atual')}):`}</div>
        ${grafBarrasHtml}
      </div>

      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
          <h2>Linha do Tempo & Variação Histórica</h2>
          ${produtosDisponiveis.length ? `
            <select id="filtroProdGraf" style="font-size:12.5px; padding:4px 8px;">
              ${produtosDisponiveis.map(p => `<option value="${esc(p)}" ${p === prodAtivo ? 'selected' : ''}>${esc(p)}</option>`).join('')}
            </select>
          ` : ''}
        </div>
        <div class="mu" style="margin-bottom:10px;">Acompanhe como o valor de referência variou ao longo do tempo:</div>
        <div style="max-height:220px; overflow-y:auto; border:1px solid var(--bd); border-radius:8px;">
          ${linhaDoTempoHtml}
        </div>
      </div>

      <div class="card">
        <div class="orc-hist-head-row">
          <h2 id="orcHistCountTitle" style="margin:0;">${esc(countTxt)}</h2>
          <div class="orc-hist-search-wrap">
            <span class="orc-hist-search-icon ui-glyph" aria-hidden="true">⌕</span>
            <input type="search" id="orcHistBuscaInput" class="orc-hist-search-input" value="${esc(valorBuscaHist)}" placeholder="Pesquisar por título ou fornecedor..." autocomplete="off" aria-label="Pesquisar no histórico de orçamentos por título ou fornecedor">
            <button type="button" id="btnLimparOrcHistBusca" class="orc-hist-search-clear" data-act="limpar_orc_hist_busca" title="Limpar pesquisa" aria-label="Limpar pesquisa" style="display:${temBuscaHist ? 'inline-flex' : 'none'};">✕</button>
          </div>
        </div>
        <div class="orc-hist-filter-wrap">
          <div class="orc-hist-filter-caption">
            <span class="orc-hist-filter-badge"><span class="ui-glyph" aria-hidden="true">⌕</span> Filtro de visualização do histórico</span>
            <span>Mostra apenas os arquivos do formato escolhido (não altera o modo da cotação em edição).</span>
          </div>
          <div class="orc-hist-filter-bar" role="tablist" aria-label="Filtrar cotações arquivadas por formato">
            <button type="button" class="orc-hist-filter-btn ${filtroHist === 'todos' ? 'active' : ''}" data-act="orc_set_filtro_hist_modo" data-v="todos" role="tab" aria-selected="${filtroHist === 'todos'}">
              Todos (${todoHist.length})
            </button>
            <button type="button" class="orc-hist-filter-btn ${filtroHist === 'comparativo_fornecedores' ? 'active' : ''}" data-act="orc_set_filtro_hist_modo" data-v="comparativo_fornecedores" role="tab" aria-selected="${filtroHist === 'comparativo_fornecedores'}">
              1 Item / Vários Fornecedores (${qtdComparativo})
            </button>
            <button type="button" class="orc-hist-filter-btn ${filtroHist === 'pedido_fornecedor' ? 'active' : ''}" data-act="orc_set_filtro_hist_modo" data-v="pedido_fornecedor" role="tab" aria-selected="${filtroHist === 'pedido_fornecedor'}">
              Vários Itens / 1 Fornecedor (${qtdPedido})
            </button>
          </div>
        </div>
        <div class="mu" style="margin-bottom:10px;">
          Exibindo: <b>${rotuloFiltro}</b>. Marque os orçamentos desejados para exportar em planilha única (.xlsx) ou clique em <b>"Carregar na Tela"</b> para comparar reajustes:
        </div>
        <div id="orcHistBulkSlot">${barraSelecaoHtml}</div>
        <div id="orcHistCardsList" class="orc-hist-cards-list">
          ${historicoListaCards}
        </div>
      </div>
    </div>
  `;

  return `
    ${slideControls}
    <div id="orcCarrosselViewport">
      <div id="orcCarrosselTrack" style="transform: translateX(-${orcSlideAtivo * 100}%); transition: transform 0.28s ease;">
        ${slide1}
        ${slide2}
      </div>
    </div>
  `;
}

if (typeof PriusBus !== 'undefined') {
  PriusBus.register('orcamento', ['core']);
}