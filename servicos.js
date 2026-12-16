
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

    async function componentesValidos(b, atual) {
        const ids = b.componentes;
        if (!Array.isArray(ids) || ids.length === 1 || ids.length > 12 ||
            ids.some(x => !Number.isInteger(x) || x<=0 || x>2147483647 || x===atual) ||
            new Set(ids).size!==ids.length) return false;
        if (!ids.length) return true;
        const r = await pool.query(`SELECT id FROM servicos WHERE id=ANY($1::int[]) AND cardinality(componentes)=0
            AND NOT EXISTS(SELECT 1 FROM servicos WHERE $2::int=ANY(componentes))`,[ids,atual||null]);
        return r.rowCount === ids.length;
    }

    // Listar servicos
    router.get("/", async (req, res) => {
        try {
            const resultado = await pool.query(
                `SELECT id, nome, descricao, preco,
                        duracao_minutos, ativo, componentes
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

            if (!dados || !(await componentesValidos({...req.body,componentes:req.body.componentes??[]}))) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const resultado = await pool.query(
                `INSERT INTO servicos
                    (nome, descricao, preco, duracao_minutos, componentes)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING *`,
                [...dados,req.body.componentes??[]]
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
                id <= 0 || id > 2147483647 ||
                (req.body.componentes!==undefined && !await componentesValidos(req.body,id))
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
                     duracao_minutos = $4, componentes=COALESCE($6::int[],componentes)
                 WHERE id = $5
                 RETURNING *`,
                [...dados, id,req.body.componentes??null]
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
