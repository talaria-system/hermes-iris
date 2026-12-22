# Infraestrutura do Hermes & Íris

O episódio fica em um bucket S3 privado e é servido pelo CloudFront em `https://hermes-iris.talariasystems.com.br`. Tudo está descrito em [`infra/podcast.yaml`](../infra/podcast.yaml), um modelo do CloudFormation que roda em `us-east-1`. Quem copiar o projeto muda só os parâmetros.

Os passos marcados com **[Hivan]** dependem de conta, pagamento ou acesso ao DNS. Nenhum outro registro de DNS da Talaria muda: só entram dois CNAMEs novos.

Os comandos estão em sintaxe de terminal Unix. Funcionam no AWS CloudShell (já autenticado, abra em `us-east-1`), no Git Bash, no macOS e no Linux. No Windows, prefira o Git Bash ou o CloudShell: no PowerShell, `curl` é outro comando (use `curl.exe`), a quebra de linha é `` ` `` em vez de `\` e os blocos com `<<'EOF'` não funcionam.

## O que a pilha cria

| Recurso | Para quê |
|---|---|
| Bucket S3 | Guarda páginas, áudio, feed, `indice.json` e, em `recursos/vinhetas/`, os sons usados na montagem. Privado, com bloqueio de acesso público, `BucketOwnerEnforced`, criptografia SSE-S3 e versões. Arquivo substituído ou retirado continua recuperável por 30 dias. A pilha não apaga o bucket ao ser removida. |
| Política do bucket | Só o CloudFront desta distribuição lê, e só por HTTPS. Nem ele lê `recursos/`. |
| Controle de acesso de origem (OAC) | Assina os pedidos do CloudFront ao bucket. |
| CloudFront Function `<pilha>-caminhos` | `/AAAA-MM-DD/` serve `/AAAA-MM-DD/index.html`; `/AAAA-MM-DD` redireciona para `/AAAA-MM-DD/`; qualquer caminho em `/recursos/` responde 404, porque os direitos da música estão pendentes. |
| Distribuição do CloudFront | HTTPS obrigatório (HTTP redireciona), HTTP/2 e 3, `PriceClass_100`, `index.html` na raiz, cache pela política gerenciada CachingOptimized (vale o `Cache-Control` de cada arquivo) e cabeçalhos de segurança pela política gerenciada SecurityHeadersPolicy. |
| Certificado do ACM | HTTPS do endereço, validado por DNS. |
| Provedor OIDC do GitHub | Só se `ProvedorOidcExistente` ficar vazio. Uma conta tem no máximo um, e ele fica na conta mesmo que a pilha seja removida. |
| Função IAM do GitHub | Credencial temporária, sem chave guardada. Só `repo:<RepositorioGitHub>:environment:producao` assume (ou `<SujeitoOidc>:environment:producao`, se o parâmetro for preenchido), com `aud` `sts.amazonaws.com`. Pode ler, gravar, listar e remover objetos deste bucket, e nada mais. |

**Parâmetros:** `Dominio` (padrão `hermes-iris.talariasystems.com.br`), `RepositorioGitHub` (padrão `talaria-system/hermes-iris`) `ProvedorOidcExistente` (vazio cria um novo) e `SujeitoOidc` (opcional, vazio por padrão; veja abaixo).

**Saídas:** `NomeDoBucket`, `IdDaDistribuicao`, `DominioDaDistribuicao`, `ArnDaFuncaoDoGitHub` e `ArnDoCertificado`.

## Custo esperado

Próximo de zero. Um episódio de 17 minutos a 96 kbps tem cerca de 12 MB, ou uns 270 MB por mês em 22 episódios. O certificado público do ACM, o IAM e o OIDC não são cobrados. O CloudFront tem uma cota gratuita mensal de transferência, pedidos e execuções de função muito acima do uso esperado. Confira os valores atuais nas páginas de preço da AWS antes de autorizar.

## Antes de começar

1. Use a conta da AWS certa. Confira:

   ```sh
   aws sts get-caller-identity --query Account --output text
   ```

2. Veja se a conta já tem o provedor OIDC do GitHub:

   ```sh
   aws iam list-open-id-connect-providers
   ```

   Se aparecer um ARN terminado em `oidc-provider/token.actions.githubusercontent.com`, passe esse ARN em `ProvedorOidcExistente`. Senão, deixe vazio.

3. Anote como estão hoje o site e o e-mail da Talaria, para comparar depois:

   ```sh
   nslookup talariasystems.com.br > dns-antes.txt
   nslookup -type=MX talariasystems.com.br >> dns-antes.txt
   nslookup -type=TXT talariasystems.com.br >> dns-antes.txt
   curl -sI https://talariasystems.com.br/ | head -1
   ```

## 1. Validar o modelo

Sem credenciais da AWS:

```sh
pip install cfn-lint
cfn-lint --regions us-east-1 -- infra/podcast.yaml
```

Esperado: nenhuma saída. Com credenciais, confira também:

```sh
aws cloudformation validate-template --region us-east-1 --template-body file://infra/podcast.yaml
```

## 2. [Hivan] Revisar e autorizar

Revise a tabela de recursos e o custo, confirme o número da conta e autorize a criação da pilha.

## 3. Criar a pilha

Na raiz do repositório:

```sh
aws cloudformation create-stack \
  --region us-east-1 \
  --stack-name hermes-iris \
  --template-body file://infra/podcast.yaml \
  --capabilities CAPABILITY_IAM \
  --tags Key=projeto,Value=hermes-iris \
  --parameters \
    ParameterKey=Dominio,ParameterValue=hermes-iris.talariasystems.com.br \
    ParameterKey=RepositorioGitHub,ParameterValue=talaria-system/hermes-iris
