import express from 'express';
import { exigirCargo } from './auth.js';
import { auditar, id, forma, periodo, intervalo, transacao, validar } from './regras.js';

export function criarComissoes(pool) {
    const router = express.Router();
    router.get('/', exigirCargo('proprietario', 'funcionario'), async (req, res) => {
        const u = req.session.usuario;
        const parametros = periodo(req.query);
        const filtro = req.query.funcionario ? id(req.query.funcionario) : null;
        const resultado = await pool.query(
            `
            SELECT c.id,c.funcionario_id,f.nome AS profissional,c.agendamento_id,
                   s.nome AS servico,a.valor AS base,c.valor,c.criado_em,
                   COALESCE(c.pago,false) AS pago,c.pago_em,c.forma_pagamento
            FROM comissoes c JOIN funcionarios f ON f.id=c.funcionario_id
            JOIN agendamentos a ON a.id=c.agendamento_id JOIN servicos s ON s.id=a.servico_id
            WHERE NOT a.teste_arquivado AND ${intervalo('c.criado_em')}
              AND ($4::int IS NULL OR f.usuario_id=$4)
              AND ($5::int IS NULL OR c.funcionario_id=$5)
            ORDER BY c.criado_em DESC,c.id DESC`,
            [...parametros, u.cargo === 'funcionario' ? u.id : null, filtro],
        );
        res.json(resultado.rows);
    });
    router.post('/:id/pagar', exigirCargo('proprietario'), async (req, res) => {
        const numero = id(req.params.id),
            operador = req.session.usuario.id;
        const meio = forma(req.body?.forma);
        const registro = await transacao(pool, async (c) => {
            // Mesma trava usada no arquivamento e no recebimento.
            const disponivel = await c.query(`SELECT a.id FROM agendamentos a
                JOIN comissoes cm ON cm.agendamento_id=a.id
                WHERE cm.id=$1 AND NOT a.teste_arquivado FOR UPDATE OF a`, [numero]);
            validar(disponivel.rowCount, 'Comissão indisponível. Atualize a lista.', 409);
            const {
                rows: [item],
            } = await c.query(
                `
                UPDATE comissoes SET pago=true,pago_em=now(),pago_por=$2,forma_pagamento=$3
                WHERE id=$1 AND pago IS NOT TRUE AND valor>0
                RETURNING id,valor,agendamento_id,funcionario_id,pago_em`,
                [numero, operador, meio],
            );
            validar(item, 'Comissão inexistente, sem valor ou já paga. Atualize a lista.', 409);
            await c.query(
                `INSERT INTO financeiro
                (tipo,descricao,valor,forma_pagamento,operador_id,origem,chave,agendamento_id)
                SELECT 'despesa','Comissão #' || $1::text || ' · ' || nome,$2,$3,$4,'comissao',$5,$6
                FROM funcionarios WHERE id=$7`,
                [
                    numero,
                    item.valor,
                    meio,
                    operador,
                    'comissao:' + numero,
                    item.agendamento_id,
                    item.funcionario_id,
                ],
            );
            await auditar(c, operador, 'Pagamento registrado da comissão #' + numero);
            return item;
        });
        res.json(registro);
    });
    return router;
}
