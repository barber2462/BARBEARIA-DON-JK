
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

function mostrarLogin() {
    usuarioAtual = null;
    $("login").hidden = false;
    $("painel").hidden = true;
}

function mostrarPainel(usuario) {
    usuarioAtual = usuario;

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
        await api(
            "/api/auth/logout",
            "POST",
            {}
        );

        mostrarLogin();
        mensagem("Sessao encerrada.");

    } catch (erro) {
        alert(erro.message);
    }
}

async function verificarSessao() {
    try {
        const resultado = await api(
            "/api/auth/sessao"
        );

        mostrarPainel(resultado.usuario);

    } catch (erro) {
        mostrarLogin();

        if (erro.status !== 401) {
            mensagem("Servidor indisponivel. Tente novamente.");
        }
    }
}

function abrirModulo(nome) {
    if (!usuarioAtual) {
        mostrarLogin();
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

