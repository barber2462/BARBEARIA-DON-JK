import { catalogo, selecao } from './preparo.js';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { exigirCargo } from './auth.js';
import { id, data, texto, transacao, validar, auditar, fuso } from './regras.js';
import { disponiveis, notificarReserva } from './agendamentos.js';

const balcao = exigirCargo('proprietario', 'recepcao');
const dono = exigirCargo('proprietario');
async function preferencias(c) {
    const {
        rows: [p],
    } = await c.query(`SELECT nome,online,dias,
        (now() AT TIME ZONE 'America/Manaus')::date::text AS hoje,
        ((now() AT TIME ZONE 'America/Manaus')::date+dias)::text AS limite
        FROM preferencias_jk WHERE id=1`);
    return p;
}
async function conferir(c, dia, prof, serv) {
    const p = await preferencias(c);
    validar(p.online, 'Os pedidos online estão fechados.', 403);
    const opcoes = await catalogo(c, true);
    validar(
        opcoes.equipe.some((f) => f.id === prof && f.servicos.includes(serv)),
        'Profissional ou serviço indisponível.',
        409,
    );
    validar(data(dia) >= p.hoje && dia <= p.limite, 'Data fora do período de reservas.');
}

export function criarOperacao(pool) {
    const r = express.Router();
    r.get('/preferencias', balcao, async (req, res) => res.json(await preferencias(pool)));
    r.put('/preferencias', dono, async (req, res) => {
        const b = req.body || {};
        validar(typeof b.online === 'boolean' && Number.isInteger(b.dias) && b.dias >= 1 && b.dias <= 90);
        await transacao(pool, async (c) => {
            const [equipe, servicos] = await selecao(c, b);
            await c.query(
                'UPDATE preferencias_jk SET nome=$1,online=$2,dias=$3,equipe=$4,servicos=$5 WHERE id=1',
                [texto(b.nome, 100), b.online, b.dias, equipe, servicos],
            );
            await auditar(
                c,
                req.session.usuario.id,
                'Configurações atualizadas. Reservas online ' + (b.online ? 'ativas' : 'fechadas'),
            );
        });
        res.json(await preferencias(pool));
    });
    r.get('/atividades', dono, async (req, res) => {
        const a = await pool.query(`SELECT a.acao,a.criado_em,u.nome FROM atividades a
            LEFT JOIN usuarios u ON u.id=a.usuario_id ORDER BY a.id DESC LIMIT 80`);
        res.json(a.rows);
    });
    r.get('/minha-agenda', exigirCargo('funcionario'), async (req, res) => {
        const a = await pool.query(
            `SELECT a.id,a.inicio,a.fim,a.status,a.valor,s.nome AS servico,c.nome AS cliente
            FROM agendamentos a JOIN funcionarios f ON a.funcionario_id=f.id
            JOIN servicos s ON s.id=a.servico_id JOIN clientes c ON c.id=a.cliente_id
            WHERE f.usuario_id=$1 AND NOT a.teste_arquivado AND (a.inicio AT TIME ZONE $2)::date=$3::date ORDER BY a.inicio`,
            [req.session.usuario.id, fuso, data(req.query.data)],
        );
        res.json(a.rows);
    });
    r.use(
        '/publico',
        rateLimit({
            windowMs: 60000,
            limit: 90,
            message: { erro: 'Aguarde um minuto e tente novamente.' },
        }),
    );
    r.get('/publico', async (req, res) => {
        const p = await preferencias(pool);
        if (!p.online) return res.json({ online: false });
        const opcoes = await catalogo(pool, true);
        if (!opcoes.equipe.length) return res.json({ online: false });
        res.json({ ...p, ...opcoes });
    });
    r.get('/publico/horarios', async (req, res) => {
        const b = req.query;
        await conferir(pool, b.data, id(b.funcionario), id(b.servico));
        const v = await disponiveis(pool, id(b.funcionario), id(b.servico), b.data);
        res.json(v.rows.map((h) => h.horario));
    });
    r.post(
        '/publico',
        rateLimit({
            windowMs: 15 * 60000,
            limit: 8,
            message: { erro: 'Limite de solicitações. Tente mais tarde.' },
        }),
        async (req, res) => {
            const b = req.body || {},
                prof = id(b.funcionario),
                serv = id(b.servico);
            const tel = texto(b.telefone, 25).replace(/[ ()+.-]/g, '');
            validar(/^(55)?[1-9]\d{9,10}$/.test(tel), 'Informe o telefone com DDD.');
            const nome = texto(b.nome, 100);
            validar(
                nome.length >= 2 && b.consentimento === true,
                'Confira o nome e a autorização para contato.',
            );
            await transacao(pool, async (c) => {
                await c.query('SELECT id FROM preferencias_jk WHERE id=1 FOR SHARE');
                const {
                    rows: [item],
                } = await c.query('SELECT preco,duracao_minutos FROM servicos WHERE id=$1 FOR SHARE', [
                    serv,
                ]);
                await c.query('SELECT id FROM funcionarios WHERE id=$1 FOR SHARE', [prof]);
                await conferir(c, b.data, prof, serv);
                validar(
                    item && b.preco === item.preco && b.duracao === item.duracao_minutos,
                    'O preço ou a duração mudou. Atualize a página e escolha o serviço novamente.',
                    409,
                );
                const h = await disponiveis(c, prof, serv, b.data);
                const vaga = h.rows.find((v) => v.horario === b.horario);
                validar(vaga, 'O horário não está mais disponível.', 409);
                const {
                    rows: [pedido],
                } = await c.query(
                    `INSERT INTO pedidos_online
                    (nome,telefone,servico_id,funcionario_id,inicio,valor,duracao)
                    SELECT $1,$2,id,$3,$4,preco,duracao_minutos FROM servicos WHERE ativo AND id=$5
                    RETURNING id`,
                    [nome, tel, prof, vaga.inicio, serv],
                );
                validar(pedido, 'O serviço foi alterado.', 409);
                await c.query(
                    `INSERT INTO notificacoes(usuario_id,tipo,titulo,mensagem,chave_evento)
                    SELECT id,'pedido_online','Novo pedido online',$1,$2 FROM usuarios
                    WHERE ativo AND cargo IN ('recepcao','proprietario')`,
                    ['Confira o pedido #' + pedido.id + ' em Agendamento online.', 'pedido:' + pedido.id],
                );
            });
            res.status(201).json({ sucesso: true });
        },
    );
    r.get('/pedidos', balcao, async (req, res) => {
        const { rows } =
            await pool.query(`SELECT p.id,p.nome,p.telefone,p.inicio,p.valor,p.estado,p.agendamento_id,
            s.nome AS servico,f.nome AS profissional
            FROM pedidos_online p JOIN servicos s ON p.servico_id=s.id JOIN funcionarios f ON f.id=p.funcionario_id
            WHERE p.estado='pendente' OR p.criado_em>now()-interval '30 days'
            ORDER BY (p.estado='pendente') DESC,p.inicio,p.id`);
        res.json(rows);
    });
    r.post('/pedidos/:id', balcao, async (req, res) => {
        const numero = id(req.params.id),
            estado = req.body?.estado;
        validar(['confirmado', 'recusado'].includes(estado));
        const agendamento = await transacao(pool, async (c) => {
            const {
                rows: [p],
            } = await c.query(
                `SELECT *,to_char(inicio AT TIME ZONE $2,'YYYY-MM-DD') AS dia
                FROM pedidos_online WHERE id=$1 AND estado='pendente' FOR UPDATE`,
                [numero, fuso],
            );
            validar(p, 'Este pedido já foi tratado ou não existe.', 409);
            let reserva = null;
            if (estado === 'confirmado') {
                await c.query('SELECT pg_advisory_xact_lock(4501, $1::integer)', [p.funcionario_id]);
                const vagas = await disponiveis(c, p.funcionario_id, p.servico_id, p.dia);
                const vaga = vagas.rows.find((v) => +v.inicio === +p.inicio);
                validar(vaga, 'Horário indisponível. Combine outra data com o cliente.', 409);
                const {
                    rows: [s],
                } = await c.query(
                    `SELECT id FROM servicos WHERE id=$1 AND ativo
                    AND preco=$2 AND duracao_minutos=$3 FOR SHARE`,
                    [p.servico_id, p.valor, p.duracao],
                );
                validar(s, 'Preço ou duração mudou. Confira com o cliente antes de reagendar.', 409);
                const existente = await c.query(
                    `SELECT id FROM clientes WHERE lower(nome)=lower($1)
                    AND regexp_replace(telefone,'[^0-9]','','g')=$2 ORDER BY id LIMIT 2`,
                    [p.nome, p.telefone],
                );
                const cliente =
                    existente.rowCount === 1
                        ? existente.rows[0]
                        : (
                              await c.query(
                                  'INSERT INTO clientes(nome,telefone) VALUES ($1,$2) RETURNING id',
                                  [p.nome, p.telefone],
                              )
                          ).rows[0];
                const a = await c.query(
                    `INSERT INTO agendamentos(cliente_id,funcionario_id,servico_id,inicio,fim,valor,status,observacoes)
                    VALUES ($1,$2,$3,$4,$5,$6,'confirmado',$7) RETURNING id`,
                    [
                        cliente.id,
                        p.funcionario_id,
                        p.servico_id,
                        p.inicio,
                        vaga.fim,
                        p.valor,
                        'Pedido online #' + numero,
                    ],
                );
                reserva = a.rows[0].id;
                await notificarReserva(c, reserva);
            }
            await c.query('UPDATE pedidos_online SET estado=$2,agendamento_id=$3 WHERE id=$1', [
                numero,
                estado,
                reserva,
            ]);
            await auditar(c, req.session.usuario.id, 'Pedido #' + numero + ' ' + estado);
            return reserva;
        });
        res.json({ sucesso: true, agendamento });
    });
    return r;
}
