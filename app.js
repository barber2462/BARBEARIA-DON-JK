
"use strict";

const $ = (id) => document.getElementById(id);

let usuarioAtual = null;

async function api(url, metodo = "GET", dados) {
    const opcoes = {
        method: metodo,
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json"
        }
    };

    if (dados !== undefined) {
        opcoes.body = JSON.stringify(dados);
    }

    const resposta = await fetch(url, opcoes);
    const resultado = await resposta.json();

    if (!resposta.ok) {
        const erro = new Error(
            resultado.erro || "Erro de comunicacao."
        );
        erro.status = resposta.status;
        throw erro;
    }

    return resultado;
}

function mensagem(texto) {
    $("mensagem").textContent = texto;
}

function limparModulo() {
    $("tituloModulo").textContent = "Painel principal";
    $("conteudoModulo").textContent =
        "Selecione um modulo para continuar.";
}

function mostrarLogin() {
    usuarioAtual = null;
    limparModulo();
    $("login").hidden = false;
    $("painel").hidden = true;
}

function mostrarPainel(usuario) {
    usuarioAtual = usuario;

    limparModulo();

    $("login").hidden = true;
    $("painel").hidden = false;
    $("nomeUsuario").textContent = usuario.nome;

    const cargos = {
        proprietario: "Proprietário",
        recepcao: "Recepção",
        funcionario: "Funcionário"
    };

    $("cargoUsuario").textContent =
        cargos[usuario.cargo] || usuario.cargo;

    document.querySelectorAll("[data-cargos]")
        .forEach((elemento) => {
            const permitidos =
                elemento.dataset.cargos.split(",");

            elemento.hidden =
                !permitidos.includes(usuario.cargo);
        });
    abrirModulo(usuario.cargo === 'proprietario' ? 'Financeiro' :
        usuario.cargo === 'funcionario' ? 'Agenda' : 'Recepcao');
}

async function entrar(evento) {
    evento.preventDefault();

    const email = $("email").value.trim();
    const senha = $("senha").value;
    const botao = $("botaoEntrar");

    botao.disabled = true;
    mensagem("Verificando acesso...");

    try {
        const resultado = await api(
            "/api/auth/login",
            "POST",
            { email, senha }
        );

        $("senha").value = "";
        mensagem("");
        mostrarPainel(resultado.usuario);

    } catch (erro) {
        mensagem(erro.message);

    } finally {
        botao.disabled = false;
    }
}

async function sair() {
    try {
        await api("/api/auth/logout", "POST", {});

        mostrarLogin();
        mensagem("Sessao encerrada.");

    } catch (erro) {
        alert(erro.message);
    }
}

async function verificarSessao() {
    try {
        const resultado = await api("/api/auth/sessao");

        mostrarPainel(resultado.usuario);

    } catch (erro) {
        mostrarLogin();

        if (erro.status !== 401) {
            mensagem("Servidor indisponivel. Tente novamente.");
        }
    }
}

// MODULO DE FUNCIONARIOS

function abrirFuncionarios() {
    if (
        !usuarioAtual ||
        !["proprietario", "recepcao"].includes(usuarioAtual.cargo)
    ) {
        return;
    }

    $("tituloModulo").textContent =
        "Equipe e horários";

    $("conteudoModulo").innerHTML = `
        <h3>Cadastrar membro da equipe</h3>

        <form id="formFuncionario" autocomplete="off">

            <label for="funcNome">Nome completo</label>
            <input id="funcNome"
                maxlength="150" required>

            <label for="funcEmail">E-mail de acesso</label>
            <input id="funcEmail"
                type="email"
                maxlength="150"
                autocomplete="off" required>

            <label for="funcSenha">Senha individual</label>
            <input id="funcSenha"
                type="password"
                minlength="12"
                maxlength="72"
                autocomplete="new-password"
                placeholder="Mínimo de 12 caracteres"
                required>

            <label for="funcCargo">Cargo</label>

            <select id="funcCargo" style="
                width:100%;
                padding:14px;
                margin-bottom:20px;
                background:#101010;
                color:white;
                border:1px solid #555;
                border-radius:8px;
                font-size:16px;
            ">
                <option value="funcionario">
                    Funcionario
                </option>
            </select>

            <div id="dadosFuncionario">

                <label for="funcTelefone">Telefone</label>
                <input id="funcTelefone"
                    type="tel" maxlength="30">

                <label for="funcEspecialidade">
                    Especialidade
                </label>
                <input id="funcEspecialidade"
                    maxlength="150"
                    placeholder="Ex: Barbeiro">

                <label for="funcComissao">
                    Comissão (%)
                </label>
                <input id="funcComissao"
                    type="number"
                    min="0" max="100"
                    step="0.01" value="0">

            </div>

            <button type="submit" id="salvarFuncionario">
                CADASTRAR MEMBRO DA EQUIPE
            </button>

            <p id="mensagemFuncionario"
                role="status"
                style="color:#d4af37"></p>

        </form>

        <hr style="
            border:0;
            border-top:1px solid #806820;
            margin:30px 0;
        ">

        <h3>Equipe cadastrada</h3>

        <button id="atualizarEquipe" type="button">
            ATUALIZAR LISTA
        </button>

        <p id="mensagemEquipe" role="status"></p>

        <div id="listaFuncionarios"
            class="grade"></div>
    `;

    if (usuarioAtual.cargo === "proprietario") {
        const opcao = document.createElement("option");
        opcao.value = "recepcao";
        opcao.textContent = "Recepcionista";
        $("funcCargo").appendChild(opcao);
    }

    $("funcCargo").addEventListener("change", () => {
        $("dadosFuncionario").hidden =
            $("funcCargo").value === "recepcao";
    });

    $("formFuncionario").addEventListener(
        "submit",
        cadastrarFuncionario
    );

    $("atualizarEquipe").addEventListener(
        "click",
        listarFuncionarios
    );

    listarFuncionarios();

    $("tituloModulo").scrollIntoView({
        behavior: "smooth"
    });
}

async function cadastrarFuncionario(evento) {
    evento.preventDefault();

    const formulario = $("formFuncionario");
    const botao = $("salvarFuncionario");
    const aviso = $("mensagemFuncionario");

    const cargo = $("funcCargo").value;

    const dados = {
        nome: $("funcNome").value.trim(),
        email: $("funcEmail").value.trim(),
        senha: $("funcSenha").value,
        cargo,
        telefone: cargo === "funcionario"
            ? $("funcTelefone").value.trim() : "",
        especialidade: cargo === "funcionario"
            ? $("funcEspecialidade").value.trim() : "",
        comissao: cargo === "funcionario"
            ? Number($("funcComissao").value || 0) : 0
    };

    botao.disabled = true;
    aviso.textContent = "Cadastrando...";

    try {
        await api(
            "/api/funcionarios",
            "POST",
            dados
        );

        formulario.reset();

        if (!formulario.isConnected) return;

        $("dadosFuncionario").hidden = false;

        aviso.textContent =
            "Cadastro realizado com sucesso!";

        await listarFuncionarios();

    } catch (erro) {
        aviso.textContent = erro.message;

        if (erro.status === 401 && formulario.isConnected) {
            mostrarLogin();
            mensagem("Entre novamente.");
        }

    } finally {
        dados.senha = "";
        botao.disabled = false;
    }
}