```

Se a conta já tiver o provedor OIDC, acrescente ao fim:

```sh
    ParameterKey=ProvedorOidcExistente,ParameterValue=arn:aws:iam::<conta>:oidc-provider/token.actions.githubusercontent.com
```

**Sujeito do OIDC.** Repositórios que usam o sujeito imutável do GitHub emitem tokens com `sub` igual a `<sub_claim_prefix>:environment:producao`, e a condição padrão (`repo:<RepositorioGitHub>:environment:producao`) os recusaria. Confira o seu:

```sh
gh api repos/talaria-system/hermes-iris/actions/oidc/customization/sub
```

Se `use_immutable_subject` for `true`, copie o `sub_claim_prefix` (algo como `repo:talaria-system@345479514/hermes-iris@1506734184`) e acrescente ao comando acima:

```sh
    ParameterKey=SujeitoOidc,ParameterValue=<sub_claim_prefix>
```

Preenchido, a função IAM aceita só `<SujeitoOidc>:environment:producao`, e nunca as duas formas ao mesmo tempo. Vazio, vale a forma com `repo:<RepositorioGitHub>`.

A pilha cria o bucket, a função IAM e o certificado e fica parada em `CREATE_IN_PROGRESS` até o certificado ser validado. A distribuição só é criada depois disso.

## 4. [Hivan] CNAME de validação do certificado

Pegue o registro que a AWS pede:

```sh
aws cloudformation describe-stack-events --region us-east-1 --stack-name hermes-iris \
  --query "StackEvents[?ResourceType=='AWS::CertificateManager::Certificate'].ResourceStatusReason" \
  --output text
```

A resposta traz `Content of DNS Record is: {Name: _xxxx.hermes-iris.talariasystems.com.br.,Type: CNAME,Value: _yyyy.acm-validations.aws.}`. O mesmo registro aparece no console do ACM, em `us-east-1`.

Na HostGator, no Editor de Zona do domínio `talariasystems.com.br`, adicione **um** registro:

- **Tipo:** CNAME
- **Nome:** o `Name` acima. Se o painel completar o domínio sozinho, digite só a parte antes de `.talariasystems.com.br` (`_xxxx.hermes-iris`).
- **Valor:** o `Value` acima, `_yyyy.acm-validations.aws.`
- **TTL:** o padrão.

Não altere nem apague nenhum outro registro. Confira se o nome não ficou duplicado:

```sh
nslookup -type=CNAME _xxxx.hermes-iris.talariasystems.com.br 8.8.8.8
```

A resposta precisa trazer o valor `_yyyy.acm-validations.aws`. A validação costuma levar de alguns minutos a meia hora depois que o DNS propaga. O ACM desiste depois de 72 horas; nesse caso, apague a pilha e comece de novo.

**Este CNAME fica para sempre:** o ACM usa o mesmo registro para renovar o certificado sozinho.

Espere a pilha terminar:

```sh
aws cloudformation wait stack-create-complete --region us-east-1 --stack-name hermes-iris
```

O comando desiste depois de uma hora. Se isso acontecer, rode de novo. A criação da distribuição leva alguns minutos depois que o certificado é emitido.

## 5. [Hivan] CNAME do endereço

Veja as saídas da pilha:

```sh
aws cloudformation describe-stacks --region us-east-1 --stack-name hermes-iris \
  --query "Stacks[0].Outputs" --output table
