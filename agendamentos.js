
import { receber } from './financeiro.js';
import express from "express";
import { exigirCargo } from "./auth.js";

export function criarAgendamentos(pool) {
    const router = express.Router();

    router.use(
        exigirCargo("proprietario", "recepcao")
    );

    const fuso = "America/Manaus";

    function idValido(id) {
        return Number.isSafeInteger(Number(id))
            && Number(id) > 0;
    }

    function dataValida(data) {
        if (
            typeof data !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(data)
        ) return false;

        const d = new Date(data + "T00:00:00Z");

        return Number.isFinite(d.getTime()) &&
            d.toISOString().slice(0, 10) === data;
    }

    // Listar agendamentos por dia
    router.get("/", async (req, res) => {
        try {
            const { data } = req.query;

            if (!dataValida(data)) {
                return res.status(400).json({
                    erro: "Informe uma data valida."
                });
            }

            const resultado = await pool.query(
                `SELECT
                    a.id,
                    a.cliente_id,
                    a.funcionario_id,
                    a.servico_id,
                    c.nome AS cliente,
                    f.nome AS funcionario,
                    s.nome AS servico,
                    a.inicio,
                    a.fim,
                    a.valor,
                    a.status,
                    a.observacoes,
                    CASE WHEN a.status='concluido' THEN
                        CASE WHEN a.valor=0 THEN 'Cortesia'
                             WHEN EXISTS (SELECT 1 FROM vale_presentes v WHERE v.agendamento_id=a.id) THEN 'Vale-presente'
                             ELSE (SELECT COALESCE(m.forma_pagamento,'Registrado') FROM financeiro m
                                   WHERE m.agendamento_id=a.id AND m.tipo='receita' ORDER BY m.id LIMIT 1) END
                    END AS recebimento
                 FROM agendamentos a
                 JOIN clientes c
                    ON c.id = a.cliente_id
                 JOIN funcionarios f
                    ON f.id = a.funcionario_id
                 JOIN servicos s
                    ON s.id = a.servico_id
                 WHERE NOT a.teste_arquivado AND
                    (a.inicio AT TIME ZONE $2)::date = $1::date
                 ORDER BY a.inicio`,
                [data, fuso]
            );

            res.json(resultado.rows);

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao consultar agenda."
            });
        }
    });

    // Consultar horarios disponiveis
    router.get("/disponibilidade", async (req, res) => {
        try {
            const {
                funcionario_id,
                servico_id,
                data
            } = req.query;

            if (
                !idValido(funcionario_id) ||
                !idValido(servico_id) ||
                !dataValida(data)
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const resultado = await disponiveis(pool,funcionario_id,servico_id,data);
            res.json(resultado.rows);

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao consultar disponibilidade."
            });
        }
    });

    // Criar agendamento
    router.post("/", async (req, res) => {
        let client;

        try {
            const {
                cliente_id,
                funcionario_id,
                servico_id,
                data,
                horario,
                observacoes = ""
            } = req.body || {};

            if (
                !idValido(cliente_id) ||
                !idValido(funcionario_id) ||
                !idValido(servico_id) ||
                !dataValida(data) ||
                typeof horario !== "string" ||
                !/^([01]\d|2[0-3]):[0-5]\d$/.test(horario) ||
                typeof observacoes !== "string" ||
                observacoes.length > 5000
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            client = await pool.connect();

            await client.query("BEGIN");

            // Serializar reservas do mesmo funcionario
            await client.query(
                "SELECT pg_advisory_xact_lock(4501, $1::integer)",
                [Number(funcionario_id)]
            );

            const resultado = await client.query(
                `INSERT INTO agendamentos (
                    cliente_id,
                    funcionario_id,
                    servico_id,
                    inicio,
                    fim,
                    valor,
                    status,
                    observacoes
                )
                SELECT
                    c.id,
                    f.id,
                    s.id,
                    t.inicio,
                    t.inicio + make_interval(
                        mins => s.duracao_minutos
                    ),
                    s.preco,
                    'confirmado',
                    $6
                FROM clientes c
                CROSS JOIN funcionarios f
                CROSS JOIN servicos s
                CROSS JOIN (
                    SELECT
                        ($4::date + $5::time)
                        AT TIME ZONE $7 AS inicio
                ) t
                WHERE c.id = $1
                    AND f.id = $2
                    AND s.id = $3
                    AND f.ativo = TRUE
                    AND s.ativo = TRUE
                    AND t.inicio >= NOW()
                    AND EXISTS (
                        SELECT 1
                        FROM horarios h
                        WHERE h.funcionario_id = f.id
                        AND h.ativo = TRUE
                        AND h.dia_semana =
                            EXTRACT(DOW FROM $4::date)
                        AND $5::time >= h.hora_inicio
                        AND (
                            t.inicio + make_interval(
                                mins => s.duracao_minutos
                            )
                        ) <= (
                            ($4::date + h.hora_fim)
                            AT TIME ZONE $7
                        )
                    )
                    AND NOT EXISTS (
                        SELECT 1
                        FROM agendamentos a
                        WHERE a.funcionario_id = f.id
                        AND a.status IN (
                            'pendente',
                            'confirmado',
                            'em_atendimento',
                            'concluido'
                        )
                        AND a.inicio <
                            t.inicio + make_interval(
                                mins => s.duracao_minutos
                            )
                        AND a.fim > t.inicio
                    )
                RETURNING *`,
                [
                    Number(cliente_id),
                    Number(funcionario_id),
                    Number(servico_id),
                    data,
                    horario,
                    observacoes.trim(),
                    fuso
                ]
            );

            if (!resultado.rowCount) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    erro: "Horario indisponivel ou dados invalidos."
                });
            }
            await notificarReserva(client,resultado.rows[0].id);
            await client.query("COMMIT");
            

            res.status(201).json({
                sucesso: true,
                agendamento: resultado.rows[0]
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK")
                    .catch(() => {});
            }

            console.error(erro.message);

            if (erro.code === "23P01") {
                return res.status(409).json({
                    erro: "Este horario ja esta ocupado."
                });
            }

            res.status(500).json({
                erro: "Erro ao criar agendamento."
            });

        } finally {
            if (client) client.release();
        }
    });

    // Alterar status do atendimento
    router.patch("/:id/status", async (req, res) => {
    let client;

    try {
        const id = Number(req.params.id);
        const { status } = req.body || {};

        const transicoes = {
            confirmado: ["pendente"],
            em_atendimento: ["confirmado"],
            concluido: ["em_atendimento"],
            cancelado: ["pendente", "confirmado"],
            faltou: ["confirmado"]
        };

        if (
            !idValido(id) ||
            typeof status !== "string" ||
            !Object.hasOwn(transicoes, status)
        ) {
            return res.status(400).json({
                erro: "Status invalido."
            });
        }

        client = await pool.connect();

        await client.query("BEGIN");

        const resultado = await client.query(
            `UPDATE agendamentos
             SET status = $1, concluido_em = CASE WHEN $1='concluido' THEN NOW() ELSE concluido_em END
             WHERE id = $2 AND NOT teste_arquivado
             AND status = ANY($3::varchar[])
             AND (
                $1 NOT IN (
                    'em_atendimento',
                    'concluido',
                    'faltou'
                )
                OR inicio <= NOW()
             )
             RETURNING *`,
            [status, id, transicoes[status]]
        );

        if (!resultado.rowCount) {
            await client.query("ROLLBACK");

            return res.status(409).json({
                erro: "Alteracao de status nao permitida."
            });
        }

        // Remover lembretes de atendimentos encerrados
        if (
            ["cancelado", "concluido", "faltou"]
                .includes(status)
        ) {
            await client.query(
                `DELETE FROM notificacoes
                 WHERE agendamento_id = $1
                 AND tipo = 'lembrete'
                 AND lida = FALSE`,
                [id]
            );
        }
if (status === "cancelado") {
    await client.query(
        `INSERT INTO notificacoes (
            usuario_id,
            agendamento_id,
            tipo,
            titulo,
            mensagem,
            programada_para,
            chave_evento
        )
        SELECT
            u.id,
            a.id,
            'cancelamento',
            'Agendamento cancelado',
            
CONCAT(
    'Atendimento cancelado!',
    ' | Cliente: ', c.nome,
    ' | Profissional: ', f.nome,
    ' | Serviço: ', s.nome,
    ' | Data: ',
    TO_CHAR(a.inicio AT TIME ZONE 'America/Manaus', 'DD/MM/YYYY'),
    ' | Horário: ',
    TO_CHAR(a.inicio AT TIME ZONE 'America/Manaus', 'HH24:MI'),
    ' às ',
    TO_CHAR(a.fim AT TIME ZONE 'America/Manaus', 'HH24:MI')
),

            NOW(),
            'cancelamento:' || a.id::text
        FROM agendamentos a
        JOIN funcionarios f
            ON f.id = a.funcionario_id
            JOIN clientes c
    ON c.id = a.cliente_id
JOIN servicos s
    ON s.id = a.servico_id
        JOIN usuarios u
            ON u.ativo = TRUE
            AND (
                u.cargo IN ('proprietario', 'recepcao')
                OR u.id = f.usuario_id
            )
        WHERE a.id = $1
        ON CONFLICT (usuario_id, chave_evento)
        DO NOTHING`,
        [id]
    );
}
        if (status === "concluido") {
    await client.query(
        `INSERT INTO comissoes (
            funcionario_id,
            agendamento_id,
            valor
        )
        SELECT
            a.funcionario_id,
            a.id,
            ROUND(a.valor * COALESCE(f.comissao, 0) / 100, 2)
        FROM agendamentos a
        JOIN funcionarios f
            ON f.id = a.funcionario_id
        WHERE a.id = $1
        ON CONFLICT (agendamento_id)
        DO NOTHING`,
        [id]
    );
    if (req.body.forma && req.body.forma !== "pendente") {
        await receber(client,id,req.session.usuario.id,req.body.forma,req.body.codigo);
    }
}
        await client.query("COMMIT");

        res.json({
            sucesso: true,
            agendamento: resultado.rows[0]
        });

    } catch (erro) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(() => {});
        }

        if (erro.statusJK) return res.status(erro.statusJK).json({erro:erro.message});
        console.error(erro.message);

        res.status(500).json({
            erro: "Erro ao atualizar atendimento."
        });

    } finally {
        if (client) {
            client.release();
        }
    }
});
    return router;
}

