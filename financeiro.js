import express from 'express';
import { randomBytes } from 'node:crypto';
import { exigirCargo } from './auth.js';
import {
    auditar,
    id,
    texto,
    dinheiro,
    data,
    forma,
    periodo,
    intervalo,
    transacao,
    validar,
} from './regras.js';

const dono = exigirCargo('proprietario');
const balcao = exigirCargo('proprietario', 'recepcao');

function chaveManual(valor) {
    validar(
        typeof valor === 'string' && /^[0-9a-f-]{36}$/.test(valor),
        'Identificador de lançamento inválido.',
    );
    return 'manual:' + valor;
}

// Executar na mesma transação que a conclusão. O preço vem sempre da agenda.
export async function receber(c, numero, operador, meio, codigo) {
    const {
        rows: [a],
    } = await c.query(
        `SELECT a.id,a.valor,a.servico_id,s.nome
        FROM agendamentos a JOIN servicos s ON s.id=a.servico_id
        WHERE a.id=$1 AND NOT a.teste_arquivado AND a.status='concluido' AND a.valor>0 FOR UPDATE OF a`,
        [numero],
    );
    validar(a, 'Só é possível receber um atendimento concluído com valor positivo.', 409);
    const existe = await c.query(
        `SELECT 1 FROM financeiro WHERE agendamento_id=$1 AND tipo='receita'
        UNION ALL SELECT 1 FROM vale_presentes WHERE agendamento_id=$1`,
        [numero],
    );
    validar(!existe.rowCount, 'Já existe um recebimento para este atendimento.', 409);
    if (meio === 'Vale-presente') {
        const vale = await c.query(
            `UPDATE vale_presentes SET status='utilizado',utilizado_em=now(),agendamento_id=$1
            WHERE codigo=$2 AND servico_id=$3 AND valor=$4 AND status='disponivel'
            AND validade >= (now() AT TIME ZONE 'America/Manaus')::date RETURNING id`,
            [numero, texto(codigo, 50).toUpperCase(), a.servico_id, a.valor],
        );
        validar(vale.rowCount, 'Confira o código, o serviço, o valor e a validade do vale.', 409);
        await auditar(c, operador, 'Vale #' + vale.rows[0].id + ' utilizado no atendimento #' + numero);
    } else {
        await c.query(
            `INSERT INTO financeiro
            (tipo,descricao,valor,forma_pagamento,agendamento_id,operador_id,origem,chave)
            VALUES ('receita',$1,$2,$3,$4,$5,'atendimento',$6)`,
            [
                'Atendimento #' + numero + ' · ' + a.nome,
                a.valor,
                forma(meio),
                numero,
                operador,
                'atendimento:' + numero,
            ],
        );
        await auditar(c, operador, 'Recebimento do atendimento #' + numero);
    }
}