async function listarFuncionarios() {
    const lista = $("listaFuncionarios");
    const aviso = $("mensagemEquipe");

    if (!lista || !aviso) return;

    lista.replaceChildren();
    aviso.textContent = "Carregando equipe...";

    try {
        const equipe = await api("/api/funcionarios");

        if (!lista.isConnected) return;

        lista.replaceChildren();

        if (!equipe.length) {
            aviso.textContent =
                "Nenhum membro da equipe cadastrado.";
            return;
        }

        aviso.textContent =
            "Total de membros: " + equipe.length;

        equipe.forEach((funcionario) => {
            const cartao = document.createElement("article");
            cartao.className = "modulo";

            const nome = document.createElement("h3");
            nome.textContent = funcionario.nome;
            cartao.appendChild(nome);

            const informacoes = [
                "E-mail: " + funcionario.email,
                "Cargo: " + (
                    funcionario.cargo === "recepcao"
                    ? "Recepcionista"
                    : "Funcionario"
                ),
                "Status: " + (
                    funcionario.ativo
                    ? "ATIVO"
                    : "INATIVO"
                )
            ];

            if (funcionario.cargo === "funcionario") {
                informacoes.push(
                    "Telefone: " +
                    (funcionario.telefone || "Não informado"),

                    "Especialidade: " +
                    (funcionario.especialidade || "Não informada"),

                    "Comissão: " +
                    Number(funcionario.comissao || 0)
                        .toLocaleString("pt-BR") + "%"
                );
            }

            informacoes.forEach((texto) => {
                const p = document.createElement("p");
                p.textContent = texto;
                cartao.appendChild(p);
            });

            const botao = document.createElement("button");

            botao.textContent = funcionario.ativo
                ? "DESATIVAR CONTA"
                : "ATIVAR CONTA";

            botao.addEventListener("click", async () => {
                await alterarStatus(
                    funcionario.usuario_id,
                    !funcionario.ativo,
                    botao
                );
            });

                        const botaoEditar = document.createElement("button");

            botaoEditar.textContent = "EDITAR CADASTRO";
            botaoEditar.style.marginBottom = "10px";

            botaoEditar.addEventListener("click", () => {
                editarFuncionario(funcionario);
            });

            
            cartao.appendChild(botaoEditar);

            if (usuarioAtual.cargo === "proprietario") {
                const botaoSenha = document.createElement("button");

                botaoSenha.type = "button";
                botaoSenha.textContent = "REDEFINIR SENHA";
                botaoSenha.style.marginBottom = "10px";

                botaoSenha.addEventListener("click", () => {
                    redefinirSenhaFuncionario(funcionario);
                });

                cartao.appendChild(botaoSenha);
            }

            if (
                usuarioAtual.cargo === "proprietario" &&
                funcionario.ativo === false
            ) {
                const botaoExcluir = document.createElement("button");

                botaoExcluir.type = "button";
                botaoExcluir.textContent = "EXCLUIR DEFINITIVAMENTE";
                botaoExcluir.style.background = "#b91c1c";
                botaoExcluir.style.color = "#ffffff";
                botaoExcluir.style.marginBottom = "10px";

                botaoExcluir.addEventListener("click", async () => {
                    const confirmado = confirm(
                        "Deseja excluir definitivamente " +
                        funcionario.nome +
                        "? Esta acao nao pode ser desfeita."
                    );

                    if (!confirmado) return;

                    botaoExcluir.disabled = true;

                    try {
                        await api(
                            "/api/funcionarios/" + funcionario.usuario_id,
                            "DELETE",
                            {}
                        );

                        cartao.remove();
                        alert("Usuario excluido com sucesso.");

                    } catch (erro) {
                        alert(erro.message);
                        botaoExcluir.disabled = false;
                    }
                });

                cartao.appendChild(botaoExcluir);
            }


            const botaoHorarios = document.createElement("button");

            botaoHorarios.type = "button";
            botaoHorarios.textContent = "CONFIGURAR HORÁRIOS";
            botaoHorarios.style.marginBottom = "10px";

            botaoHorarios.addEventListener("click", () => {
                configurarHorarios(funcionario);
            });

            if (funcionario.funcionario_id) cartao.appendChild(botaoHorarios);


            cartao.appendChild(botao);
            lista.appendChild(cartao);
        });

    } catch (erro) {
        aviso.textContent = erro.message;

        if (erro.status === 401 && lista.isConnected) {
            mostrarLogin();
            mensagem("Entre novamente.");
        }
    }
}

async function alterarStatus(id, ativo, botao) {
    const confirmado = confirm(
        ativo
            ? "Deseja ativar esta conta?"
            : "Deseja desativar esta conta?"
    );

    if (!confirmado) return;

    botao.disabled = true;

    try {
        await api(
            "/api/funcionarios/" + id + "/status",
            "PATCH",
            { ativo }
        );

        if (botao.isConnected) {
            await listarFuncionarios();
        }

    } catch (erro) {
        alert(erro.message);

    } finally {
        botao.disabled = false;
    }
}


function editarFuncionario(funcionario) {
    abrirFuncionarios();

    $("tituloModulo").textContent =
        "Editar membro da equipe";

    $("funcNome").value = funcionario.nome;
    $("funcEmail").value = funcionario.email;
    $("funcCargo").value = funcionario.cargo;
    $("funcCargo").disabled = true;

    $("funcTelefone").value =
        funcionario.telefone || "";

    $("funcEspecialidade").value =
        funcionario.especialidade || "";

    $("funcComissao").value =
        funcionario.comissao || 0;

    $("dadosFuncionario").hidden =
        funcionario.cargo === "recepcao";

    $("funcSenha").required = false;
    $("funcSenha").disabled = true;
    $("funcSenha").hidden = true;

    document.querySelector(
        'label[for="funcSenha"]'
    ).hidden = true;

    const formulario = $("formFuncionario");

    formulario.removeEventListener(
        "submit",
        cadastrarFuncionario
    );

    const botao = $("salvarFuncionario");
    botao.textContent = "SALVAR ALTERAÇÕES";

    const cancelar = document.createElement("button");

    cancelar.type = "button";
    cancelar.textContent = "CANCELAR EDIÇÃO";
    cancelar.style.margin = "10px";

    cancelar.addEventListener("click", () => {
        abrirFuncionarios();
    });

    botao.after(cancelar);

    formulario.addEventListener("submit", async (evento) => {
        evento.preventDefault();

        const aviso = $("mensagemFuncionario");

        const dados = {
            nome: $("funcNome").value.trim(),
            email: $("funcEmail").value.trim(),
            telefone: $("funcTelefone").value.trim(),
            especialidade: $("funcEspecialidade").value.trim(),
            comissao: Number($("funcComissao").value || 0)
        };

        botao.disabled = true;
        cancelar.disabled = true;

        aviso.textContent = "Salvando alteracoes...";

        try {
            await api(
                "/api/funcionarios/" +
                funcionario.usuario_id,
                "PUT",
                dados
            );

            if (formulario.isConnected) {
                abrirFuncionarios();

                $("mensagemFuncionario").textContent =
                    "Cadastro atualizado com sucesso!";
            }

        } catch (erro) {
            if (formulario.isConnected) {
                aviso.textContent = erro.message;

                if (erro.status === 401) {
                    mostrarLogin();
                    mensagem("Entre novamente.");
                }
            }

        } finally {
            botao.disabled = false;
            cancelar.disabled = false;
        }
    });

    $("tituloModulo").scrollIntoView({
        behavior: "smooth"
    });
}


