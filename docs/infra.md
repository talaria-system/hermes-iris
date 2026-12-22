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
| Função IAM do GitHub | Credencial temporária, sem chave guardada. Só `repo:<RepositorioGitHub>:environment:producao` assume, com `aud` `sts.amazonaws.com`. Pode ler, gravar, listar e remover objetos deste bucket, e nada mais. |

**Parâmetros:** `Dominio` (padrão `hermes-iris.talariasystems.com.br`), `RepositorioGitHub` (padrão `hivan-moreira-talaria/hermes-iris`) e `ProvedorOidcExistente` (vazio cria um novo).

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
    ParameterKey=RepositorioGitHub,ParameterValue=hivan-moreira-talaria/hermes-iris
```

Se a conta já tiver o provedor OIDC, acrescente ao fim:

```sh
    ParameterKey=ProvedorOidcExistente,ParameterValue=arn:aws:iam::<conta>:oidc-provider/token.actions.githubusercontent.com
```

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

Com um episódio publicado, troque `AAAA-MM-DD` pela data dele:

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

## Remover

Na ordem:

1. Pare tudo o que publica no bucket, para nada ir ao ar no meio da remoção.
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
