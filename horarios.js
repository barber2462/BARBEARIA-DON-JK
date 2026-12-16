
import express from "express";
import { exigirCargo } from "./auth.js";

export function criarHorarios(pool) {
    const router = express.Router();

    router.use(
        exigirCargo("proprietario", "recepcao")
    );

    // Consultar horarios do funcionario
    router.get("/:id", async (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) || id <= 0) {
                return res.status(400).json({
                    erro: "Funcionario invalido."
                });
            }

            const resultado = await pool.query(
                `SELECT id, funcionario_id, dia_semana,
                        hora_inicio, hora_fim, ativo
                 FROM horarios
                 WHERE funcionario_id = $1
                 AND ativo = TRUE
                 ORDER BY dia_semana, hora_inicio`,
                [id]
            );

            res.json(resultado.rows);

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao consultar horarios."
            });
        }
    });

    // Salvar horarios do funcionario
    router.put("/:id", exigirCargo("proprietario"), async (req, res) => {
        let client;

        try {
            const id = Number(req.params.id);
            const { horarios } = req.body || {};

            if (
                !Number.isSafeInteger(id) ||
                id <= 0 ||
                !Array.isArray(horarios) ||
                horarios.length > 28
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const formatoHora =
                /^([01]\d|2[0-3]):[0-5]\d$/;

            const validos = horarios.every(h =>
                h &&
                Number.isInteger(h.dia_semana) &&
                h.dia_semana >= 0 &&
                h.dia_semana <= 6 &&
                typeof h.hora_inicio === "string" &&
                typeof h.hora_fim === "string" &&
                formatoHora.test(h.hora_inicio) &&
                formatoHora.test(h.hora_fim) &&
                h.hora_inicio < h.hora_fim
            );

            if (!validos) {
                return res.status(400).json({
                    erro: "Horarios invalidos."
                });
            }

            for (let i = 0; i < horarios.length; i++) {
                for (let j = i + 1; j < horarios.length; j++) {
                    const a = horarios[i];
                    const b = horarios[j];

                    if (
                        a.dia_semana === b.dia_semana &&
                        a.hora_inicio < b.hora_fim &&
                        b.hora_inicio < a.hora_fim
                    ) {
                        return res.status(400).json({
                            erro: "Existem horarios sobrepostos."
                        });
                    }
                }
            }

            client = await pool.connect();

            await client.query("BEGIN");

            const funcionario = await client.query(
                `SELECT id FROM funcionarios
                 WHERE id = $1 AND ativo = TRUE
                 FOR UPDATE`,
                [id]
            );

            if (!funcionario.rows.length) {
                await client.query("ROLLBACK");

                return res.status(404).json({
                    erro: "Funcionario ativo nao encontrado."
                });
            }

            await client.query(
                `UPDATE horarios SET ativo = FALSE
                 WHERE funcionario_id = $1
                 AND ativo = TRUE`,
                [id]
            );

            for (const horario of horarios) {
                await client.query(
                    `INSERT INTO horarios (
                        funcionario_id,
                        dia_semana,
                        hora_inicio,
                        hora_fim,
                        ativo
                    ) VALUES ($1, $2, $3, $4, TRUE)`,
                    [
                        id,
                        horario.dia_semana,
                        horario.hora_inicio,
                        horario.hora_fim
                    ]
                );
            }

            await client.query(
                `INSERT INTO atividades (
                    usuario_id, acao
                ) VALUES ($1, $2)`,
                [
                    req.session.usuario.id,
                    "Atualizou horarios do funcionario " + id
                ]
            );

            await client.query("COMMIT");

            res.json({
                sucesso: true,
                mensagem: "Horarios salvos com sucesso."
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK")
                    .catch(() => {});
            }

            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao salvar horarios."
            });

        } finally {
            if (client) client.release();
        }
    });

    return router;
}