```

Na HostGator, adicione **um** registro:

- **Tipo:** CNAME
- **Nome:** `hermes-iris`
- **Valor:** o `DominioDaDistribuicao`, no formato `dxxxxxxxxxxxxx.cloudfront.net`

Não mexa em nenhum outro registro. Confira:

```sh
nslookup -type=CNAME hermes-iris.talariasystems.com.br 8.8.8.8
curl -sI https://hermes-iris.talariasystems.com.br/ | head -1
```

Antes do primeiro episódio, a raiz responde 403, porque ainda não há `index.html`. Isso já prova que o HTTPS e o certificado funcionam.

## 6. Plano de US$ 0 do CloudFront e alerta de gasto

**Plano de US$ 0:** no console do CloudFront, abra os planos de preço e confira as condições atuais do plano gratuito: limites de uso, o que acontece ao passar deles e se exige mudar algo na distribuição. Se servir, associe a distribuição. Se a adesão mudar alguma configuração (classe de preço, WAF ou outra), registre aqui e leve a mudança para `infra/podcast.yaml`, para que uma atualização da pilha não a desfaça.

**Alerta de US$ 5 por mês:** troque `<seu-email>` e rode:

```sh
CONTA=$(aws sts get-caller-identity --query Account --output text)
cat > orcamento.json <<'EOF'
{
  "BudgetName": "hermes-iris-5-usd",
  "BudgetLimit": { "Amount": "5", "Unit": "USD" },
  "TimeUnit": "MONTHLY",
  "BudgetType": "COST"
}
EOF
cat > avisos.json <<'EOF'
[
  {
    "Notification": { "NotificationType": "ACTUAL", "ComparisonOperator": "GREATER_THAN", "Threshold": 100, "ThresholdType": "PERCENTAGE" },
    "Subscribers": [{ "SubscriptionType": "EMAIL", "Address": "<seu-email>" }]
  },
  {
    "Notification": { "NotificationType": "FORECASTED", "ComparisonOperator": "GREATER_THAN", "Threshold": 100, "ThresholdType": "PERCENTAGE" },
    "Subscribers": [{ "SubscriptionType": "EMAIL", "Address": "<seu-email>" }]
  }
]
EOF
aws budgets create-budget --account-id "$CONTA" --budget file://orcamento.json \
  --notifications-with-subscribers file://avisos.json
rm orcamento.json avisos.json
```

O orçamento vale para a conta inteira. Se a conta tiver outros gastos, ative a etiqueta de custo `projeto` no Billing (a pilha foi criada com `projeto=hermes-iris`) e filtre o orçamento por ela no console.

## 7. Enviar as vinhetas (uma vez)

As vinhetas ficam fora do Git até os direitos da música serem resolvidos (veja `docs/estado.md`). A automação baixa os arquivos de `s3://<bucket>/recursos/vinhetas/` antes de montar o áudio. Da raiz do projeto, no computador que tem a pasta da skill:

```sh
BUCKET=$(aws cloudformation describe-stacks --region us-east-1 --stack-name hermes-iris \
  --query "Stacks[0].Outputs[?OutputKey=='NomeDoBucket'].OutputValue" --output text)
aws s3 cp skill/hermes-iris-roteiro/assets/vinhetas/ "s3://$BUCKET/recursos/vinhetas/" --recursive
aws s3 ls "s3://$BUCKET/recursos/vinhetas/"
```

A lista precisa ter os sons (`abertura.wav`, `cama.wav`, `cama-final.wav`, `destaque.wav`, `rapida.wav`, `curiosidade.wav`, `encerramento.wav`) e o `mixagem.json`. Pelo console do S3 também dá: crie a pasta `recursos/vinhetas/` no bucket e arraste os arquivos. Quando uma vinheta mudar, envie de novo; a versão anterior fica guardada por 30 dias.

Confira que elas não são servidas:

