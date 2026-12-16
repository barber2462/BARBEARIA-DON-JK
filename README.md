# Barbearia Don JK

Sistema em português para atendimento, agenda e controle de caixa. Node.js 22, Express e PostgreSQL. As datas comerciais usam o fuso de Manaus.

## Uso

- **Agenda** permite confirmar, iniciar e concluir um atendimento. Escolha Pix, dinheiro, débito, crédito, vale-presente ou receber depois. A comissão é calculada na conclusão e mantém o valor da época.
- **Recepção** reúne os atendimentos do dia. Para registrar uma entrada que ficou pendente, localize o atendimento e confira se o cliente realmente pagou.
- **Financeiro** mostra o fluxo de caixa pelas datas dos lançamentos. O saldo final soma o saldo anterior e o resultado do período. Lançamentos manuais são para despesas e receitas avulsas. Um estorno gera um movimento inverso na data atual e preserva o original.
- **Comissões** usa a data de geração. O profissional consulta apenas as suas. O proprietário registra o repasse após pagar por fora do sistema. Essa baixa gera uma única despesa. Uma comissão de valor zero aparece sem repasse.
- **Relatórios** separa serviços, pagamentos e repasses. A semana começa na segunda. Há exportação CSV e impressão pelo navegador. Os indicadores de caixa não calculam lucro contábil, impostos, taxas de cartão ou datas de liquidação bancária.
- **Serviços e combos** aceita de dois a doze serviços distintos por pacote, com preço e duração próprios. A ativação do combo é independente da dos itens. A agenda não soma os valores dos itens novamente.
- **Vale-presente** gera uma entrada na venda. Use o código para o mesmo serviço e valor até a validade. O resgate não gera outra entrada. Confira os vales em aberto antes de trocar o preço ou desativar o serviço. Um vale não utilizado pode ser cancelado pelo proprietário após devolver o valor.
- **Configurações** controla os pedidos em /reservar. O padrão é fechado. Ao ativar, a página expõe preços, serviços, primeiros nomes e horários disponíveis. Pedidos aguardam a equipe em **Pedidos online**. A confirmação revalida a vaga. A equipe deve responder ao cliente pelo telefone. Não há envio automático de WhatsApp ou SMS.
- **Aplicativo** pode ser adicionado à tela inicial em navegadores compatíveis com instalação de PWA por HTTPS. O acesso aos dados requer internet. A tela sem conexão não armazena dados pessoais.

O sistema registra pagamentos já realizados e não faz transferências. Os dados de atendimentos antigos não geram recebimentos retroativos. Confira os casos sem registro antes de lançar qualquer entrada. Os totais de produção e comissões incluem registros de teste que existirem na base selecionada.

## Operação

1. Para um ambiente novo, configure as variáveis de .env.example na hospedagem. Defina DATABASE_URL, SESSION_SECRET com ao menos 32 caracteres e os dados ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD do primeiro proprietário. Retire a senha inicial das variáveis após a criação. Não envie arquivos .env ao repositório.
2. Use NODE_ENV=production atrás de um proxy HTTPS confiável. Para desenvolvimento local em HTTP, use NODE_ENV=development. A recuperação de acesso por e-mail requer APP_URL, EMAIL_FROM e RESEND_API_KEY.
3. Execute npm ci e npm start. No início, database.sql cria estruturas ausentes em uma transação. A extensão btree_gist precisa estar disponível. A atualização V2 mantém as contas, a agenda e os registros antigos. Faça backup antes de atualizações de produção.
4. Verifique /api/health. Para retornar à versão anterior do código, reverta o commit de atualização preservando as colunas adicionais. Não apague tabelas. A V1 não registra os novos recebimentos.

## Verificação local

Execute npm test para validar as regras. Para testar as rotas, defina TEST_DATABASE_URL para uma instância PostgreSQL local exclusivamente de desenvolvimento, com permissão de criação de bases. A suíte cria um banco com nome aleatório, executa a aplicação e remove somente o banco descartável que criou. Não aponte os testes para produção. Sem essa variável, o teste integrado é pulado.
