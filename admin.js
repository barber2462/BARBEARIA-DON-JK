
import { protegerSenha } from "./auth.js";

export async function criarProprietario(pool) {
    const nome = process.env.ADMIN_NAME?.trim();
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const senha = process.env.ADMIN_PASSWORD;

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        await client.query(
            "SELECT pg_advisory_xact_lock(20261130)"
        );

        const existente = await client.query(
            `SELECT id FROM usuarios
             WHERE cargo = 'proprietario'
             LIMIT 1`
        );

        if (existente.rows.length > 0) {
            await client.query("COMMIT");
            console.log("Proprietario ja cadastrado.");
            return;
        }

        if (!nome || !email || !senha) {
            throw new Error(
                "Configure ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD."
            );
        }

        if (
            nome.length > 150 ||
            email.length > 150 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            throw new Error("Dados do proprietario invalidos.");
        }

        const senhaHash = await protegerSenha(senha);

        await client.query(
            `INSERT INTO usuarios
             (nome, email, senha_hash, cargo, ativo)
             VALUES ($1, $2, $3, 'proprietario', TRUE)`,
            [nome, email, senhaHash]
        );

        await client.query("COMMIT");

        console.log("Proprietario cadastrado com sucesso.");

    } catch (erro) {
        await client.query("ROLLBACK");
        throw erro;

    } finally {
        client.release();
    }
}
