
import express from "express";
import { exigirCargo } from "./auth.js";

export function criarClientes(pool) {
    const router = express.Router();

    router.use(
        exigirCargo("proprietario", "recepcao")
    );

    function validar(dados) {
        const {
            nome,
            telefone = "",
            email = "",
            nascimento = "",
            observacoes = ""
        } = dados || {};

        if (
            typeof nome !== "string" ||
            !nome.trim() ||
            nome.length > 150 ||
            typeof telefone !== "string" ||
            telefone.length > 30 ||
            typeof email !== "string" ||
            email.length > 150 ||
            typeof nascimento !== "string" ||
            typeof observacoes !== "string" ||
            observacoes.length > 5000
        ) {
            return null;
        }

        if (
            email.trim() &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ) {
            return null;
        }

        if (nascimento) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) {
                return null;
            }

            const data = new Date(nascimento + "T00:00:00Z");

            if (
                !Number.isFinite(data.getTime()) ||
                data.toISOString().slice(0, 10) !== nascimento ||
                data > new Date() ||
                nascimento < "1900-01-01"
            ) {
                return null;
            }
        }

        return [
            nome.trim(),
            telefone.trim(),
            email.trim(),
            nascimento || null,
            observacoes.trim()
        ];
    }

    // Listar e pesquisar clientes
    router.get("/", async (req, res) => {
        try {
            const busca = String(req.query.busca || "")
                .trim()
                .slice(0, 150);

            const resultado = await pool.query(
                `SELECT id, nome, telefone, email,
                        nascimento, observacoes, criado_em
                 FROM clientes
                 WHERE nome ILIKE $1
                    OR telefone ILIKE $1
                    OR email ILIKE $1
                 ORDER BY nome, id
                 LIMIT 200`,
                ["%" + busca + "%"]
            );

            res.json(resultado.rows);

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao listar clientes."
            });
        }
    });

    router.get("/:id/historico", async (req, res) => {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id<=0 || id>2147483647) {
            return res.status(400).json({erro:"Cliente inválido."});
        }
        const r=await pool.query(`SELECT a.id,a.inicio,a.status,a.valor,
            s.nome AS servico,f.nome AS profissional
            FROM agendamentos a JOIN servicos s ON s.id=a.servico_id
            JOIN funcionarios f ON f.id=a.funcionario_id
            WHERE a.cliente_id=$1 AND NOT a.teste_arquivado ORDER BY a.inicio DESC,a.id DESC`, [id]);
        res.json(r.rows);
    });

    // Cadastrar cliente
    router.post("/", async (req, res) => {
        try {
            const dados = validar(req.body);

            if (!dados) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            const resultado = await pool.query(
                `INSERT INTO clientes
                    (nome, telefone, email,
                     nascimento, observacoes)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING *`,
                dados
            );

            res.status(201).json({
                sucesso: true,
                cliente: resultado.rows[0]
            });

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao cadastrar cliente."
            });
        }
    });

    // Editar cliente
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
                `UPDATE clientes
                 SET nome = $1,
                     telefone = $2,
                     email = $3,
                     nascimento = $4,
                     observacoes = $5
                 WHERE id = $6
                 RETURNING *`,
                [...dados, id]
            );

            if (!resultado.rowCount) {
                return res.status(404).json({
                    erro: "Cliente nao encontrado."
                });
            }

            res.json({
                sucesso: true,
                cliente: resultado.rows[0]
            });

        } catch (erro) {
            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao editar cliente."
            });
        }
    });

    return router;
}