function redefinirSenhaFuncionario(funcionario) {
    if (usuarioAtual?.cargo !== "proprietario") {
        return;
    }

    $("tituloModulo").textContent = "Redefinir senha";

    const area = $("conteudoModulo");

    area.innerHTML = `
        <h3>Redefinir senha individual</h3>
        <p id="nomeRedefinicao"></p>

        <form id="formRedefinirSenha">
            <label for="novaSenha">Nova senha</label>
            <input
                id="novaSenha"
                type="password"
                minlength="12"
                autocomplete="new-password"
                required
            >

            <label for="confirmarSenha">Confirmar nova senha</label>
            <input
                id="confirmarSenha"
                type="password"
                minlength="12"
                autocomplete="new-password"
                required
            >

            <button type="submit" id="salvarNovaSenha">
                SALVAR NOVA SENHA
            </button>

            <button type="button" id="cancelarNovaSenha">
                CANCELAR
            </button>

            <p id="avisoNovaSenha" role="status"></p>
        </form>
    `;

    $("nomeRedefinicao").textContent =
        funcionario.nome;

    $("cancelarNovaSenha").addEventListener(
        "click",
        abrirFuncionarios
    );

    $("formRedefinirSenha").addEventListener(
        "submit",
        async (evento) => {
            evento.preventDefault();

            const senha = $("novaSenha").value;
            const confirmar = $("confirmarSenha").value;
            const aviso = $("avisoNovaSenha");
            const botao = $("salvarNovaSenha");
            const cancelar = $("cancelarNovaSenha");

            if (senha.length < 12) {
                aviso.textContent =
                    "A senha deve ter no minimo 12 caracteres.";
                return;
            }

            if (new TextEncoder().encode(senha).length > 72) {
                aviso.textContent = "Senha muito longa.";
                return;
            }

            if (senha !== confirmar) {
                aviso.textContent =
                    "As senhas nao coincidem.";
                return;
            }

            if (!confirm("Confirma a redefinicao da senha?")) {
                return;
            }

            botao.disabled = true;
            cancelar.disabled = true;
            aviso.textContent = "Redefinindo senha...";

            try {
                await api(
                    "/api/funcionarios/" +
                    funcionario.usuario_id +
                    "/senha",
                    "PATCH",
                    { senha }
                );

                abrirFuncionarios();

                $("mensagemFuncionario").textContent =
                    "Senha redefinida com sucesso!";

            } catch (erro) {
                aviso.textContent = erro.message;

                if (erro.status === 401) {
                    mostrarLogin();
                    mensagem("Entre novamente.");
                }

            } finally {
                botao.disabled = false;
                cancelar.disabled = false;
            }
        }
    );

    $("tituloModulo").scrollIntoView({
        behavior: "smooth"
    });
}

async function configurarHorarios(funcionario) {
    const id = Number(funcionario.funcionario_id);

    if (!Number.isSafeInteger(id) || id <= 0) {
        alert("Funcionario invalido.");
        return;
    }

    const dias = [
        "Domingo",
        "Segunda-feira",
        "Terca-feira",
        "Quarta-feira",
        "Quinta-feira",
        "Sexta-feira",
        "Sabado"
    ];

    $("tituloModulo").textContent =
        "Horarios - " + funcionario.nome;

    const conteudo = $("conteudoModulo");
    conteudo.replaceChildren();

    const aviso = document.createElement("p");
    aviso.textContent = "Carregando horarios...";
    conteudo.appendChild(aviso);

    try {
        const horarios = await api(
            "/api/horarios/" + id
        );

        if (!aviso.isConnected) return;

        aviso.textContent =
            "Configure os dias e periodos de trabalho.";

        const formulario = document.createElement("form");
        const periodos = [];

        dias.forEach((dia, indice) => {
            const bloco = document.createElement("div");

            bloco.style.padding = "15px";
            bloco.style.marginBottom = "15px";
            bloco.style.border = "1px solid #80651c";
            bloco.style.borderRadius = "10px";

            const titulo = document.createElement("h3");
            titulo.textContent = dia;
            bloco.appendChild(titulo);

            const existentes = horarios.filter(
                h => Number(h.dia_semana) === indice
            );

            function adicionarPeriodo(horario) {
                const linha = document.createElement("div");

                const inicio = document.createElement("input");
                inicio.type = "time";
                inicio.required = true;
                inicio.value = horario
                    ? horario.hora_inicio.slice(0, 5)
                    : "09:00";

                const fim = document.createElement("input");
                fim.type = "time";
                fim.required = true;
                fim.value = horario
                    ? horario.hora_fim.slice(0, 5)
                    : "18:00";

                const remover = document.createElement("button");
                remover.type = "button";
                remover.textContent = "REMOVER PERIODO";

                const periodo = {
                    dia: indice,
                    inicio,
                    fim,
                    linha
                };

                periodos.push(periodo);

                remover.addEventListener("click", () => {
                    const posicao = periodos.indexOf(periodo);
                    if (posicao >= 0) {
                        periodos.splice(posicao, 1);
                    }
                    linha.remove();
                });

                const labelInicio = document.createElement("label");
                labelInicio.textContent = "Entrada";
                labelInicio.appendChild(inicio);

                const labelFim = document.createElement("label");
                labelFim.textContent = "Saida";
                labelFim.appendChild(fim);

                linha.append(
                    labelInicio,
                    labelFim,
                    remover
                );

                bloco.appendChild(linha);
            }

            existentes.forEach(adicionarPeriodo);

            const adicionar = document.createElement("button");
            adicionar.type = "button";
            adicionar.textContent = "ADICIONAR HORARIO";
            adicionar.style.marginTop = "10px";

            adicionar.addEventListener("click", () => {
                if (periodos.length >= 28) {
                    alert("Limite de periodos atingido.");
                    return;
                }

                adicionarPeriodo(null);
            });

            bloco.appendChild(adicionar);
            formulario.appendChild(bloco);
        });

        const salvar = document.createElement("button");
        salvar.type = "submit";
        salvar.textContent = "SALVAR HORARIOS";

        const voltar = document.createElement("button");
        voltar.type = "button";
        voltar.textContent = "VOLTAR";
        voltar.style.marginTop = "10px";

        voltar.addEventListener("click", () => {
            abrirModulo("Funcionarios");
        });

        formulario.append(salvar, voltar);
        conteudo.appendChild(formulario);

        formulario.addEventListener("submit", async evento => {
            evento.preventDefault();

            const dados = periodos.map(p => ({
                dia_semana: p.dia,
                hora_inicio: p.inicio.value,
                hora_fim: p.fim.value
            }));

            salvar.disabled = true;
            voltar.disabled = true;

            try {
                const resultado = await api(
                    "/api/horarios/" + id,
                    "PUT",
                    { horarios: dados }
                );

                aviso.textContent = resultado.mensagem;
                alert(resultado.mensagem);

            } catch (erro) {
                aviso.textContent = erro.message;
                alert(erro.message);

                if (erro.status === 401) {
                    mostrarLogin();
                    mensagem("Entre novamente.");
                }

            } finally {
                salvar.disabled = false;
                voltar.disabled = false;
            }
        });

    } catch (erro) {
        aviso.textContent = erro.message;

        if (erro.status === 401) {
            mostrarLogin();
            mensagem("Entre novamente.");
        }
    }

    $("tituloModulo").scrollIntoView({
        behavior: "smooth"
    });
}

 // MODULO DE SERVICOS