export async function disponiveis(pool, funcionario_id, servico_id, data) {
    const fuso = "America/Manaus";
            return pool.query(
                `WITH candidatos AS (
                    SELECT
                        generate_series(
                            ($3::date + h.hora_inicio)
                                AT TIME ZONE $4,
                            (($3::date + h.hora_fim)
                                AT TIME ZONE $4)
                                - make_interval(
                                    mins => s.duracao_minutos
                                ),
                            interval '15 minutes'
                        ) AS inicio,
                        s.duracao_minutos
                    FROM horarios h
                    JOIN funcionarios f
                        ON f.id = h.funcionario_id
                    CROSS JOIN servicos s
                    WHERE h.funcionario_id = $1
                        AND s.id = $2
                        AND h.ativo = TRUE
                        AND f.ativo = TRUE
                        AND s.ativo = TRUE
                        AND h.dia_semana =
                            EXTRACT(DOW FROM $3::date)
                )
                SELECT DISTINCT
                    c.inicio,
                    c.inicio + make_interval(
                        mins => c.duracao_minutos
                    ) AS fim,
                    to_char(
                        c.inicio AT TIME ZONE $4,
                        'HH24:MI'
                    ) AS horario
                FROM candidatos c
                WHERE c.inicio >= NOW()
                AND NOT EXISTS (
                    SELECT 1
                    FROM agendamentos a
                    WHERE a.funcionario_id = $1
                    AND a.status IN (
                        'pendente',
                        'confirmado',
                        'em_atendimento',
                        'concluido'
                    )
                    AND a.inicio <
                        c.inicio + make_interval(
                            mins => c.duracao_minutos
                        )
                    AND a.fim > c.inicio
                )
                ORDER BY c.inicio`,
                [
                    Number(funcionario_id),
                    Number(servico_id),
                    data,
                    fuso
                ]
            );

}

