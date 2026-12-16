// Arquivo JK01 | sal de 16 bytes | IV de 12 bytes | conteúdo autenticado.
const encoder = new TextEncoder();
const cabecalho = encoder.encode('JK01');

async function chave(frase, sal) {
    const base = await crypto.subtle.importKey('raw', encoder.encode(frase), 'PBKDF2', false, [
        'deriveKey',
    ]);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: sal, iterations: 600000, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
    );
}
export async function proteger(dados, frase) {
    if (frase.length < 12) throw new Error('Use uma frase com pelo menos 12 caracteres.');
    const sal = crypto.getRandomValues(new Uint8Array(16)),
        iv = crypto.getRandomValues(new Uint8Array(12));
    const conteudo = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: cabecalho },
        await chave(frase, sal),
        encoder.encode(JSON.stringify(dados)),
    );
    return new Blob([cabecalho, sal, iv, conteudo], { type: 'application/octet-stream' });
}
export async function abrir(bytes, frase) {
    if (bytes.length < 48 || !cabecalho.every((x, i) => bytes[i] === x))
        throw new Error('Arquivo inválido.');
    const json = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(20, 32), additionalData: cabecalho },
        await chave(frase, bytes.slice(4, 20)),
        bytes.slice(32),
    );
    const dados = JSON.parse(new TextDecoder().decode(json));
    if (dados?.formato !== 'JK-1' || !dados.dados?.usuarios) throw new Error('Formato inválido.');
    return dados;
}