export function criarFinanceiro(pool) {
    const router = express.Router();
    router.post('/receber/:id', balcao, async (req, res) => {
        await transacao(pool, (c) =>
            receber(c, id(req.params.id), req.session.usuario.id, req.body?.forma, req.body?.codigo),
        );
        res.json({ sucesso: true });
    });

    router.get('/vales', balcao, async (req, res) => {
        const { rows } = await pool.query(`SELECT v.id,v.codigo,v.comprador,v.presenteado,v.valor,
            s.nome AS servico,v.validade::text,v.agendamento_id,
            CASE WHEN v.status='disponivel' AND v.validade<(now() AT TIME ZONE 'America/Manaus')::date
                THEN 'vencido' ELSE v.status END AS situacao
            FROM vale_presentes v LEFT JOIN servicos s ON s.id=v.servico_id ORDER BY v.id DESC`);
        res.json(rows);
    });
    router.post('/vales', balcao, async (req, res) => {
        const b = req.body || {},
            op = req.session.usuario.id,
            meio = forma(b.forma);
        const codigo = randomBytes(8).toString('hex').toUpperCase();
        const item = await transacao(pool, async (c) => {
            const {
                rows: [v],
            } = await c.query(
                `INSERT INTO vale_presentes
                (codigo,comprador,presenteado,servico_id,valor,validade)
                SELECT $1,$2,$3,id,preco,$5::date FROM servicos
                WHERE id=$4 AND ativo AND preco>0 AND $5::date >= (now() AT TIME ZONE 'America/Manaus')::date
                AND preco=$6 RETURNING id,codigo,valor`,
                [
                    codigo,
                    texto(b.comprador, 150),
                    texto(b.presenteado, 150),
                    id(b.servico),
                    data(b.validade),
                    dinheiro(b.valor),
                ],
            );
            validar(v, 'Verifique o preço, serviço e a validade.', 409);
            await c.query(
                `INSERT INTO financeiro(tipo,descricao,valor,forma_pagamento,operador_id,origem,chave)
               VALUES ('receita',$1,$2,$3,$4,'vale',$5)`,
                ['Venda de vale #' + v.id, v.valor, meio, op, chaveManual(b.chave)],
            );
            await auditar(c, op, 'Emissão do vale #' + v.id);
            return v;
        });
        res.status(201).json(item);
    });
    router.post('/vales/:id/cancelar', dono, async (req, res) => {
        const numero = id(req.params.id),
            op = req.session.usuario.id;
        await transacao(pool, async (c) => {
            const {
                rows: [v],
            } = await c.query(
                `UPDATE vale_presentes SET status='cancelado'
                WHERE id=$1 AND status='disponivel' RETURNING valor`,
                [numero],
            );
            validar(v, 'O vale não está disponível para cancelamento.', 409);
            await c.query(
                `INSERT INTO financeiro(tipo,descricao,valor,forma_pagamento,operador_id,origem,chave)
                VALUES ('despesa',$1,$2,$3,$4,'reembolso',$5)`,
                [
                    'Devolução de vale #' + numero,
                    v.valor,
                    forma(req.body?.forma),
                    op,
                    'reembolso:' + numero,
                ],
            );
            await auditar(c, op, 'Reembolso do vale #' + numero);
        });
        res.json({ sucesso: true });
    });

    router.use(dono);
    router.post('/lancamentos', async (req, res) => {
        const b = req.body || {},
            op = req.session.usuario.id;
        validar(['receita', 'despesa'].includes(b.tipo), 'Tipo inválido.');
        const item = await transacao(pool, async (c) => {
            const {
                rows: [r],
            } = await c.query(
                `INSERT INTO financeiro
                (tipo,descricao,valor,forma_pagamento,operador_id,origem,chave)
                VALUES ($1,$2,$3,$4,$5,'manual',$6) RETURNING id`,
                [
                    b.tipo,
                    texto(b.descricao, 180),
                    dinheiro(b.valor),
                    forma(b.forma),
                    op,
                    chaveManual(b.chave),
                ],
            );
            await auditar(c, op, 'Lançamento manual #' + r.id);
            return r;
        });
        res.status(201).json(item);
    });
    router.post('/lancamentos/:id/estornar', async (req, res) => {
        const numero = id(req.params.id),
            op = req.session.usuario.id;
        await transacao(pool, async (c) => {
            const { rowCount } = await c.query(
                `INSERT INTO financeiro
                (tipo,descricao,valor,forma_pagamento,operador_id,origem,estorno_de)
                SELECT CASE WHEN tipo='receita' THEN 'despesa' ELSE 'receita' END,
                       'Estorno #' || id || ' · ' || descricao,valor,forma_pagamento,$2,'estorno',id
                FROM financeiro WHERE id=$1 AND origem='manual' ON CONFLICT DO NOTHING`,
                [numero, op],
            );
            validar(rowCount, 'Este lançamento não pode ser estornado novamente.', 409);
            await auditar(c, op, 'Estorno do lançamento #' + numero);
        });
        res.json({ sucesso: true });
    });
    router.get('/', async (req, res) => {
        const p = periodo(req.query);
        const painel = await transacao(
            pool,
            async (c) => {
                const movimentos = (
                    await c.query(
                        `SELECT m.id,m.tipo,m.descricao,m.valor,m.forma_pagamento,
                    m.origem,m.criado_em,e.id AS estornado_por,u.nome AS operador
                FROM financeiro m LEFT JOIN financeiro e ON e.estorno_de=m.id
                LEFT JOIN usuarios u ON u.id=m.operador_id
                WHERE ${intervalo('m.criado_em')} ORDER BY m.criado_em DESC,m.id DESC`,
                        p,
                    )
                ).rows;
                const [saldo] = (
                    await c.query(
                        `SELECT
                COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END),0) AS anterior
                FROM financeiro WHERE criado_em < ($1::date::timestamp AT TIME ZONE $2)`,
                        [p[0], p[2]],
                    )
                ).rows;
                const atendimentos = (
                    await c.query(
                        `SELECT a.id, f.nome AS profissional,f.id AS funcionario_id,
                    s.nome AS servico,a.valor,COALESCE(a.concluido_em,cm.criado_em,a.inicio) AS data,
                    cm.valor AS comissao,cm.pago,CASE WHEN v.id IS NOT NULL THEN 'Vale-presente'
                        WHEN m.id IS NOT NULL THEN COALESCE(m.forma_pagamento,'Registrado')
                        WHEN a.valor=0 THEN 'Cortesia' END AS forma
                FROM agendamentos a JOIN funcionarios f ON a.funcionario_id=f.id
                JOIN servicos s ON s.id=a.servico_id LEFT JOIN comissoes cm ON cm.agendamento_id=a.id
                LEFT JOIN vale_presentes v ON v.agendamento_id=a.id
                LEFT JOIN LATERAL (SELECT id,forma_pagamento FROM financeiro
                    WHERE agendamento_id=a.id AND tipo='receita' ORDER BY id LIMIT 1) m ON true
                WHERE NOT a.teste_arquivado AND a.status='concluido' AND ${intervalo('COALESCE(a.concluido_em,cm.criado_em,a.inicio)')}
                ORDER BY data DESC,a.id DESC`,
                        p,
                    )
                ).rows;
                return { movimentos, atendimentos, anterior: saldo.anterior };
            },
            true,
        );
        res.json(painel);
    });
    return router;
}
