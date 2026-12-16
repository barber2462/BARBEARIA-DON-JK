import express from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { exigirCargo } from './auth.js';
import { auditar, id, transacao, validar } from './regras.js';

// A página, a consulta de horários e o envio validam o mesmo conjunto.
const semTeste = " !~* '(^|[^[:alnum:]])(teste[s]?|test|demo|exemplo)([^[:alpha:]]|$)'";
export async function catalogo(c, publicar = false) {
    const { rows: equipe } = await c.query(
        `SELECT f.id, f.nome,
        COALESCE(MAX(EXTRACT(EPOCH FROM h.hora_fim-h.hora_inicio)/60),0)::int AS minutos,
        f.id=ANY(p.equipe) AS selecionado
        FROM funcionarios f JOIN usuarios u ON u.id=f.usuario_id
        CROSS JOIN preferencias_jk p LEFT JOIN horarios h ON h.funcionario_id=f.id AND h.ativo
        WHERE u.cargo='funcionario' AND u.ativo AND f.ativo AND f.nome` +
            semTeste +
            `
        GROUP BY f.id,p.equipe ORDER BY f.nome,f.id`,
    );
    const { rows: servicos } = await c.query(
        `SELECT s.id,s.nome,s.preco,s.duracao_minutos,
        s.id=ANY(p.servicos) AS selecionado FROM servicos s CROSS JOIN preferencias_jk p
        WHERE s.ativo AND s.preco>0 AND s.nome` +
            semTeste +
            ' ORDER BY s.nome,s.id',
    );
    if (!publicar) return { equipe, servicos };
    const opcoes = servicos.filter(
        (s) => s.selecionado && equipe.some((f) => f.selecionado && f.minutos >= s.duracao_minutos),
    );
    return {
        servicos: opcoes.map(({ id, nome, preco, duracao_minutos }) => ({
            id,
            nome,
            preco,
            duracao_minutos,
        })),
        equipe: equipe
            .filter((f) => f.selecionado && opcoes.some((s) => f.minutos >= s.duracao_minutos))
            .map((f) => ({
                id: f.id,
                nome: f.nome.trim().split(/\s+/)[0],
                servicos: opcoes.filter((s) => s.duracao_minutos <= f.minutos).map((s) => s.id),
            })),
    };
}

export async function selecao(c, b) {
    const todos = await catalogo(c);
    const escolher = (campo) => {
        const lista = b[campo] ?? [];
        validar(
            Array.isArray(lista) && lista.length <= todos[campo].length,
            'Atualize os cadastros e confira a seleção.',
        );
        const ids = new Set(lista.map(id));
        const ativos = todos[campo].filter((x) => ids.has(x.id));
        validar(ativos.length === ids.size, 'Um cadastro mudou. Atualize e confira a seleção.');
        return ativos;
    };
    const equipe = escolher('equipe'),
        servicos = escolher('servicos');
    if (b.online) {
        validar(
            equipe.length && servicos.length,
            'Marque pelo menos um profissional com horários e um serviço com preço.',
        );
        validar(
            equipe.every((f) => servicos.some((s) => s.duracao_minutos <= f.minutos)) &&
                servicos.every((s) => equipe.some((f) => s.duracao_minutos <= f.minutos)),
            'Confira as durações. Cada serviço e profissional precisa ter ao menos um horário compatível.',
        );
    }
    return [equipe.map((f) => f.id), servicos.map((s) => s.id)];
}

