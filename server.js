
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import pg from "pg";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

const pool = process.env.DATABASE_URL
    ? new pg.Pool({
        connectionString: process.env.DATABASE_URL
    })
    : null;

// Painel principal
app.get("/", (req, res) => {
    res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;"
    );

    res.sendFile(path.join(__dirname, "index.html"));
});

// Verificação do servidor
app.get("/api/health", async (req, res) => {
    let banco = "nao_configurado";

    if (pool) {
        try {
            await pool.query("SELECT 1");
            banco = "conectado";
        } catch {
            banco = "indisponivel";
        }
    }

    res.json({
        sistema: "BARBEARIA DON JK",
        servidor: "online",
        versao: "1.0.0",
        banco_de_dados: banco
    });
});

// Tratamento de páginas inexistentes
app.use((req, res) => {
    res.status(404).json({
        erro: "Pagina nao encontrada"
    });
});

// Inicialização do servidor
app.listen(PORT, "0.0.0.0", () => {
    console.log("==============================");
    console.log("BARBEARIA DON JK");
    console.log("Servidor iniciado com sucesso");
    console.log("Porta: " + PORT);
    console.log("==============================");
});
