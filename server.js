
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import pg from "pg";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import { criarAuth } from "./auth.js";
import { criarProprietario } from "./admin.js";
import { criarFuncionarios } from "./funcionarios.js";
import { criarHorarios } from "./horarios.js";
import { criarServicos } from "./servicos.js";

import { criarClientes } from "./clientes.js";
import { criarAgendamentos } from "./agendamentos.js";
import { criarNotificacoes } from "./notificacoes.js";
import { criarFinanceiro } from "./financeiro.js";
import { criarComissoes } from "./comissoes.js";
import { criarPreparo } from "./preparo.js";
import { criarOperacao } from "./operacao.js";
const app = express();
const PORT = process.env.PORT || 3000;
const production = process.env.NODE_ENV === "production";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL nao configurada.");
}

if (!process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres.");
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL
});

const PgSession = connectPgSimple(session);

if (production) {
    app.set("trust proxy", 1);
}

app.disable("x-powered-by");

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            scriptSrcAttr: ["'none'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:"],
            objectSrc: ["'none'"]
        }
    }
}));

app.use(express.json({ limit: "1mb" }));

// Protecao contra requisicoes externas
app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");

    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        const origin = req.get("origin");
        const expected = `${req.protocol}://${req.get("host")}`;

        if (!origin || origin !== expected) {
            return res.status(403).json({
                erro: "Origem nao autorizada."
            });
        }

        if (!req.is("application/json")) {
            return res.status(415).json({
                erro: "Formato JSON obrigatorio."
            });
        }
    }

    next();
});

// Sessoes armazenadas no PostgreSQL
app.use(session({
    store: new PgSession({
        pool,
        tableName: "sessoes",
        createTableIfMissing: true
    }),
    name: "jk.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: production,
        sameSite: "strict",
        maxAge: 8 * 60 * 60 * 1000
    }
}));


// Atualizar permissoes e validar versao da sessao
app.use("/api", async (req, res, next) => {
    if (!req.session.usuario) {
        return next();
    }

    try {
        const resultado = await pool.query(
            `SELECT id, nome, cargo, versao_sessao
             FROM usuarios
             WHERE id = $1 AND ativo = TRUE`,
            [req.session.usuario.id]
        );

        const usuario = resultado.rows[0];

        if (
            !usuario ||
            req.session.versao_sessao !== usuario.versao_sessao
        ) {
            return req.session.destroy(() => {
                res.clearCookie("jk.sid", { path: "/" });

                res.status(401).json({
                    erro: "Sessao encerrada. Faca login novamente."
                });
            });
        }

        req.session.usuario = {
            id: usuario.id,
            nome: usuario.nome,
            cargo: usuario.cargo
        };

        next();

    } catch (erro) {
        next(erro);
    }
});



// Autenticacao
app.use("/api/auth", criarAuth(pool));
app.use("/api/funcionarios", criarFuncionarios(pool));
app.use("/api/horarios", criarHorarios(pool));
app.use("/api/servicos", criarServicos(pool));

app.use("/api/clientes", criarClientes(pool));
app.use("/api/agendamentos", criarAgendamentos(pool));
app.use("/api/notificacoes", criarNotificacoes(pool));
app.use("/api/financeiro", criarFinanceiro(pool));
app.use("/api/comissoes", criarComissoes(pool));
app.use("/api/preparo", criarPreparo(pool));
app.use("/api", criarOperacao(pool));
for (const arquivo of ["copia.js","painel.js","painel.css","reservar.js","manifest.webmanifest","jk192.png","jk512.png","sw.js"]) {
    app.get("/"+arquivo,(req,res)=>res.sendFile(path.join(__dirname,arquivo)));
}
app.get("/reservar",(req,res)=>res.sendFile(path.join(__dirname,"reservar.html")));
// JavaScript da interface
app.get("/app.js", (req, res) => {
    res.sendFile(path.join(__dirname, "app.js"));
});


// Painel principal
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// Verificacao do sistema
app.get("/api/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            sistema: "BARBEARIA DON JK",
            servidor: "online",
            banco_de_dados: "conectado",
            versao: "2.1.0"
        });

    } catch {
        res.status(503).json({
            servidor: "online",
            banco_de_dados: "indisponivel"
        });
    }
});

// Paginas inexistentes
app.use((req, res) => {
    res.status(404).json({
        erro: "Pagina nao encontrada."
    });
});

// Tratamento de erros
app.use((erro, req, res, next) => {
    if (erro.statusJK) return res.status(erro.statusJK).json({erro:erro.message});
    if (erro.code==="23505" || erro.code==="23P01")
        return res.status(409).json({erro:"Registro já processado ou horário indisponível. Atualize a tela."});
    if (erro.type==="entity.parse.failed") return res.status(400).json({erro:"JSON inválido."});
    console.error("Erro interno:", erro.message);

    res.status(500).json({
        erro: "Erro interno do sistema."
    });
});

// Inicializar banco de dados e servidor
async function iniciar() {
    const sql = await fs.readFile(
        path.join(__dirname, "database.sql"),
        "utf8"
    );

    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("COMMIT");

    } catch (erro) {
        await client.query("ROLLBACK");
        throw erro;

    } finally {
        client.release();
    }

    console.log("Banco de dados inicializado.");
    
await criarProprietario(pool);
    
    app.listen(PORT, "0.0.0.0", () => {
        console.log("==============================");
        console.log("BARBEARIA DON JK");
        console.log("Servidor iniciado com sucesso");
        console.log("Porta: " + PORT);
        console.log("==============================");
    });
}

iniciar().catch((erro) => {
    console.error("Falha na inicializacao:", erro.message);
    process.exit(1);
});