```sh
curl -s -o /dev/null -w "%{http_code}\n" https://hermes-iris.talariasystems.com.br/recursos/vinhetas/abertura.wav
curl -s -o /dev/null -w "%{http_code}\n" https://hermes-iris.talariasystems.com.br/%72ecursos/vinhetas/abertura.wav
```

Esperado: `404` nas duas.

## 8. Conferir

Com um episódio publicado (o passo B do roteiro de verificação, mais abaixo, publica um), troque `AAAA-MM-DD` pela data dele:

| O que | Comando | Esperado |
|---|---|---|
| Página inicial | `curl -sI https://hermes-iris.talariasystems.com.br/` | `200` |
| Página do episódio | `curl -sI https://hermes-iris.talariasystems.com.br/AAAA-MM-DD/` | `200` |
| Sem a barra final | `curl -sI https://hermes-iris.talariasystems.com.br/AAAA-MM-DD` | `301` para `/AAAA-MM-DD/` |
| Feed | `curl -sI https://hermes-iris.talariasystems.com.br/feed.xml` | `200` |
| Áudio | `curl -sI <link do áudio no feed>` | `200` e `content-type: audio/mpeg` |
| HTTP | `curl -sI http://hermes-iris.talariasystems.com.br/` | `301` para `https://` |
| Bucket direto | `curl -sI https://<bucket>.s3.us-east-1.amazonaws.com/index.html` | `403` |
| Vinhetas | `curl -sI https://hermes-iris.talariasystems.com.br/recursos/vinhetas/abertura.wav` | `404` |
| Site da Talaria | `curl -sI https://talariasystems.com.br/` | igual a antes |
| E-mail da Talaria | `nslookup -type=MX talariasystems.com.br` | igual a `dns-antes.txt` |

Abra também a página no celular e no computador e ouça o começo do áudio.

## Automação do GitHub

| Arquivo | Dispara | Faz |
|---|---|---|
| `receber.yml` | push em `episodio/**` | Sem segredos. Falha se a branch não se chamar `episodio/AAAA-MM-DD`, se mudar algo além de `episodios/<data>/episodio.json`, se o campo `data` não bater com a branch ou se o formato não passar em `validar --sem-rede`. |
| `publicar.yml` | `receber` concluído com sucesso, por push deste repositório | Com o código da `main`, pega só o `episodio.json` do commit conferido, valida com a checagem real dos links, baixa as vinhetas, gera a voz e monta o episódio numa pasta local, espera até as 5h59 de São Paulo, publica reaproveitando a voz do cache, grava `episodio.json` e `validacao.json` na `main` e apaga a branch. Episódio de data passada ou que chega depois das 5h59 sai na hora. Se faltar mais de 90 minutos para as 5h59, falha antes de gerar a voz. |
| `retirar.yml` | manual, com `data` e `acao` | `retirar` tira do ar. `republicar` publica de novo, com `--forcar`, a versão que está na `main`. |
| `vigia.yml` | dias úteis, 8h59 UTC (5h59 em São Paulo) e 9h30 UTC (6h30) | Às 8h59, falha se não houver a branch do dia nem o episódio do dia na `main`. Às 9h30, falha se `episodios/<data>/episodio.json` não estiver na `main`, o que prova que o `publicar` terminou. Na execução manual, a entrada `verificacao` escolhe a regra: `existe` (a das 8h59) ou `publicado` (a das 9h30, o padrão). A data é a de São Paulo. |
| `testes.yml` | push e pull request | `npm test` e `npm run tipos`. |

**Por que dois passos para publicar:** a rotina do Claude lê páginas de terceiros, então o que ela grava não merece confiança. O `receber` roda na branch, sem segredos. O `publicar` dispara por `workflow_run`, que sempre usa o arquivo da `main`, e faz checkout da `main`. Da branch, ele só lê o episódio, como dado.

**Proteções:**

- Nome da branch, commit e campos do `retirar` passam por `env:` e por uma regex antes de qualquer uso. Nenhum `${{ }}` vindo de fora aparece dentro de `run:`.
- O `publicar` refaz a conferência do `receber` com o código da `main`, porque uma branch pode alterar o próprio `receber.yml`. Também recusa a branch que andou depois da conferência.
- O checkout não guarda credencial no `.git`. Só o último passo do `publicar` recebe o token, para gravar na `main` e apagar a branch. A chave do Gemini só chega aos passos que geram a voz: o preparo e a publicação, que normalmente só usa o cache.
- `npm ci --omit=dev --ignore-scripts`: nenhum script de instalação de dependência roda onde há segredos.
- Ações de terceiros fixadas por commit. `publicar` e `retirar` dividem `concurrency: publicacao`, sem cancelar quem está rodando. O GitHub guarda só uma execução na fila por grupo: se uma terceira chegar, a que esperava é cancelada. Não dispare várias retiradas seguidas. Um `retirar` pedido enquanto o `publicar` espera as 5h59 só roda depois da publicação.
- O ambiente `producao` só aceita a `main`, e a função IAM só aceita o ambiente `producao`. Um workflow de outra branch não recebe a chave do Gemini nem a credencial da AWS.

