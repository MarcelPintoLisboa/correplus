# Migração do Corre+ para o projeto novo

- Antigo: `eoowbybfrbmjxcjfniuu`, dividido com o Assistência ML.
- Novo: `gchvpknsxvxozbfmsplf`.

Tudo é feito colando SQL no **SQL Editor** do Supabase. Nenhuma senha passa por fora. As contas dos corredores vão com a senha atual, mas cada pessoa precisa entrar de novo uma vez no app novo.

## Antes de começar (projeto ANTIGO)

Confira se as migrations `20261212000033`, `20261212000034` e `20261212000035` já rodaram. Se não rodaram, rode agora, porque a estrutura é copiada do jeito que está no antigo.

## Passo a passo

| # | Onde | O que fazer |
|---|------|-------------|
| 1 | ANTIGO | Rode `1_antigo_gerar_estrutura.sql`. No resultado, abra a célula **sql** e copie todo o conteúdo. |
| 2 | NOVO | Cole o que copiou no passo 1 e clique em **Run**. A última linha mostra quantas tabelas `corre_` foram criadas. |
| 3 | NOVO | Rode `3_novo_funcao_importar.sql`. Ele cria a função que recebe os dados. |
| 4 | ANTIGO | Rode `4_antigo_gerar_dados.sql` e copie a célula **sql**. A célula **resumo** mostra quantas linhas e o tamanho. |
| 5 | NOVO | Cole o que copiou no passo 4 e clique em **Run**. O resultado mostra as linhas importadas por tabela. |
| 6 | Os DOIS | Rode `6_conferir.sql` nos dois projetos. Os números têm que bater. |
| 7 | ANTIGO | Rode `7_antigo_bloquear.sql` **só depois** que o app novo estiver publicado e funcionando. Ele deixa o Corre+ do antigo apenas para leitura. |

Se o SQL do passo 4 ficar grande demais para o editor (vários MB), me avise que eu divido por tabela.

## Configurar o projeto NOVO (antes de publicar o app)

1. **Authentication → URL Configuration**: copie do projeto antigo a *Site URL* e as *Redirect URLs*, incluindo as `streetrunning://...`.
2. **Authentication → Emails**: use os modelos da pasta `supabase/templates` e o mesmo SMTP do projeto antigo.
3. **Authentication → Sign In / Providers**: as mesmas opções do antigo, como a confirmação de e-mail.
4. **Edge Functions**: publique as duas funções no projeto novo.
   ```
   npx supabase functions deploy corre-plano-ia --project-ref gchvpknsxvxozbfmsplf
   npx supabase functions deploy st-boas-vindas --project-ref gchvpknsxvxozbfmsplf
   ```
5. **Edge Functions → Secrets**: copie os mesmos valores do antigo.
   - `ANTHROPIC_API_KEY`, `CORRE_IA_MODELO`, `CORRE_IA_ESFORCO`
   - `RESEND_API_KEY`, `EMAIL_FROM`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`
6. **Database → Extensions**: confirme que o `pg_cron` está ligado e que o agendamento `corre_fechar_corridas` aparece em *Integrations → Cron*.
7. **Settings → API Keys**: copie a *publishable key*. É a chave pública que vai dentro do app.

## Fotos

As fotos continuam no storage do projeto antigo. Os links salvos apontam para lá e continuam funcionando, porque o bucket `corre_media` fica público mesmo depois do passo 7. As fotos novas vão para o bucket `corre_media` do projeto novo.
