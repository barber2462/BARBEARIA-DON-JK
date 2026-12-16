
import express from "express";
import { protegerSenha, exigirCargo } from "./auth.js";

async function invalidarRecuperacao(client, id) {
    await client.query(`UPDATE recuperacao_senhas SET utilizado_em=now()
        WHERE usuario_id=$1 AND utilizado_em IS NULL`, [id]);
}

export function criarFuncionarios(pool) {
    const router = express.Router();

    // Verificar acesso administrativo
    router.use(async (req, res, next) => {
        try {
            const id = req.session?.usuario?.id;

            if (!id) {
                return res.status(401).json({
                    erro: "Faca login primeiro."
                });
            }

            const resultado = await pool.query(
                `SELECT id, cargo, ativo
                 FROM usuarios WHERE id = $1`,
                [id]
            );

            const usuario = resultado.rows[0];

            if (!usuario || !usuario.ativo) {
                return res.status(403).json({
                    erro: "Conta desativada."
                });
            }

            if (!["proprietario", "recepcao"].includes(usuario.cargo)) {
                return res.status(403).json({
                    erro: "Acesso nao permitido."
                });
            }

            req.operador = usuario;
            next();

        } catch (erro) {
            console.error(erro.message);
            res.status(500).json({
                erro: "Falha ao verificar acesso."
            });
        }
    });

    // Listar equipe
    router.get("/", async (req, res) => {
        try {
            if (req.operador.cargo === "recepcao") {
                const { rows } = await pool.query(`SELECT f.id AS funcionario_id, f.nome, f.ativo
                    FROM funcionarios f JOIN usuarios u ON f.usuario_id=u.id
                    WHERE f.ativo AND u.ativo AND u.cargo='funcionario' ORDER BY f.nome`);
                return res.json(rows);
            }
            const resultado = await pool.query(
                `SELECT
                    u.id AS usuario_id,
                    u.nome,
                    u.email,
                    u.cargo,
                    u.ativo,
                    f.id AS funcionario_id,
                    f.telefone,
                    f.especialidade,
                    f.comissao
                 FROM usuarios u
                 LEFT JOIN funcionarios f
                    ON f.usuario_id = u.id
                 WHERE u.cargo <> 'proprietario'
                   AND ($1 = 'proprietario'
                        OR u.cargo = 'funcionario')
                 ORDER BY u.nome`,
                [req.operador.cargo]
            );

            res.json(resultado.rows);

        } catch (erro) {
            console.error(erro.message);
            res.status(500).json({
                erro: "Erro ao listar equipe."
            });
        }
    });

    router.use(exigirCargo("proprietario"));

    // Cadastrar membro da equipe
    router.post("/", async (req, res) => {
        let client;

        try {
            const {
                nome,
                email,
                senha,
                cargo = "funcionario",
                telefone = "",
                especialidade = "",
                comissao = 0
            } = req.body || {};

            if (
                typeof nome !== "string" ||
                !nome.trim() ||
                nome.length > 150 ||
                typeof email !== "string" ||
                email.length > 150 ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
                typeof senha !== "string" ||
                senha.length < 12 ||
                Buffer.byteLength(senha, "utf8") > 72 ||
                typeof telefone !== "string" ||
                telefone.length > 30 ||
                typeof especialidade !== "string" ||
                especialidade.length > 150
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos. Verifique os campos."
                });
            }

            if (!["funcionario", "recepcao"].includes(cargo)) {
                return res.status(400).json({
                    erro: "Cargo invalido."
                });
            }

            if (
                cargo === "recepcao" &&
                req.operador.cargo !== "proprietario"
            ) {
                return res.status(403).json({
                    erro: "Somente o proprietario pode cadastrar recepcionistas."
                });
            }

            if (
                !["number", "string"].includes(typeof comissao) ||
                String(comissao).trim() === "" ||
                !Number.isFinite(Number(comissao)) ||
                Number(comissao) < 0 ||
                Number(comissao) > 100
            ) {
                return res.status(400).json({
                    erro: "Comissao deve estar entre 0 e 100."
                });
            }

            const senhaHash = await protegerSenha(senha);

            client = await pool.connect();
            await client.query("BEGIN");

            const resultado = await client.query(
                `INSERT INTO usuarios
                    (nome, email, senha_hash, cargo)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id, nome, email, cargo`,
                [
                    nome.trim(),
                    email.trim().toLowerCase(),
                    senhaHash,
                    cargo
                ]
            );

            const usuario = resultado.rows[0];

            if (cargo === "funcionario") {
                await client.query(
                    `INSERT INTO funcionarios
                        (usuario_id, nome, telefone,
                         especialidade, comissao)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [
                        usuario.id,
                        nome.trim(),
                        telefone.trim(),
                        especialidade.trim(),
                        Number(comissao)
                    ]
                );
            }

            await client.query(
                `INSERT INTO atividades
                    (usuario_id, acao)
                 VALUES ($1, $2)`,
                [
                    req.operador.id,
                    "Cadastro de usuario ID " + usuario.id
                ]
            );

            await client.query("COMMIT");

            res.status(201).json({
                sucesso: true,
                usuario
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK").catch(() => {});
            }

            if (erro.code === "23505") {
                return res.status(409).json({
                    erro: "Email ja cadastrado."
                });
            }

            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao cadastrar usuario."
            });

        } finally {
            if (client) client.release();
        }
    });

    // Ativar ou desativar conta
    router.patch("/:id/status", async (req, res) => {
        let client;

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

            client = await pool.connect();
            await client.query("BEGIN");

            const resultado = await client.query(
                `UPDATE usuarios
                 SET ativo = $1, versao_sessao = versao_sessao + 1
                 WHERE id = $2
                   AND cargo <> 'proprietario'
                   AND ($3 = 'proprietario'
                        OR cargo = 'funcionario')
                 RETURNING id, nome, ativo`,
                [ativo, id, req.operador.cargo]
            );

            if (!resultado.rowCount) {
                await client.query("ROLLBACK");

                return res.status(404).json({
                    erro: "Usuario nao encontrado ou acesso negado."
                });
            }

            await invalidarRecuperacao(client, id);
            await client.query(
                `UPDATE funcionarios
                 SET ativo = $1
                 WHERE usuario_id = $2`,
                [ativo, id]
            );

            await client.query(
                `INSERT INTO atividades
                    (usuario_id, acao)
                 VALUES ($1, $2)`,
                [
                    req.operador.id,
                    (ativo ? "Ativacao" : "Desativacao") +
                    " do usuario ID " + id
                ]
            );

            await client.query("COMMIT");

            res.json({
                sucesso: true,
                usuario: resultado.rows[0]
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK").catch(() => {});
            }

            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao alterar status."
            });

        } finally {
            if (client) client.release();
        }
    });

    // Editar membro da equipe
    router.put("/:id", async (req, res) => {
        let client;

        try {
            const id = Number(req.params.id);

            const {
                nome,
                email,
                telefone = "",
                especialidade = "",
                comissao = 0
            } = req.body || {};

            if (
                !Number.isSafeInteger(id) ||
                id <= 0 ||
                typeof nome !== "string" ||
                !nome.trim() ||
                nome.length > 150 ||
                typeof email !== "string" ||
                email.length > 150 ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
                typeof telefone !== "string" ||
                telefone.length > 30 ||
                typeof especialidade !== "string" ||
                especialidade.length > 150 ||
                !["number", "string"].includes(typeof comissao) ||
                String(comissao).trim() === "" ||
                !Number.isFinite(Number(comissao)) ||
                Number(comissao) < 0 ||
                Number(comissao) > 100
            ) {
                return res.status(400).json({
                    erro: "Dados invalidos."
                });
            }

            client = await pool.connect();
            await client.query("BEGIN");

            const anterior = await client.query("SELECT email FROM usuarios WHERE id=$1 FOR UPDATE", [id]);
            const resultado = await client.query(
                `UPDATE usuarios
                 SET nome = $1, email = $2,
                     versao_sessao = versao_sessao + CASE WHEN email <> $2::varchar THEN 1 ELSE 0 END
                 WHERE id = $3
                   AND cargo <> 'proprietario'
                   AND ($4 = 'proprietario'
                        OR cargo = 'funcionario')
                 RETURNING id, nome, email, cargo`,
                [
                    nome.trim(),
                    email.trim().toLowerCase(),
                    id,
                    req.operador.cargo
                ]
            );

            if (!resultado.rowCount) {
                await client.query("ROLLBACK");

                return res.status(404).json({
                    erro: "Usuario nao encontrado ou acesso negado."
                });
            }

            const usuario = resultado.rows[0];
            if (anterior.rows[0].email !== usuario.email) await invalidarRecuperacao(client, id);

            if (usuario.cargo === "funcionario") {
                await client.query(
                    `UPDATE funcionarios
                     SET nome = $1,
                         telefone = $2,
                         especialidade = $3,
                         comissao = $4
                     WHERE usuario_id = $5`,
                    [
                        nome.trim(),
                        telefone.trim(),
                        especialidade.trim(),
                        Number(comissao),
                        id
                    ]
                );
            }

            await client.query(
                `INSERT INTO atividades
                    (usuario_id, acao)
                 VALUES ($1, $2)`,
                [
                    req.operador.id,
                    "Edicao do usuario ID " + id
                ]
            );

            await client.query("COMMIT");

            res.json({
                sucesso: true,
                usuario
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK").catch(() => {});
            }

            if (erro.code === "23505") {
                return res.status(409).json({
                    erro: "Email ja cadastrado."
                });
            }

            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao editar usuario."
            });

        } finally {
            if (client) client.release();
        }
    });

    
    // Redefinir senha de membro da equipe
    router.patch("/:id/senha", async (req, res) => {
        let client;

        try {
            if (req.operador.cargo !== "proprietario") {
                return res.status(403).json({
                    erro: "Somente o proprietario pode redefinir senhas."
                });
            }

            const id = Number(req.params.id);
            const { senha } = req.body || {};

            if (
                !Number.isSafeInteger(id) ||
                id <= 0 ||
                typeof senha !== "string" ||
                senha.length < 12 ||
                Buffer.byteLength(senha, "utf8") > 72
            ) {
                return res.status(400).json({
                    erro: "Informe uma senha valida com no minimo 12 caracteres."
                });
            }

            const senhaHash = await protegerSenha(senha);

            client = await pool.connect();
            await client.query("BEGIN");

            const resultado = await client.query(
                `UPDATE usuarios
                 SET senha_hash = $1, versao_sessao = versao_sessao + 1
                 WHERE id = $2
                   AND cargo IN ('funcionario', 'recepcao')
                 RETURNING id, nome`,
                [senhaHash, id]
            );

            if (!resultado.rowCount) {
                await client.query("ROLLBACK");

                return res.status(404).json({
                    erro: "Usuario nao encontrado."
                });
            }

            await invalidarRecuperacao(client, id);
            // Remover sessoes existentes
            await client.query(
                `DELETE FROM sessoes
                 WHERE sess->'usuario'->>'id' = $1`,
                [String(id)]
            );

            // Registrar alteracao administrativa
            await client.query(
                `INSERT INTO atividades
                    (usuario_id, acao)
                 VALUES ($1, $2)`,
                [
                    req.operador.id,
                    "Redefinicao de senha do usuario ID " + id
                ]
            );

            await client.query("COMMIT");

            res.json({
                sucesso: true,
                mensagem: "Senha redefinida com sucesso."
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK").catch(() => {});
            }

            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao redefinir senha."
            });

        } finally {
            if (client) client.release();
        }
    });

    // Excluir usuario inativo
    router.delete("/:id", async (req, res) => {
        let client;

        try {
            if (req.operador.cargo !== "proprietario") {
                return res.status(403).json({
                    erro: "Somente o proprietario pode excluir usuarios."
                });
            }

            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) || id <= 0) {
                return res.status(400).json({
                    erro: "ID invalido."
                });
            }

            client = await pool.connect();
            await client.query("BEGIN");

            const resultado = await client.query(
                `SELECT id, nome, cargo, ativo
                 FROM usuarios
                 WHERE id = $1
                 FOR UPDATE`,
                [id]
            );

            const usuario = resultado.rows[0];

            if (!usuario || usuario.cargo === "proprietario") {
                await client.query("ROLLBACK");

                return res.status(403).json({
                    erro: "Usuario inexistente ou protegido."
                });
            }

            if (usuario.ativo !== false) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    erro: "Desative o usuario antes de excluir."
                });
            }

            const funcionario = await client.query(
                `SELECT id FROM funcionarios
                 WHERE usuario_id = $1
                 FOR UPDATE`,
                [id]
            );

            const atividades = await client.query(
                `SELECT id FROM atividades
                 WHERE usuario_id = $1 LIMIT 1`,
                [id]
            );

            if (atividades.rowCount) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    erro: "Usuario possui historico de atividades."
                });
            }

            if (funcionario.rowCount) {
                const funcionarioId = funcionario.rows[0].id;

                const vinculos = await client.query(
                    `SELECT
                        EXISTS (
                            SELECT 1 FROM agendamentos
                            WHERE funcionario_id = $1
                        ) AS agenda,
                        EXISTS (
                            SELECT 1 FROM comissoes
                            WHERE funcionario_id = $1
                        ) AS comissoes`,
                    [funcionarioId]
                );

                if (
                    vinculos.rows[0].agenda ||
                    vinculos.rows[0].comissoes
                ) {
                    await client.query("ROLLBACK");

                    return res.status(409).json({
                        erro: "Funcionario possui historico protegido."
                    });
                }

                await client.query(
                    `DELETE FROM horarios
                     WHERE funcionario_id = $1`,
                    [funcionarioId]
                );

                await client.query(
                    `DELETE FROM funcionarios
                     WHERE id = $1`,
                    [funcionarioId]
                );
            }

            await client.query(
                `DELETE FROM sessoes
                 WHERE sess->'usuario'->>'id' = $1`,
                [String(id)]
            );

            await client.query(
                `DELETE FROM usuarios WHERE id = $1`,
                [id]
            );

            await client.query(
                `INSERT INTO atividades
                    (usuario_id, acao)
                 VALUES ($1, $2)`,
                [
                    req.operador.id,
                    "Exclusao definitiva do usuario ID " + id
                ]
            );

            await client.query("COMMIT");

            res.json({
                sucesso: true,
                mensagem: "Usuario excluido com sucesso."
            });

        } catch (erro) {
            if (client) {
                await client.query("ROLLBACK").catch(() => {});
            }

            if (erro.code === "23503") {
                return res.status(409).json({
                    erro: "Usuario possui registros vinculados."
                });
            }

            console.error(erro.message);

            res.status(500).json({
                erro: "Erro ao excluir usuario."
            });

        } finally {
            if (client) client.release();
        }
    });


    return router;
}
