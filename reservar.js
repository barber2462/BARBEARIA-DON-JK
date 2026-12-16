'use strict';
const form = document.querySelector('form'),
    { servico, funcionario, data, horario } = form.elements;
const recado = document.querySelector('#recado'),
    aviso = document.querySelector('#aviso'),
    botao = form.querySelector('button');
let versao = 0;
async function consultar(url, dados) {
    const r = await fetch(
        '/api/publico' + url,
        dados
            ? {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(dados),
              }
            : {},
    );
    const j = await r.json();
    if (!r.ok) throw new Error(j.erro || 'Tente novamente.');
    return j;
}
async function horarios() {
    const v = ++versao;
    horario.replaceChildren(new Option('Selecione', ''));
    aviso.textContent = '';
    botao.disabled = true;
    if (!servico.value || !funcionario.value || !data.value) return;
    aviso.textContent = 'Consultando horários…';
    try {
        const h = await consultar(
            '/horarios?' +
                new URLSearchParams({
                    servico: servico.value,
                    funcionario: funcionario.value,
                    data: data.value,
                }),
        );
        if (v !== versao) return;
        h.forEach((x) => horario.add(new Option(x, x)));
        aviso.textContent = h.length
            ? ''
            : 'Nenhum horário disponível. Escolha outra data ou profissional.';
        botao.disabled = !h.length;
    } catch (e) {
        if (v === versao) aviso.textContent = e.message;
    }
}
async function iniciar() {
    const p = await consultar('');
    if (!p.online) {
        recado.textContent = 'Os pedidos online estão fechados no momento.';
        return;
    }
    document.querySelector('h1').textContent = p.nome;
    if (!p.servicos.length || !p.equipe.length) {
        recado.textContent = 'Ainda não há horários liberados.';
        return;
    }
    recado.textContent =
        'Escolha um horário. A reserva só estará confirmada depois do contato da barbearia.';
    servico.add(new Option('Escolha o serviço', ''));
    funcionario.add(new Option('Escolha o profissional', ''));
    p.servicos.forEach((s) =>
        servico.add(
            new Option(
                s.nome +
                    ' · ' +
                    Number(s.preco).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) +
                    ' · ' +
                    s.duracao_minutos +
                    ' min',
                s.id,
            ),
        ),
    );
    function profissionais() {
        const anterior = funcionario.value;
        funcionario.replaceChildren(new Option('Escolha o profissional', ''));
        funcionario.disabled = !servico.value;
        p.equipe
            .filter((f) => f.servicos.includes(+servico.value))
            .forEach((f) =>
                funcionario.add(
                    new Option(
                        f.nome +
                            (p.equipe.filter((i) => i.nome === f.nome).length > 1 ? ' #' + f.id : ''),
                        f.id,
                    ),
                ),
            );
        if (Array.from(funcionario.options).some((o) => o.value === anterior))
            funcionario.value = anterior;
    }
    profissionais();
    data.min = data.value = p.hoje;
    data.max = p.limite;
    servico.onchange = () => {
        profissionais();
        horarios();
    };
    funcionario.onchange = data.onchange = horarios;
    form.hidden = false;
    form.onsubmit = async (e) => {
        e.preventDefault();
        if (botao.disabled) return;
        botao.disabled = true;
        const b = Object.fromEntries(new FormData(form));
        try {
            const atual = p.servicos.find((s) => s.id === +b.servico);
            await consultar('', {
                ...b,
                preco: atual.preco,
                duracao: atual.duracao_minutos,
                consentimento: true,
            });
            form.reset();
            form.hidden = true;
            recado.textContent =
                'Pedido enviado para ' +
                b.data.split('-').reverse().join('/') +
                ' às ' +
                b.horario +
                '. Aguarde a confirmação da barbearia.';
        } catch (err) {
            aviso.textContent = err.message;
            botao.disabled = false;
        }
    };
}
iniciar().catch(() => {
    recado.textContent = 'Não foi possível consultar a agenda. Atualize a página.';
});
