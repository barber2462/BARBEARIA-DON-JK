# Barbearia Don JK

Sistema em português para atendimento, agenda e controle de caixa. Node.js 22, Express e PostgreSQL. As datas comerciais usam o fuso de Manaus.

## Primeiro uso

1. Acesse como proprietário. Em **Equipe e horários**, confira as contas, desative os acessos de demonstração que não usa e cadastre os profissionais reais. Informe e-mail, senha inicial, comissão e turnos. Para almoço ou intervalo, salve dois períodos sem sobreposição no mesmo dia.
2. Em **Serviços e combos**, confira os preços e as durações. Os serviços gratuitos continuam disponíveis no atendimento interno.
3. Em **Configurações**, confira a equipe, os turnos e o catálogo. Se aparecer **Atendimentos de teste**, revise os dados antes de usar **Arquivar teste**. O sistema permite arquivar e restaurar pelo mesmo painel. Só entram na lista registros encerrados com a palavra “teste” nos nomes do cliente e do profissional, sem vínculo com recebimento, repasse pago, vale ou pedido online. A operação preserva os cadastros e o histórico, sai dos totais e não lança dinheiro.
4. Para receber pedidos externos, marque os profissionais e os serviços desejados, escolha **Aceitar pedidos pelo link público** e salve. Confira **Ver página de reservas** antes de compartilhar. Os novos cadastros ficam internos até serem selecionados. Entradas identificadas como teste e profissionais sem turno ficam fora da página. Um horário exige tempo suficiente para o serviço. Desmarque a opção e salve para fechar os pedidos.
5. A recepção pode consultar os profissionais ativos para operar a agenda. Só o proprietário gerencia perfis, comissões e turnos. A troca do e-mail de acesso, a desativação ou a redefinição da senha de um membro invalida sessões e links de recuperação anteriores.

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

O sistema registra pagamentos já realizados e não faz transferências. Os dados de atendimentos antigos não geram recebimentos retroativos. Confira os casos sem registro antes de lançar qualquer entrada. Os totais de produção e comissões incluem testes até o seu arquivamento.

## Operação

1. Para um ambiente novo, configure as variáveis de .env.example na hospedagem. Defina DATABASE_URL, SESSION_SECRET com ao menos 32 caracteres e os dados ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD do primeiro proprietário. Retire a senha inicial das variáveis após a criação. Não envie arquivos .env ao repositório.
2. Use NODE_ENV=production atrás de um proxy HTTPS confiável. Para desenvolvimento local em HTTP, use NODE_ENV=development. A recuperação de acesso por e-mail requer APP_URL, EMAIL_FROM e RESEND_API_KEY.
3. Execute npm ci e npm start. No início, database.sql cria estruturas ausentes em uma transação. A extensão btree_gist precisa estar disponível. A atualização V2 mantém as contas, a agenda e os registros antigos. Faça backup antes de atualizações de produção.
4. Verifique /api/health. Para retornar à versão anterior do código, reverta o commit de atualização preservando as colunas adicionais. Não apague tabelas. A V1 não registra os novos recebimentos.

## Cópia de gestão

Em **Configurações**, use **Baixar cópia protegida**. Confirme a senha da conta e escolha uma frase separada. O navegador cifra o arquivo .jk com AES-GCM e verifica a leitura antes de iniciar o download. Guarde o arquivo e a frase em lugares seguros e separados. O arquivo contém dados pessoais e financeiros, códigos de vales, cadastros e histórico operacional. São excluídas senhas, sessões, tokens e notificações. Mantenha também backups completos do PostgreSQL na hospedagem e valide a restauração em ambiente isolado.

Para conferir a leitura local no Node 22, use Bash na pasta do projeto. A frase entra pela entrada padrão. O comando só verifica o arquivo. Para extrair os dados em JSON, acrescente um nome de arquivo novo como segundo argumento de abrir-copia.mjs. O JSON resultante contém dados sensíveis em texto aberto. Não há importação automática no banco.

```bash
read -rs -p "Frase da cópia " frase
printf '%s' "$frase" | node abrir-copia.mjs arquivo.jk
unset frase
```

## Verificação local

Execute npm test para validar as regras. Para testar as rotas, defina TEST_DATABASE_URL para uma instância PostgreSQL local exclusivamente de desenvolvimento, com permissão de criação de bases. A suíte cria um banco com nome aleatório, executa a aplicação e remove somente o banco descartável que criou. Não aponte os testes para produção. Sem essa variável, o teste integrado é pulado.
