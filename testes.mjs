import { abrir, proteger } from './copia.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as pausa } from 'node:timers/promises';
import pg from 'pg';
import { periodo, forma, dinheiro } from './regras.js';

test('datas de calendário, limites monetários e meios de pagamento', () => {
    for (const v of ['0', -1, '1,234', 'abc', true, '1e1', '100000000']) assert.throws(() => dinheiro(v));
    assert.equal(dinheiro('23,05'), '23.05');
    assert.throws(() => periodo({ inicio: '2026-02-29', fim: '2026-03-01' }));
    assert.throws(() => periodo({ inicio: '2026-01-02', fim: '2026-01-01' }));
    assert.throws(() => periodo({ inicio: '2025-01-01', fim: '2026-02-01' }));
    assert.throws(() => forma('transferência'));
});

const conexao = process.env.TEST_DATABASE_URL;
test('integração HTTP e PostgreSQL em uma base local descartável', { skip: !conexao }, async (t) => {
    const url = new URL(conexao);
    assert.ok(
        ['localhost', '127.0.0.1'].includes(url.hostname) && !url.search,
        'Use PostgreSQL local de testes.',
    );
    const raiz = new pg.Client({ connectionString: conexao });
    await raiz.connect();
    const nome = 'teste_jk_' + randomUUID().replaceAll('-', '');
    await raiz.query('CREATE DATABASE ' + nome);
    url.pathname = '/' + nome;
    const c = new pg.Client({ connectionString: url.href });
    let servidor;
    t.after(async () => {
        if (servidor && servidor.exitCode === null) {
            const fim = once(servidor, 'exit');
            servidor.kill();
            await fim;
        }
        await c.end();
        await raiz.query('DROP DATABASE ' + nome);
        await raiz.end();
    });
    await c.connect();
    const sql = await readFile(new URL('./database.sql', import.meta.url), 'utf8');
    await c.query(sql.split('-- V2.')[0]);
    const senha = randomUUID(),
        porta = 32000 + Math.floor(Math.random() * 12000);
    const origem = 'http://127.0.0.1:' + porta;
    servidor = spawn(process.execPath, ['server.js'], {
        env: {
            ...process.env,
            NODE_ENV: 'test',
            PORT: String(porta),
            DATABASE_URL: url.href,
            SESSION_SECRET: randomUUID(),
            ADMIN_PASSWORD: senha,
            ADMIN_EMAIL: 'dono@jk.test',
            ADMIN_NAME: 'Dono',
        },
        stdio: ['ignore', 'inherit', 'inherit'],
    });
    let pronto = false;
    for (let i = 0; i < 120 && servidor.exitCode === null; i++) {
        try {
            if ((await fetch(origem + '/api/health')).ok) {
                pronto = true;
                break;
            }
        } catch {}
        await pausa(100);
    }
    assert.ok(pronto, 'O servidor não iniciou');
    const q = async (s, v) => (await c.query(s, v)).rows;
    await q(`INSERT INTO usuarios(nome,email,senha_hash,cargo)
        SELECT n,n||'@jk.test',u.senha_hash,perfil FROM usuarios u CROSS JOIN
        (VALUES('barba','funcionario'),('outro','funcionario'),('mesa','recepcao')) AS x(n,perfil)
        WHERE u.cargo='proprietario'`);
    await q(`INSERT INTO funcionarios (usuario_id,nome,comissao) SELECT id,nome,50 FROM usuarios
        WHERE cargo='funcionario' ORDER BY nome`);
    await q(`INSERT INTO clientes(nome) VALUES ('Cliente de teste');
        INSERT INTO servicos(nome,preco,duracao_minutos) VALUES ('Corte',30,15),('Barba',20,20),('Cortesia',0,15);
        INSERT INTO horarios(funcionario_id,dia_semana,hora_inicio,hora_fim)
        SELECT 1,j,'09:00','18:00' FROM generate_series(0,6) j;
        INSERT INTO agendamentos(id,cliente_id,funcionario_id,servico_id,inicio,fim,valor,status)
        SELECT n,1,CASE WHEN n=28 THEN 2 ELSE 1 END,CASE WHEN n=32 THEN 3 ELSE 1 END,
        now()-(n-26)*interval '20 minutes',now()-(n-26)*interval '20 minutes'+interval '15 minutes',
        CASE WHEN n=32 THEN 0 ELSE 30 END,'em_atendimento' FROM generate_series(27,33) n`);
    const [dias] = await q(`SELECT d::text hoje,(d+1)::text amanha,(d-1)::text ontem FROM
        (SELECT (now() AT TIME ZONE 'America/Manaus')::date d) a`);
    const filtro = '?inicio=' + dias.hoje + '&fim=' + dias.hoje;
    const cookies = {};
    async function http(quem, path, body, method = body ? 'POST' : 'GET', esperado = 200) {
        const r = await fetch(origem + '/api/' + path, {
            method,
            headers: { 'Content-Type': 'application/json', Origin: origem, Cookie: cookies[quem] || '' },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (path === 'auth/login') cookies[quem] = r.headers.get('set-cookie')?.split(';')[0];
        const dados = await r.json();
        if (esperado) assert.equal(r.status, esperado, path + ' ' + JSON.stringify(dados).slice(0, 200));
        return esperado ? dados : r.status;
    }
    for (const usuario of ['dono', 'barba', 'outro', 'mesa'])
        await http(usuario, 'auth/login', { email: usuario + '@jk.test', senha });
    const concluir = (n, forma, esperado = 200, codigo) =>
        http(
            'mesa',
            'agendamentos/' + n + '/status',
            { status: 'concluido', forma, codigo },
            'PATCH',
            esperado,
        );
    await t.test('corte de R$ 30 gera uma comissão de R$ 15 e apenas uma receita', async () => {
        await concluir(27, 'Pix');
        await concluir(27, 'Pix', 409);
        const [r] = await http('barba', 'comissoes' + filtro);
        assert.equal(r.valor, '15.00');
        assert.equal(r.pago, false);
        assert.equal((await http('dono', 'financeiro' + filtro)).movimentos.length, 1);
        await concluir(28, 'Dinheiro');
    });
    await t.test('perfis, tentativas de filtrar terceiros e auditoria', async () => {
        await http('anon', 'comissoes' + filtro, null, 'GET', 401);
        await http('mesa', 'financeiro' + filtro, null, 'GET', 403);
        await http('barba', 'atividades', null, 'GET', 403);
        await http('mesa', 'preferencias', { online: true, dias: 30, nome: 'JK' }, 'PUT', 403);
        await http('outro', 'comissoes/1/pagar', { forma: 'Pix' }, 'POST', 403);
        await http('mesa', 'comissoes/1/pagar', { forma: 'Pix' }, 'POST', 403);
        assert.deepEqual(await http('outro', 'comissoes' + filtro + '&funcionario=1'), []);
        assert.equal((await http('barba', 'comissoes' + filtro)).length, 1);
        const a = await http('outro', 'minha-agenda?data=' + dias.hoje);
        assert.ok(a.every((x) => x.id === 28));
        assert.equal((await http('dono', 'comissoes' + filtro)).length, 2);
    });
    await t.test('dois repasses simultâneos geram uma única saída', async () => {
        const pagar = () => http('dono', 'comissoes/1/pagar', { forma: 'Pix' }, 'POST', null);
        assert.deepEqual((await Promise.all([pagar(), pagar()])).sort(), [200, 409]);
        const r = await q("SELECT * FROM financeiro WHERE origem='comissao'");
        assert.equal(r.length, 1);
        assert.equal(r[0].valor, '15.00');
        assert.ok((await http('barba', 'comissoes' + filtro))[0].pago_em);
    });
    await t.test('receber depois, cortesia e reversão em caso de erro', async () => {
        await concluir(29, 'pendente');
        await concluir(30, 'Cheque', 400);
        assert.equal(
            (await q('SELECT status FROM agendamentos WHERE id=30'))[0].status,
            'em_atendimento',
        );
        const receber = () => http('mesa', 'financeiro/receber/29', { forma: 'Crédito' }, 'POST', null);
        assert.deepEqual((await Promise.all([receber(), receber()])).sort(), [200, 409]);
        await concluir(32);
        const d = await http('dono', 'financeiro' + filtro);
        assert.equal(d.atendimentos.find((a) => a.id === 32).forma, 'Cortesia');
        assert.equal(d.movimentos.length, 4);
    });
    await t.test('lançamentos em centavos, estorno único e limite à meia-noite de Manaus', async () => {
        const b = {
            tipo: 'despesa',
            descricao: 'Material',
            valor: '9,90',
            forma: 'Débito',
            chave: randomUUID(),
        };
        const x = await http('dono', 'financeiro/lancamentos', b, 'POST', 201);
        await http('dono', 'financeiro/lancamentos', b, 'POST', 409);
        await http('dono', 'financeiro/lancamentos/' + x.id + '/estornar', {});
        await http('dono', 'financeiro/lancamentos/' + x.id + '/estornar', {}, 'POST', 409);
        await q(
            `INSERT INTO financeiro(tipo,descricao,valor,criado_em) VALUES
            ('receita','Anterior',5,($1::date::timestamp AT TIME ZONE 'America/Manaus')-interval '1 second'),
            ('receita','Futuro',9,($2::date::timestamp AT TIME ZONE 'America/Manaus'))`,
            [dias.hoje, dias.amanha],
        );
        const d = await http('dono', 'financeiro' + filtro);
        assert.equal(d.anterior, '5.00');
        assert.equal(d.movimentos.length, 6);
    });
    await t.test('vales de uso único, sem faturamento em dobro e reembolso', async () => {
        const b = {
            forma: 'Pix',
            servico: 1,
            valor: 30,
            validade: dias.amanha,
            comprador: 'A',
            presenteado: 'B',
            chave: randomUUID(),
        };
        const v = await http('mesa', 'financeiro/vales', b, 'POST', 201);
        await concluir(30, 'Vale-presente', 200, v.codigo);
        await concluir(31, 'Vale-presente', 409, v.codigo);
        assert.equal((await http('dono', 'financeiro' + filtro)).movimentos.length, 7);
        await http('dono', 'financeiro/vales/' + v.id + '/cancelar', { forma: 'Pix' }, 'POST', 409);
        const w = await http('mesa', 'financeiro/vales', { ...b, chave: randomUUID() }, 'POST', 201);
        await http('dono', 'financeiro/vales/' + w.id + '/cancelar', { forma: 'Pix' });
        await http('dono', 'financeiro/vales/' + w.id + '/cancelar', { forma: 'Pix' }, 'POST', 409);
    });
    await t.test('combo, solicitação online, choque de horários e notificações', async () => {
        const combo = { nome: 'Dupla', preco: 40, duracao_minutos: 35, componentes: [1, 2] };
        const s = await http('dono', 'servicos', combo, 'POST', 201);
        assert.deepEqual(s.servico.componentes, [1, 2]);
        await http('dono', 'servicos', { ...combo, componentes: [1] }, 'POST', 400);
        assert.deepEqual(await http('anon', 'publico'), { online: false });
        const b = {
            nome: 'Cliente',
            telefone: '92999999999',
            consentimento: true,
            servico: s.servico.id,
            preco: '40.00',
            duracao: 35,
            funcionario: 1,
            data: dias.amanha,
            horario: '09:00',
        };
        await http('anon', 'publico', b, 'POST', 403);
        const p = { online: true, nome: 'JK', dias: 15, equipe: [1], servicos: [s.servico.id] };
        await http('dono', 'preferencias', { ...p, equipe: [] }, 'PUT', 400);
        await http('dono', 'preferencias', { ...p, equipe: [2] }, 'PUT', 400);
        await http('dono', 'preferencias', { ...p, servicos: [3] }, 'PUT', 400);
        await http('dono', 'preferencias', p, 'PUT');
        await http('anon', 'publico', { ...b, servico: 1 }, 'POST', 409);
        await http(
            'anon',
            'publico/horarios?funcionario=1&servico=1&data=' + dias.amanha,
            null,
            'GET',
            409,
        );
        const publico = await http('anon', 'publico');
        assert.deepEqual(Object.keys(publico.equipe[0]).sort(), ['id', 'nome', 'servicos']);
        assert.deepEqual(
            publico.servicos.map((s) => s.id),
            p.servicos,
        );
        assert.deepEqual(
            publico.equipe.map((f) => f.id),
            p.equipe,
        );
        await http('anon', 'publico', { ...b, preco: '30.00' }, 'POST', 409);
        await http('anon', 'publico', b, 'POST', 201);
        await http('anon', 'publico', { ...b, telefone: '92988888888' }, 'POST', 201);
        await http('anon', 'pedidos', null, 'GET', 401);
        const pedidos = await http('mesa', 'pedidos');
        const confirmar = (p) => http('mesa', 'pedidos/' + p.id, { estado: 'confirmado' }, 'POST', null);
        assert.deepEqual((await Promise.all(pedidos.map(confirmar))).sort(), [200, 409]);
        const agenda = await http('mesa', 'agendamentos?data=' + dias.amanha);
        assert.equal(agenda.length, 1);
        assert.equal(agenda[0].valor, '40.00');
        assert.ok((await http('barba', 'notificacoes')).some((n) => n.tipo === 'nova_reserva'));
        assert.equal((await http('outro', 'notificacoes')).length, 0);
    });
    await t.test('recepção opera agenda sem alterar contas, comissões e turnos', async () => {
        const equipe = await http('mesa', 'funcionarios');
        assert.deepEqual(Object.keys(equipe[0]).sort(), ['ativo', 'funcionario_id', 'nome']);
        for (const [caminho, metodo] of [
            ['funcionarios', 'POST'],
            ['funcionarios/2', 'PUT'],
            ['funcionarios/2/status', 'PATCH'],
            ['funcionarios/2', 'DELETE'],
            ['funcionarios/2/senha', 'PATCH'],
            ['horarios/1', 'PUT'],
        ])
            await http('mesa', caminho, {}, metodo, 403);
        await http('mesa', 'preparo', null, 'GET', 403);
        await http('anon', 'preparo', null, 'GET', 401);
        const [{ id: usuario }] = await q("SELECT id FROM usuarios WHERE nome='outro'");
        await q(
            `INSERT INTO recuperacao_senhas (usuario_id,token_hash,expira_em) VALUES($1,'token-local',now()+interval '15 minutes')`,
            [usuario],
        );
        await http(
            'dono',
            'funcionarios/' + usuario,
            { nome: 'outro', email: 'novo@jk.test', comissao: 40 },
            'PUT',
        );
        assert.ok(
            (await q('SELECT utilizado_em FROM recuperacao_senhas WHERE usuario_id=$1', [usuario]))[0]
                .utilizado_em,
        );
        await http('outro', 'comissoes' + filtro, null, 'GET', 401);
        await http('outro', 'auth/login', { email: 'novo@jk.test', senha });
    });
    await t.test('apenas o proprietário com senha válida exporta uma cópia sem credenciais', async () => {
        await http('barba', 'preparo/exportar', { senha }, 'POST', 403);
        await http('mesa', 'preparo/exportar', { senha }, 'POST', 403);
        await http('dono', 'preparo/exportar', { senha: 'incorreta' }, 'POST', 403);
        const copia = await http('dono', 'preparo/exportar', { senha });
        assert.equal(copia.dados.usuarios.length, 4);
        assert.ok(copia.dados.financeiro.length);
        assert.doesNotMatch(
            JSON.stringify(copia),
            /senha_hash|sessoes|recuperacao_senhas|token-local|versao_sessao/,
        );
        const frase = randomUUID();
        const bytes = new Uint8Array(await (await proteger(copia, frase)).arrayBuffer());
        assert.deepEqual(await abrir(bytes, frase), copia);
        await assert.rejects(abrir(bytes, randomUUID()));
        bytes[bytes.length - 1] ^= 1;
        await assert.rejects(abrir(bytes, frase));
    });
    await t.test('arquivamento reversível sem retirar vendas reais, vales ou repasses', async () => {
        await q("UPDATE funcionarios SET nome='Barbeiro Teste profissional' WHERE id=1");
        await concluir(31, 'pendente');
        const [com] = await q('SELECT id FROM comissoes WHERE agendamento_id=31');
        const anteriores = (await http('dono', 'financeiro' + filtro)).movimentos;
        const lista = await http('dono', 'preparo');
        assert.ok(!lista.equipe.some((x) => x.id === 1));
        assert.deepEqual(await http('anon', 'publico'), { online: false });
        assert.ok(lista.testes.some((x) => x.id === 31));
        assert.ok(!lista.testes.some((x) => [27, 29, 30].includes(x.id)));
        const alterar = (n, arquivar = true, esperado = 200, quem = 'dono') =>
            http(quem, 'preparo/testes/' + n, { arquivar }, 'PATCH', esperado);
        await alterar(27, true, 409);
        await alterar(29, true, 409);
        await alterar(31, true, 403, 'mesa');
        await alterar(31);
        assert.ok(!(await http('dono', 'comissoes' + filtro)).some((x) => x.agendamento_id === 31));
        assert.ok(!(await http('dono', 'financeiro' + filtro)).atendimentos.some((x) => x.id === 31));
        await http('mesa', 'financeiro/receber/31', { forma: 'Pix' }, 'POST', 409);
        await http('dono', 'comissoes/' + com.id + '/pagar', { forma: 'Pix' }, 'POST', 409);
        await c.query(sql);
        await alterar(31, false);
        assert.ok((await http('dono', 'comissoes' + filtro)).some((x) => x.agendamento_id === 31));
        assert.deepEqual((await http('dono', 'financeiro' + filtro)).movimentos, anteriores);
        await q("UPDATE funcionarios SET nome='barba' WHERE id=1");
        await alterar(31, true, 409);
    });
    await t.test(
        'novo funcionário permanece interno até ser selecionado e perde acesso ao ser desativado',
        async () => {
            const pessoa = { nome: 'Rafael', email: 'rafael@jk.test', senha: randomUUID(), comissao: 45 };
            const { usuario } = await http('dono', 'funcionarios', pessoa, 'POST', 201);
            const f = (await http('dono', 'funcionarios')).find((x) => x.usuario_id === usuario.id);
            const turno = { dia_semana: 1, hora_inicio: '09:00', hora_fim: '12:00' };
            await http('dono', 'horarios/' + f.funcionario_id, { horarios: [turno, turno] }, 'PUT', 400);
            await http('dono', 'horarios/' + f.funcionario_id, { horarios: [turno] }, 'PUT');
            const op = await http('dono', 'preparo');
            assert.equal(op.equipe.find((e) => e.id === f.funcionario_id).minutos, 180);
            assert.ok(!(await http('anon', 'publico')).equipe.some((e) => e.id === f.funcionario_id));
            await http('rafael', 'auth/login', pessoa);
            for (const ativo of [false, true])
                await http('dono', 'funcionarios/' + usuario.id + '/status', { ativo }, 'PATCH');
            await http('rafael', 'minha-agenda?data=' + dias.hoje, null, 'GET', 401);
        },
    );
    await t.test('reaplicar o SQL preserva histórico e permissões', async () => {
        await c.query(sql);
        assert.equal((await q('SELECT pago FROM comissoes WHERE id=1'))[0].pago, true);
        await q("UPDATE usuarios SET ativo=false WHERE nome='outro'");
        await http('outro', 'comissoes' + filtro, null, 'GET', 401);
    });
});