// Somente atendimentos antigos com as duas identificações de teste e sem efeito no caixa.
const candidatos = `SELECT a.id, a.inicio, a.teste_arquivado AS arquivado, a.status,
    f.nome AS profissional, cl.nome AS cliente, s.nome AS servico, cm.valor AS comissao
    FROM agendamentos a JOIN funcionarios f ON f.id=a.funcionario_id
    JOIN clientes cl ON cl.id=a.cliente_id JOIN servicos s ON s.id=a.servico_id
    LEFT JOIN comissoes cm ON cm.agendamento_id=a.id
    WHERE (a.teste_arquivado OR (a.fim < now() AND a.status IN ('concluido','cancelado','faltou')
    AND f.nome ~* '(^|[^[:alpha:]])teste([^[:alpha:]]|$)'
    AND cl.nome ~* '(^|[^[:alpha:]])teste([^[:alpha:]]|$)'
    AND cm.pago IS NOT TRUE AND cm.pago_em IS NULL
    AND NOT EXISTS(SELECT 1 FROM financeiro m WHERE m.agendamento_id=a.id)
    AND NOT EXISTS(SELECT 1 FROM vale_presentes v WHERE v.agendamento_id=a.id)
    AND NOT EXISTS(SELECT 1 FROM pedidos_online p WHERE p.agendamento_id=a.id)))`;

export function criarPreparo(pool) {
    const r = express.Router();
    r.use(exigirCargo('proprietario'));
    r.get('/', async (req, res) => {
        const opcoes = await catalogo(pool);
        const { rows: testes } = await pool.query(candidatos + ' ORDER BY a.inicio DESC');
        const email = !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.APP_URL);
        res.json({ ...opcoes, testes, email });
    });
    r.patch('/testes/:id', async (req, res) => {
        const numero = id(req.params.id),
            arquivar = req.body?.arquivar;
        validar(typeof arquivar === 'boolean');
        await transacao(pool, async (c) => {
            await c.query('SELECT id FROM agendamentos WHERE id=$1 FOR UPDATE', [numero]);
            const {
                rows: [alvo],
            } = await c.query(candidatos + ' AND a.id=$1', [numero]);
            validar(
                alvo && alvo.arquivado !== arquivar,
                'Atendimento indisponível. Atualize a página.',
                409,
            );
            await c.query('UPDATE agendamentos SET teste_arquivado=$2 WHERE id=$1', [numero, arquivar]);
            await auditar(
                c,
                req.session.usuario.id,
                (arquivar ? 'Arquivou' : 'Restaurou') + ' o atendimento de teste #' + numero,
            );
        });
        res.json({ sucesso: true });
    });
    r.post(
        '/exportar',
        rateLimit({
            windowMs: 900000,
            limit: 5,
            message: { erro: 'Aguarde 15 minutos antes de tentar novamente.' },
        }),
        async (req, res) => {
            const operador = req.session.usuario.id;
            const senha = req.body?.senha;
            const {
                rows: [u],
            } = await pool.query(
                "SELECT senha_hash FROM usuarios WHERE id=$1 AND ativo AND cargo='proprietario'",
                [operador],
            );
            validar(
                u &&
                    typeof senha === 'string' &&
                    Buffer.byteLength(senha) <= 72 &&
                    (await bcrypt.compare(senha, u.senha_hash)),
                'Confira a senha do proprietário.',
                403,
            );
            const copia = await transacao(
                pool,
                async (c) => {
                    const dados = {
                        usuarios: (
                            await c.query(
                                'SELECT id,nome,email,cargo,ativo,criado_em FROM usuarios ORDER BY id',
                            )
                        ).rows,
                    };
                    for (const tabela of [
                        'funcionarios',
                        'clientes',
                        'servicos',
                        'horarios',
                        'agendamentos',
                        'comissoes',
                        'financeiro',
                        'vale_presentes',
                        'preferencias_jk',
                        'pedidos_online',
                        'atividades',
                    ]) {
                        dados[tabela] = (await c.query('SELECT * FROM ' + tabela + ' ORDER BY id')).rows;
                    }
                    return { formato: 'JK-1', data: new Date(), dados };
                },
                true,
            );
            await auditar(pool, operador, 'Solicitou cópia dos dados de gestão');
            res.json(copia);
        },
    );
    return r;
}