async function abrirServicos() {
    if (
        !usuarioAtual ||
        !["proprietario", "recepcao"].includes(usuarioAtual.cargo)
    ) return;

    const proprietario =
        usuarioAtual.cargo === "proprietario";

    $("tituloModulo").textContent = "Serviços e combos";

    $("conteudoModulo").innerHTML = `
        <div id="areaCadastroServico" ${proprietario ? "" : "hidden"}>
            <h3>Cadastrar serviço</h3>

            <form id="formServico">
                <label>Nome do serviço</label>
                <input id="servNome" maxlength="150" required>

                <label>Descrição</label>
                <input id="servDescricao" maxlength="2000">

                <strong>Itens do combo</strong>
                <p class="hint">Para um serviço avulso, deixe em branco. Para um combo, marque pelo menos dois serviços e informe o preço e a duração do pacote.</p>
                <div id="servComponentes" class="checks"></div>
                <label>Preço (R$)</label>
                <input id="servPreco" type="number"
                    min="0" max="99999999.99"
                    step="0.01" required>

                <label>Duração em minutos</label>
                <input id="servDuracao" type="number"
                    min="1" max="1440" step="1" required>

                <button id="salvarServico" type="submit">
                    CADASTRAR SERVICO
                </button>

                <button id="cancelarServico" type="button" hidden>
                    CANCELAR EDIÇÃO
                </button>
            </form>
        </div>

        <p id="avisoServico" role="status"></p>

        <h3>Serviços cadastrados</h3>

        <div id="listaServicos" class="grade"></div>
    `;

    let idEdicao = null;

    const formulario = $("formServico");
    const aviso = $("avisoServico");
    const lista = $("listaServicos");
    const salvar = $("salvarServico");
    const cancelar = $("cancelarServico");

    function limparFormulario() {
        idEdicao = null;
        formulario.reset();
        document.querySelectorAll("#servComponentes input").forEach(c=>c.disabled=false);
        salvar.textContent = "CADASTRAR SERVICO";
        cancelar.hidden = true;
    }

    cancelar.addEventListener("click", limparFormulario);

    async function listar() {
        try {
            const servicos = await api("/api/servicos");

            if (!lista.isConnected) return;

            lista.replaceChildren();

            const itens=$("servComponentes");
            itens.replaceChildren();
            for(const v of servicos.filter(s=>!s.componentes.length)){
                const label=document.createElement("label"), op=document.createElement("input");
                op.type="checkbox";op.value=v.id;
                label.append(op,v.nome);
                itens.append(label);
            }
            if (!servicos.length) {
                lista.textContent = "Nenhum serviço cadastrado.";
                return;
            }

            servicos.forEach(servico => {
                const cartao = document.createElement("article");
                cartao.className = "modulo";

                const titulo = document.createElement("h3");
                titulo.textContent = (servico.componentes.length ? "Combo · " : "") + servico.nome;
                if (servico.componentes.length) {
                    const desc=document.createElement("p");
                    desc.textContent=servico.componentes.map(id=>servicos.find(s=>s.id===id)?.nome).join(" + ");
                    cartao.append(desc);
                }
                cartao.appendChild(titulo);

                const informacoes = [
                    servico.descricao || "",
                    "Preço: " + Number(servico.preco)
                        .toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL"
                        }),
                    "Duração: " + servico.duracao_minutos + " minutos",
                    "Status: " + (servico.ativo ? "ATIVO" : "INATIVO")
                ];

                informacoes.forEach(texto => {
                    const p = document.createElement("p");
                    p.textContent = texto;
                    cartao.appendChild(p);
                });

                if (proprietario) {
                    const editar = document.createElement("button");
                    editar.type = "button";
                    editar.textContent = "EDITAR SERVICO";
                    editar.style.marginBottom = "10px";

                    editar.addEventListener("click", () => {
                        idEdicao = servico.id;
                        itens.querySelectorAll("input").forEach(c=>{
                            c.checked=servico.componentes.includes(Number(c.value));
                            c.disabled=Number(c.value)===idEdicao;
                        });

                        $("servNome").value = servico.nome;
                        $("servDescricao").value = servico.descricao || "";
                        $("servPreco").value = servico.preco;
                        $("servDuracao").value = servico.duracao_minutos;

                        salvar.textContent = "SALVAR ALTERAÇÕES";
                        cancelar.hidden = false;

                        formulario.scrollIntoView({
                            behavior: "smooth"
                        });
                    });

                    const status = document.createElement("button");
                    status.type = "button";

                    status.textContent = servico.ativo
                        ? "DESATIVAR SERVICO"
                        : "ATIVAR SERVICO";

                    status.addEventListener("click", async () => {
                        if (!confirm("Confirma a alteracao de status?")) return;

                        status.disabled = true;

                        try {
                            await api(
                                "/api/servicos/" + servico.id + "/status",
                                "PATCH",
                                { ativo: !servico.ativo }
                            );

                            aviso.textContent = "Status atualizado!";
                            await listar();

                        } catch (erro) {
                            aviso.textContent = erro.message;

                            if (erro.status === 401) {
                                mostrarLogin();
                            }
                        } finally {
                            status.disabled = false;
                        }
                    });

                    cartao.append(editar, status);
                }

                lista.appendChild(cartao);
            });

        } catch (erro) {
            aviso.textContent = erro.message;

            if (erro.status === 401) {
                mostrarLogin();
            }
        }
    }

    if (proprietario) {
        formulario.addEventListener("submit", async evento => {
            evento.preventDefault();

            const dados = {
                componentes: Array.from($("servComponentes").querySelectorAll("input:checked"), c=>Number(c.value)),
                nome: $("servNome").value.trim(),
                descricao: $("servDescricao").value.trim(),
                preco: Number($("servPreco").value),
                duracao_minutos: Number($("servDuracao").value)
            };

            salvar.disabled = true;
            cancelar.disabled = true;

            try {
                await api(
                    idEdicao
                        ? "/api/servicos/" + idEdicao
                        : "/api/servicos",
                    idEdicao ? "PUT" : "POST",
                    dados
                );

                limparFormulario();

                aviso.textContent = "Servico salvo com sucesso!";

                await listar();

            } catch (erro) {
                aviso.textContent = erro.message;

                if (erro.status === 401) {
                    mostrarLogin();
                }
            } finally {
                salvar.disabled = false;
                cancelar.disabled = false;
            }
        });
    }

    $("tituloModulo").scrollIntoView({
        behavior: "smooth"
    });

    await listar();
}

// MODULO DE CLIENTES