**Limites conhecidos:**

- A função IAM não pode invalidar o cache do CloudFront. Ao retirar um episódio, página, página inicial e feed saem em até 60 segundos, mas o áudio (cache de um ano) pode continuar nos servidores do CloudFront para quem já tem o link. Para tirar na hora, rode com a sua credencial: `aws cloudfront create-invalidation --distribution-id <IdDaDistribuicao> --paths "/AAAA-MM-DD/*"`.
- Quem tem acesso de escrita ao repositório, inclusive a tarefa do Claude, consegue gravar direto na `main`. Uma regra de proteção da `main` fecharia essa porta, desde que continue permitindo o commit do `publicar`.
- `retirar` com `republicar` não grava na `main` o `validacao.json` novo.

### [Hivan] Ambiente `producao`

Com a pilha criada, em **Settings > Environments > New environment**:

1. Nome: `producao`.
2. **Deployment branches and tags:** `Selected branches and tags`, com a regra `main`. Sem isso, um workflow de qualquer branch receberia a chave.
3. Não ative **Required reviewers**: a publicação das 6h precisa rodar sozinha.
4. **Environment secrets:** `GEMINI_API_KEY`, com uma chave criada só para o GitHub, para poder revogá-la sem afetar o protótipo.
5. **Environment variables:** `AWS_ROLE_ARN` com a saída `ArnDaFuncaoDoGitHub` e `BUCKET` com a saída `NomeDoBucket`.

Nunca crie esse segredo nem essas variáveis no nível do repositório: lá, qualquer branch lê.

Em **Settings > Actions > General > Workflow permissions**, deixe `Read repository contents and packages permissions`. Cada workflow pede só o que precisa.

Pela linha de comando, com o `gh` autenticado, o mesmo fica assim:

```sh
REPO=talaria-system/hermes-iris
echo '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' \
  | gh api -X PUT "repos/$REPO/environments/producao" --input -
gh api -X POST "repos/$REPO/environments/producao/deployment-branch-policies" -f name=main -f type=branch
gh secret set GEMINI_API_KEY --env producao --repo "$REPO"
gh variable set AWS_ROLE_ARN --env producao --repo "$REPO" --body "<ArnDaFuncaoDoGitHub>"
gh variable set BUCKET --env producao --repo "$REPO" --body "<NomeDoBucket>"
```

`gh secret set` pede a chave sem mostrá-la e sem gravá-la no histórico do terminal.

### [Hivan] Créditos do Gemini

