import express from "express";
import { exigirLogin } from "./auth.js";

export function criarNotificacoes(pool) {
    const router = express.Router();

    router.use(exigirLogin);

    // LISTAR NOTIFICACOES DO USUARIO

    router.get("/", async (req, res) => {
        try {
            const usuarioId = req.session.usuario.id;

            const resultado = await pool.query(`
                SELECT
                    id,
                    agendamento_id,
                    tipo,
                    titulo,
                    mensagem,
                    lida,
                    programada_para,
                    criada_em,
                    lida_em
                FROM notificacoes
                WHERE usuario_id = $1
                AND programada_para <= NOW()
                AND NOT EXISTS (SELECT 1 FROM agendamentos a
                    WHERE a.id=notificacoes.agendamento_id AND a.teste_arquivado)
                ORDER BY programada_para DESC, id DESC
                LIMIT 100
            `, [usuarioId]);

            res.json(resultado.rows);

        } catch (erro) {
            console.error("Erro nas notificacoes:", erro.message);

            res.status(500).json({
                erro: "Erro ao consultar notificacoes."
            });
        }
    });

    // CONTAR NOTIFICACOES NAO LIDAS

    router.get("/contador", async (req, res) => {
        try {
            const resultado = await pool.query(`
                SELECT COUNT(*)::integer AS total
                FROM notificacoes
                WHERE usuario_id = $1
                AND lida = FALSE
                AND programada_para <= NOW()
                AND NOT EXISTS (SELECT 1 FROM agendamentos a
                    WHERE a.id=notificacoes.agendamento_id AND a.teste_arquivado)
            `, [req.session.usuario.id]);

            res.json({
                total: resultado.rows[0].total
            });

        } catch (erro) {
            res.status(500).json({
                erro: "Erro ao contar notificacoes."
            });
        }
    });

    // MARCAR TODAS COMO LIDAS

    router.patch("/ler-todas", async (req, res) => {
        try {
            await pool.query(`
                UPDATE notificacoes
                SET lida = TRUE,
                    lida_em = NOW()
                WHERE usuario_id = $1
                AND lida = FALSE
                AND programada_para <= NOW()
                AND NOT EXISTS (SELECT 1 FROM agendamentos a
                    WHERE a.id=notificacoes.agendamento_id AND a.teste_arquivado)
            `, [req.session.usuario.id]);

            res.json({ sucesso: true });

        } catch (erro) {
            res.status(500).json({
                erro: "Erro ao atualizar notificacoes."
            });
        }
    });

    // MARCAR UMA NOTIFICACAO COMO LIDA

    router.patch("/:id/ler", async (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) ||
                id < 1 || id > 2147483647) {
                return res.status(400).json({
                    erro: "Notificacao invalida."
                });
            }

            const resultado = await pool.query(`
                UPDATE notificacoes
                SET lida = TRUE,
                    lida_em = COALESCE(lida_em, NOW())
                WHERE id = $1
                AND usuario_id = $2
                AND programada_para <= NOW()
                AND NOT EXISTS (SELECT 1 FROM agendamentos a
                    WHERE a.id=notificacoes.agendamento_id AND a.teste_arquivado)
                RETURNING id
            `, [id, req.session.usuario.id]);

            if (!resultado.rowCount) {
                return res.status(404).json({
                    erro: "Notificacao nao encontrada."
                });
            }

            res.json({ sucesso: true });

        } catch (erro) {
            res.status(500).json({
                erro: "Erro ao atualizar notificacao."
            });
        }
    });

    return router;
}
