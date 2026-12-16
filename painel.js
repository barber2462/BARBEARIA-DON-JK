'use strict';
// Recursos compartilhados com a agenda. Todo conteúdo vindo da API entra como texto.
const tzJK = 'America/Manaus';
const hojeJK = () => new Date().toLocaleDateString('sv-SE', { timeZone: tzJK });
const diaJK = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: tzJK });
const dataBR = (d) => d.split('-').reverse().join('/');
const quando = (d) =>
    new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: tzJK });
const centavos = (v) => Math.round(Number(v || 0) * 100);
const reais = (v) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v / 100);
const valorBR = (v) => reais(centavos(v));
const meios = ['Pix', 'Dinheiro', 'Débito', 'Crédito'];
const soma = (itens, fn) => itens.reduce((s, r) => s + fn(r), 0);
const donoJK = () => usuarioAtual?.cargo === 'proprietario';
const temp = (tipo, t, classe = '') => {
    const el = document.createElement(tipo);
    el.className = classe;
    if (t !== undefined) el.textContent = t;
    return el;
};
function acaoJK(rotulo, fn, tipo = 'sec') {
    const btn = temp('button', rotulo, tipo);
    btn.type = 'button';
    btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            await fn(btn);
        } catch (e) {
            if (e.status === 401) mostrarLogin();
            else alert(e.message);
        } finally {
            btn.disabled = false;
        }
    });
    return btn;
}
function tabelaJK(cab, linhas, vazio = 'Nenhum registro neste período.') {
    if (!linhas.length) return temp('p', vazio, 'vazio');
    const box = temp('div', undefined, 'rolar'),
        t = temp('table'),
        tr = t.createTHead().insertRow();
    cab.forEach((h) => tr.append(temp('th', h)));
    const body = t.createTBody();
    for (const linha of linhas) {
        const row = body.insertRow();
        linha.forEach((v, i) => {
            const cel = row.insertCell();
            cel.dataset.titulo = cab[i];
            if (v instanceof Node) cel.append(v);
            else cel.textContent = v ?? '—';
        });
    }
    box.append(t);
    return box;
}
function cardsJK(conteudo) {
    const box = temp('div', undefined, 'indicadores');
    for (const [nome, valor, classe, sub] of conteudo) {
        const c = temp('div', undefined, 'indicador ' + (classe || ''));
        c.append(temp('span', nome), temp('strong', valor));
        if (sub) c.append(temp('small', sub));
        box.append(c);
    }
    return box;
}
function csvJK(nome, linhas) {
    const cel = (v) => {
        let t = String(v ?? '').replace(/[\r\n\t]/g, ' ');
        if (/^\s*[=+@-]/.test(t)) t = "'" + t;
        return '"' + t.replaceAll('"', '""') + '"';
    };
    const blob = new Blob(['\ufeff' + linhas.map((l) => l.map(cel).join(';')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
    });
    const link = temp('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'JK-' + nome + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

function dialogoPagamento(titulo, valor, pendente = false, vale = false) {
    return new Promise((resolve) => {
        const d = temp('dialog');
        d.innerHTML = `<form><h2></h2><strong class="quantia"></strong>
            <label>Forma de pagamento<select required></select></label>
            <label hidden>Código do vale<input maxlength="50" autocomplete="off"></label>
            <p class="hint"></p><div class="acoes"><button type="button" class="sec">Voltar</button>
            <button type="submit">Confirmar</button></div></form>`;
        const f = d.querySelector('form'),
            sel = f.querySelector('select'),
            c = f.querySelector('input');
        f.querySelector('h2').textContent = titulo;
        f.querySelector('strong').textContent = valorBR(valor);
        sel.add(new Option('Selecione', ''));
        meios.forEach((x) => sel.add(new Option(x, x)));
        if (vale) sel.add(new Option('Vale-presente', 'Vale-presente'));
        if (pendente) sel.add(new Option('Receber depois', 'pendente'));
        sel.onchange = () => {
            c.required = sel.value === 'Vale-presente';
            c.parentElement.hidden = !c.required;
            f.querySelector('p').textContent =
                sel.value === 'pendente'
                    ? 'A comissão será gerada. O caixa ficará sem entrada até o recebimento.'
                    : c.required
                      ? 'O caixa já registrou a venda do vale. O resgate não gera outra entrada.'
                      : 'Confirme somente se o pagamento já ocorreu. O sistema não movimenta dinheiro.';
        };
        sel.onchange();
        let dados = null;
        f.onsubmit = (e) => {
            e.preventDefault();
            dados = { forma: sel.value, codigo: c.value.trim() };
            d.close();
        };
        f.querySelector('button').onclick = () => d.close();
        d.onclose = () => {
            d.remove();
            resolve(dados);
        };
        document.body.append(d);
        d.showModal();
    });
}
function botaoReceber(item, atualizar) {
    return acaoJK('Registrar recebimento', async () => {
        const d = await dialogoPagamento('Recebimento #' + item.id, item.valor, false, true);
        if (!d) return;
        await api('/api/financeiro/receber/' + item.id, 'POST', d);
        await atualizar();
    });
}

function datasJK(tipo, base = hojeJK()) {
    const d = new Date(base + 'T12:00:00Z');
    if (tipo === 'Semana') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    if (tipo === 'Mês') d.setUTCDate(1);
    const ini = d.toISOString().slice(0, 10);
    if (tipo === 'Semana') d.setUTCDate(d.getUTCDate() + 6);
    if (tipo === 'Mês') d.setUTCMonth(d.getUTCMonth() + 1, 0);
    return [ini, d.toISOString().slice(0, 10)];
}
function periodoJK(raiz, modo) {
    const filtros = temp('form', undefined, 'filtros');
    filtros.innerHTML = `<div class="atalhos"></div>
        <label>De<input type="date" required name="inicio"></label>
        <label>Até<input type="date" required name="fim"></label>
        <button>Consultar</button>`;
    const aviso = temp('p', '', 'aviso'),
        saida = temp('div');
    aviso.setAttribute('role', 'status');
    raiz.append(filtros, aviso, saida);
    const { inicio, fim } = filtros.elements;
    const atalhos = filtros.querySelector('.atalhos');
    let versao = 0;
    async function carregar() {
        const vez = ++versao;
        const intervalo = new URLSearchParams({ inicio: inicio.value, fim: fim.value });
        const nome = inicio.value + '-a-' + fim.value;
        saida.replaceChildren();
        aviso.textContent = 'Consultando…';
        try {
            const dados = await api(
                '/api/' + (modo === 'Comissoes' ? 'comissoes' : 'financeiro') + '?' + intervalo,
            );
            if (!saida.isConnected || vez !== versao) return;
            aviso.textContent = '';
            if (modo === 'Comissoes') renderComissoes(saida, dados, carregar, nome);
            else renderCaixa(saida, dados, carregar, nome, modo === 'Relatorios');
        } catch (e) {
            if (vez !== versao || !raiz.isConnected) return;
            aviso.textContent = e.message;
            if (e.status === 401) mostrarLogin();
        }
    }
    const marcar = (tipo) => {
        [inicio.value, fim.value] = datasJK(tipo);
        for (const b of atalhos.children) b.setAttribute('aria-pressed', String(b.textContent === tipo));
        return carregar();
    };
    for (const tipo of ['Hoje', 'Semana', 'Mês']) atalhos.append(acaoJK(tipo, () => marcar(tipo)));
    filtros.oninput = () => {
        ++versao;
        for (const b of atalhos.children) b.setAttribute('aria-pressed', 'false');
        saida.replaceChildren();
        aviso.textContent = 'Clique em Consultar para aplicar o período.';
    };
    filtros.onsubmit = (e) => {
        e.preventDefault();
        carregar();
    };
    marcar('Mês');
}
function renderComissoes(el, lista, atualizar, nome) {
    const filtros = temp('div', undefined, 'acoes');
    const prof = temp('select'),
        sit = temp('select'),
        out = temp('div');
    prof.setAttribute('aria-label', 'Profissional');
    sit.setAttribute('aria-label', 'Situação');
    prof.add(new Option('Todos os profissionais', ''));
    for (const [k, v] of new Map(lista.map((r) => [r.funcionario_id, r.profissional])))
        prof.add(new Option(v, k));
    ['Todas as situações', 'Pendentes', 'Pagas', 'Sem repasse'].forEach((v, i) =>
        sit.add(new Option(v, i)),
    );
    if (donoJK()) filtros.append(prof);
    filtros.append(sit);
    el.append(
        temp(
            'p',
            'Período pela data em que a comissão foi gerada. A saída no caixa usa a data do pagamento.',
            'hint',
        ),
        filtros,
        out,
    );
    if (donoJK() && lista.some((x) => !x.pago && /\bteste\b/i.test(x.profissional))) {
        const aviso = temp(
            'p',
            'Há um profissional com nome de teste. Confira os atendimentos antes de registrar um repasse. ',
            'aviso-config',
        );
        aviso.append(acaoJK('Revisar testes', () => abrirModulo('Configuracoes')));
        el.insertBefore(aviso, filtros);
    }
    const pintar = () => {
        const itens = lista.filter(
            (r) =>
                (!prof.value || +prof.value === r.funcionario_id) &&
                (+sit.value === 0 || +sit.value === (r.pago ? 2 : centavos(r.valor) ? 1 : 3)),
        );
        const total = soma(itens, (r) => centavos(r.valor)),
            pago = soma(itens, (r) => (r.pago ? centavos(r.valor) : 0));
        out.replaceChildren(
            cardsJK([
                [donoJK() ? 'A repassar' : 'A receber', reais(total - pago), 'ouro'],
                [donoJK() ? 'Já pagas' : 'Recebidas', reais(pago), 'positivo'],
                ['Geradas', reais(total)],
            ]),
        );
        const cab = [
            'Gerada em',
            'Profissional',
            'Atendimento',
            'Base',
            'Comissão',
            'Situação',
            'Pagamento',
        ];
        const linhas = itens.map((r) => [
            quando(r.criado_em),
            r.profissional,
            '#' + r.agendamento_id + ' · ' + r.servico,
            valorBR(r.base),
            valorBR(r.valor),
            r.pago ? 'Paga' : centavos(r.valor) ? 'Pendente' : 'Sem repasse',
            r.pago
                ? [r.forma_pagamento, r.pago_em && quando(r.pago_em)].filter(Boolean).join(' · ') ||
                  'Anterior'
                : '—',
        ]);
        out.append(acaoJK('Baixar CSV', () => csvJK('comissoes-' + nome, [cab, ...linhas])));
        out.append(
            tabelaJK(
                donoJK() ? [...cab, 'Ação'] : cab,
                linhas.map((l, i) => {
                    if (!donoJK()) return l;
                    const r = itens[i];
                    const btn = acaoJK('Registrar pagamento', async () => {
                        const d = await dialogoPagamento(
                            'Repasse a ' + r.profissional + ' · #' + r.agendamento_id,
                            r.valor,
                        );
                        if (!d) return;
                        await api('/api/comissoes/' + r.id + '/pagar', 'POST', d);
                        await atualizar();
                    });
                    return [...l, !r.pago && centavos(r.valor) ? btn : '—'];
                }),
            ),
        );
    };
    prof.onchange = sit.onchange = pintar;
    pintar();
}
function formularioLancamento(atualizar) {
    const grupo = temp('details', undefined, 'lancamento');
    grupo.innerHTML = `<summary>Novo lançamento</summary><form class="filtros">
        <label>Tipo<select name="tipo"><option value="despesa">Despesa</option><option value="receita">Receita avulsa</option></select></label>
        <label>Descrição<input name="descricao" required maxlength="180" placeholder="Ex. Material de limpeza"></label>
        <label>Valor (R$)<input name="valor" required inputmode="decimal" placeholder="0,00"></label>
        <label>Forma<select name="forma" required><option value="">Selecione</option></select></label>
        <button>Registrar</button></form><p class="hint">Lançamento com a data de hoje. Registre os cortes pela agenda para evitar duplicidade.</p></details>`;
    const f = grupo.querySelector('form');
    let chave = crypto.randomUUID();
    f.oninput = () => {
        chave = crypto.randomUUID();
    };
    meios.forEach((x) => f.elements.forma.add(new Option(x, x)));
    f.onsubmit = async (e) => {
        e.preventDefault();
        const btn = f.querySelector('button');
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            await api('/api/financeiro/lancamentos', 'POST', {
                ...Object.fromEntries(new FormData(f)),
                chave,
            });
            await atualizar();
        } catch (err) {
            alert(err.message);
        } finally {
            btn.disabled = false;
        }
    };
    return grupo;
}

function renderCaixa(el, d, atualizar, nome, relatorio) {
    const mov = d.movimentos,
        serv = d.atendimentos;
    const entrada = (r) => (r.tipo === 'receita' ? centavos(r.valor) : 0);
    const saida = (r) => (r.tipo === 'despesa' ? centavos(r.valor) : 0);
    const rec = soma(mov, entrada),
        des = soma(mov, saida);
    const com = soma(mov, (r) => (r.origem === 'comissao' ? saida(r) : 0));
    const bruto = soma(serv, (r) => centavos(r.valor));
    const sem = serv.filter((r) => !r.forma);
    const saldo = centavos(d.anterior) + rec - des;
    const topo = cardsJK([
        ['Entradas', reais(rec), 'positivo', 'Recebimentos no período'],
        ['Saídas', reais(des), 'negativo', 'Inclui ' + reais(com) + ' em repasses'],
        ['Resultado de caixa', reais(rec - des), '', 'Entradas menos saídas'],
        ['Saldo final', reais(saldo), 'ouro', 'Anterior de ' + valorBR(d.anterior)],
    ]);
    el.append(topo);
    if (!relatorio) el.append(formularioLancamento(atualizar));
    const div = temp('div', undefined, 'dupla');
    const esquerdo = temp('section'),
        direito = temp('section');
    div.append(esquerdo, direito);
    const metodos = Array.from(
        new Set([...meios, ...mov.map((r) => r.forma_pagamento || 'Não informado')]),
    );
    const agrupar = (lista, fn) => {
        const g = new Map();
        for (const r of lista) {
            const k = fn(r);
            if (!g.has(k)) g.set(k, []);
            g.get(k).push(r);
        }
        return g;
    };
    const porForma = metodos.map((m) => {
        const lote = mov.filter((r) => (r.forma_pagamento || 'Não informado') === m);
        return [m, reais(soma(lote, entrada)), reais(soma(lote, saida))];
    });
    esquerdo.append(
        temp('h3', 'Formas de pagamento'),
        tabelaJK(['Forma', 'Entradas', 'Saídas'], porForma),
    );
    direito.append(temp('h3', 'Serviços concluídos'));
    const cm = soma(serv, (r) => centavos(r.comissao)),
        pend = soma(serv, (r) => (r.pago ? 0 : centavos(r.comissao)));
    const info = [
        ['Atendimentos', serv.length],
        ['Valor dos serviços', reais(bruto)],
        ['Comissões geradas', reais(cm)],
        ['Ainda a repassar', reais(pend)],
        ['Sem registro de recebimento', reais(soma(sem, (r) => centavos(r.valor)))],
    ];
    const dl = temp('dl');
    for (const [chave, valor] of info) dl.append(temp('dt', chave), temp('dd', valor));
    direito.append(dl);
    el.append(div);
    const colMov = ['Data', 'Descrição', 'Forma', 'Entrada', 'Saída', 'Operador'];
    const linhas = mov.map((r) => [
        quando(r.criado_em),
        r.descricao + (r.estornado_por ? ' (estornado)' : ''),
        r.forma_pagamento || '—',
        r.tipo === 'receita' ? valorBR(r.valor) : '—',
        r.tipo === 'despesa' ? valorBR(r.valor) : '—',
        r.operador || '—',
    ]);
    const csvMov = mov.map((r, i) => [
        ...linhas[i].slice(0, 3),
        String(entrada(r) / 100).replace('.', ','),
        String(saida(r) / 100).replace('.', ','),
        linhas[i][5],
    ]);
    const cabAt = ['Data', 'Atendimento', 'Profissional', 'Serviço', 'Valor', 'Recebimento'];
    const linAt = (s) => [
        quando(s.data),
        '#' + s.id,
        s.profissional,
        s.servico,
        valorBR(s.valor),
        s.forma || 'Sem registro',
    ];
    const botoes = temp('div', undefined, 'acoes');
    botoes.append(
        acaoJK('Extrato CSV', () => csvJK('caixa-' + nome, [colMov, ...csvMov])),
        acaoJK('Atendimentos CSV', () => csvJK('servicos-' + nome, [cabAt, ...serv.map(linAt)])),
    );
    if (relatorio) {
        botoes.append(acaoJK('Imprimir ou salvar PDF', () => window.print()));
        el.prepend(
            temp(
                'p',
                'Barbearia Don JK · ' +
                    dataBR(nome.slice(0, 10)) +
                    ' a ' +
                    dataBR(nome.slice(-10)) +
                    ' · Manaus',
                'hint',
            ),
        );
        const prod = [];
        for (const [, grupo] of agrupar(serv, (s) => s.funcionario_id)) {
            const v = soma(grupo, (s) => centavos(s.valor)),
                cc = soma(grupo, (s) => centavos(s.comissao));
            prod.push([grupo[0].profissional, grupo.length, reais(v), reais(cc), reais(v - cc)]);
        }
        el.append(
            temp('h3', 'Produção por profissional'),
            tabelaJK(['Profissional', 'Concluídos', 'Serviços', 'Comissões', 'Após comissão'], prod),
        );
        const serie = temp('div'),
            selecao = temp('select');
        selecao.setAttribute('aria-label', 'Agrupar resultados');
        ['Dia', 'Semana', 'Mês'].forEach((x) => selecao.add(new Option('Por ' + x.toLowerCase(), x)));
        const agrupamento = () => {
            const grupo = new Map();
            for (const r of [...mov, ...serv]) {
                const k = datasJK(selecao.value, diaJK(r.criado_em || r.data))[0];
                if (!grupo.has(k)) grupo.set(k, [0, 0, 0]);
                const v = grupo.get(k);
                v[0] += entrada(r);
                v[1] += saida(r);
                v[2] += r.tipo ? 0 : centavos(r.valor);
            }
            const filas = [...grupo.keys()].sort().map((k) => {
                const [e, s, v] = grupo.get(k);
                return [dataBR(k), reais(v), reais(e), reais(s), reais(e - s)];
            });
            serie.replaceChildren(
                tabelaJK(['Início', 'Serviços', 'Entradas', 'Saídas', 'Resultado'], filas),
            );
        };
        selecao.onchange = agrupamento;
        agrupamento();
        el.append(
            temp('h3', 'Evolução no período'),
            selecao,
            serie,
            temp(
                'p',
                'Os totais consideram os dias selecionados. A semana começa na segunda. O resultado de caixa usa os pagamentos registrados e não inclui valores pendentes.',
                'hint',
            ),
        );
        el.append(temp('h3', 'Atendimentos'), tabelaJK(cabAt, serv.map(linAt)));
    } else if (sem.length) {
        el.append(
            temp('h3', 'Conferir recebimentos · ' + sem.length),
            temp(
                'p',
                'Confira também os testes e atendimentos antigos. Registre apenas valores realmente recebidos. A entrada será lançada hoje.',
                'hint',
            ),
            tabelaJK(
                [...cabAt.slice(0, -1), 'Ação'],
                sem.map((s) => [...linAt(s).slice(0, -1), botaoReceber(s, atualizar)]),
            ),
        );
    }
    el.append(
        temp('h3', 'Extrato do caixa'),
        botoes,
        tabelaJK(
            relatorio ? colMov : [...colMov, 'Ação'],
            linhas.map((l, i) => {
                if (relatorio) return l;
                const r = mov[i];
                return [
                    ...l,
                    r.origem === 'manual' && !r.estornado_por
                        ? acaoJK('Estornar', async () => {
                              if (
                                  !confirm(
                                      'Registrar o estorno de ' +
                                          valorBR(r.valor) +
                                          ' hoje? O original continuará no extrato.',
                                  )
                              )
                                  return;
                              await api('/api/financeiro/lancamentos/' + r.id + '/estornar', 'POST', {});
                              await atualizar();
                          })
                        : '—',
                ];
            }),
        ),
    );
}
async function gestorVales(el) {
    const [vales, serv] = await Promise.all([api('/api/financeiro/vales'), api('/api/servicos')]);
    const f = temp('form', undefined, 'filtros');
    f.innerHTML = `<label>Comprador<input required maxlength="150" name="comprador"></label>
        <label>Presenteado<input required maxlength="150" name="presenteado"></label>
        <label>Serviço<select name="servico" required></select></label>
        <label>Validade<input type="date" name="validade" required></label>
        <button>Emitir vale</button>`;
    f.elements.validade.min = hojeJK();
    f.elements.servico.add(new Option('Selecione', ''));
    serv.filter((s) => s.ativo && Number(s.preco) > 0).forEach((s) =>
        f.elements.servico.add(new Option(s.nome + ' · ' + valorBR(s.preco), s.id)),
    );
    let chave = crypto.randomUUID();
    f.oninput = () => {
        chave = crypto.randomUUID();
    };
    f.onsubmit = async (e) => {
        e.preventDefault();
        const b = f.querySelector('button');
        if (b.disabled) return;
        b.disabled = true;
        try {
            const dados = Object.fromEntries(new FormData(f));
            const valor = serv.find((s) => s.id === +dados.servico).preco;
            const pg = await dialogoPagamento('Registrar venda do vale', valor);
            if (!pg) return;
            const v = await api('/api/financeiro/vales', 'POST', { ...dados, ...pg, chave, valor });
            alert('Vale emitido e registrado no caixa. Código ' + v.codigo);
            if (el.isConnected) abrirModulo('Vale-presente');
        } catch (err) {
            alert(err.message);
        } finally {
            b.disabled = false;
        }
    };
    el.append(
        temp(
            'p',
            'O vale cobre um serviço do mesmo valor. Informe o código ao concluir o atendimento. O recebimento entra no caixa na emissão.',
            'hint',
        ),
        f,
        temp('h3', 'Vales emitidos'),
        tabelaJK(
            ['Código', 'Para', 'Comprador', 'Serviço', 'Valor', 'Válido até', 'Situação', 'Ação'],
            vales.map((v) => {
                const btn = temp('div', undefined, 'acoes');
                btn.append(
                    acaoJK('Copiar', async (b) => {
                        await navigator.clipboard.writeText(
                            'Barbearia Don JK · Vale-presente para ' +
                                v.presenteado +
                                ' · ' +
                                v.servico +
                                ' · ' +
                                valorBR(v.valor) +
                                ' · válido até ' +
                                dataBR(v.validade) +
                                ' · Código ' +
                                v.codigo,
                        );
                        b.textContent = 'Copiado';
                    }),
                );
                if (donoJK() && ['disponivel', 'vencido'].includes(v.situacao))
                    btn.append(
                        acaoJK('Reembolso', async () => {
                            const d = await dialogoPagamento(
                                'Cancelar e registrar devolução do vale #' + v.id,
                                v.valor,
                            );
                            if (!d) return;
                            await api('/api/financeiro/vales/' + v.id + '/cancelar', 'POST', d);
                            if (el.isConnected) abrirModulo('Vale-presente');
                        }),
                    );
                return [
                    v.codigo,
                    v.presenteado,
                    v.comprador,
                    v.servico,
                    valorBR(v.valor),
                    dataBR(v.validade),
                    v.situacao === 'disponivel' ? 'Disponível' : v.situacao,
                    btn,
                ];
            }),
            'Nenhum vale emitido.',
        ),
    );
}
async function preferenciasJK(el) {
    const [p, op] = await Promise.all([api('/api/preferencias'), api('/api/preparo')]);
    const prontos = op.equipe.filter((f) => f.minutos > 0);
    const listas = temp('div', undefined, 'acoes');
    listas.append(
        acaoJK('Equipe e horários', () => abrirModulo('Funcionarios')),
        acaoJK('Serviços e combos', () => abrirModulo('Servicos')),
    );
    const estado = temp('p', undefined, 'aviso-config');
    const publicado = (online) => {
        estado.textContent = online
            ? 'Pedidos online abertos. A equipe precisa confirmar cada solicitação.'
            : 'Pedidos online fechados. A agenda interna continua disponível.';
        estado.classList.toggle('liberado', online);
    };
    publicado(
        p.online &&
            prontos.some(
                (f) =>
                    f.selecionado &&
                    op.servicos.some((s) => s.selecionado && f.minutos >= s.duracao_minutos),
            ),
    );
    el.append(
        estado,
        cardsJK([
            ['Profissionais ativos', op.equipe.length, '', 'Sem contas de teste'],
            ['Com horários', prontos.length, '', 'Com turno cadastrado'],
            ['Serviços e combos', op.servicos.length, '', 'Ativos e com preço'],
        ]),
        listas,
        temp('h3', 'Reservas pelo link público'),
    );
    const f = temp('form', undefined, 'preferencias');
    f.innerHTML = `<div class="dados-reserva"><label>Nome da barbearia<input required name="nome" maxlength="100"></label>
        <label>Antecedência em dias<input type="number" name="dias" min="1" max="90" required></label></div>
        <p class="hint">Marque o que deve aparecer para os clientes. A página mostra o primeiro nome do profissional, as vagas, o preço e a duração. Novos cadastros só aparecem depois de selecionados.</p>
        <fieldset><legend>Profissionais</legend><div class="checks"></div></fieldset>
        <fieldset><legend>Serviços e combos</legend><div class="checks"></div></fieldset>
        <p class="hint" id="pendenciaJK"></p>
        <label class="check"><input type="checkbox" name="online"> Aceitar pedidos pelo link público</label>
        <div class="acoes salvar-jk"><button type="submit">Salvar configurações</button><a href="/reservar" target="_blank" rel="noopener">Ver página de reservas</a></div>
        <output role="status"></output>`;
    f.elements.nome.value = p.nome;
    f.elements.dias.value = p.dias;
    f.elements.online.checked = p.online;
    const [listaEquipe, listaServicos] = f.querySelectorAll('.checks');
    function opcao(destino, campo, item, descricao, desabilitado = false) {
        const l = temp('label'),
            c = temp('input');
        c.type = 'checkbox';
        c.name = campo;
        c.value = item.id;
        c.disabled = desabilitado;
        c.checked = item.selecionado && !desabilitado;
        l.append(c, document.createTextNode(descricao));
        destino.append(l);
    }
    op.equipe.forEach((x) =>
        opcao(listaEquipe, 'equipe', x, x.nome + (x.minutos ? '' : ' · sem horário'), !x.minutos),
    );
    op.servicos.forEach((s) =>
        opcao(
            listaServicos,
            'servicos',
            s,
            s.nome + ' · ' + valorBR(s.preco) + ' · ' + s.duracao_minutos + ' min',
        ),
    );
    if (!op.equipe.length)
        listaEquipe.append(temp('p', 'Cadastre um profissional e defina os dias de trabalho.', 'hint'));
    if (!op.servicos.length)
        listaServicos.append(temp('p', 'Cadastre um serviço com preço e duração.', 'hint'));
    function validarSelecao() {
        const dados = new FormData(f);
        const equipe = op.equipe.filter((x) => dados.getAll('equipe').includes(String(x.id)));
        const servicos = op.servicos.filter((x) => dados.getAll('servicos').includes(String(x.id)));
        const pronto =
            equipe.length &&
            servicos.length &&
            equipe.every((x) => servicos.some((s) => s.duracao_minutos <= x.minutos)) &&
            servicos.every((s) => equipe.some((x) => x.minutos >= s.duracao_minutos));
        f.querySelector('#pendenciaJK').textContent = pronto
            ? 'Seleção compatível com os turnos cadastrados.'
            : !servicos.length || !equipe.length
              ? 'Para abrir as reservas, selecione pelo menos um profissional com horário e um serviço.'
              : 'Ajuste os turnos ou a seleção para que a duração de cada serviço caiba em um turno disponível.';
        f.elements.online.disabled = !pronto && !f.elements.online.checked;
        return { equipe: equipe.map((x) => x.id), servicos: servicos.map((x) => x.id) };
    }
    const msg = f.querySelector('output');
    f.onchange = () => {
        msg.textContent = '';
        validarSelecao();
    };
    validarSelecao();
    f.onsubmit = async (e) => {
        e.preventDefault();
        const b = f.querySelector('button');
        b.disabled = true;
        try {
            const salvo = await api('/api/preferencias', 'PUT', {
                nome: f.elements.nome.value,
                dias: +f.elements.dias.value,
                online: f.elements.online.checked,
                ...validarSelecao(),
            });
            publicado(salvo.online);
            msg.textContent = 'Configurações salvas.';
        } catch (e) {
            msg.textContent = e.message;
        } finally {
            b.disabled = false;
        }
    };
    f.querySelector('.salvar-jk').append(
        acaoJK('Copiar link', async () => {
            await navigator.clipboard.writeText(new URL('/reservar', location.origin).href);
            msg.textContent = 'Link copiado.';
        }),
    );
    el.append(f);
    if (op.testes.length) {
        const area = temp('div');
        el.append(
            temp('h3', 'Atendimentos de teste'),
            temp(
                'p',
                'Arquivar retira o atendimento da agenda, dos totais e dos valores a pagar e receber. Você pode restaurá-lo aqui. Nenhum pagamento é feito.',
                'hint',
            ),
            area,
        );
        const listar = () =>
            area.replaceChildren(
                tabelaJK(
                    ['Atendimento', 'Cliente', 'Profissional', 'Comissão', 'Situação', 'Ação'],
                    op.testes.map((t) => [
                        '#' + t.id + ' · ' + t.servico + ' · ' + quando(t.inicio),
                        t.cliente,
                        t.profissional,
                        t.comissao == null ? '—' : valorBR(t.comissao),
                        t.arquivado ? 'Arquivado' : 'Nos registros',
                        acaoJK(t.arquivado ? 'Restaurar' : 'Arquivar teste', async () => {
                            if (
                                !confirm(
                                    (t.arquivado ? 'Restaurar' : 'Arquivar') +
                                        ' o atendimento de teste #' +
                                        t.id +
                                        '?',
                                )
                            )
                                return;
                            await api('/api/preparo/testes/' + t.id, 'PATCH', { arquivar: !t.arquivado });
                            t.arquivado = !t.arquivado;
                            listar();
                        }),
                    ]),
                ),
            );
        listar();
    }
    el.append(
        temp('h3', 'Recuperação de senha'),
        temp(
            'p',
            op.email
                ? 'Configuração de e-mail presente. Para testar a entrega, use “Esqueci minha senha” na tela de entrada.'
                : 'A recuperação por e-mail depende da configuração do remetente, da chave de envio e do endereço do site na hospedagem.',
            'hint',
        ),
    );
    copiaJK(el);

    el.append(
        temp('h3', 'Acesso por perfil'),
        tabelaJK(
            ['Perfil', 'Acesso'],
            [
                ['Proprietário', 'Todos os módulos e registro de repasses.'],
                ['Recepção', 'Agenda, clientes, consulta de serviços, pedidos, vales e recebimentos.'],
                ['Funcionário', 'Apenas a própria agenda, notificações e comissões.'],
            ],
        ),
    );
    el.append(
        temp('h3', 'Aplicativo'),
        temp(
            'p',
            'Use “Instalar aplicativo” no menu do navegador ou “Adicionar à Tela de Início” no celular. O painel precisa de conexão para consultar dados.',
            'hint',
        ),
    );
    if (instaladorJK)
        el.append(
            acaoJK('Instalar aplicativo', async (b) => {
                await instaladorJK.prompt();
                instaladorJK = null;
                b.hidden = true;
            }),
        );
}
function listaPedidos(el, itens) {
    const cab = ['Horário', 'Cliente', 'Telefone', 'Serviço', 'Profissional', 'Situação'];
    el.append(
        tabelaJK(
            cab,
            itens.map((p) => {
                const btn = temp('div', undefined, 'acoes');
                for (const [rotulo, estado] of [
                    ['Confirmar', 'confirmado'],
                    ['Recusar', 'recusado'],
                ]) {
                    btn.append(
                        acaoJK(rotulo, async () => {
                            if (
                                !confirm(
                                    rotulo +
                                        ' o pedido de ' +
                                        p.nome +
                                        ' para ' +
                                        quando(p.inicio) +
                                        '? Avise o cliente pelo telefone.',
                                )
                            )
                                return;
                            await api('/api/pedidos/' + p.id, 'POST', { estado });
                            if (el.isConnected) abrirModulo('Agendamento online');
                        }),
                    );
                }
                return [
                    quando(p.inicio),
                    p.nome,
                    p.telefone,
                    p.servico + ' · ' + valorBR(p.valor),
                    p.profissional,
                    p.estado === 'pendente'
                        ? btn
                        : p.estado + (p.agendamento_id ? ' #' + p.agendamento_id : ''),
                ];
            }),
            'Nenhum pedido para mostrar.',
        ),
    );
}
async function pedidosJK(el) {
    const [p, itens] = await Promise.all([api('/api/preferencias'), api('/api/pedidos')]);
    const link = location.origin + '/reservar';
    el.append(
        temp(
            'p',
            p.online
                ? 'Pedidos abertos · ' + link
                : 'Pedidos públicos fechados. O proprietário pode ativá-los em Configurações.',
            'hint',
        ),
    );
    const botoes = temp('div', undefined, 'acoes');
    if (p.online)
        botoes.append(
            acaoJK('Copiar link', async (b) => {
                await navigator.clipboard.writeText(link);
                b.textContent = 'Copiado';
            }),
            acaoJK('Ver página', () => window.open(link, '_blank', 'noopener')),
        );
    if (donoJK()) botoes.append(acaoJK('Configurar', () => abrirModulo('Configuracoes')));
    botoes.append(acaoJK('Atualizar', () => abrirModulo('Agendamento online')));
    el.append(
        botoes,
        temp('h3', 'Aguardando confirmação'),
        temp(
            'p',
            'O pedido só ocupa o horário depois da confirmação. Avise o cliente por telefone.',
            'hint',
        ),
    );
    listaPedidos(
        el,
        itens.filter((p) => p.estado === 'pendente'),
    );
    el.append(temp('h3', 'Pedidos tratados nos últimos 30 dias'));
    listaPedidos(
        el,
        itens.filter((p) => p.estado !== 'pendente'),
    );
}
async function frenteJK(el, proprio) {
    const campo = temp('input'),
        conteudo = temp('div'),
        acoes = temp('div', undefined, 'acoes');
    campo.type = 'date';
    campo.value = hojeJK();
    campo.setAttribute('aria-label', 'Dia da agenda');
    let vez = 0;
    async function listar() {
        const atual = ++vez;
        conteudo.textContent = 'Carregando…';
        try {
            const itens = await api(
                (proprio ? '/api/minha-agenda' : '/api/agendamentos') + '?data=' + campo.value,
            );
            if (atual !== vez || !el.isConnected) return;
            const cab = ['Início', 'Cliente', 'Serviço', 'Valor', 'Situação'];
            if (!proprio) cab.push('Barbeiro', 'Recebimento');
            conteudo.replaceChildren(
                cardsJK([
                    [
                        'Agendados',
                        itens.filter((r) => ['pendente', 'confirmado'].includes(r.status)).length,
                    ],
                    ['Em atendimento', itens.filter((r) => r.status === 'em_atendimento').length, 'ouro'],
                    ['Concluídos', itens.filter((r) => r.status === 'concluido').length, 'positivo'],
                ]),
                tabelaJK(
                    cab,
                    itens.map((r) => {
                        const linha = [
                            quando(r.inicio).slice(-5),
                            r.cliente,
                            r.servico,
                            valorBR(r.valor),
                            r.status.replaceAll('_', ' '),
                        ];
                        if (!proprio)
                            linha.push(
                                r.funcionario,
                                r.status === 'concluido' ? r.recebimento || botaoReceber(r, listar) : '—',
                            );
                        return linha;
                    }),
                    'Nenhum atendimento nesta data.',
                ),
            );
        } catch (e) {
            if (vez === atual) conteudo.textContent = e.message;
        }
    }
    campo.onchange = listar;
    acoes.append(campo, acaoJK('Atualizar', listar));
    if (!proprio)
        acoes.append(
            acaoJK(
                'Abrir agenda',
                () => {
                    sessionStorage.setItem('jk_agenda_data_' + usuarioAtual.id, campo.value);
                    abrirModulo('Agenda');
                },
                'principal',
            ),
            acaoJK('Pedidos online', () => abrirModulo('Agendamento online')),
        );
    el.append(acoes, conteudo);
    await listar();
}
function abrirGestao(nome) {
    const rotulos = {
        Financeiro: 'Financeiro',
        Comissoes: 'Comissões',
        Relatorios: 'Relatórios',
        Configuracoes: 'Configurações',
        'Vale-presente': 'Vale-presente',
        'Agendamento online': 'Pedidos online',
        Recepcao: 'Recepção',
        Administracao: 'Histórico de atividades',
    };
    if (usuarioAtual.cargo === 'funcionario') rotulos.Agenda = 'Minha agenda';
    if (!Object.hasOwn(rotulos, nome)) return false;
    $('tituloModulo').textContent = rotulos[nome];
    const el = temp('div', undefined, 'gestao');
    $('conteudoModulo').replaceChildren(el);
    if (window.scrollY > 100) window.scrollTo(0, 0);
    const render = async () => {
        if (['Financeiro', 'Comissoes', 'Relatorios'].includes(nome)) return periodoJK(el, nome);
        if (nome === 'Vale-presente') return gestorVales(el);
        if (nome === 'Configuracoes') return preferenciasJK(el);
        if (nome === 'Agendamento online') return pedidosJK(el);
        if (nome === 'Recepcao' || nome === 'Agenda') return frenteJK(el, nome === 'Agenda');
        const itens = await api('/api/atividades');
        el.append(
            tabelaJK(
                ['Data', 'Usuário', 'Atividade'],
                itens.map((r) => [quando(r.criado_em), r.nome, r.acao]),
                'Nenhuma atividade registrada.',
            ),
        );
    };
    render().catch((e) => {
        if (el.isConnected) {
            el.textContent = e.message;
            if (e.status === 401) mostrarLogin();
        }
    });
    return true;
}
let instaladorJK;
window.addEventListener('beforeinstallprompt', (e) => {
    instaladorJK = e;
});
$('menuCel').onclick = () => {
    const b = $('menuCel');
    b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

function copiaJK(el) {
    const d = temp('details'),
        f = temp('form', undefined, 'preferencias');
    d.append(temp('summary', 'Baixar cópia protegida'), f);
    f.innerHTML = `<p class="hint">Inclui dados pessoais, agenda, caixa, comissões, vales, configurações e atividades. A cópia é criptografada neste aparelho. Guarde a frase separada do arquivo. Sem ela não será possível abrir a cópia. O backup completo da hospedagem continua necessário.</p>
    <label>Senha atual do proprietário<input name="senha" required type="password" autocomplete="current-password"></label>
    <label>Frase exclusiva da cópia, com 12 caracteres ou mais<input name="frase" required minlength="12" type="password" autocomplete="new-password"></label>
    <label>Repita a frase<input name="confirmar" required minlength="12" type="password" autocomplete="new-password"></label>
    <button>Baixar arquivo .jk</button> <output role="status"></output>`;
    f.onsubmit = async (e) => {
        e.preventDefault();
        const msg = f.querySelector('output'),
            btn = f.querySelector('button');
        if (btn.disabled) return;
        const { senha, frase, confirmar } = Object.fromEntries(new FormData(f));
        if (frase !== confirmar || frase === senha) {
            msg.textContent =
                'Use uma frase diferente da senha de acesso e repita a mesma frase nos dois campos.';
            return;
        }
        btn.disabled = true;
        try {
            if (!window.crypto?.subtle)
                throw new Error('Abra a página por HTTPS em um navegador atualizado.');
            msg.textContent = 'Preparando a cópia…';
            const { proteger, abrir } = await import('/copia.js');
            const dados = await api('/api/preparo/exportar', 'POST', { senha });
            const blob = await proteger(dados, frase);
            await abrir(new Uint8Array(await blob.arrayBuffer()), frase);
            if (!f.isConnected || !donoJK()) return;
            const link = temp('a');
            link.href = URL.createObjectURL(blob);
            link.download = 'Don-JK-' + hojeJK() + '.jk';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
            f.reset();
            msg.textContent = 'Cópia verificada. Confira os downloads do navegador.';
        } catch (e) {
            msg.textContent = e.message;
        } finally {
            f.elements.senha.value = '';
            btn.disabled = false;
        }
    };
    el.append(temp('h3', 'Cópia dos dados de gestão'), d);
}
