# Persistência de projetos e tarefas

A migration [20261204000000_create_projects_and_tasks.sql](migrations/20261204000000_create_projects_and_tasks.sql) prepara o esquema para o projeto `flowdesk-dev`. A aplicação da migration e a integração com o dashboard dependem de aprovação. A autenticação existente continua sendo a fonte da identidade.

## Modelo

| Campo ou regra | Projetos | Tarefas |
| --- | --- | --- |
| Identidade | `id` UUID gerado no banco e `owner_id` derivado de `auth.uid()` | Mesma regra |
| Vínculo | `owner_id` referencia `auth.users(id)` | `owner_id` referencia `auth.users(id)` e `(owner_id, project_id)` referencia `projects(owner_id, id)` |
| Estado | `active`, `planned`, `done`. Padrão `planned` | `pending`, `active`, `done`. Padrão `pending` |
| Prioridade | `high`, `medium`, `low`. Padrão `medium` | Mesma regra |
| Conteúdo | `title` e `area` obrigatórios, ambos de até 100 caracteres, `short_label` opcional de até 30, `baseline` de 0 a 100, `icon` e `color` limitados aos valores do protótipo | `title` obrigatório de até 100 caracteres, `description` de até 400, `due_date` opcional e `previous_status` opcional |
| Auditoria básica | `created_at` e `updated_at` com fuso horário e preenchimento pelo banco | Mesma regra |

Um projeto pode ter zero ou mais tarefas. Cada tarefa pertence a um projeto do mesmo usuário. A chave única de projetos em `(owner_id, id)` também atende listagens por proprietário. O índice de tarefas em `(owner_id, project_id)` atende o filtro por projeto, a listagem por proprietário e a verificação da chave estrangeira.

A exclusão de projeto com tarefas falha por integridade referencial (`23503`). A exclusão administrativa de uma conta com registros também fica bloqueada. Antes de oferecer exclusão de conta, deve-se definir retenção e limpeza explícita, começando pelas tarefas.

O protótipo usa as áreas Design e conteúdo, Produto digital, Marketing, Engenharia e Operações como rótulos. O esquema mantém texto livre, obrigatório e não vazio, para busca por título e área. Os filtros de projetos continuam usando status e prioridade, e os de tarefas continuam usando projeto, status e prioridade. A opção `all` é um estado da interface.

Os limites de projetos comportam todos os dados demonstrativos. O protótipo atual exibe esses campos e ainda não tem formulário para editá-los. `short_label` ausente deve ser gravado como `null`. Quando preenchido, precisa conter pelo menos um caractere que não seja espaço em branco. Na integração, a validação do formulário deve acompanhar a contagem de caracteres de `char_length` do PostgreSQL, inclusive para caracteres fora do plano multilíngue básico, como muitos emojis.

No adaptador futuro, `short_label` corresponde a `short` e usa o título como fallback. `project_id` corresponde a `project`, `due_date` corresponde a `due` e valores vazios de data devem ser convertidos em `null`. `previous_status` corresponde a `previousStatus` e só pode guardar `pending` ou `active` numa tarefa concluída. Ao concluir ou reabrir, o cliente grava estado atual e anterior na mesma operação. Quando uma edição do formulário substituir o estado, deve limpar explicitamente o valor anterior, como já ocorre no protótipo. A data de prazo representa um dia de calendário e deve circular como `YYYY-MM-DD`.

O progresso atual é a porcentagem arredondada de tarefas concluídas sobre todas as tarefas do projeto. Um projeto sem tarefas tem 0%. `baseline` é a referência inicial do gráfico, com padrão 0. O progresso não é armazenado e o estado do projeto permanece independente do percentual. Se a consulta for paginada, a etapa de integração deverá calcular o progresso com os totais completos por projeto. Filtros e paginação das listas não devem alterar o denominador.

Os IDs demonstrativos do protótipo são substituídos por UUIDs nos novos registros do banco. Equipes e notificações demonstrativas ficam fora do esquema. A migration não inclui seeds nem importa dados do `localStorage`.

## Permissões e isolamento

As duas tabelas têm RLS com quatro políticas para o papel `authenticated`. SELECT e DELETE usam `USING` para limitar as linhas ao usuário da sessão. INSERT usa `WITH CHECK`. UPDATE valida as linhas atual e resultante com `USING` e `WITH CHECK`.

A migration revoga os grants iniciais das tabelas e concede SELECT e DELETE ao papel `authenticated`. INSERT e UPDATE recebem grants apenas nas colunas editáveis. Enviar `owner_id`, `id`, `created_at` ou `updated_at` no corpo de uma escrita deve falhar, mesmo quando o cliente envia o valor atual. A API deve omitir esses campos, e o banco deriva `owner_id` da sessão. Um UUID de projeto de outra pessoa também não pode ser usado em uma tarefa, pois a chave estrangeira inclui o proprietário.

O papel `anon` não recebe grants nas tabelas. A migration também remove os grants iniciais de `service_role` sobre estes objetos. O frontend usa a chave publicável e a sessão existente. O schema interno `flowdesk_private` contém apenas a função dos triggers de `updated_at`. A função roda com os privilégios do chamador, resolve sua referência a partir de `pg_catalog` e não recebe grants de execução para o cliente. A integração deve confirmar que o schema permanece fora dos schemas expostos pela Data API.

## Integração futura com a interface

