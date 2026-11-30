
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
        proprietario: "Proprietario",
        recepcao: "Recepcao",
        funcionario: "Funcionario"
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
        "Gerenciamento de funcionarios";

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
                placeholder="Minimo de 12 caracteres"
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
                    Comissao (%)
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
                    (funcionario.telefone || "Nao informado"),

                    "Especialidade: " +
                    (funcionario.especialidade || "Nao informada"),

                    "Comissao: " +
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
    botao.textContent = "SALVAR ALTERACOES";

    const cancelar = document.createElement("button");

    cancelar.type = "button";
    cancelar.textContent = "CANCELAR EDICAO";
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

// ABERTURA DOS MODULOS



function abrirModulo(nome) {
    if (!usuarioAtual) {
        mostrarLogin();
        return;
    }

    if (nome === "Funcionarios") {
        abrirFuncionarios();
        return;
    }

    $("tituloModulo").textContent = nome;
    $("conteudoModulo").textContent =
        "Modulo em desenvolvimento.";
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