No projeto do Google AI Studio que gerou a chave, conforme a [página de cobrança](https://aistudio.google.com/docs/billing):

1. Compre o mínimo de créditos.
2. Deixe a recarga automática desligada.
3. Defina o limite mensal de US$ 15 no projeto.

Sem crédito, a voz falha e nada é publicado pela metade.

### [Hivan] Avisos por e-mail

Os avisos são as notificações de falha do próprio GitHub. Em [github.com/settings/notifications](https://github.com/settings/notifications), em **System > Actions**, marque **Email** e **Only notify for failed workflows**.

Quem recebe cada aviso:

- `vigia`, que roda por agenda, nas duas execuções: quem alterou por último a linha `cron` do `vigia.yml`. Faça o push desse arquivo com a sua conta. Se o workflow for desativado e reativado, quem reativou passa a receber.
- `receber` e `publicar`: quem fez o push da branch do episódio. A tarefa do Claude grava como app, então esses dois avisos não chegam ao seu e-mail. Quem cobre a falha do `publicar` é a execução das 9h30 do `vigia`, que exige o episódio na `main` e avisa você. O roteiro abaixo confere isso.

O GitHub desativa workflows agendados de repositórios públicos depois de 60 dias sem atividade. Se o programa parar por esse tempo, reative o `vigia` em **Actions**.

## Roteiro de verificação da automação

Para fazer uma vez, depois da pilha, dos CNAMEs, das vinhetas, do ambiente `producao`, dos créditos e dos avisos, com os workflows já na `main`. Cada push e o gasto com voz dependem de autorização do Hivan.

**Sobre o episódio fictício:** os links dele (`https://example.com/...`) respondem 404. A checagem real de links do `publicar` remove todas as notícias, e o episódio não vai ao ar. Isso serve para provar a recusa (passo A). Para os caminhos que precisam de um episódio no ar, use uma cópia com os links trocados pela raiz `https://example.com/`, que responde 200.

Os comandos rodam na raiz do repositório, no Git Bash. Antes, guarde o nome do bucket na variável `BUCKET`, como no passo 7.

**A. Episódio recusado, sem gasto.**

```sh
git fetch origin && git switch -c episodio/2026-01-15 origin/main
mkdir -p episodios/2026-01-15 && cp exemplos/episodio-ficticio.json episodios/2026-01-15/episodio.json
git add episodios/2026-01-15/episodio.json && git commit -m "teste: episódio fictício recusado"
git push origin episodio/2026-01-15
```

Esperado: `receber` passa; `publicar` falha no passo **Valida o episódio**; `aws s3 ls "s3://$BUCKET/2026-01-15/"` não lista nada; a `main` não muda; o e-mail de falha chega. Depois: `git switch main && git branch -D episodio/2026-01-15 && git push origin --delete episodio/2026-01-15`.

**B. Branch correta: o episódio vai ao ar e para a `main`.** Gasta voz de um episódio curto.

```sh
git fetch origin && git switch -c episodio/2026-01-15 origin/main
node -e "const fs=require('fs');const e=JSON.parse(fs.readFileSync('exemplos/episodio-ficticio.json','utf8'));for(const n of e.noticias)for(const f of n.fontes)f.url='https://example.com/';fs.mkdirSync('episodios/2026-01-15',{recursive:true});fs.writeFileSync('episodios/2026-01-15/episodio.json',JSON.stringify(e,null,2)+'\n')"
git add episodios/2026-01-15/episodio.json && git commit -m "teste: episódio fictício"
git rev-parse HEAD > ../commit-do-teste.txt
git push origin episodio/2026-01-15
```

Esperado: `receber` e `publicar` passam; a `main` ganha um commit de `github-actions[bot]` com `episodios/2026-01-15/episodio.json` e `validacao.json`; a branch some. Faça a tabela de **Conferir** (passo 8) com a data `2026-01-15`.

**C. Segunda execução: nenhuma chamada ao Gemini.** Recrie a branch no mesmo commit:

```sh
git push origin "$(cat ../commit-do-teste.txt):refs/heads/episodio/2026-01-15"
```

Esperado: `receber` e `publicar` passam; os logs dos passos **Prepara o episódio** e **Publica** mostram que a voz não foi gerada de novo; o uso no AI Studio não muda; a página continua igual; a branch some. A `main` ganha no máximo um commit com o `validacao.json` novo.

**D. Branch que altera `src/`.**

```sh
git switch main && git pull && git switch -c episodio/2026-01-15
echo "// teste" >> src/cli.ts
git commit -am "teste: branch que altera o código" && git push origin episodio/2026-01-15
```

Esperado: `receber` falha em **Confere que a branch só traz o episódio** e lista `src/cli.ts`; o `publicar` aparece como pulado ou nem aparece; nada muda no bucket. Para ir além, altere também o `.github/workflows/receber.yml` da branch para que ele sempre passe: o `publicar` roda e falha em **Pega só o episódio da branch**, sem publicar. Depois: `git switch main && git branch -D episodio/2026-01-15 && git push origin --delete episodio/2026-01-15`.

**E. Retirar pelo celular.** No app do GitHub ou no navegador do celular: repositório, **Actions**, **retirar**, **Run workflow**, branch `main`, data `2026-01-15`, ação `retirar`. Marque o tempo. Esperado em até 2 minutos: a página inicial e o feed não listam mais o episódio e `/2026-01-15/` não responde 200. Lembre do limite do cache do áudio, acima.

**F. Republicar.** O mesmo, com a ação `republicar`. Esperado: o episódio volta ao ar.

**G. Vigia sem episódio.** Num dia sem branch nem episódio, em **Actions > vigia > Run workflow**. Com `verificacao` = `existe`, esperado: falha com "Não há episódio de AAAA-MM-DD" e o e-mail chega. Com `publicado`, falha com "O episódio de AAAA-MM-DD não está na main". No dia útil seguinte, confira que as execuções das 5h59 e das 6h30 aconteceram.

**H. Falha de publicação chega a quem precisa.** Na primeira execução real da rotina do Claude, abra a execução do `receber` em **Actions** e veja quem a disparou. Se for um app (o esperado), os avisos do `receber` e do `publicar` vão para o app e não chegam ao Hivan. Quem avisa o Hivan é o `vigia`: a execução das 5h59 passa com a branch, mas a das 6h30 exige o episódio na `main`. Para provar, rode o passo A (o `publicar` falha) e em **Actions > vigia > Run workflow** escolha `verificacao` = `publicado` na data da branch: falha com "O episódio de AAAA-MM-DD não está na main" e o e-mail chega ao Hivan. Com `existe`, a mesma execução passa, porque a branch está lá.

**I. Limpeza.** Retire `2026-01-15` de novo (passo E) e apague o episódio de teste da `main`:

```sh
git switch main && git pull
git rm -r episodios/2026-01-15 && git commit -m "chore: remove o episódio de teste" && git push
rm ../commit-do-teste.txt
```

## Atualizar a pilha

Para mudar um parâmetro ou aplicar uma versão nova do modelo, use `update-stack`. Todo parâmetro que não muda leva `UsePreviousValue=true`. **Omitir um parâmetro o devolve ao valor padrão do modelo**, e isso pode trocar o repositório, o domínio ou o sujeito do OIDC sem aviso.

```sh
AWS_CLI_FILE_ENCODING=UTF-8 aws cloudformation update-stack \
  --region us-east-1 \
  --stack-name hermes-iris \
  --template-body file://infra/podcast.yaml \
  --capabilities CAPABILITY_IAM \
  --parameters \
    ParameterKey=Dominio,UsePreviousValue=true \
    ParameterKey=RepositorioGitHub,UsePreviousValue=true \
    ParameterKey=ProvedorOidcExistente,UsePreviousValue=true \
    ParameterKey=SujeitoOidc,ParameterValue=<sub_claim_prefix>
```

No Windows, mantenha `AWS_CLI_FILE_ENCODING=UTF-8` (no PowerShell: `$env:AWS_CLI_FILE_ENCODING="UTF-8"`), senão o `aws` lê o modelo, que tem acentos, na codificação errada. Se o modelo não mudou e nenhum parâmetro mudou, o `update-stack` responde que não há atualizações.

O `Retain` do provedor OIDC só vale depois de atualizar uma pilha criada com a primeira versão do modelo: até lá, remover essa pilha apaga o provedor da conta. Se a sua pilha é dessa primeira versão, atualize antes de qualquer remoção.

## Remover

Na ordem:

1. Desative as automações, para nada publicar no meio da remoção: no GitHub, em **Actions**, desative `publicar`, `retirar` e `vigia`. Apague também o ambiente `producao` em **Settings > Environments**.
2. **[Hivan]** Apague na HostGator o CNAME `hermes-iris`.
3. Apague a pilha. O CloudFormation desativa e remove a distribuição, a CloudFront Function, o certificado e a função IAM.

   ```sh
   aws cloudformation delete-stack --region us-east-1 --stack-name hermes-iris
   aws cloudformation wait stack-delete-complete --region us-east-1 --stack-name hermes-iris
   ```

4. O bucket fica, de propósito. Para apagá-lo, abra-o no console do S3, use **Esvaziar** (apaga também as versões antigas) e depois **Excluir**.
5. **[Hivan]** Apague na HostGator o CNAME de validação do certificado.
6. Apague o alerta de gasto: `aws budgets delete-budget --account-id "$CONTA" --budget-name hermes-iris-5-usd`.
7. O provedor OIDC do GitHub também fica, se foi a pilha que o criou, porque vale para a conta inteira. Se nenhuma outra função da conta o usa, apague: `aws iam delete-open-id-connect-provider --open-id-connect-provider-arn arn:aws:iam::<conta>:oidc-provider/token.actions.githubusercontent.com`. Para criar a pilha de novo com ele ainda na conta, passe o ARN em `ProvedorOidcExistente`.