async function abrirClientes() {
    if (
        !usuarioAtual ||
        !["proprietario", "recepcao"].includes(usuarioAtual.cargo)
    ) return;

    $("tituloModulo").textContent = "Clientes";

    $("conteudoModulo").innerHTML = `
        <h3>Cadastrar cliente</h3>

        <form id="formCliente">

            <label for="cliNome">Nome completo</label>
            <input id="cliNome" maxlength="150" required>

            <label for="cliTelefone">Telefone / WhatsApp</label>
            <input id="cliTelefone" type="tel" maxlength="30">

            <label for="cliEmail">E-mail</label>
            <input id="cliEmail" type="email" maxlength="150">

            <label for="cliNascimento">Data de nascimento</label>
            <input id="cliNascimento" type="date"
                min="1900-01-01">

            <label for="cliObservacoes">
                Observacoes e preferencias de corte
            </label>

            <textarea id="cliObservacoes"
                maxlength="5000"
                rows="4"
                style="
                    width:100%;
                    padding:14px;
                    box-sizing:border-box;
                    background:#101010;
                    color:white;
                    border:1px solid #555;
                    border-radius:8px;
                    margin-bottom:20px;
                "></textarea>

            <button type="submit" id="salvarCliente">
                CADASTRAR CLIENTE
            </button>

            <button type="button" id="cancelarCliente" hidden>
                CANCELAR EDIÇÃO
            </button>

        </form>

        <p id="avisoCliente" role="status"></p>

        <hr style="
            border:0;
            border-top:1px solid #806820;
            margin:30px 0;
        ">

        <h3>Clientes cadastrados</h3>

        <label for="buscarCliente">Pesquisar cliente</label>

        <input id="buscarCliente"
            maxlength="150"
            placeholder="Nome, telefone ou e-mail">

        <button type="button" id="botaoBuscarCliente">
            PESQUISAR
        </button>

        <p id="totalClientes" role="status"></p>

        <div id="listaClientes" class="grade"></div>
    `;

    let idEdicao = null;
    let consultaAtual = 0;
    let salvando = false;

    const formulario = $("formCliente");
    const salvar = $("salvarCliente");
    const cancelar = $("cancelarCliente");
    const aviso = $("avisoCliente");
    const lista = $("listaClientes");
    const total = $("totalClientes");
    const busca = $("buscarCliente");

    const hoje = new Date();

    $("cliNascimento").max =
        hoje.getFullYear() + "-" +
        String(hoje.getMonth() + 1).padStart(2, "0") + "-" +
        String(hoje.getDate()).padStart(2, "0");

    function limparFormulario() {
        idEdicao = null;
        formulario.reset();
        salvar.textContent = "CADASTRAR CLIENTE";
        cancelar.hidden = true;
    }

    cancelar.addEventListener("click", () => {
        limparFormulario();
        aviso.textContent = "";
    });

    function tratarErro(erro) {
        if (!formulario.isConnected) return;

        aviso.textContent = erro.message;

        if (erro.status === 401) {
            mostrarLogin();
            mensagem("Entre novamente.");
        }
    }

    async function listarClientes() {
        const consulta = ++consultaAtual;

        total.textContent = "Carregando clientes...";

        try {
            const clientes = await api(
                "/api/clientes?busca=" +
                encodeURIComponent(busca.value.trim())
            );

            if (
                !lista.isConnected ||
                consulta !== consultaAtual
            ) return;

            lista.replaceChildren();

            if (!clientes.length) {
                total.textContent = "Nenhum cliente encontrado.";
                return;
            }

            total.textContent =
                "Clientes encontrados: " + clientes.length +
                (clientes.length === 200
                    ? " (limite da consulta)"
                    : "");

            clientes.forEach(cliente => {
                const cartao = document.createElement("article");
                cartao.className = "modulo";

                const nome = document.createElement("h3");
                nome.textContent = cliente.nome;
                cartao.appendChild(nome);

                const nascimento = cliente.nascimento
                    ? String(cliente.nascimento).slice(0, 10)
                        .split("-").reverse().join("/")
                    : "Não informado";

                const informacoes = [
                    "Telefone: " +
                        (cliente.telefone || "Não informado"),

                    "E-mail: " +
                        (cliente.email || "Não informado"),

                    "Nascimento: " + nascimento,

                    "Observações: " +
                        (cliente.observacoes || "Nenhuma")
                ];

                informacoes.forEach(texto => {
                    const p = document.createElement("p");
                    p.textContent = texto;
                    p.style.overflowWrap = "anywhere";
                    cartao.appendChild(p);
                });

                const editar = document.createElement("button");

                editar.type = "button";
                editar.textContent = "EDITAR CLIENTE";

                editar.addEventListener("click", () => {
                    if (salvando) return;

                    idEdicao = cliente.id;

                    $("cliNome").value = cliente.nome;
                    $("cliTelefone").value = cliente.telefone || "";
                    $("cliEmail").value = cliente.email || "";

                    $("cliNascimento").value = cliente.nascimento
                        ? String(cliente.nascimento).slice(0, 10)
                        : "";

                    $("cliObservacoes").value =
                        cliente.observacoes || "";

                    salvar.textContent = "SALVAR ALTERAÇÕES";
                    cancelar.hidden = false;
                    aviso.textContent = "";

                    formulario.scrollIntoView({
                        behavior: "smooth"
                    });
                });

                cartao.appendChild(editar);
                const historico = document.createElement("div");
                const abrir = acaoJK("Ver histórico", async btn => {
                    if (historico.hasChildNodes()) {
                        historico.replaceChildren();
                        btn.textContent = "Ver histórico";
                        return;
                    }
                    const visitas = await api("/api/clientes/"+cliente.id+"/historico");
                    if (!cartao.isConnected) return;
                    btn.textContent = "Fechar histórico";
                    if (!visitas.length) historico.append(temp("p","Nenhum atendimento."));
                    for (const v of visitas) {
                        const linha = temp("p", quando(v.inicio)+" · "+v.servico+" · "+
                            v.profissional+" · "+valorBR(v.valor)+" · "+v.status.replaceAll("_"," "));
                        historico.append(linha);
                    }
                });
                abrir.style.marginTop = "8px";
                cartao.append(abrir,historico);
                lista.appendChild(cartao);
            });

        } catch (erro) {
            if (
                !lista.isConnected ||
                consulta !== consultaAtual
            ) return;

            total.textContent = "Erro ao consultar clientes.";
            tratarErro(erro);
        }
    }

    $("botaoBuscarCliente").addEventListener(
        "click",
        listarClientes
    );

    busca.addEventListener("keydown", evento => {
        if (evento.key === "Enter") {
            evento.preventDefault();
            listarClientes();
        }
    });

    formulario.addEventListener("submit", async evento => {
        evento.preventDefault();

        if (salvando) return;

        const dados = {
            nome: $("cliNome").value.trim(),
            telefone: $("cliTelefone").value.trim(),
            email: $("cliEmail").value.trim(),
            nascimento: $("cliNascimento").value,
            observacoes: $("cliObservacoes").value.trim()
        };

        if (!dados.nome) {
            aviso.textContent = "Informe o nome do cliente.";
            return;
        }

        salvando = true;
        salvar.disabled = true;
        cancelar.disabled = true;

        aviso.textContent = "Salvando cliente...";

        try {
            await api(
                idEdicao
                    ? "/api/clientes/" + idEdicao
                    : "/api/clientes",

                idEdicao ? "PUT" : "POST",

                dados
            );

            if (!formulario.isConnected) return;

            limparFormulario();

            aviso.textContent = "Cliente salvo com sucesso!";

            busca.value = "";

            await listarClientes();

        } catch (erro) {
            tratarErro(erro);

        } finally {
            salvando = false;
            salvar.disabled = false;
            cancelar.disabled = false;
        }
    });

    $("tituloModulo").scrollIntoView({
        behavior: "smooth"
    });

    await listarClientes();
}

