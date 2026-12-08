
import express from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import crypto from "node:crypto";
import { enviarEmailRecuperacao } from "./email.js";

function gerarHashToken(token) {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
}

function emailValido(email) {
    return typeof email === "string" &&
        email.trim().length <= 150 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function senhaValida(senha) {
    return typeof senha === "string" &&
        senha.length >= 12 &&
        Buffer.byteLength(senha, "utf8") <= 72;
}

export function criarAuth(pool) {
    const router = express.Router();

    const limiteLogin = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
            erro: "Muitas tentativas. Tente novamente em 15 minutos."
        }
    });

    const limiteRecuperacao = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 5,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
            erro: "Muitas solicitacoes. Aguarde 15 minutos."
        }
    });

    const limiteRedefinicao = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
            erro: "Muitas tentativas. Aguarde 15 minutos."
        }
    });

    // LOGIN
    router.post("/login", limiteLogin, async (req, res) => {
        try {
            const { email, senha } = req.body || {};

            if (
                !emailValido(email) ||
                typeof senha !== "string" ||
                !senha ||
                Buffer.byteLength(senha, "utf8") > 72
            ) {
                return res.status(400).json({
                    erro: "Informe email e senha validos."
                });
            }

            const resultado = await pool.query(
                `SELECT id, nome, email, senha_hash,
                        cargo, versao_sessao
                 FROM usuarios
                 WHERE email = $1 AND ativo = TRUE`,
                [email.trim().toLowerCase()]
            );

            const usuario = resultado.rows[0];

            if (!usuario || !(await bcrypt.compare(
                senha,
                usuario.senha_hash
            ))) {
                return res.status(401).json({
                    erro: "Email ou senha incorretos."
                });
            }

            req.session.regenerate((erro) => {
                if (erro) {
                    return res.status(500).json({
                        erro: "Falha ao iniciar sessao."
                    });
                }

                req.session.usuario = {
                    id: usuario.id,
                    nome: usuario.nome,
                    cargo: usuario.cargo
                };

                req.session.versao_sessao =
                    usuario.versao_sessao;

                req.session.save((erro) => {
                    if (erro) {
                        return res.status(500).json({
                            erro: "Falha ao salvar sessao."
                        });
                    }

                    res.json({
                        sucesso: true,
                        usuario: req.session.usuario
                    });
                });
            });

        } catch (erro) {
            console.error("Falha no login:", erro.message);

            res.status(500).json({
                erro: "Erro interno do sistema."
            });
        }
    });

    // SOLICITAR RECUPERACAO
    router.post(
        "/esqueci-senha",
        limiteRecuperacao,
        async (req, res) => {

            const { email } = req.body || {};

            if (!emailValido(email)) {
                return res.status(400).json({
                    erro: "Informe um email valido."
                });
            }

            const mensagem = {
                sucesso: true,
                mensagem: "Se o email estiver cadastrado, voce recebera as instrucoes de recuperacao."
            };

            let client;
            let token;
            let tokenHash;
            let usuario;

            try {
                client = await pool.connect();
                await client.query("BEGIN");

                const resultado = await client.query(
                    `SELECT id, email
                     FROM usuarios
                     WHERE email = $1 AND ativo = TRUE
                     FOR UPDATE`,
                    [email.trim().toLowerCase()]
                );

                usuario = resultado.rows[0];

                if (!usuario) {
                    await client.query("COMMIT");
                    return res.json(mensagem);
                }

                const recente = await client.query(
                    `SELECT id
                     FROM recuperacao_senhas
                     WHERE usuario_id = $1
                       AND utilizado_em IS NULL
                       AND expira_em > NOW()
                       AND criado_em > NOW() - INTERVAL '2 minutes'
                     LIMIT 1`,
                    [usuario.id]
                );

                if (recente.rows.length) {
                    await client.query("COMMIT");
                    return res.json(mensagem);
                }

                token = crypto.randomBytes(32).toString("hex");
                tokenHash = gerarHashToken(token);

                await client.query(
                    `UPDATE recuperacao_senhas
                     SET utilizado_em = NOW()
                     WHERE usuario_id = $1
                       AND utilizado_em IS NULL`,
                    [usuario.id]
                );

                await client.query(
                    `INSERT INTO recuperacao_senhas
                        (usuario_id, token_hash, expira_em)
                     VALUES ($1, $2, NOW() + INTERVAL '15 minutes')`,
                    [usuario.id, tokenHash]
                );

                await client.query("COMMIT");

            } catch (erro) {
                if (client) {
                    await client.query("ROLLBACK").catch(() => {});
                }

                console.error("Falha ao preparar recuperacao.");

                return res.json(mensagem);

            } finally {
                if (client) client.release();
            }

            // Resposta generica para proteger os usuarios
            res.json(mensagem);

            try {
                await enviarEmailRecuperacao(
                    usuario.email,
                    token
                );

                console.log("Email de recuperacao enviado.");

            } catch (erro) {
                console.error(
                    "Falha no envio de recuperacao:",
                    erro.message
                );

                await pool.query(
                    `UPDATE recuperacao_senhas
                     SET utilizado_em = NOW()
                     WHERE token_hash = $1
                       AND utilizado_em IS NULL`,
                    [tokenHash]
                ).catch(() => {});
            }
        }
    );

    // REDEFINIR SENHA
    router.post(
        "/redefinir-senha",
        limiteRedefinicao,
        async (req, res) => {

            const { token, senha, confirmarSenha } =
                req.body || {};

            if (
                typeof token !== "string" ||
                !/^[a-f0-9]{64}$/.test(token)
            ) {
                return res.status(400).json({
                    erro: "Link invalido."
                });
            }

            if (!senhaValida(senha)) {
                return res.status(400).json({
                    erro: "A senha deve ter pelo menos 12 caracteres e no maximo 72 bytes."
                });
            }

            if (senha !== confirmarSenha) {
                return res.status(400).json({
                    erro: "As senhas nao coincidem."
                });
            }

            const tokenHash = gerarHashToken(token);
            let client;

            try {
                client = await pool.connect();
                await client.query("BEGIN");

                const referencia = await client.query(
                    `SELECT usuario_id
                     FROM recuperacao_senhas
                     WHERE token_hash = $1`,
                    [tokenHash]
                );

                if (!referencia.rows.length) {
                    await client.query("ROLLBACK");

                    return res.status(400).json({
                        erro: "Link invalido ou expirado."
                    });
                }

                const usuarioId =
                    referencia.rows[0].usuario_id;

                const usuario = await client.query(
                    `SELECT id FROM usuarios
                     WHERE id = $1 AND ativo = TRUE
                     FOR UPDATE`,
                    [usuarioId]
                );

                if (!usuario.rows.length) {
                    await client.query("ROLLBACK");

                    return res.status(400).json({
                        erro: "Link invalido ou expirado."
                    });
                }

                const resultado = await client.query(
                    `UPDATE recuperacao_senhas
                     SET utilizado_em = NOW()
                     WHERE token_hash = $1
                       AND usuario_id = $2
                       AND utilizado_em IS NULL
                       AND expira_em > NOW()
                     RETURNING id`,
                    [tokenHash, usuarioId]
                );

                if (!resultado.rows.length) {
                    await client.query("ROLLBACK");

                    return res.status(400).json({
                        erro: "Link invalido ou expirado."
                    });
                }

                const novaSenhaHash =
                    await protegerSenha(senha);

                await client.query(
                    `UPDATE usuarios
                     SET senha_hash = $1,
                         versao_sessao = versao_sessao + 1
                     WHERE id = $2`,
                    [novaSenhaHash, usuarioId]
                );

                await client.query(
                    `UPDATE recuperacao_senhas
                     SET utilizado_em = NOW()
                     WHERE usuario_id = $1
                       AND utilizado_em IS NULL`,
                    [usuarioId]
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

                console.error("Falha na redefinicao de senha.");

                res.status(500).json({
                    erro: "Nao foi possivel redefinir a senha."
                });

            } finally {
                if (client) client.release();
            }
        }
    );

    // VERIFICAR SESSAO
    router.get("/sessao", exigirLogin, (req, res) => {
        res.json({
            autenticado: true,
            usuario: req.session.usuario
        });
    });

    // LOGOUT
    router.post("/logout", (req, res) => {
        req.session.destroy((erro) => {
            if (erro) {
                return res.status(500).json({
                    erro: "Erro ao sair."
                });
            }

            res.clearCookie("jk.sid", { path: "/" });

            res.json({
                sucesso: true
            });
        });
    });

    return router;
}

// PROTEGER AREAS PRIVADAS
export function exigirLogin(req, res, next) {
    if (!req.session?.usuario) {
        return res.status(401).json({
            erro: "Acesso nao autorizado."
        });
    }

    next();
}

// PERMISSOES POR CARGO
export function exigirCargo(...cargos) {
    return (req, res, next) => {
        if (!req.session?.usuario) {
            return res.status(401).json({
                erro: "Faca login primeiro."
            });
        }

        if (!cargos.includes(req.session.usuario.cargo)) {
            return res.status(403).json({
                erro: "Voce nao possui permissao."
            });
        }

        next();
    };
}

// PROTEGER SENHAS
export async function protegerSenha(senha) {
    if (!senhaValida(senha)) {
        throw new Error("Senha fora dos requisitos.");
    }

    return bcrypt.hash(senha, 12);
}
