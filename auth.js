
import express from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";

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

    // Login dos usuarios
    router.post("/login", limiteLogin, async (req, res) => {
        try {
            const { email, senha } = req.body;

            if (
                typeof email !== "string" ||
                typeof senha !== "string" ||
                !email.trim() ||
                !senha ||
                email.length > 150 ||
                Buffer.byteLength(senha, "utf8") > 72
            ) {
                return res.status(400).json({
                    erro: "Informe email e senha validos."
                });
            }

            const resultado = await pool.query(
                `SELECT id, nome, email, senha_hash, cargo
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
            console.error("Erro de autenticacao:", erro.message);

            res.status(500).json({
                erro: "Erro interno do sistema."
            });
        }
    });

    // Verificar sessao atual
    router.get("/sessao", exigirLogin, (req, res) => {
        res.json({
            autenticado: true,
            usuario: req.session.usuario
        });
    });

    // Encerrar sessao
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

// Proteger areas privadas
export function exigirLogin(req, res, next) {
    if (!req.session?.usuario) {
        return res.status(401).json({
            erro: "Acesso nao autorizado."
        });
    }

    next();
}

// Verificar permissoes por cargo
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

// Criptografia de senhas
export async function protegerSenha(senha) {
    if (
        typeof senha !== "string" ||
        senha.length < 12 ||
        Buffer.byteLength(senha, "utf8") > 72
    ) {
        throw new Error("Senha fora dos requisitos.");
    }

    return bcrypt.hash(senha, 12);
}
