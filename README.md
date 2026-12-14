# VegaClips

Envio de clipes da comunidade de Overwatch para a Vega, usando a marca e as artes fornecidas pelo canal.

O front-end é estático (React + Vite), compatível com GitHub Pages. O Supabase cuida do login da administradora, banco e arquivos privados. Não precisa de Render.

## Funcionalidades

- Formulário em duas etapas: link/MP4, contexto, categoria, duração, melhor segundo e créditos.
- Twitch, Kick, YouTube, TikTok e Instagram como origem; até seis redes para os créditos.
- Criador e remetente separados. Links indicados por terceiros ficam com autorização pendente.
- MP4 de até 50 MB e 120 segundos, sem recompressão. Originais não passam pelo GitHub.
- Painel com login, busca, filtros, seleção, anotações, compilado, download privado, exclusão definitiva com confirmação e créditos para copiar.
- Demonstração identificada e isolada: nada é enviado, o estado some ao recarregar.
- Backend, migração SQL, políticas de acesso, validação, cotas transacionais e limpeza agendada.

## Rodar localmente

Node 22.13 ou superior. Execute `npm ci` e `npm run dev`. Abra o endereço mostrado no terminal. Sem configuração, o desenvolvimento abre a demonstração.

`npm test` executa a validação de envios e a migração em PostgreSQL local (PGlite), com testes de permissões e cotas. `npm run build` verifica os tipos do frontend e da Edge Function e gera `dist`. `npm start` abre a prévia do build.

## Ativar o recebimento real

Use um **projeto Supabase separado para VegaClips**. Não aplique a migração em um banco de outro projeto.

1. No SQL Editor, execute `supabase/migrations/202609090001_initial.sql` uma vez. Alternativa: vincule o CLI ao projeto e use `supabase db push`.
2. Em Authentication, crie a conta da administradora com e-mail e senha definidos por ela. Desative cadastro público. Copie o UUID da conta e execute:

```sql
insert into public.vega_admins(user_id) values ('UUID-DA-CONTA-DA-VEGA');
```

3. Crie um widget Cloudflare Turnstile para o hostname do site: `g1usdv.github.io`. Para testar envios reais localmente, autorize também o hostname local.
4. Nas configurações de segredos das Edge Functions, defina:

| Segredo                | Valor                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `ALLOWED_ORIGINS`      | `https://g1usdv.github.io` (sem caminho ou barra final). Múltiplas origens separadas por vírgula. |
| `TURNSTILE_SECRET_KEY` | Chave secreta do widget                                                                           |
| `RATE_LIMIT_SALT`      | Valor aleatório longo, exclusivo do projeto                                                       |
| `CLEANUP_SECRET`       | Outro valor aleatório longo, exclusivo da limpeza                                                 |

O Supabase fornece `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente da função. A service_role nunca deve ir para o frontend, repositório, variáveis VITE ou prints.

5. Publique a função com o CLI:

```sh
supabase login
supabase link --project-ref SEU-PROJECT-REF
supabase functions deploy vega-api
```

`verify_jwt=false` é intencional para aceitar envios sem login. A função exige Turnstile nos envios e verifica JWT e allowlist em todas as ações administrativas.

6. Para uso local, copie `.env.example` para `.env.local`, preencha os valores públicos e use `VITE_DEMO_MODE=false`. Reinicie o servidor.

## Publicar no GitHub Pages

Use um repositório público no GitHub Free. Em Settings → Pages, selecione GitHub Actions. O workflow `Publicar VegaClips` testa, compila e publica cada push em `main`.

Em Settings → Secrets and variables → Actions → Variables:

| Variável pública                | Valor                                                     |
| ------------------------------- | --------------------------------------------------------- |
| `VITE_DEMO_MODE`                | `true` para apresentação; `false` para receber de verdade |
| `VITE_SUPABASE_URL`             | URL do projeto                                            |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave publicável/anon                                     |
| `VITE_TURNSTILE_SITE_KEY`       | Site key pública                                          |

Em Secrets, adicione `CLEANUP_SECRET`, igual ao segredo da Edge Function. A limpeza só roda em modo real. Alterar variáveis exige novo build. O workflow publica demonstração por padrão. Um build de produção sem configuração deixa o envio desativado.

O painel usa `#/painel`, que funciona ao atualizar a página. O caminho do repositório é configurado automaticamente. Não publique `node_modules`, `.env.local` ou arquivos privados.

## Espaço e retenção

Esses são limites do aplicativo, não uma promessa sobre o plano do provedor:

- MP4: 50.000.000 bytes. Até 120 segundos conferidos no navegador. O servidor valida os números enviados, tamanho real e assinatura MP4, sem decodificar o vídeo inteiro; a curadoria deve conferir arquivos suspeitos.
- Reserva: 800 MB por padrão. Cada upload reserva 50 MB até ser confirmado, impedindo que declarações falsas de tamanho ultrapassem o teto.
- Sem espaço, o envio de links continua. Esse teto é do bucket dedicado, não mede outros buckets nem a franquia de tráfego.
- 200 envios/dia no total e cinco por identificação de rede. Redes compartilhadas podem agrupar pessoas; o limite global é independente desse controle auxiliar.
- Uploads incompletos: limpeza após três horas, depois de expirar a URL assinada de upload.
- Recusados: arquivos removidos após 14 dias; metadados e créditos permanecem.
- Novos, talvez, selecionados e usados: preservados. Marcar usado não comprova que a Vega guardou uma cópia e não apaga o original.
- A limpeza exige workflow e segredo configurados. Jobs do GitHub podem atrasar ou parar por inatividade; acompanhe as execuções.
- Assistir e baixar consome tráfego. O player carrega sob demanda, mas a franquia deve ser acompanhada no Supabase. Não há transcodificação ou prévia comprimida nesta versão.

Os limites ficam em `public.vega_limits`, editáveis via SQL pelo responsável pelo projeto. Não há upgrade automático ou contratação de plano pago.

## Verificação de ativação

Antes de anunciar o recebimento real, faça um envio por link e um MP4 com dados seus. Confirme que aparecem só no painel autorizado e que o original baixado tem o mesmo hash do enviado. Teste login fora da allowlist, link duplicado e limpeza de recusados após o prazo. Os testes locais não substituem essa verificação na conta real.

O WebMCP opcional `stage_clip_link` apenas prepara o formulário. Não envia nem dispensa créditos, autorização ou CAPTCHA. A integração no navegador não foi verificada nesta entrega; sem suporte, o formulário funciona normalmente.

## Referências

- [GitHub Pages: workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Supabase: uploads assinados](https://supabase.com/docs/reference/javascript/file-buckets-uploadtosignedurl)
- [Supabase: downloads privados](https://supabase.com/docs/guides/storage/serving/downloads)
- [Supabase: autenticação das funções](https://supabase.com/docs/guides/functions/auth-headers)
- [Cloudflare: Turnstile](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/)

As artes de marca foram fornecidas para este projeto. O site comunitário não afirma ser um produto oficial da Blizzard.