// MODULO DE AGENDA INTELIGENTE

async function abrirAgenda() {
    $("tituloModulo").textContent = "Agenda inteligente";

    const painel = $("conteudoModulo");

    painel.innerHTML = `
        <h3>Novo agendamento</h3>

        <form id="formAgenda">
            <label for="agendaBusca">Buscar cliente</label>
            <input id="agendaBusca" type="search" maxlength="150" placeholder="Nome, telefone ou e-mail">
            <label for="agendaCliente">Cliente</label>
            <select id="agendaCliente" required></select>

            <label for="agendaFuncionario">Barbeiro</label>
            <select id="agendaFuncionario" required></select>

            <label for="agendaServico">Serviço</label>
            <select id="agendaServico" required></select>

            <p id="agendaValor"></p>

            <label>Data do atendimento</label>
            <input type="date" id="agendaData" required>

            <label for="agendaHorario">Horário disponível</label>
            <select id="agendaHorario" required></select>

            <label>Observações</label>
            <textarea id="agendaObservacoes"
                maxlength="5000"></textarea>

            <button type="submit" id="agendaSalvar" disabled>
                CONFIRMAR AGENDAMENTO
            </button>
        </form>

        <p id="agendaAviso" role="status"></p>

        <hr>

        <h3>Agendamentos do dia</h3>

        <label>Consultar data</label>
        <input type="date" id="agendaConsulta">

        <button type="button" id="agendaAtualizar">
            ATUALIZAR AGENDA
        </button>

        <p id="agendaAvisoLista"></p>
        <div id="agendaLista"></div>
    `;

    const formulario = $("formAgenda");
    const cliente = $("agendaCliente");
    const funcionario = $("agendaFuncionario");
    const servico = $("agendaServico");
    const data = $("agendaData");
    const horario = $("agendaHorario");
    const consulta = $("agendaConsulta");
    const aviso = $("agendaAviso");
    const avisoLista = $("agendaAvisoLista");
    const lista = $("agendaLista");
    const salvar = $("agendaSalvar");

    let servicos = [];
    let versaoHorarios = 0;
    let versaoLista = 0;
    let salvando = false;

    const fuso = "America/Manaus";

    const hoje = new Intl.DateTimeFormat("sv-SE", {
        timeZone: fuso,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());

    data.value = hoje;
    data.min = hoje;
    
    const chaveDataAgenda = "jk_agenda_data_" + usuarioAtual.id;

    consulta.value =
        sessionStorage.getItem(chaveDataAgenda) || hoje;

    if (!consulta.value) {
        consulta.value = hoje;
    }

    consulta.addEventListener("change", () => {
        sessionStorage.setItem(
            chaveDataAgenda,
            consulta.value
        );
    });


    function moeda(valor) {
        return Number(valor).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        });
    }

    function hora(valor) {
        return new Date(valor).toLocaleTimeString("pt-BR", {
            timeZone: fuso,
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function preencher(campo, itens, mensagem) {
        campo.replaceChildren(new Option(mensagem, ""));

        itens.forEach(item => {
            campo.add(
                new Option(item.nome, String(item.funcionario_id ?? item.id))
            );
        });
    }

    function tratarErro(erro, destino) {
        destino.textContent = erro.message;

        if (erro.status === 401) {
            mostrarLogin();
        }
    }

    async function carregarHorarios() {
        const versao = ++versaoHorarios;

        salvar.disabled = true;

        horario.replaceChildren(
            new Option("Selecione um horário", "")
        );

        const escolhido = servicos.find(
            item => String(item.id) === servico.value
        );

        $("agendaValor").textContent = escolhido
            ? moeda(escolhido.preco) + " | " +
              escolhido.duracao_minutos + " minutos"
            : "";

        if (
            !funcionario.value ||
            !servico.value ||
            !data.value
        ) return;

        aviso.textContent = "Consultando horarios...";

        try {
            const parametros = new URLSearchParams({
                funcionario_id: funcionario.value,
                servico_id: servico.value,
                data: data.value
            });

            const horarios = await api(
                "/api/agendamentos/disponibilidade?" +
                parametros.toString()
            );

            if (
                !formulario.isConnected ||
                versao !== versaoHorarios
            ) return;

            horarios.forEach(item => {
                horario.add(
                    new Option(item.horario, item.horario)
                );
            });

            aviso.textContent = horarios.length
                ? "Selecione um horário disponivel."
                : "Nenhum horário disponível.";

        } catch (erro) {
            if (
                formulario.isConnected &&
                versao === versaoHorarios
            ) tratarErro(erro, aviso);
        }
    }

    function adicionarTexto(elemento, texto) {
        const p = document.createElement("p");
        p.textContent = texto;
        elemento.appendChild(p);
    }

    async function listarAgenda() {
        const versao = ++versaoLista;

        lista.replaceChildren();
        avisoLista.textContent = "Carregando agenda...";

        try {
            const registros = await api(
                "/api/agendamentos?data=" +
                encodeURIComponent(consulta.value)
            );

            if (
                !lista.isConnected ||
                versao !== versaoLista
            ) return;

            avisoLista.textContent = registros.length
                ? "Agendamentos encontrados: " + registros.length
                : "Nenhum agendamento nesta data.";

            registros.forEach(item => {
                const card = document.createElement("div");

                card.style.cssText = `
                    border: 1px solid #806c30;
                    border-radius: 12px;
                    padding: 20px;
                    margin: 15px 0;
                `;

                const titulo = document.createElement("h3");

                titulo.textContent =
                    hora(item.inicio) + " - " + hora(item.fim);

                card.appendChild(titulo);

                adicionarTexto(card, "Cliente: " + item.cliente);
                adicionarTexto(card, "Barbeiro: " + item.funcionario);
                adicionarTexto(card, "Serviço: " + item.servico);
                adicionarTexto(card, "Valor: " + moeda(item.valor));

                adicionarTexto(
                    card,
                    "Status: " +
                    item.status.replaceAll("_", " ").toUpperCase()
                );

                if (item.observacoes) {
                    adicionarTexto(
                        card,
                        "Observações: " + item.observacoes
                    );
                }

                if (item.status==="concluido") {
                    adicionarTexto(card,"Recebimento: "+(item.recebimento||"Sem registro"));
                    if (!item.recebimento) card.append(botaoReceber(item,listarAgenda));
                }
                const acoes = {
                    pendente: [
                        ["confirmado", "CONFIRMAR"],
                        ["cancelado", "CANCELAR"]
                    ],
                    confirmado: [
                        ["em_atendimento", "INICIAR ATENDIMENTO"],
                        ["cancelado", "CANCELAR"],
                        ["faltou", "CLIENTE FALTOU"]
                    ],
                    em_atendimento: [
                        ["concluido", "CONCLUIR ATENDIMENTO"]
                    ]
                };

                (acoes[item.status] || []).forEach(acao => {
                    const botao = document.createElement("button");

                    botao.type = "button";
                    botao.textContent = acao[1];
                    botao.style.marginTop = "10px";

                    if (
                        ["em_atendimento", "faltou", "concluido"]
                            .includes(acao[0]) &&
                        new Date(item.inicio).getTime() > Date.now()
                    ) {
                        botao.disabled = true;
                    }

                    botao.addEventListener("click", async () => {
                        let pagamento={};
                        if(acao[0]==="concluido" && Number(item.valor)>0) {
                            pagamento=await dialogoPagamento("Concluir atendimento #"+item.id,item.valor,true,true);
                            if (!pagamento || !card.isConnected) return;
                        } else if (!confirm("Confirmar: " + acao[1] + "?")) return;

                        const botoes = card.querySelectorAll("button");
                        const estados = Array.from(
                            botoes, b => b.disabled
                        );

                        botoes.forEach(b => b.disabled = true);

                        try {
                            await api(
                                "/api/agendamentos/" +
                                item.id + "/status",
                                "PATCH",
                                { status: acao[0], ...pagamento }
                            );

                            if (!lista.isConnected) return;

                            await listarAgenda();
                            await carregarHorarios();

                        } catch (erro) {
                            tratarErro(erro, avisoLista);

                            botoes.forEach((b, i) => {
                                b.disabled = estados[i];
                            });
                        }
                    });

                    card.appendChild(botao);
                });

                lista.appendChild(card);
            });

        } catch (erro) {
            if (
                lista.isConnected &&
                versao === versaoLista
            ) tratarErro(erro, avisoLista);
        }
    }

    funcionario.addEventListener("change", carregarHorarios);
    servico.addEventListener("change", carregarHorarios);
    data.addEventListener("change", carregarHorarios);

    horario.addEventListener("change", () => {
        salvar.disabled = salvando || !horario.value;
    });

    consulta.addEventListener("change", listarAgenda);

    $("agendaAtualizar").addEventListener(
        "click", listarAgenda
    );

    formulario.addEventListener("submit", async evento => {
        evento.preventDefault();

        if (salvando || !horario.value) return;

        salvando = true;
        salvar.disabled = true;

        const dados = {
            cliente_id: Number(cliente.value),
            funcionario_id: Number(funcionario.value),
            servico_id: Number(servico.value),
            data: data.value,
            horario: horario.value,
            observacoes: $("agendaObservacoes").value
        };

        const campos = formulario.querySelectorAll(
            "input, select, textarea"
        );

        campos.forEach(campo => campo.disabled = true);

        aviso.textContent = "Salvando agendamento...";

        try {
            await api("/api/agendamentos", "POST", dados);

            if (!formulario.isConnected) return;

            $("agendaObservacoes").value = "";
            consulta.value = dados.data;
sessionStorage.setItem(chaveDataAgenda, consulta.value);
            await listarAgenda();
            await carregarHorarios();

            aviso.textContent =
                "Agendamento realizado com sucesso!";

        } catch (erro) {
            if (!formulario.isConnected) return;

            if (erro.status === 409) {
                await carregarHorarios();
            }

            tratarErro(erro, aviso);

        } finally {
            salvando = false;

            campos.forEach(campo => campo.disabled = false);

            salvar.disabled = !horario.value;
        }
    });

    aviso.textContent = "Carregando dados...";

    try {
        const [clientes, equipe, catalogo] = await Promise.all([
            api("/api/clientes"),
            api("/api/funcionarios"),
            api("/api/servicos")
        ]);

        if (!formulario.isConnected) return;

        servicos = catalogo.filter(item => item.ativo);

        function exibirClientes(itens) {
            preencher(cliente,itens.map(c=>({...c,nome:c.nome+(c.telefone?" · "+c.telefone:"")})),
                itens.length?"Selecione o cliente":"Nenhum cliente encontrado");
        }
        exibirClientes(clientes);
        let tempo, buscaAtual=0;
        const busca=$("agendaBusca");
        busca.oninput=()=>{
            const chave=++buscaAtual;
            clearTimeout(tempo);
            cliente.replaceChildren(new Option("Buscando…",""));
            tempo=setTimeout(async()=>{
                try {
                    const itens=await api("/api/clientes?busca="+encodeURIComponent(busca.value.trim()));
                    if(busca.isConnected && chave===buscaAtual) exibirClientes(itens);
                } catch(erro) {
                    if(busca.isConnected && chave===buscaAtual) tratarErro(erro,aviso);
                }
            },250);
        };

        preencher(
            funcionario,
            equipe.filter(item => item.ativo && item.funcionario_id),
            "Selecione o barbeiro"
        );

        preencher(servico, servicos, "Selecione o serviço");

        aviso.textContent = "";

        await listarAgenda();

    } catch (erro) {
        if (formulario.isConnected) {
            tratarErro(erro, aviso);
        }
    }

    if (formulario.isConnected) {
        $("tituloModulo").scrollIntoView({
            behavior: "smooth"
        });
    }
}
// ABERTURA DOS MODULOS



function abrirModulo(nome) {
    if (!usuarioAtual) {
        mostrarLogin();
        return;
    }
    document.querySelectorAll("[data-modulo]").forEach(b => {
        if (b.dataset.modulo===nome) b.setAttribute("aria-current","page");
        else b.removeAttribute("aria-current");
    });
    $("menuCel").setAttribute("aria-expanded","false");
    if (abrirGestao(nome)) return;
if (["Agenda", "Agenda inteligente", "Agenda Inteligente", "Agendamentos"].includes(nome)) {
    abrirAgenda();
    return;
}
    if (nome === "Clientes") {
        abrirClientes();
        return;
    }


    if (["Servicos", "Serviços", "Servicos e combos", "Serviços e combos"].includes(nome)) {
        abrirServicos();
        return;
    }

    if (nome === "Funcionarios") {
        abrirFuncionarios();
        return;
    }

    limparModulo();
}

document.addEventListener("DOMContentLoaded", () => {
    $("formLogin").addEventListener(
        "submit",
        entrar
    );

    $("botaoSair").addEventListener(
        "click",
        sair
    );

    document.querySelectorAll("[data-modulo]")
        .forEach((botao) => {
            botao.addEventListener("click", () => {
                abrirModulo(botao.dataset.modulo);
            });
        });

    verificarSessao();
});
// AUTENTICACAO V2 - MOSTRAR E OCULTAR SENHA

document.addEventListener("DOMContentLoaded", () => {
    const campoSenha = $("senha");
    const botaoMostrar = $("mostrarSenha");

    if (campoSenha && botaoMostrar) {
        botaoMostrar.addEventListener("click", () => {
            const mostrar = campoSenha.type === "password";

            campoSenha.type = mostrar ? "text" : "password";

            botaoMostrar.textContent = mostrar
                ? "OCULTAR SENHA"
                : "MOSTRAR SENHA";
        });
    }
});

// AUTENTICACAO V2 - RECUPERAR SENHA

document.addEventListener("DOMContentLoaded", () => {
    const botao = $("esqueciSenha");
    const email = $("email");
    const mensagem = $("mensagem");

    if (!botao || !email || !mensagem) return;

    botao.addEventListener("click", async () => {
        if (!email.value.trim() || !email.checkValidity()) {
            mensagem.textContent = "Informe seu e-mail cadastrado.";
            email.focus();
            return;
        }

        botao.disabled = true;
        mensagem.textContent = "Solicitando recuperacao...";

        try {
            const resultado = await api(
                "/api/auth/esqueci-senha",
                "POST",
                { email: email.value.trim() }
            );

            mensagem.textContent = resultado.mensagem ||
                "Confira sua caixa de e-mail.";

        } catch (erro) {
            mensagem.textContent = erro.message;
        } finally {
            botao.disabled = false;
        }
    });
});

// AUTENTICACAO V2 - REDEFINIR SENHA

document.addEventListener("DOMContentLoaded", () => {
    const parametros = new URLSearchParams(
        window.location.hash.slice(1)
    );

    const token = parametros.get("recuperar");

    if (!token) return;

    history.replaceState(null, "", location.pathname);

    const tela = document.createElement("div");

    tela.style.cssText = `
        position:fixed;
        inset:0;
        z-index:99999;
        background:#101010;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:20px;
        overflow:auto;
    `;

    tela.innerHTML = `
        <div style="width:100%;max-width:420px;
            background:#1b1b1b;padding:30px;
            border:1px solid #d4af37;border-radius:15px;">

            <h2 style="color:#d4af37;text-align:center;">
                BARBEARIA DON JK
            </h2>

            <h3 style="color:white;text-align:center;">
                Redefinir senha
            </h3>

            <form id="formRecuperacao">
                <label for="novaSenhaV2">Nova senha</label>

                <input type="password"
                    id="novaSenhaV2"
                    autocomplete="new-password"
                    minlength="12"
                    required>

                <label for="confirmarSenhaV2">
                    Confirmar nova senha
                </label>

                <input type="password"
                    id="confirmarSenhaV2"
                    autocomplete="new-password"
                    minlength="12"
                    required>

                <p style="color:#aaa;">
                    Utilize pelo menos 12 caracteres.
                </p>

                <button type="submit"
                    id="salvarSenhaV2"
                    class="botao-entrar">
                    SALVAR NOVA SENHA
                </button>

                <p id="mensagemRecuperacao"
                    role="status"
                    style="color:#d4af37;">
                </p>

                <a href="/" style="color:#d4af37;">
                    Voltar ao login
                </a>
            </form>
        </div>
    `;

    document.body.appendChild(tela);

    $("formRecuperacao").addEventListener(
        "submit", async (evento) => {
            evento.preventDefault();

            const senha = $("novaSenhaV2").value;
            const confirmarSenha = $("confirmarSenhaV2").value;
            const mensagem = $("mensagemRecuperacao");
            const botao = $("salvarSenhaV2");

            if (senha !== confirmarSenha) {
                mensagem.textContent = "As senhas nao coincidem.";
                return;
            }

            if (senha.length < 12 ||
                new TextEncoder().encode(senha).length > 72) {
                mensagem.textContent = "Senha fora dos requisitos.";
                return;
            }

            botao.disabled = true;
            mensagem.textContent = "Salvando nova senha...";

            try {
                await api(
                    "/api/auth/redefinir-senha",
                    "POST",
                    { token, senha, confirmarSenha }
                );

                $("novaSenhaV2").value = "";
                $("confirmarSenhaV2").value = "";

                mensagem.textContent =
                    "Senha redefinida com sucesso!";

                setTimeout(() => {
                    window.location.replace("/");
                }, 2500);

            } catch (erro) {
                mensagem.textContent = erro.message;
                botao.disabled = false;
            }
        }
    );
});

// CENTRAL DE NOTIFICACOES INTELIGENTES

document.addEventListener("DOMContentLoaded", () => {

    const painel = $("painel");
    const sino = $("botaoNotificacoes");
    const contador = $("contadorNotificacoes");
    const central = $("centralNotificacoes");
    const lista = $("listaNotificacoes");
    const status = $("statusNotificacoes");
    const fechar = $("fecharNotificacoes");

    if (!painel || !sino || !contador ||
        !central || !lista || !status || !fechar) {
        return;
    }

    let carregando = false;

    async function atualizarNotificacoes() {

        if (painel.hidden || carregando) return;

        carregando = true;

        try {

            const notificacoes = await api(
                "/api/notificacoes",
                "GET"
            );

            if (painel.hidden) return;

            const naoLidas = notificacoes.filter(
                n => !n.lida
            ).length;

            contador.textContent = naoLidas;
            contador.hidden = naoLidas === 0;

            lista.replaceChildren();

            status.textContent = notificacoes.length
                ? naoLidas + " notificacoes nao lidas."
                : "Nenhuma notificacao no momento.";

            notificacoes.forEach(n => {

                const cartao = document.createElement("div");

                cartao.style.cssText = `
                    background:#101010;
                    border:1px solid #d4af37;
                    border-radius:10px;
                    padding:15px;
                    margin-bottom:12px;
                    opacity:${n.lida ? "0.65" : "1"};
                `;

                const titulo = document.createElement("h3");

                titulo.textContent = n.titulo;
                titulo.style.color = "#d4af37";

                const mensagem = document.createElement("p");

                

mensagem.textContent = n.mensagem
    .split(" | ")
    .map(linha => {
        if (linha.startsWith("Cliente:"))
            return "👤 " + linha;

        if (linha.startsWith("Profissional:"))
            return "💈 " + linha;

        if (linha.startsWith("Serviço:"))
            return "✂️ " + linha;

        if (linha.startsWith("Data:"))
            return "📅 " + linha;

        if (linha.startsWith("Horário:"))
            return "🕒 " + linha;

        if (linha.startsWith("Valor:"))
            return "💰 " + linha;

        return linha;
    })
    .join("\n");


mensagem.style.whiteSpace = "pre-wrap";
mensagem.style.lineHeight = "1.8";
mensagem.style.margin = "12px 0";


                const horario = document.createElement("small");

                horario.textContent = new Date(
                    n.programada_para
                ).toLocaleString("pt-BR", {
                    timeZone: "America/Manaus"
                });

                cartao.append(titulo, mensagem, horario);
if (!n.lida) {
    const botaoLer = document.createElement("button");

    botaoLer.type = "button";
    botaoLer.textContent = "MARCAR COMO LIDA";
    botaoLer.style.display = "block";
    botaoLer.style.marginTop = "12px";

    botaoLer.addEventListener("click", async () => {
        botaoLer.disabled = true;

        try {
            await api(
                `/api/notificacoes/${n.id}/ler`,
                "PATCH",
                {}
            );

            await atualizarNotificacoes();

        } catch (erro) {
            alert(erro.message);
            botaoLer.disabled = false;
        }
    });

    cartao.appendChild(botaoLer);
}
                lista.appendChild(cartao);

            });

        } catch (erro) {

            status.textContent =
                "Nao foi possivel carregar as notificacoes.";

        } finally {

            carregando = false;

        }

    }

    sino.addEventListener("click", () => {

        central.hidden = !central.hidden;

        sino.setAttribute(
            "aria-expanded",
            String(!central.hidden)
        );

        if (!central.hidden) {
            atualizarNotificacoes();
        }

    });

    fechar.addEventListener("click", () => {

        central.hidden = true;

        sino.setAttribute("aria-expanded", "false");

    });

    const observarPainel = new MutationObserver(() => {

        if (!painel.hidden) {

            atualizarNotificacoes();

        } else {

            central.hidden = true;
            contador.hidden = true;
            contador.textContent = "0";
            lista.replaceChildren();
            sino.setAttribute("aria-expanded", "false");

        }

    });

    observarPainel.observe(painel, {
        attributes: true,
        attributeFilter: ["hidden"]
    });

    atualizarNotificacoes();

    setInterval(atualizarNotificacoes, 30000);

});