- Ao iniciar ou trocar de usuário, limpar os resultados da conta anterior e indicar carregamento até concluir a consulta autenticada.
- Com zero projetos, mostrar o estado vazio e oferecer a criação do primeiro projeto quando o formulário estiver disponível. Não permitir criar tarefa sem projeto e tratar a dependência atual de `projects[0]`.
- Distinguir ausência de projetos, projeto sem tarefas, consulta sem correspondências nos filtros e falha de rede. Oferecer nova tentativa na falha e preservar o formulário quando uma escrita não for confirmada.
- Converter falhas de integridade em mensagens úteis. Uma tentativa de remover projeto com tarefas deve orientar a mover ou excluir essas tarefas. Mensagens para recursos inacessíveis não devem indicar se eles pertencem a outra conta.
- Antes de usar dados persistidos no dashboard, renderizar títulos, rótulos, descrições e áreas como texto. Revisar especialmente os templates com `innerHTML` que hoje recebem dados fixos de projeto.

## Plano de validação depois da aprovação

Executar primeiro em um PostgreSQL de teste compatível com Supabase. Verificar o parse, a aplicação transacional e os grants efetivos, inclusive os privilégios herdados. Em seguida, usar a Data API com chave publicável e sessões distintas de duas contas de teste autorizadas, A e B. Criar um projeto e uma tarefa de cada conta e conferir o estado final com a identidade proprietária. Uma consulta administrativa ao banco não comprova o comportamento da RLS no cliente.

| Cenário | Resultado esperado |
| --- | --- |
| Sessão ausente ou token inválido | Nenhuma leitura ou escrita autorizada nas duas tabelas. Registrar separadamente a rejeição do JWT e a falta de grants de `anon`. |
| CRUD próprio nas duas tabelas | A cria com proprietário automático, lê, edita e exclui suas linhas. IDs e datas de auditoria são gerados pelo banco. |
| A lê registros de B, inclusive com filtros por ID | Resultado vazio e contagens sem linhas de B. |
| A envia `owner_id` de B ao inserir ou atualizar pelo cliente | Escrita rejeitada por privilégio de coluna (`42501`). Repetir com o próprio ID, ID da linha e datas de auditoria para confirmar que também são protegidos. |
| A insere tarefa sob um projeto de B ou move tarefa própria para ele | Chave estrangeira rejeita (`23503`). Projeto inexistente tem o mesmo resultado. Mover para outro projeto próprio funciona. |
| A atualiza ou exclui projeto ou tarefa de B usando o ID conhecido | Zero linhas afetadas. B confirma que seus registros permanecem intactos. |
| A tenta excluir seu projeto com tarefas | Rejeição `23503`, sem perda de dados. Depois de mover ou excluir as tarefas, A consegue excluir o projeto. |
| Campos inválidos, limites e valores padrão | Verificar status, prioridade, data opcional, padrões e a atualização do timestamp. Para projetos, aceitar 100 caracteres em título e área e 30 no rótulo, rejeitar 101 e 31, respectivamente, e confirmar que só o rótulo aceita `null`. Rejeitar campos preenchidos apenas com espaços. Para tarefas, verificar as fronteiras de 100 e 400 caracteres. |
| Concluir e reabrir tarefa | Preservar o retorno a `active` ou `pending` e recalcular o progresso sem mudar o estado do projeto. |

Antes de aplicar no `flowdesk-dev`, confirmar o destino, revisar o SQL, aprovar o ambiente de validação e autorizar separadamente as identidades de teste. Uma falha dentro da transação reverte a aplicação da migration. Qualquer reversão após a gravação de dados exige avaliação de impacto e plano de preservação dos registros.

## Aplicação e histórico de migrations

Depois de confirmar a disponibilidade da Data API e obter aprovação, operar a partir da revisão aprovada no GitHub. Conferir o commit e o SHA-256 do arquivo. O fluxo remoto dispensa PostgreSQL local e Docker.

No Windows, a preparação proposta usa a Supabase CLI `3.5.0` como dependência de desenvolvimento com versão exata e lockfile, via npm no Node.js `22.20.0` do NVM. A instalação depende de autorização própria. Em PowerShell, nessa etapa, usar `npm.cmd install --save-dev --save-exact supabase@3.5.0` e conferir a versão com `npm.cmd exec --no -- supabase --version`.

1. Comparar o histórico remoto com a pasta `supabase/migrations` e confirmar que a versão `20261204000000` está pendente.

   ```powershell
   npm.cmd exec --no -- supabase migration list --remote=eufrjezovxraxrmkkqzt
   ```

2. Pré-visualizar a aplicação e confirmar que somente a migration aprovada está na lista. O dry-run lista o que seria aplicado e não executa o SQL da migration.

   ```powershell
   npm.cmd exec --no -- supabase db push --remote=eufrjezovxraxrmkkqzt --dry-run --skip-vault
   ```

3. Após a autorização de aplicação, executar de forma interativa. Conferir o destino `flowdesk-dev` e a lista antes de confirmar. A CLI registra a versão a partir do nome do arquivo.

   ```powershell
   npm.cmd exec --no -- supabase db push --remote=eufrjezovxraxrmkkqzt --skip-vault
   ```

4. Conferir a versão registrada pelo MCP em modo somente leitura, validar os objetos e grants efetivos e registrar o vínculo entre projeto, versão, commit e hash do arquivo. Executar a matriz pela Data API com duas identidades autorizadas.

O SQL Editor do projeto não é o mecanismo de aplicação desta migration, porque a execução ali não vincula o arquivo ao histórico oficial. Em caso de divergência ou falha perto do commit, conferir o catálogo e o histórico antes de reenviar o arquivo ou propor um reparo.
