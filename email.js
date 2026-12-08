
export async function enviarEmailRecuperacao(email, token) {
    const apiKey = process.env.RESEND_API_KEY;
    const remetente = process.env.EMAIL_FROM;
    const appUrl = process.env.APP_URL;

    if (!apiKey || !remetente || !appUrl) {
        throw new Error("Servico de email nao configurado.");
    }

    const link = new URL("/", appUrl);
    link.hash = `recuperar=${encodeURIComponent(token)}`;

    const resposta = await fetch("https://api.resend.com/emails", {
        method: "POST",

        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
        },

        signal: AbortSignal.timeout(15000),

        body: JSON.stringify({
            from: `Barbearia Don JK <${remetente}>`,
            to: [email],

            subject: "Recuperacao de senha - Barbearia Don JK",

            html: `
                <div style="background:#111;color:#fff;padding:30px;font-family:Arial,sans-serif;border-radius:12px;">

                    <h1 style="color:#D4AF37;text-align:center;">
                        BARBEARIA DON JK
                    </h1>

                    <h2>Recuperação de senha</h2>

                    <p>Recebemos uma solicitação para redefinir sua senha.</p>

                    <p>Clique no botão abaixo para criar uma nova senha.</p>

                    <div style="text-align:center;margin:30px 0;">
                        <a href="${link.href}"
                           style="background:#D4AF37;color:#111;padding:15px 25px;text-decoration:none;border-radius:8px;font-weight:bold;">
                            REDEFINIR MINHA SENHA
                        </a>
                    </div>

                    <p>Este link é válido por 15 minutos e poderá ser utilizado apenas uma vez.</p>

                    <p>Se você não solicitou a recuperação, ignore este e-mail.</p>

                    <hr style="border:1px solid #333;">

                    <p style="color:#D4AF37;text-align:center;">
                        BARBEARIA DON JK<br>
                        Sistema de Gestão
                    </p>

                </div>
            `
        })
    });

    if (!resposta.ok) {
        throw new Error(
            `Falha no envio de email: HTTP ${resposta.status}`
        );
    }

    return true;
}
