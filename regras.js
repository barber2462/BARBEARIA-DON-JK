export const fuso = 'America/Manaus';
export const formas = ['Pix', 'Dinheiro', 'Débito', 'Crédito'];

export function validar(ok, mensagem = 'Verifique os dados informados.', status = 400) {
    if (!ok) throw Object.assign(new Error(mensagem), { statusJK: status });
}
export function id(v) {
    validar(
        ['number', 'string'].includes(typeof v) &&
            /^[1-9]\d{0,9}$/.test(String(v)) &&
            Number(v) <= 2147483647,
        'Identificador inválido.',
    );
    return Number(v);
}
export function texto(v, limite) {
    validar(
        typeof v === 'string' && v.trim().length > 0 && v.length <= limite && !/[\x00-\x1f]/.test(v),
        'Preencha os campos de texto corretamente.',
    );
    return v.trim();
}
export function dinheiro(v) {
    validar(
        ['number', 'string'].includes(typeof v) && /^\d{1,8}([.,]\d{1,2})?$/.test(String(v)),
        'Informe um valor em reais com até duas casas decimais.',
    );
    const valor = String(v).replace(',', '.');
    validar(Number(valor) > 0, 'O valor deve ser positivo.');
    return valor;
}
export function forma(v) {
    validar(formas.includes(v), 'Selecione a forma de pagamento.');
    return v;
}
export function data(v) {
    validar(
        typeof v === 'string' &&
            /^20\d{2}-\d{2}-\d{2}$/.test(v) &&
            Number.isFinite(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v,
        'Informe uma data válida.',
    );
    return v;
}
export function periodo(q) {
    const inicio = data(q.inicio),
        fim = data(q.fim);
    validar(
        inicio <= fim && (Date.parse(fim) - Date.parse(inicio)) / 86400000 < 366,
        'Escolha um período de 1 a 366 dias.',
    );
    return [inicio, fim, fuso];
}
export const intervalo = (campo) =>
    campo +
    ' >= ($1::date::timestamp AT TIME ZONE $3) AND ' +
    campo +
    ' < (($2::date + 1)::timestamp AT TIME ZONE $3)';
export async function transacao(pool, operacao, leitura = false) {
    const c = await pool.connect();
    try {
        await c.query(leitura ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
        const resultado = await operacao(c);
        await c.query('COMMIT');
        return resultado;
    } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
    } finally {
        c.release();
    }
}
export async function auditar(c, operador, acao) {
    await c.query('INSERT INTO atividades(usuario_id,acao) VALUES ($1,$2)', [operador, acao]);
}