export async function notificarReserva(client,agendamento) {
// Gerar notificacoes da nova reserva
await client.query(`
    INSERT INTO notificacoes (
        usuario_id,
        agendamento_id,
        tipo,
        titulo,
        mensagem,
        programada_para,
        chave_evento
    )
    SELECT
        u.id,
        a.id,
        n.tipo,
        n.titulo,
        n.mensagem,
        n.programada_para,
        n.tipo || ':' || a.id::text
    FROM agendamentos a
    JOIN funcionarios f
        ON f.id = a.funcionario_id
        JOIN clientes c
    ON c.id = a.cliente_id
JOIN servicos s
    ON s.id = a.servico_id
    JOIN usuarios u
        ON u.ativo = TRUE
        AND (
            u.cargo IN ('proprietario', 'recepcao')
            OR u.id = f.usuario_id
        )
    CROSS JOIN LATERAL (
        VALUES
        (
            'nova_reserva',
            'Nova reserva',
            
CONCAT(
    'Cliente: ', c.nome,
    ' | Profissional: ', f.nome,
    ' | Serviço: ', s.nome,
    ' | Data: ',
    TO_CHAR(a.inicio AT TIME ZONE 'America/Manaus', 'DD/MM/YYYY'),
    ' | Horário: ',
    TO_CHAR(a.inicio AT TIME ZONE 'America/Manaus', 'HH24:MI'),
    ' às ',
    TO_CHAR(a.fim AT TIME ZONE 'America/Manaus', 'HH24:MI'),
    ' | Valor: R$ ',
    REPLACE(TO_CHAR(a.valor, 'FM999999990.00'), '.', ',')
),

            NOW()
        ),
        (
            'lembrete',
            'Atendimento proximo',
            
CONCAT(
    'Seu atendimento começa em breve!',
    ' | Cliente: ', c.nome,
    ' | Profissional: ', f.nome,
    ' | Serviço: ', s.nome,
    ' | Data: ',
    TO_CHAR(a.inicio AT TIME ZONE 'America/Manaus', 'DD/MM/YYYY'),
    ' | Horário: ',
    TO_CHAR(a.inicio AT TIME ZONE 'America/Manaus', 'HH24:MI'),
    ' às ',
    TO_CHAR(a.fim AT TIME ZONE 'America/Manaus', 'HH24:MI')
),

            a.inicio - INTERVAL '15 minutes'
        )
    ) AS n(tipo, titulo, mensagem, programada_para)
    WHERE a.id = $1
    ON CONFLICT (usuario_id, chave_evento)
    DO NOTHING
`, [agendamento]);
}
