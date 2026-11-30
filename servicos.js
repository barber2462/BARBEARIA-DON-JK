
import express from "express";
import { exigirCargo } from "./auth.js";

export function criarServicos(pool) {
    const router = express.Router();

    router.use(
        exigirCargo("proprietario", "recepcao")
    );

    function validar(dados) {
        const {
            nome,
            descricao = "",
            preco,
            duracao_minutos
        } = dados || {};

        if (
            typeof nome !== "string" ||
            !nome.trim() ||
            nome.length > 150 ||
            typeof descricao !== "string" ||
            descricao.length > 2000 ||
            !["number", "string"].includes(typeof preco) ||
            String(preco).trim() === "" ||
            !Number.isFinite(Number(preco)) ||
            Number(preco) < 0 ||
            Number(preco) > 99999999.99 ||
            !Number.isInteger(Number(duracao_minutos)) ||
            Number(duracao_minutos) <= 0 ||
            Number(duracao_minutos) > 1440
        ) {
            return null;
        }

        return [
            nome.trim(),
            descricao.trim(),
            Number(preco),
            Number(duracao_minutos)
        ];
    }

    // Listar servicos
    router.get("/", async (req, res) => {
        try {
            const resultado = await pool.query(
                `SELECT id, nome, descricao, preco,
                        duracao_minutos, ativo
                 FROM servicos
                 ORDER BY nome`
            );

            res.json(resultado.rows);

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao listar servicos."
            });
        }
    });

    // Somente proprietario pode alterar servicos
    router.use(exigirCargo("proprietario"));

    // Cadastrar servico
    router.post("/", async (req, res) => {
        try {
            const dados = validar(req.body);

            if (!dados) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const resultado = await pool.query(
                `INSERT INTO servicos
                    (nome, descricao, preco, duracao_minutos)
                 VALUES ($1, $2, $3, $4)
                 RETURNING *`,
                dados
            );

            res.status(201).json({
                sucesso: true,
                servico: resultado.rows[0]
            });

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao cadastrar servico."
            });
        }
    });

    // Editar servico
    router.put("/:id", async (req, res) => {
        try {
            const id = Number(req.params.id);
            const dados = validar(req.body);

            if (
                !dados ||
                !Number.isSafeInteger(id) ||
                id <= 0
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const resultado = await pool.query(
                `UPDATE servicos
                 SET nome = $1,
                     descricao = $2,
                     preco = $3,
                     duracao_minutos = $4
                 WHERE id = $5
                 RETURNING *`,
                [...dados, id]
            );

            if (!resultado.rowCount) {
                return res.status(404).json({
                    erro: "Servico nao encontrado."
                });
            }

            res.json({
                sucesso: true,
                servico: resultado.rows[0]
            });

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao editar servico."
            });
        }
    });

    // Ativar ou desativar servico
    router.patch("/:id/status", async (req, res) => {
        try {
            const id = Number(req.params.id);
            const { ativo } = req.body || {};

            if (
                !Number.isSafeInteger(id) ||
                id <= 0 ||
                typeof ativo !== "boolean"
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const resultado = await pool.query(
                `UPDATE servicos
                 SET ativo = $1
                 WHERE id = $2
                 RETURNING *`,
                [ativo, id]
            );

            if (!resultado.rowCount) {
                return res.status(404).json({
                    erro: "Servico nao encontrado."
                });
            }

            res.json({
                sucesso: true,
                servico: resultado.rows[0]
            });

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao alterar status."
            });
        }
    });

    return router;
}
