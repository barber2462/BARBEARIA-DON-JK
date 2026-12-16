// Leitura local da frase via entrada padrão. Não passar a frase em argumentos.
import { readFile, writeFile } from 'node:fs/promises';
import { abrir } from './copia.js';
const [origem, destino] = process.argv.slice(2);
if (!origem || process.stdin.isTTY) {
    console.error('Informe um arquivo .jk e passe a frase pela entrada padrão. Consulte README.md.');
    process.exitCode = 1;
} else {
    try {
        let frase = '';
        process.stdin.setEncoding('utf8');
        for await (const trecho of process.stdin) frase += trecho;
        const resultado = await abrir(await readFile(origem), frase.replace(/\r?\n$/, ''));
        if (destino)
            await writeFile(destino, JSON.stringify(resultado, null, 2), { flag: 'wx', mode: 0o600 });
        console.log('Cópia verificada em formato JK-1. Gerada em ' + resultado.data + '.');
    } catch {
        console.error(
            'Confira o arquivo, a frase e se o destino está livre. Nenhum arquivo existente foi substituído.',
        );
        process.exitCode = 1;
    }
}
