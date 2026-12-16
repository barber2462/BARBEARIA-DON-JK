
-- BARBEARIA DON JK
-- Banco de dados V1

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Usuarios e permissoes
CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    senha_hash TEXT NOT NULL,
    cargo VARCHAR(30) NOT NULL
        CHECK (cargo IN (
            'proprietario',
            'recepcao',
            'funcionario'
        )),
    ativo BOOLEAN DEFAULT TRUE,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Funcionarios
CREATE TABLE IF NOT EXISTS funcionarios (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER UNIQUE REFERENCES usuarios(id),
    nome VARCHAR(150) NOT NULL,
    telefone VARCHAR(30),
    especialidade VARCHAR(150),
    comissao NUMERIC(5,2) DEFAULT 0
        CHECK (comissao BETWEEN 0 AND 100),
    ativo BOOLEAN DEFAULT TRUE
);

-- Clientes
CREATE TABLE IF NOT EXISTS clientes (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    telefone VARCHAR(30),
    email VARCHAR(150),
    nascimento DATE,
    observacoes TEXT,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Servicos e combos
CREATE TABLE IF NOT EXISTS servicos (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    descricao TEXT,
    preco NUMERIC(10,2) NOT NULL
        CHECK (preco >= 0),
    duracao_minutos INTEGER NOT NULL
        CHECK (duracao_minutos > 0),
    ativo BOOLEAN DEFAULT TRUE
);

-- Horarios dos funcionarios
CREATE TABLE IF NOT EXISTS horarios (
    id SERIAL PRIMARY KEY,
    funcionario_id INTEGER NOT NULL
        REFERENCES funcionarios(id),
    dia_semana INTEGER NOT NULL
        CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio TIME NOT NULL,
    hora_fim TIME NOT NULL,
    ativo BOOLEAN DEFAULT TRUE,
    CHECK (hora_fim > hora_inicio)
);

-- Agendamentos
CREATE TABLE IF NOT EXISTS agendamentos (
    id SERIAL PRIMARY KEY,
    cliente_id INTEGER NOT NULL
        REFERENCES clientes(id),
    funcionario_id INTEGER NOT NULL
        REFERENCES funcionarios(id),
    servico_id INTEGER NOT NULL
        REFERENCES servicos(id),
    inicio TIMESTAMPTZ NOT NULL,
    fim TIMESTAMPTZ NOT NULL,
    valor NUMERIC(10,2) NOT NULL
        CHECK (valor >= 0),
    status VARCHAR(30) DEFAULT 'pendente'
        CHECK (status IN (
            'pendente',
            'confirmado',
            'em_atendimento',
            'concluido',
            'cancelado',
            'faltou'
        )),
    observacoes TEXT,
    criado_em TIMESTAMPTZ DEFAULT NOW(),
    CHECK (fim > inicio),
    EXCLUDE USING gist (
        funcionario_id WITH =,
        tstzrange(inicio, fim, '[)') WITH &&
    ) WHERE (
        status IN (
            'pendente',
            'confirmado',
            'em_atendimento'
        )
    )
);

-- Controle financeiro
CREATE TABLE IF NOT EXISTS financeiro (
    id SERIAL PRIMARY KEY,
    tipo VARCHAR(20) NOT NULL
        CHECK (tipo IN ('receita', 'despesa')),
    descricao TEXT NOT NULL,
    valor NUMERIC(10,2) NOT NULL
        CHECK (valor > 0),
    forma_pagamento VARCHAR(50),
    agendamento_id INTEGER
        REFERENCES agendamentos(id),
    criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Comissoes dos funcionarios
CREATE TABLE IF NOT EXISTS comissoes (
    id SERIAL PRIMARY KEY,
    funcionario_id INTEGER NOT NULL
        REFERENCES funcionarios(id),
    agendamento_id INTEGER UNIQUE NOT NULL
        REFERENCES agendamentos(id),
    valor NUMERIC(10,2) NOT NULL
        CHECK (valor >= 0),
    pago BOOLEAN DEFAULT FALSE,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Vale-presente
CREATE TABLE IF NOT EXISTS vale_presentes (
    id SERIAL PRIMARY KEY,
    codigo VARCHAR(50) UNIQUE NOT NULL,
    comprador VARCHAR(150),
    presenteado VARCHAR(150),
    servico_id INTEGER REFERENCES servicos(id),
    valor NUMERIC(10,2) NOT NULL
        CHECK (valor >= 0),
    validade DATE NOT NULL,
    status VARCHAR(30) DEFAULT 'disponivel'
        CHECK (status IN (
            'disponivel',
            'utilizado',
            'cancelado'
        )),
    utilizado_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Historico de atividades
CREATE TABLE IF NOT EXISTS atividades (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios(id),
    acao TEXT NOT NULL,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Indices para consultas
CREATE INDEX IF NOT EXISTS idx_agenda_inicio
    ON agendamentos(inicio);

CREATE INDEX IF NOT EXISTS idx_clientes_telefone
    ON clientes(telefone);

CREATE INDEX IF NOT EXISTS idx_financeiro_data
    ON financeiro(criado_em);

-- AUTENTICACAO V2
-- Controle de versao das sessoes
ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS versao_sessao
    INTEGER NOT NULL DEFAULT 0;

-- Recuperacao segura de senhas
CREATE TABLE IF NOT EXISTS recuperacao_senhas (
    id SERIAL PRIMARY KEY,

    usuario_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,

    token_hash VARCHAR(64) UNIQUE NOT NULL,

    expira_em TIMESTAMPTZ NOT NULL,

    utilizado_em TIMESTAMPTZ,

    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indices de recuperacao
CREATE INDEX IF NOT EXISTS idx_recuperacao_usuario
    ON recuperacao_senhas(usuario_id);

CREATE INDEX IF NOT EXISTS idx_recuperacao_expiracao
    ON recuperacao_senhas(expira_em);
-- CENTRAL DE NOTIFICACOES

CREATE TABLE IF NOT EXISTS notificacoes (
    id SERIAL PRIMARY KEY,

    usuario_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,

    agendamento_id INTEGER
        REFERENCES agendamentos(id) ON DELETE CASCADE,

    tipo VARCHAR(50) NOT NULL,

    titulo VARCHAR(150) NOT NULL,

    mensagem TEXT NOT NULL,

    lida BOOLEAN NOT NULL DEFAULT FALSE,

    programada_para TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    lida_em TIMESTAMPTZ,

    chave_evento VARCHAR(200) NOT NULL,

    UNIQUE (usuario_id, chave_evento)
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_usuario
    ON notificacoes(usuario_id, lida);

CREATE INDEX IF NOT EXISTS idx_notificacoes_programadas
    ON notificacoes(programada_para);

CREATE INDEX IF NOT EXISTS idx_notificacoes_agendamento
    ON notificacoes(agendamento_id);

-- V2. Adições compatíveis com a base V1. Não inferir pagamentos antigos.
ALTER TABLE comissoes ADD COLUMN IF NOT EXISTS pago_em TIMESTAMPTZ;
ALTER TABLE comissoes ADD COLUMN IF NOT EXISTS pago_por INTEGER REFERENCES usuarios(id);
ALTER TABLE comissoes ADD COLUMN IF NOT EXISTS forma_pagamento VARCHAR(50);
ALTER TABLE financeiro ADD COLUMN IF NOT EXISTS operador_id INTEGER REFERENCES usuarios(id);
ALTER TABLE financeiro ADD COLUMN IF NOT EXISTS origem TEXT NOT NULL DEFAULT 'anterior';
ALTER TABLE financeiro ADD COLUMN IF NOT EXISTS chave TEXT;
ALTER TABLE financeiro ADD COLUMN IF NOT EXISTS estorno_de INTEGER REFERENCES financeiro(id);
CREATE UNIQUE INDEX IF NOT EXISTS financeiro_unico ON financeiro(chave);
CREATE UNIQUE INDEX IF NOT EXISTS financeiro_estorno ON financeiro(estorno_de);
CREATE INDEX IF NOT EXISTS financeiro_atendimento ON financeiro(agendamento_id);
CREATE INDEX IF NOT EXISTS comissoes_data ON comissoes(criado_em, funcionario_id);
ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS concluido_em TIMESTAMPTZ;
ALTER TABLE vale_presentes ADD COLUMN IF NOT EXISTS agendamento_id INTEGER REFERENCES agendamentos(id);
CREATE UNIQUE INDEX IF NOT EXISTS vale_atendimento ON vale_presentes(agendamento_id);
ALTER TABLE servicos ADD COLUMN IF NOT EXISTS componentes INTEGER[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS preferencias_jk (
    id INTEGER PRIMARY KEY CHECK(id=1), online BOOLEAN NOT NULL DEFAULT FALSE,
    dias INTEGER NOT NULL DEFAULT 30 CHECK(dias BETWEEN 1 AND 90),
    nome VARCHAR(100) NOT NULL DEFAULT 'Barbearia Don JK'
);
INSERT INTO preferencias_jk(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS pedidos_online (
    id SERIAL PRIMARY KEY, nome VARCHAR(100) NOT NULL, telefone VARCHAR(15) NOT NULL,
    servico_id INTEGER NOT NULL REFERENCES servicos(id),
    funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
    inicio TIMESTAMPTZ NOT NULL, valor NUMERIC(10,2) NOT NULL,
    duracao INTEGER NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    estado TEXT NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','confirmado','recusado')),
    agendamento_id INTEGER UNIQUE REFERENCES agendamentos(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS pedido_em_aberto ON pedidos_online(telefone, inicio, funcionario_id)
    WHERE estado='pendente';

-- V2.1. Publicação por seleção explícita. Dados de teste são preservados.
ALTER TABLE preferencias_jk ADD COLUMN IF NOT EXISTS equipe INTEGER[] NOT NULL DEFAULT '{}';
ALTER TABLE preferencias_jk ADD COLUMN IF NOT EXISTS servicos INTEGER[] NOT NULL DEFAULT '{}';
ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS teste_arquivado BOOLEAN NOT NULL DEFAULT false;
