# Corre+ — instruções para o agente

App de corrida (Expo/React Native em `mobile/`, Supabase, versão desktop Electron em `desktop/`). O usuário escreve em português: responda e documente em português.

Regras do Expo e comandos do app: @mobile/AGENTS.md

## README sempre com a jornada do usuário (obrigatório)

Toda mudança que altere o que o usuário vê ou faz no app atualiza a documentação **no mesmo trabalho**, antes de dizer que terminou. Isso vale para tela nova ou removida, botão, passo, aviso, voz, notificação, post, permissão, cálculo que aparece na tela e regra de quem pode o quê.

1. **[README.md](README.md) → "## Fluxo de uso do app"**:
   - diagrama "caminho do corredor" (da instalação ao post);
   - diagrama "Durante a corrida";
   - tabela "No dia a dia" (o que se faz em cada aba);
   - subseções **1 a 10** com o passo a passo de cada etapa.
2. **[docs/JORNADA-DO-CORREDOR.md](docs/JORNADA-DO-CORREDOR.md)**: o mesmo passo a passo, tela por tela, com os arquivos de cada tela.
3. **[docs/MANUAL-DE-USO.md](docs/MANUAL-DE-USO.md)**: o manual para quem usa o app (corredor na Parte 1, organizador na Parte 2, e as dúvidas comuns). Toda funcionalidade nova, mudada ou removida entra no manual no mesmo trabalho, na parte e no item certos. O manual é para o usuário final: sem nomes de arquivo, tabela, função ou migração, sem termos técnicos; frases curtas, no "você", com os nomes dos botões em **negrito** como estão na tela. Se a mudança cria uma dúvida comum (algo que confunde ou dá erro), acrescente a pergunta e a resposta em "Dúvidas comuns".

Como escrever:
- Descreva o passo do jeito que o usuário faz: onde toca, o que aparece, o que acontece depois. Use os nomes dos botões como estão na tela, em **negrito**.
- Encaixe o passo no lugar certo da jornada. Se um passo mudou de ordem ou saiu do app, corrija ou apague o texto antigo (nada de descrever recurso que não existe mais).
- Diagramas em mermaid válidos no GitHub: setas simples (`A -- texto --> B`), sem seta dupla com texto (`<-- texto -->`).
- Mudança de banco (migration nova): acrescente o passo na seção "1. Banco de dados" e atualize o "do 0019 ao 00NN".
- Mudanças só internas (refatoração, build, lint) não precisam de README.

Antes de **gerar uma versão**, confira com `git log --oneline v<última versão>..HEAD` se tudo o que mudou para o usuário desde a última versão está no README, na jornada e no manual de uso; se faltar, atualize antes de subir a versão.

Ao terminar, diga ao usuário em uma linha o que mudou no README e no manual de uso.

## Revisor obrigatório (agente `revisor-corre`)

Antes de dizer ao usuário que um trabalho terminou, antes de commit/push e antes de gerar versão, **sempre** chame o agente [revisor-corre](.claude/agents/revisor-corre.md), com a ferramenta Agent e `subagent_type: "revisor-corre"`. Diga a ele o que mudou.

Ele confere:
- os passos deste arquivo;
- arquitetura e escalabilidade;
- segurança do código e dos dados;
- migrações pendentes no Supabase (`node supabase/scripts/verificar-migracoes.mjs`, só leitura);
- responsividade.

O que fazer com o relatório:
- corrija o que ele apontar como ❌ antes de entregar;
- conte ao usuário, em poucas linhas, o veredito e o que ficou como ⚠️;
- havendo migração pendente, diga quais arquivos rodar no SQL Editor: https://supabase.com/dashboard/project/gchvpknsxvxozbfmsplf/sql

## Fluxo de trabalho

- Antes de dizer que terminou: `npx tsc --noEmit` e `npx expo lint` em `mobile/`, os dois sem erros.
- Textos novos na tela: em português no código e com a tradução em `mobile/src/i18n/en.ts` (sem chave duplicada).
- Versão nova: subir `expo.version` em `mobile/app.json` e `version` em `desktop/package.json` (o mesmo número), commit e push no `main`. O workflow cria a tag e a Release sozinho: **nunca crie nem envie a tag à mão**. Um push com versão nova cancela o build que estiver rodando.
- Testar antes da versão: push no ramo `dev` gera o **Corre+ Dev** (app separado, `com.streetrunning.app.dev`, mesmo banco) na Release `dev` (o mesmo workflow `build.yml`, o único do repositório). O oficial sai do `main` e vai às lojas quando os secrets existem (README, seção "Duas versões").
- Detalhes do processo: seção "Fluxo de trabalho (mudança → versão nova)" do README.

## Limites

- O projeto Supabase (`gchvpknsxvxozbfmsplf`) é dividido com outros apps: só mexa em objetos `corre_*`. Nada de `estoque_*`, `assistencia_*`, e-mails e modelos do Auth ou remetente sem perguntar.
- Nunca mostre tokens nem chaves (ex.: o conteúdo de `~/.supabase-pat`).
