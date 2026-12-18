# Corre+ — App para corridas de rua (Android, iOS e Windows)

App para organizadores de corrida e participantes, feito com **Expo (React Native)** e **Supabase**.

O **manual para quem usa o app** (corredor e organizador, sem termos técnicos) fica em [docs/MANUAL-DE-USO.md](docs/MANUAL-DE-USO.md). O [fluxo de uso do app](#fluxo-de-uso-do-app) está logo abaixo. O passo a passo técnico, tela por tela e com os arquivos de cada uma, fica em [docs/JORNADA-DO-CORREDOR.md](docs/JORNADA-DO-CORREDOR.md). Para mudar o app e gerar versões, veja o [fluxo de trabalho](#fluxo-de-trabalho-mudança--versão-nova).

| Corredor | Administrador (organiza as corridas) |
|---|---|
| Cria a conta e **entra sozinho na corrida que quiser** (o organizador também pode associar) | **Controle de acesso** (`corre_usuarios`): cadastra administradores pelo e-mail, ativa e desativa acessos |
| Início com o **acumulado de km no app** (filtro por período e tipo), a corrida e a contagem regressiva | **Corridas de rua**: adicionar, editar (nome, logo, capa, cores, local, data) e excluir |
| **Anamnese e estratégia** (objetivo, ritmo, rotina, prazo, segurança e termo) que gera o plano pessoal só de corrida até a prova, revista a cada 15 dias | **Gerar treinos**: planos por distância × nível até o dia da prova, editáveis |
| **Treino guiado e corrida livre** com voz e GPS: a distância, o tempo e o pace vêm preenchidos; é só salvar | **Anamnese e plano pessoal** (respostas, triagem e termo aceito) · **Desconfortos** relatados depois do treino |
| Evolução (pace, km acumulado e distância por dia) e **histórico das corridas livres** com horário | **Patrocinadores**: banners, cotas, cupons, material (link) e métricas |
| **Post para o Instagram** com o mapa do percurso, km, tempo, pace e melhor km | Publicações (avisos, notícias, promoções), dicas e nutrição |
| **Mural** interno da corrida (texto, foto, treino, curtidas) e ranking | Inscritos e nº de peito (sorteado, sem repetir na corrida) · **importar corredores por planilha** · CRM de leads |

## Fluxo de uso do app

O caminho do corredor, da instalação ao post do treino. O detalhe de cada etapa vem logo abaixo (1 a 10).

```mermaid
flowchart TD
  Z[Organizador importa a planilha] --> Z1[E-mail com o acesso<br/>e a senha provisória]
  Z1 --> Z2[Login com a senha provisória] --> Z3[Criar a própria senha] --> E
  A[Instalar e abrir o app] --> B{Tem conta?}
  B -- não --> C[Cadastro<br/>e-mail e senha] --> E
  B -- sim --> D[Login] --> E[Início]
  E --> F{Está em alguma corrida?}
  F -- não --> G[Escolher corrida<br/>e a distância] --> H
  F -- sim --> H{Anamnese respondida?}
  H -- não --> I[Anamnese<br/>Objetivo → Nível → Ritmo → Rotina → Prazo → Segurança → Revisão e termo]
  H -- corrida sem distância cadastrada --> H2[Cadastre a distância da corrida<br/>a organização cadastra os km antes]
  I --> J{Segurança liberada?}
  J -- não --> L[Plano bloqueado<br/>até a liberação de um profissional]
  J -- sim --> K[Plano pessoal só de corrida até a prova<br/>Leves · Equilibrados · Desafiadores]
  K -- a cada 15 dias --> K1[Hora de rever sua estratégia<br/>Refazer ou Agora não]
  K1 -- Refazer --> I
  K -- faltou a 2 treinos em 3 semanas --> K2[Seu plano precisa de reajuste<br/>Reajustar meu plano ou Agora não]
  K2 -- Reajustar meu plano --> K
  H -- sim --> M[Próximo treino<br/>Treino 1 de 3 · sem dia fixo]
  K --> M
  E --> N[Corrida livre<br/>fora do plano]
  E -- Mural --> LG[Largada em grupo<br/>marcar horário · Participar]
  LG -- na hora: Começar agora --> N
  E -- só no dia da prova --> PR[Hoje é dia de prova!<br/>Correr a prova · km da inscrição]
  PR --> O
  R -- prova no dia --> RK[Ranking da prova<br/>um por distância · tempo oficial]
  RK -- admin --> RK2[Publicar no mural · e-mail a todos · WhatsApp]
  M --> O[Tela da corrida]
  N --> O
  O --> R[Fim: Salvar corrida]
  R --> S[Evolução · acumulado · melhores marcas · plano marcado]
  R --> U[Registro da corrida<br/>arte com foto · mapa do traçado · indicadores · patrocinadores]
  U -- Concluir --> S
  U --> Y[Como você terminou o treino?<br/>desconforto vai para a organização]
  E -- 3, 7 e 14 dias sem abrir o app --> Q[Notificação: Estamos com saudades!]
  U -- publicar, opcional --> V[Stories · Feed · galeria · mural]
  U --> W[Lembrete: marcar o @<br/>da comunidade da corrida]
  W --> V[Stories · Feed · galeria · mural da corrida]
```

**Durante a corrida** (treino do plano, corrida livre ou **Correr a prova**):

```mermaid
flowchart LR
  A[Iniciar treino ou corrida] --> L[Treino ao ar livre<br/>só informa · não pergunta]
  L --> B[GPS liga sozinho<br/>espera ≤ 10 m e 5 s no mínimo]
  B -- sinal bom --> C[Corrida começa<br/>voz: GPS pronto!]
  B -- Começar mesmo assim --> C
  C --> D[Correndo<br/>voz a cada etapa e km<br/>incentivo na reta final]
  D -- a cada km, com fantasma --> FG[Voz: X metros à frente<br/>ou atrás do seu melhor treino<br/>atrás ou lado a lado: acelere]
  FG --> D
  D -- Pausar<br/>no app ou na tela bloqueada --> P[Pausado]
  D -- Próxima etapa<br/>no painel da tela bloqueada --> D
  P -- Continuar --> D
  D -- fim do plano ou Encerrar --> F[Resumo<br/>tempo · km · pace · percurso · parciais]
  P -- Encerrar --> F
  F --> G[Salvar corrida]
  G --> H[Registro da corrida<br/>foto · indicadores · patrocinadores · mapa]
  G -- Correr a prova<br/>termina ao completar os km --> RK[Tempo entra no<br/>Ranking da prova]
  H --> Y[Sentiu desconforto?<br/>Não, estou bem ou Sim, senti]
  Y -- Sim, senti --> Z[Tela O que você sentiu?<br/>onde · intensidade · descrição · telefone]
  F -- Sair sem salvar --> X[Descarta, com confirmação]
```

**No dia a dia:**

| Onde | O que o corredor faz |
|---|---|
| **Início** | no dia da prova, vê o cartão **Hoje é dia de prova!** com **Correr a prova**; vê o cartão **Hora de rever sua estratégia** a cada 15 dias e o **Seu plano precisa de reajuste** quando falta a treinos, lê as **informações da corrida** no topo, vê o acumulado de km, a contagem até a prova, o treino de hoje e começa a corrida livre |
| **Treino** | vê o plano (só treinos de corrida) semana a semana, marca os treinos feitos (✓), vê o aviso **Plano ajustado** quando a organização muda a carga, refaz a estratégia quando o app convida e toca em **Reajustar meu plano** quando falta a 2 treinos ou mais |
| **Evolução** | começa uma corrida, vê gráficos, histórico, melhores marcas, e apaga ou publica uma corrida |
| **Mural** | marca e participa de uma **Largada em grupo** (todos começam a corrida livre no mesmo horário, cada um de onde estiver, e o Mural mostra quem completou); posta, curte e comenta só entre os corredores da mesma corrida |
| **Corrida** | dados da prova, percurso, dicas, patrocinadores e o **Ranking da prova**; no dia da prova, **Correr a prova** |
| **Perfil** | coloca a própria foto, edita os dados, idioma, tema, outra corrida, **Ajuda e contato** e excluir a conta |
| **Ajuda** (ícone **?** no topo do Início) | manda uma dúvida ou um problema do app por e-mail para a equipe, com os seus dados já preenchidos |

### 1. Entrada
- **Login ou cadastro** com e-mail e senha. Quem cria a conta pelo app entra como corredor.
- **Corredor importado pela planilha** (passo 10): recebe um e-mail com o e-mail de acesso e a **senha provisória** no corpo. Entra com eles e o app pede na hora para **criar a própria senha**; depois disso a corrida da planilha já aparece no Início. Quem já tinha login recebe só as boas-vindas e continua com a senha dele.
- O Início mostra o aviso de **nova versão** quando há uma Release mais nova no GitHub (no Android, com o link do APK; "Depois" adia por 3 dias).

### 2. Escolher a corrida
- Sem corrida, o Início mostra as boas-vindas, a **corrida livre** e o atalho **Escolher corrida** (`/corridas`).
- O corredor entra sozinho em qualquer corrida aberta, escolhendo a distância (funções `corre_corridas_abertas` e `corre_entrar_corrida`). O organizador ainda pode associar pelo Admin.
- Quem está em mais de uma corrida troca pela barra de corridas ("+ Outra corrida") ou pelo Perfil ("Entrar em outra corrida").

### 3. Anamnese e estratégia
A anamnese segue as regras do protótipo [correplus.com.br/demo.html](https://correplus.com.br/demo.html) ([estrategia.ts](mobile/src/lib/estrategia.ts)). São até 7 etapas, com a barra de progresso no topo:
Antes de começar, a corrida precisa ter as distâncias cadastradas (Admin → corrida → distâncias). Sem nenhuma, a anamnese nem abre: aparece **Cadastre a distância da corrida**, avisando que a organização precisa cadastrar os km antes, e o botão **Voltar ao Início**.

1. **Objetivo**: **Qual é o seu próximo passo?** (**Minha primeira corrida**, **Retomar o ritmo**, **Chegar mais longe**, **Chegar mais rápido** ou **Preparar uma prova**), a distância (só os **km cadastrados naquela corrida**, ex.: "5 km", "21,1 km"; a da inscrição já vem marcada, também ao refazer, e, se a corrida tem uma só, ela). Os km da prova mudam o plano: o tamanho do longão, quanto ele cresce por semana, a proporção dos treinos leves e as semanas de polimento e, conforme o objetivo, a **meta para a prova** (completar ou bater um tempo) ou o tempo que quer bater.
2. **Nível de corrida** (não aparece para quem vai à primeira corrida): iniciante, intermediário, avançado ou **Não sei**.
3. **Seu ritmo**: quantas vezes correu por semana nas últimas 4 semanas, o treino mais longo, quanto tempo corre sem caminhar, para quem quer mais velocidade um tempo recente na distância, e a **maior dificuldade** (opcional), que dá mais espaço aos treinos que ajudam nela: **Melhorar meu tempo** → tiros, pirâmides e escadas; **Controlar o ritmo e o esforço** → progressivos, km alternado e ritmo de prova; **Aumentar a distância** → longão com variação toda semana e um pouco maior; **Correr sem precisar caminhar** → progressivos, ritmo contínuo e longões com caminhada planejada; **Encaixar os treinos na rotina** → tiros por tempo, fartlek e pirâmides; **Saber como começar ou voltar** → acelerações, fartlek leve e longões com caminhada.
4. **Rotina**: quantos treinos cabem na semana, o tempo disponível por treino, **Onde você costuma treinar?** (**Rua ou parque**, **Esteira**, **Pista de atletismo** ou **Mais de um lugar**: sem pista não entram treinos de pista, na pista não entram subidas; a resposta só filtra os treinos do plano) e **Como você quer que os treinos sejam?**: **Leves** (só corridas leves), **Equilibrados** (1 treino forte por semana e longões com variação) ou **Desafiadores** (até 2 treinos fortes por semana e longão com variação toda semana). A pergunta "por tempo ou por distância" saiu da anamnese: todos recebem as corridas em km (com o tempo de referência) e tiros por tempo ou por metros, misturados; respostas antigas com "por tempo" também passam a seguir esse padrão ao refazer o plano.
5. **Prazo**: a data da prova, quantas semanas faltam e o prazo recomendado para o perfil. Se faltar menos que o recomendado (quem demora a fazer a anamnese), aparece **Prazo mais curto que o recomendado**: "dificilmente você vai conseguir completar o plano no tempo que falta", quantas semanas a mais seriam precisas e quantos treinos por semana tornariam o prazo possível (ou que nem treinando todos os dias daria). O plano vai até a prova mesmo assim, com uma progressão mais curta. O mesmo aviso aparece na tela **Plano pronto** e no cartão do plano na aba **Treino** (contando as semanas a partir do dia em que o plano foi montado).
6. **Segurança**: **Você tem algum sintoma, lesão, condição de saúde ou orientação médica que possa limitar a corrida?** Com **Sim**, a pessoa marca o que se aplica (dor ou lesão, cirurgia, condição de saúde, sintomas recentes, orientação médica, outra situação ou **dor forte no peito agora**) e responde como está cada uma. Sintoma agora → **Procure atendimento de urgência** com o botão do **SAMU 192**; situação não resolvida → **Confirme com um profissional antes de treinar** e o plano fica bloqueado.
7. **Revisão**: **Seu ponto de partida** com todas as respostas, o **termo de responsabilidade** (versão e data do aceite ficam gravadas: `termoAceitoEm`, `termoVersao`) e **Gerar meu plano**.

O que já foi respondido fica guardado no aparelho a cada toque: quem sai do app (ou o celular fecha o app) e volta continua na mesma etapa, com as respostas marcadas. O rascunho vale 30 dias e é apagado quando a anamnese é enviada.

**Treinos sem dia da semana**: o plano mostra **quantos treinos há em cada semana, em ordem** ("Treino 1 de 3 · Semana 4"), e o corredor escolhe os dias. A aba **Treino** mostra o período da semana (ex.: "12 jan a 18 jan: 3 treinos nesta semana") com a orientação de fazer na ordem e com folga depois dos treinos mais fortes. O **Próximo treino** (Início, Evolução e destaque na aba Treino, com **Iniciar treino**) é o primeiro ainda não feito, na ordem, de uma semana que não acabou. O check **Corri** e o registro valem para qualquer treino de uma semana que já começou; treino de semana que passou sem ser feito aparece como **não feito**. Só a prova tem data. No Admin, o campo do treino é **Ordem na semana** (1 a 7; 7 = último, na semana da prova o dia da prova).

Com a segurança liberada, sai a tela **Plano pronto**: semanas, treinos por semana, total de sessões, o maior trecho contínuo e os avisos do protótipo (prazo curto, corrida final mais longa que o tempo por treino). O plano tem **só treinos de corrida** (sem fortalecimento): aquecimento, corrida (por tempo ou por distância, com caminhada nas fases de adaptação) e volta à calma. A progressão com caminhada do protótipo vale para quem está começando; quem já corre 11 minutos ou mais sem parar recebe um plano que segue **os km da prova** ([estrategia.ts](mobile/src/lib/estrategia.ts), `perfilDaDistancia`): um **Longão em ritmo de conversa** por semana, que parte do treino mais longo que a pessoa já faz e cresce até o que a distância pede (uns 7 km para 5 km, 13 km para 10 km, 19 km para a meia, 32 km para a maratona; entre elas, proporcional), 1 km por semana até 10 km e 2 km acima disso (+0,5 em **Desafiadores**), 20% menor a cada 4 semanas e com polimento antes da prova (1 semana até 15 km, 2 até 30 km, 3 na maratona). As outras sessões são **Corrida leve contínua**, uma fração do longão (65% nos 5 km a 42% na maratona). O longão pode passar do tempo por treino: até 1,5× nas provas de mais de 5 km e até o dobro nas de mais de 10 km (no máximo 4 h); se ainda assim não chegar ao que a prova pede, a tela **Plano pronto** avisa para rever o tempo por treino. Cada resposta muda o plano: **corridas por semana** nas últimas 4 semanas (quem já roda mais começa mais perto do que faz: 1 vez ×0,85 até 4 ou mais ×1,1), o **treino mais longo** e o **tempo sem caminhar** (o ponto de partida é a média dos dois), o **nível** (quanto o longão sobe por semana: iniciante ×0,75, avançado ×1,25, **Não sei** ×0,9), o objetivo **Retomar o ritmo** (sobe 20% mais devagar), a maior dificuldade **Aumentar a distância** (longão 10% mais longo), o **tempo por treino** (com 60 min ou mais os leves ficam maiores, com menos de 45 min, menores), os treinos por semana, a intensidade e a distância. O longão sobe nesse passo e, ao chegar no pico, se mantém até o polimento. A tela **Plano pronto** mostra até onde o longão chega e as semanas mais leves antes da prova. Os treinos ficam nos dias da semana que cabem na rotina, de hoje **até o dia da prova**, que fecha com a corrida da distância.

**Evolução do corredor** ([evolucaoCorredor.ts](mobile/src/lib/evolucaoCorredor.ts), [reajustePlano.ts](mobile/src/lib/reajustePlano.ts)): ao fazer, refazer ou reajustar a estratégia, o plano olha também o que a pessoa fez no app nas últimas 6 semanas (com 2 corridas ou mais): o maior treino e o ritmo típico sobem o ponto de partida quando as respostas estão abaixo do que ela já corre (quem respondeu que está começando mas tem 3 corridas ou mais no app, uma delas com 3 km ou mais, sai da adaptação com caminhada), o tempo previsto para a prova (pela melhor corrida recente) dá o ritmo dos treinos quando não há tempo recente na anamnese, e quem fez menos de 60% dos treinos do plano nas últimas 4 semanas recebe um longão que cresce mais devagar. A tela **Plano pronto** diz quantas corridas entraram e a maior delas.

**Treinos fortes do catálogo** ([treinosEstrategia.ts](mobile/src/lib/treinosEstrategia.ts)): com **Equilibrados** ou **Desafiadores**, algumas sessões de cada semana viram treinos do catálogo do banco (`corre_treinos_catalogo`, 175 treinos de corrida): fartlek, tiros por distância e por tempo, subidas, pirâmides, escadas, km alternado, ritmo contínuo, ritmo de prova e longões progressivos, com final forte, com variações ou em dois ritmos, cada um com o ritmo alvo. A escolha segue o objetivo, o nível, a fase até a prova (base, construção, específica), a distância e lesão já resolvida, e o rodízio evita repetir os últimos 4 treinos. **Desafiadores** recebe só treinos moderados e fortes, 36 deles exclusivos (tiros com pausa curta, pirâmide 4-3-2-1, escada decrescente, fartlek 45/15, longão com final forte longo…), e longões um pouco maiores. Segurança: os treinos fortes só entram quando o corredor já corre uns 12 minutos sem parar (antes disso, a adaptação do protótipo), nunca nos 4 dias antes da prova, só com 30 min ou mais por treino, e a cada 4 semanas vem uma semana mais leve (no máximo 1 treino forte, o mais leve). A tela **Plano pronto** mostra quantos treinos fortes e longões com variação entraram. Planos antigos também deixam de mostrar o fortalecimento. Com a segurança pedindo avaliação, a tela **Respostas salvas** explica que o plano fica bloqueado até a liberação. Só a aba **Treino** exige a anamnese; o resto do app funciona sem ela.

### 3a. Rever a estratégia a cada 15 dias
- 15 dias depois de montar (ou refazer) a estratégia, o Início e a aba **Treino** mostram o cartão **Hora de rever sua estratégia**.
- **Refazer** abre a anamnese com as respostas anteriores já marcadas (menos o termo, que se aceita de novo). Ao gerar, o plano troca **só os treinos de hoje em diante**: os já feitos e os dias que passaram ficam (`corre_reajustar_plano_pessoal`, com o motivo "Estratégia refeita em …").
- Ao refazer, a tela **Plano pronto** mostra o cartão **O que mudou no seu plano** ([MudancasDoPlano.tsx](mobile/src/components/MudancasDoPlano.tsx), [comparacaoPlano.ts](mobile/src/lib/comparacaoPlano.ts)): quantos treinos de hoje até a prova mudaram, **VOCÊ MUDOU** com cada resposta trocada (antes riscado → agora) e **DE HOJE ATÉ A PROVA: ANTES → AGORA** com treinos por semana, km por semana, maior longão e treinos fortes até a prova, com seta para cima ou para baixo no que mudou. Sem resposta trocada, avisa que o plano foi refeito com a evolução de hoje. Se as respostas anteriores são de uma versão antiga da anamnese, mostra só o antes → agora do plano.
- **Agora não** esconde o cartão por mais 15 dias (`corre_anamneses.estrategia_aviso_dispensado_em`).
- Não precisa esperar os 15 dias: o botão **Refazer anamnese** fica sempre no Início (logo abaixo do progresso do plano) e a linha **Refazer** na aba **Treino**. O corredor tem **um plano só**, o que saiu da última anamnese: refazer troca esse plano, nunca cria outro.

### 3b. Faltou aos treinos: reajustar o plano
- Quem deixa de fazer **2 treinos ou mais** do plano pessoal nas últimas 3 semanas (treinos de semanas que já acabaram, sem registro nem check **Corri**) vê no Início e na aba **Treino** o cartão **Seu plano precisa de reajuste**: "Você deixou de fazer 3 treinos nas últimas 3 semanas. Reajuste o plano para chegar bem à prova…". As faltas de antes do último ajuste do plano não contam.
- **Reajustar meu plano** refaz o plano até a prova com as respostas da anamnese já salvas e a evolução de hoje (o longão cresce mais devagar para quem faltou e parte do que a pessoa realmente correu). Troca só os treinos de hoje em diante, como ao refazer a anamnese, e grava o motivo "Plano reajustado pelas faltas em …", que aparece no cartão do plano. Depois aparece **Plano reajustado**, com o aviso de prazo curto quando as semanas que faltam são poucas para o perfil, e **Fechar**.
- **Agora não** esconde o cartão (guardado no aparelho) até a pessoa faltar a mais um treino.
- Sem a anamnese da estratégia (ou com a segurança pedindo avaliação), o cartão pede para refazer a anamnese, e o botão vira **Refazer**. Planos dos treinadores (não pessoais) não mostram o cartão.

### 3c. Saudades: lembrete para voltar
Toda vez que o app é aberto, ele agenda no celular três lembretes (notificações locais, sem push) para **3, 7 e 14 dias** sem abrir o app: **"Estamos com saudades! 🏃"**, **"Seu plano sente a sua falta"** e **"Bora voltar a correr?"**, lembrando que o plano leva ao objetivo na corrida. Abrir o app de novo empurra os lembretes para a frente; sair da conta cancela.

### 4. Início

De cima para baixo:
- **Cabeçalho**: a marca **Corre+** em cima do "Olá, nome", com o **? Ajuda** e a foto (abre o Perfil) à direita. No tema claro aparece a versão da marca com letras escuras e o **+** verde, direto no fundo claro. O ícone de corredor (um boneco correndo, `run-fast`) é o mesmo em tudo o que é corrida, treino ou plano: aba **Treino**, **Corrida livre**, histórico das corridas livres, plano de treino, atualizações e telas do Admin; o halter fica só para **Força/Fortalecimento**.
- **Informações da corrida**: os avisos gerais que o organizador mandou (passo 10) aparecem em destaque no topo, para todos os corredores associados àquela corrida. Os **importantes** vêm em amarelo e primeiro. Cada aviso tem título, mensagem (texto longo abre em **Ver mais**), imagem e botão de link opcionais, e some sozinho na data **Mostrar até**. Quem está em mais de uma corrida vê o nome da corrida em cada aviso.
- **Acumulado de km no app**: tudo o que o corredor já correu com o Corre+, com treinos, tempo e pace médio. Filtros de período (7 dias, Mês, Ano, Tudo) e de tipo (Todos, Corridas livres, Treinos do plano).
- A corrida (capa, contagem regressiva) e o **Próximo treino** (o primeiro não feito da semana, na ordem; sem dia fixo).
- **Corrida livre** e o link **Histórico das corridas livres**.
- Progresso do plano ("Ver meu plano"), o botão **Refazer anamnese** (responder de novo e o plano muda de hoje em diante), atualizações da corrida, dicas e patrocinadores. As atualizações trazem publicações, patrocinadores, distâncias, dicas e mudanças da corrida; planos de treino não entram ali, porque o plano de cada um é pessoal.

O Início não tem atalho de registrar treino: no fim da corrida, um toque em **Salvar corrida** já lança tudo.

### 5. Treino guiado e corrida livre
- **Treino ao ar livre**: todo treino (do plano ou corrida livre) é feito ao ar livre. Ao tocar em **Iniciar treino** (ou abrir a corrida livre), a tela só informa **Treino ao ar livre** ("O GPS mede a distância e o pace. Funciona com o celular bloqueado no bolso.") e não pergunta nada: não há escolha de esteira nem a chave para desligar o GPS. A tela do treino também não tem a chave **AO AR LIVRE / ESTEIRA** ao lado de **Descrição**: cada etapa mostra o ritmo da rua.
- Ao abrir a tela, o GPS já liga e o app **espera a precisão ficar em 10 m ou menos (≤ 10 m)** (3 leituras seguidas, todas ≤ 10 m). Na espera, o app lê o GPS a cada segundo mesmo com a pessoa parada (a medição da corrida só recebe posição a cada 3 m de deslocamento), e a largada acontece quando a precisão fica em 10 m ou menos e a espera já passou de **5 segundos** (mesmo se o sinal já chegar bom, o app espera 5 s para o GPS assentar). Na **corrida livre**, a escolha **Avisar a distância** (100 m, 200 m, 500 m ou **Só km**) também aparece nessa espera, para trocar antes de largar. Aí a corrida **começa a ser registrada sozinha**, sem tocar em nada, e a voz avisa "GPS pronto!". Dá para começar antes ("Começar mesmo assim") ou cancelar. Sem a permissão de localização, nada começa sozinho: vale o botão, só pelo tempo.
- **Localização**: basta a permissão **durante o uso do app** (no iPhone, **Ao usar o app**); o app não pede mais "o tempo todo". O GPS é ligado com o app aberto, na largada, e continua medindo com a tela bloqueada e com o app em segundo plano: no Android, pela notificação fixa **Corre+ medindo seu treino**; no iPhone, com o indicador azul de localização no topo da tela. Só se o GPS não conseguir ligar assim, a tela avisa **GPS só com o app aberto**.
- **Tela bloqueada** (painel do Corre+): durante a corrida, livre ou do plano, a tela de bloqueio mostra um painel com o layout e as cores do app (fundo escuro, verde): **DISTÂNCIA PERCORRIDA** em destaque, **Tempo**, **Pace atual**, **Pace médio**, **Velocidade atual** e **Velocidade média**, o estado (**Em treino** ou **Pausado**) e, no treino do plano, a etapa atual (**Etapa 3 de 8: Tiro · faltam 250 m**). Ele se atualiza a cada 5 s sem som e sem acender a tela. Botões, sem desbloquear o celular:
  - **Pausar** (ou **Continuar**, quando pausada);
  - **Próxima etapa** (só no treino do plano; na última etapa, termina o treino);
  - **Encerrar** (fica o aviso "Corrida encerrada · abra o app para salvar").

  No iPhone o painel é uma **Live Activity** (tela bloqueada e Dynamic Island; botões a partir do iOS 17). Ela precisa do App Group; instalado pelo Sideloadly com Apple ID gratuito o iPhone não libera o App Group (o painel saía como uma faixa preta vazia), e o app usa a notificação simples com os mesmos botões e todos os dados do painel em linhas (km e tempo, pace atual e médio, velocidade atual e média, etapa), repostada a cada 15 s (no iPhone como "passive", sem acender a tela; cada postagem entrega um aviso novo e, ao bloquear a tela, ele sai na hora, senão ficaria escondido na Central de Notificações). No treino do plano em andamento, com os três botões, o iPhone mostra só os ícones (⏸ pausar, ⏭ próxima etapa, ⏹ encerrar), para o texto não ser cortado em telas estreitas ou em inglês; o nome continua para o VoiceOver. No Android é uma notificação fixa com layout próprio (expanda para ver o painel inteiro). Os dois vêm do `expo-widgets`. Se o painel não ligar (Live Activities desligadas nos ajustes do iPhone, sistema antigo), aparece a notificação simples de antes, com **Pausar**, **Próxima etapa** ou **Ouvir status** (a voz diz o tempo, a distância, o pace e a etapa) e **Encerrar**. Um mesmo toque que chega duas vezes conta uma vez só. No Android o canal é de importância normal porque o sistema esconde notificações silenciosas da tela de bloqueio. Só notificações locais (sem push).
- A **voz**, na largada, diz **só a primeira etapa** (ex.: "Vamos lá! Agora: Aquecimento. Aqueça trotando bem leve por 5 minutos."), sem ler o treino inteiro. Depois, a cada etapa, diz o que fazer agora e o próximo passo. Na corrida livre, a cada km fala o pace do km, a velocidade e o pace médio.
- **Correr contra o fantasma**: antes de largar (na tela inicial ou na espera do GPS), aparece o cartão **Correr contra o fantasma** com o melhor treino do mesmo tipo feito com GPS (no treino do plano, o mesmo tipo de sessão, como leve, longão ou tiros; na corrida livre, a melhor corrida livre), com km, tempo e dia. O melhor é o de pace médio mais rápido, com pelo menos 1 km e percurso do GPS. Ligado (a escolha fica guardada no aparelho), a voz diz a cada km "Você está 40 metros à frente do seu melhor treino"; atrás, "Você está 30 metros atrás do seu melhor treino. Acelere para alcançar!"; lado a lado (menos de 10 m), "Você está lado a lado com o seu melhor treino. Acelere para passar à frente!". A tela mostra **Você está 40 m à frente do fantasma** (ou **Você está 25 m atrás do fantasma**, ou **Você está lado a lado com o fantasma**) embaixo dos números. A comparação é pelo tempo do cronômetro: em cada segundo do treino de agora, onde o fantasma estava no mesmo segundo do treino dele (as pausas dele não contam). Quem para sem pausar fica para trás do fantasma, que segue correndo, e a diferença cresce até voltar a correr (ou até pausar). Quando o tempo passa do fim do treino do fantasma, a comparação para. Sem treino anterior com GPS daquele tipo, o cartão não aparece. A prova não tem fantasma.
- **Incentivo na reta final** (treino do plano com 10 min ou mais): a voz anima o corredor na **metade**, nos **3/4** e nos **90%** do treino inteiro ("Vamos mais um pouco, que já está chegando!", "Reta final! Você consegue!"), sorteando entre duas frases em cada momento. O progresso soma as etapas por tempo e por distância; voltando de uma pausa com mais de um marco passado, fala só o mais recente. A corrida livre não tem fim previsto, então não recebe esses avisos.
- O GPS mede a distância também com a tela bloqueada e desenha o **percurso** colorido pelo ritmo, sobre um parque ilustrado. O mapinha (**SEU PERCURSO**) já aparece ao abrir a tela do treino ou da corrida livre, inclusive na espera do GPS, com o ponto azul "você" no meio e o aviso "O percurso começa a ser desenhado nos primeiros passos."; o caminho só começa a ser preenchido, em tempo real, quando o GPS registra os primeiros metros. O parque é o mesmo antes e durante a corrida; no resumo do fim, no histórico e no post aparece o parque do treino salvo.
- **Precisão da distância**: cada trecho é medido pela **velocidade do GPS** (Doppler), somada segundo a segundo e conferida com a posição. A posição sozinha erra para mais (o ruído faz zigue-zague) e para menos (corta as curvas). Celular que não informa a velocidade volta sozinho para a medição pela posição.
  - **Calibração automática**: em alguns celulares a velocidade do GPS vem sempre um pouco abaixo (ou acima) da real; numa corrida real de ~2,9 km o app marcou 2,57 km (12% a menos). Agora, nos trechos **retos** com GPS bom (precisão de até 12 m), o app compara a linha reta entre as posições com a velocidade somada e usa a mediana dessas comparações como fator de correção (depois de 6 trechos, entre 0,8 e 1,3); quando o fator sai, o que já tinha sido medido é corrigido aos poucos nos trechos seguintes (no máximo 25% de cada um), sem salto no km nem nos blocos por distância.
  - **GPS perdido** (túnel, prédios, árvores): sem sinal bom por mais de 8 s, o trecho vale o maior entre a linha reta e o **ritmo do último minuto × o tempo sem sinal** (até 5 min). A linha reta sozinha perdia as curvas e o ida-e-volta feitos sem sinal. Só vale quando o sinal piorou de verdade (chegaram leituras ruins) ou a linha reta mostra movimento (aí no máximo 1,5× a linha reta): o GPS só manda leitura a cada 3 m, então quem para no semáforo sem pausar também fica sem leituras, e essa parada não pode virar distância.
  - Em simulação (ruído do GPS correlacionado no tempo, caminhada e corrida, GPS bom, médio e ruim, velocidade do GPS 12% baixa ou 10% alta, parada com e sem leituras e GPS perdido 60–90 s), o erro médio ficou entre −2,8% e +0,5%; antes ia até −13%. O cálculo fica em `lib/gpsFiltro.ts`. Nenhum GPS de celular é 100% exato: para conferir, corra numa distância conhecida (ex.: 10 voltas numa pista de 400 m).
- Em celular pequeno, a distância e o tempo grandes diminuem para caber na tela, em vez de serem cortados.

### 6. Fim do treino: distância automática
O GPS descarta deslocamentos acima de 43 km/h (carro, ônibus, moto). Se a corrida tiver mais de 300 m nessa velocidade, a tela do fim avisa quantos km não contaram, para não parecer que o GPS travou.

O corredor não digita os km. A distância vem, nesta ordem:
1. **GPS** medido;
2. sem GPS, no treino do plano: a **distância planejada**;
3. sem GPS, na corrida livre: **estimada** pelo tempo e pelo pace habitual (mediana dos últimos 10 treinos com pelo menos 1 km; sem histórico, 7:00/km).

O **percurso** do GPS é gravado sempre que o GPS registrou um caminho, no treino do plano e na corrida livre, mesmo quando a distância veio do plano (GPS com menos de 50 m). É ele que aparece no mapa do registro e da publicação.

No fim, a distância já aparece preenchida e a pessoa toca em **Salvar corrida**, no **treino do plano e na corrida livre do mesmo jeito**, inclusive quando o treino do plano já tinha um registro e foi feito de novo (o novo registro é salvo e o antigo continua). Ao salvar, abre direto o **Registro da corrida**: a arte do post com a **foto**, os **indicadores**, os **patrocinadores** e o **mapa do traçado**, mais os dados da corrida (título, como se sentiu, prova oficial, anotações). O treino vai para `corre_workouts` (a nota diz de onde veio a distância) e entra na Evolução, no acumulado, no ranking e marca o treino do plano. Só uma corrida de menos de 1 minuto sem GPS pede o registro manual. A Evolução não tem mais o botão **+ Treino**: o registro à mão fica no atalho **Registrar** de um treino do plano e, enquanto a Evolução está vazia, no botão **Registrar treino à mão**. Pelo atalho **Registrar** de um treino do plano feito com o app, o formulário já mostra o **mapa do percurso** do GPS, que vai junto para a arte do post.

### 7. Registro da corrida e post
Ao tocar em **Salvar corrida** (corrida livre ou treino do plano) ou em **Salvar e gerar post** (registro à mão), abre direto a tela **Registro da corrida**, com o aviso "Corrida salva ✓". Publicar é **opcional**: o botão **Concluir**, no fim da tela, volta ao Início; no fim da corrida, **Abrir registro** reabre a tela. Sair sem salvar pede confirmação. A tela traz:
Ela é a mesma tela aberta pelo histórico (Evolução) e tem esta ordem:
- a **arte do post** (formato Stories), descrita abaixo, sempre à vista no topo;
- **Personalizar a imagem** (recolhível, começa fechada; tocar no cabeçalho abre e fecha): os botões da foto (**Colocar foto**/**Trocar foto**, **Ajustar foto**, **Remover foto**, **Mover mapa**), **O que aparece na arte** (liga e desliga cada item e escolhe o gráfico: **Evolução do pace** ou **Km acumulados**). Os **patrocinadores** da corrida ficam **sempre** na arte (faixa **PATROCÍNIO**) e na legenda: o corredor não tem como tirá-los;
- **Detalhes do treino** (recolhível, começa fechada): **Indicadores** (distância, tempo, pace médio, velocidade média, km mais rápido com GPS e a distância da sua prova), **Mapa do traçado** (o percurso do GPS com as parciais por km; sem GPS, um aviso explica que o mapa só aparece em corrida feita com o GPS ligado) e a **legenda** do post (copiada automaticamente ao publicar);
- **Dados da corrida**, sempre à vista (fora das seções recolhíveis, no mesmo nível dos botões de publicar): título, **como você se sentiu**, **foi uma prova oficial?** e anotações, com **Salvar dados da corrida**;
- **Publicar**, sempre à vista: o lembrete de marcar o @ da corrida, **Publicar nos Stories**, **Postar no Feed, WhatsApp ou outro app** (onde não há Stories direto: **Postar no Instagram, WhatsApp ou outro app**), **Salvar imagem na galeria**, **Publicar no mural da corrida** (a legenda vai copiada); no fim, **Concluir** (logo depois de salvar).

A arte tem:
- o **mapa do percurso** do GPS (parque, trechos pelo ritmo, largada e chegada), que dá para **mover e redimensionar** na arte (botão **Mover mapa**: arrastar e pinçar). Em **Salvar**, a posição do mapa e o enquadramento da foto ficam gravados no treino (`post_layout`) e o post abre igual da próxima vez;
- a **foto**: ao colocar foto (no registro, no post, no mural ou no acumulado), o app pergunta **Tirar foto agora** (abre a câmera, para a foto da hora da corrida) ou **Escolher da galeria**. No computador, só a galeria. Depois dá para ajustar o enquadramento (**Ajustar foto**). No registro da corrida, **Remover foto** (com confirmação) tira a foto da arte e do registro; dá para colocar outra depois. Antes de enviar, o app **reduz a foto** para no máximo 1080 px (512 px na foto de perfil) em JPEG: uma foto de câmera de 3 a 20 MB vai com uns 150 a 350 KB, e o mural abre rápido no 4G;
- distância (com 3 casas, em metros, como em todo o app), tempo, pace e o **melhor km**; no topo, o nome da corrida com a **distância da prova** em que a pessoa está inscrita (ex.: "· 10 km"), que também vai na legenda;
- gráfico de evolução (opcional; com o mapa, ele começa desligado);
- patrocinadores da corrida, sempre (não dá para desligar).

- **Ajustar foto** e **Mover mapa**: a tela volta ao topo, a arte encolhe e, enquanto se ajusta, só aparecem a arte e o painel (os botões do Instagram e o resto da tela somem). O painel termina com **Cancelar** (volta como estava antes de abrir o ajuste) e **Salvar** (grava a posição), inteiros acima da barra do celular em qualquer tamanho de tela.

Antes dos botões de publicar aparece o cartão **Marque a corrida no post**, com o **@ da comunidade da corrida** (o Instagram cadastrado em Personalizar corrida) e o botão **Copiar**. Ao tocar em **Publicar nos Stories**, **Postar no Feed, WhatsApp ou outro app**, **Postar no Instagram, WhatsApp ou outro app** ou **Salvar imagem na galeria**, aparece sempre a mensagem para **marcar o @ do Instagram da corrida que vai correr**: "Marque a corrida: @…" (em **Marcar pessoas** no Feed ou com @ no texto dos Stories; o @ já vai na legenda copiada). Se a corrida ainda não tem o @ cadastrado, o cartão e a mensagem pedem para marcar o Instagram da corrida pelo nome ("Marque a corrida no Instagram"); o organizador cadastra o @ em Personalizar corrida. O mesmo vale para a arte do **Acumulado**.

**Como você terminou o treino?** Logo abaixo do aviso "Corrida salva ✓" (e em qualquer treino seu dos últimos 3 dias que ainda não teve resposta), o app pergunta se a pessoa sentiu desconforto, dor ou mal-estar:
- **Não, estou bem**: a resposta fica gravada e o cartão vira "Você respondeu que terminou bem o treino." com o link **Senti algo: relatar**, para quem tocou sem querer ou sentiu algo depois (dá para trocar a resposta até a organização marcar como resolvido);
- **Sim, senti** (ou **Senti algo: relatar**, depois de ter respondido "Não, estou bem"): abre a tela **O que você sentiu?**. Nela a pessoa marca **onde foi** (joelho, tornozelo ou pé, canela, panturrilha, coxa, quadril, lombar, peito ou falta de ar, tontura, outro), a **intensidade** (leve, moderado, forte), **descreve o que sentiu** e confirma o **telefone para contato** (já vem o do cadastro; com DDD é obrigatório). Peito, tontura ou dor forte mostram o alerta para parar e ligar para o **SAMU 192**. **Enviar para a organização** grava o relato (`corre_desconfortos`) e fecha a tela; o cartão passa a mostrar **Recebido ✓**. O relato aparece para os administradores (passo 10). Se o cadastro não tinha telefone, o informado fica gravado nele também.

Daí sai para os Stories, o Feed, a galeria ou o mural da corrida. No **mural do app** vai a **arte inteira** (foto, mapa do percurso, km, tempo, pace, melhor km e patrocinadores), em JPG na pasta `posts/`. O mural mostra essa arte em 9:16, sem cortar.

### 8. Evolução e histórico
- **Evolução**: começar a correr dali (o **próximo treino** do plano e a **corrida livre**; no fim, **Salvar corrida** abre o registro com a arte), totais, gráficos (pace, km acumulado, distância; **tocar num ponto do gráfico** abre um popup com as corridas daquele dia: distância, tempo, pace, FC média, como se sentiu, anotações e **Ver registro**) e o histórico com dia e horário.
- **Melhores marcas** (`/marcas`): ranking pessoal, com o top 5 de cada categoria: tempo em 1 km, 5 km, 10 km, meia maratona e maratona, mais longa e melhor pace. Nas distâncias, com GPS vale o trecho mais rápido dentro do treino, sem contar as pausas (como os "melhores esforços"); sem GPS, o treino com pelo menos aquela distância, pelo pace médio. Distância estimada não entra. Na Evolução aparecem os recordes, com o atalho "Ver ranking". Tocar numa marca abre o treino.
- **Corridas livres** (`/livres`): cada corrida com dia, horário de início e fim, km, tempo e pace, agrupadas por mês, com resumo e selos de melhor pace e corrida mais longa.
- **Apagar corrida**: a lixeira no histórico da Evolução e nas Corridas livres apaga a corrida (com confirmação). Ela sai do histórico, da Evolução, do acumulado e do ranking.
- **Acumulado** (`/acumulado`): totais por período com arte para publicar.

### 9. Mural, corrida e perfil
- **Largada em grupo** (no Mural, logo abaixo do ranking de postagens, cartão **Largada em grupo**): quem está na corrida toca em **Marcar largada**, dá um nome (padrão **Treino junto**), o **Dia** e a **Hora** (até 30 dias à frente) e toca em **Marcar largada**; quem marca já entra na lista. Os outros veem a largada com a contagem (**Começa em 2 h 10 min**) e tocam em **Participar** (ou **Sair**); o app agenda um lembrete no celular 10 min antes. De 10 min antes até 3 h depois do horário, aparece **Começar agora**, que abre a corrida livre ("LARGADA EM GRUPO · CORRIDA LIVRE"): cada um corre de onde estiver, com GPS, voz e fantasma como sempre. Ao tocar em **Salvar corrida**, a participação fica como concluída (se isso falhar, o app avisa, e a corrida continua salva no histórico), e a largada mostra **Completaram (N)** com a foto, o nome, os km e o tempo de cada um; quem não registrou aparece em "N não registraram a corrida". Passadas as 3 h, a largada fica **Encerrada** e continua no Mural por 7 dias. Quem marcou (ou o administrador) apaga pela lixeira. O nome e a foto de quem marca e de quem participa vêm do cadastro da pessoa (preenchidos pelo banco). Puxar o Mural para atualizar recarrega as largadas.
- **Mural**: posts, curtidas e comentários só entre os corredores da mesma corrida; ranking de postagens. Abre com as 20 publicações mais recentes; no fim da lista, **Ver mais publicações** traz mais 20. Curtir muda o coração na hora, sem recarregar o mural.
- **Corrida**: dados do evento, percurso, dicas, patrocinadores e **Ranking da prova**. O cartão **Minha inscrição** mostra a distância, o nível e a camiseta (sem o nº de peito).
- **Imagens das dicas e dos patrocinadores** aparecem inteiras, sem corte: as dicas (imagens 16:9) ficam em cartões 16:9 no Início, em **Dicas** e na biblioteca do admin; no carrossel de patrocinadores, o banner (ou o logo) aparece inteiro na frente, sobre a mesma imagem desfocada ao fundo, com o nome e a oferta embaixo; os logos da lista de ofertas e da faixa de logos ficam inteiros, sem cortar as bordas.
- **Dia da prova**: só no dia da prova (antes disso não aparece), o Início e a aba Corrida mostram o cartão **Hoje é dia de prova!**. **Correr a prova** abre a corrida com GPS e voz já com **a distância em que a pessoa está inscrita** (ex.: **Prova de 10K (10 km)**): a tela mostra quanto falta, a voz avisa a cada km o pace e quanto falta, e com o GPS a corrida **termina sozinha ao completar os km** (se o GPS medir um pouco menos que o percurso, toque em **Encerrar** na chegada). Ao salvar, o treino fica marcado como prova e o tempo entra sozinho no **Ranking da prova**. Marcar **Foi uma prova oficial?** num treino feito no dia da prova também leva o tempo ao ranking. Por 30 dias depois da prova o cartão vira **Resultado da prova**, com o atalho **Ver o Ranking da prova**.
- **Ranking da prova** (aba Corrida → **Ranking da prova**): **um ranking para cada distância** da corrida (botões com o nome da distância e quantos correram), em ordem de quem chegou primeiro (menor tempo), com posição, foto, nome, pace e tempo; o tempo medido pelo app leva a marca **GPS**. No cartão de cima, o corredor vê **Seu tempo**, a posição ("3 de 40") e o botão de compartilhar a própria posição. **Informar meu tempo oficial** (do dia da prova em diante): escolhe a distância, digita o tempo do chip (ex.: 1:52:30) e toca em **Salvar tempo**; o tempo oficial vale mais que o do GPS e não é trocado por ele. Antes do dia, a tela avisa que **O ranking abre no dia da prova**.
- **Ajuda** (só para corredores; gestores não veem): o ícone **?** com a palavra **Ajuda** no topo do Início (ao lado da foto) ou **Perfil → Ajuda e contato**. Escolha o assunto (**Dúvida sobre o app**, **Problema no app**, **Plano de treino**, **Minha conta e acesso** ou **Outro assunto**), escreva **o que aconteceu** e toque em **Enviar e-mail para a equipe**. O app de e-mail do celular abre já endereçado para **contato@clubecorporesano.com.br**, com o assunto e, abaixo da mensagem, os dados do corredor (nome, e-mail, telefone, corrida e distância, versão do app e aparelho), que aparecem antes no cartão **Vai junto no e-mail**. É só tocar em enviar; a resposta chega no e-mail da pessoa. Sem app de e-mail, o endereço e a mensagem são copiados para colar onde quiser.
- **Perfil**: dados, idioma, tema (no **claro**, o verde de destaque e as cores dos tipos de treino ficam mais escuros, com contraste de leitura de pelo menos 4,5:1 no fundo claro; as faixas e capas verde-escuras da marca continuam com o limão), outra corrida, **Ajuda e contato** e **Excluir minha conta** (com dupla confirmação; função `corre_excluir_minha_conta`).
- **Foto do perfil**: no Perfil, toque na foto (selo de câmera) ou em **Colocar foto** / **Trocar foto**. Escolha **Tirar foto agora** ou **Escolher da galeria**, recorte em quadrado e pronto: a foto aparece no Início, no mural e no ranking. **Remover foto** (com confirmação) volta às iniciais. Se a foto não carregar (ex.: link antigo), aparecem as iniciais no lugar.

### 10. Administrador
Aba **Admin** (só administradores): corridas, distâncias (a distância nova já abre com a **Data da largada** e a **Hora da largada** da corrida; dá para mudar), planos, corredores e anamneses, **desconfortos**, patrocinadores, publicações, dicas, verificação da corrida e controle de acesso. **Dicas** (Admin → corrida → **Dicas**): as dicas são **sugestões**, sem nome de treinador, médico ou nutricionista. O formulário tem categoria, título, conteúdo, imagem, **Para qual treino** (só informa; não liga a dica ao plano de ninguém) e **Liberar X dias antes da prova**. A corrida nova já recebe as 24 dicas de alimentação e hidratação da **Biblioteca de dicas** (antes, durante e depois do treino leve, do longão, dos tiros, do treino de ritmo e da prova, com imagem). No topo da lista, **Biblioteca de dicas** mostra cada dica com **Na corrida** ou **Fora da corrida**: **Tirar da corrida**, **Pôr na corrida** ou **Adicionar todas que faltam**. As corridas criadas antes da biblioteca começam sem essas dicas: use **Adicionar todas que faltam**. A dica vale para a corrida toda; nada vai sozinho para um corredor. O corredor vê, no topo de **Dicas**, o aviso de que são sugestões gerais e não substituem um profissional.

A **foto do perfil** aparece no topo da Administração (toque para abrir o Perfil), no menu lateral do computador e na lista **Corredores da corrida**.

**Desconfortos** (Admin → **Desconfortos**, ou dentro da corrida): os relatos que os corredores mandaram depois do treino. Cada relato mostra o **nome** e a foto da pessoa, **Relatado em** (dia e hora), a **Corrida**, o **Treino** (título, km, dia e hora; toque para abrir), a intensidade, os locais, a **descrição** do que sentiu e o **Telefone** (o informado no relato ou o do cadastro). Filtros **Novos**, **Resolvidos** e **Todos**. Em cada relato: **Ver anamnese** (respostas e plano da pessoa, para ajustar), **Ligar**, **WhatsApp** (abre a conversa com a pessoa já com a mensagem pronta: o resumo do relato, com dia e hora, treino, onde, intensidade e descrição, e a pergunta se ela precisa ajustar o treino ou pode contar mais detalhes; o gestor revisa e toca em enviar) e **Marcar como resolvido** com uma nota do que foi feito (**Reabrir** volta para os novos).

**Ajustar a carga do plano** (Admin → **Desconfortos** → **Ver anamnese**, ou **Corredores da corrida** → selo da anamnese do corredor): com o plano liberado, abaixo das respostas aparece o cartão **Ajustar a carga do plano**, com a carga dos **Próximos 7 dias** e **Até a prova** (treinos, minutos e km). Pelo retorno do corredor, escolha **Bem mais leve (−30%)**, **Mais leve (−15%)**, **Mais forte (+10%)** ou **Bem mais forte (+20%)** e/ou ligue **Trocar os treinos fortes por corrida leve** (tiros, ritmo e fartlek viram corrida leve com o mesmo tempo), escreva o **motivo** (o corredor vê) e toque em **Aplicar ajuste** → confirmação. Vale para os treinos de hoje até a véspera da prova: o que já foi feito e a prova não mudam. Etapas com repetição mudam o número de repetições; as outras, o tempo ou a distância; aquecimento e volta à calma ficam iguais. No fim, **Avisar pelo WhatsApp** abre a conversa com a mensagem pronta do ajuste. O cartão mostra o último ajuste e o histórico (**Ajustes da organização**). Na aba **Treino**, o corredor vê **Plano ajustado em <dia>: <motivo>** no cartão do plano. Se o corredor refizer a anamnese depois, o plano novo substitui o ajuste.

**Trocar um treino** (na mesma tela, abaixo de **Ajustar a carga do plano**): lista os treinos do corredor de hoje até a véspera da prova que ainda não foram feitos (as próximas 2 semanas; **Ver todos até a prova** mostra o resto), com o dia, o título e o tipo. Ao tocar num treino, abre **Trocar treino**: em cima, o treino que está no plano; embaixo, **Trocar por um treino gerado para a corrida**, com os treinos dos planos gerais da corrida (filtro por tipo: Leve, Longão, Tiros, Ritmo…; cada um mostra de qual plano veio). Escolha um, escreva o **motivo** (o corredor vê) e toque em **Trocar treino**: o treino daquele dia passa a ser o escolhido (título, tipo, tempo, distância, pace e etapas), no mesmo dia. Depois, **Avisar pelo WhatsApp** abre a conversa com a mensagem pronta da troca, e o corredor vê **Plano ajustado em <dia>: Treino de <dia> trocado por <treino>** na aba **Treino**. **Editar à mão** abre todos os treinos do plano do corredor para mudar qualquer campo. Gerar de novo os planos da corrida não desfaz a troca; se o corredor refizer a anamnese, o plano novo substitui a troca.

**Ranking da prova** (Admin → corrida → **Painel e resultados** → **Ranking da prova**): a mesma tela dos corredores, com a lixeira para **tirar** um tempo errado do ranking (a pessoa pode informar de novo) e o cartão **Enviar para os corredores**:
- **Publicar no mural**: posta no mural da corrida os 10 primeiros de cada distância.
- **Enviar por e-mail a todos**: depois da confirmação, a Edge Function `corre-ranking-prova` manda o ranking completo, separado por distância, para o e-mail de todos os corredores da corrida (em cópia oculta, em lotes de 40), com o mesmo servidor de e-mail das boas-vindas. O alerta diz para quantos foi.
- **Compartilhar no WhatsApp**: abre o WhatsApp com o texto do ranking (10 primeiros de cada distância) pronto para mandar no grupo da corrida.

**Informações para os corredores** (Admin → corrida → **Informações para os corredores**): toque em **+**, escreva o **Título** e a **Mensagem** e, se quiser, uma **Imagem**, o **Texto do botão** e o **Link do botão**. Marque **Importante** para o destaque em amarelo e escolha **Mostrar até** (vazio = até desativar). Ao salvar, o aviso aparece no topo do Início de todos os corredores associados àquela corrida. Para tirar antes, desligue **Aparecendo no Início** ou apague. A lista mostra se cada aviso está **No Início dos corredores** ou **Fora do Início**.

**Boas-vindas pelo WhatsApp** (Admin → corrida → **Corredores da corrida**): quem tem telefone com DDD no cadastro ganha o botão **Boas-vindas** (verde, ao lado de **Remover da corrida**); quem ainda está em **Aguardando 1º acesso** ganha o ícone do WhatsApp na linha. Ao tocar, o WhatsApp abre na conversa da pessoa com a mensagem pronta: o nome dela, a corrida, a distância, o dia da prova e os passos para começar (baixar ou abrir o app Corre+ e entrar com o e-mail dela, preencher a anamnese, seguir o treino do dia). O gestor revisa e toca em enviar. Ao associar alguém em **Associar corredor cadastrado**, se a pessoa tem telefone, o alerta de confirmação já traz o botão **Enviar boas-vindas pelo WhatsApp**. Os importados pela planilha aparecem na mesma lista e recebem pelo mesmo botão. O envio não é automático: cada mensagem sai do WhatsApp do gestor.

**Número de peito** (Admin → corrida → **Corredores da corrida**, campo **Nº** de cada inscrito): toda inscrição ganha sozinha um número sorteado, livre naquela corrida (de 1000 a 9999; acima de 4000 inscritos, de 10000 a 99999), seja pela importação, pela associação ou pelo cadastro no app. O gestor pode digitar outro número; se já for de outro corredor da mesma corrida, aparece **Número de peito repetido** e o número volta ao anterior. Apagar o campo sorteia um número livre novo. O número fica só na gestão: o corredor não vê mais o nº de peito no app (o cartão **Minha inscrição**, na aba Corrida, mostra a distância, o nível e a camiseta).

**Boas-vindas pelo WhatsApp para todos** (link verde em **Corredores da corrida**, abaixo de **Importar corredores de uma planilha**): abre a lista de todos da corrida (inscritos e **Aguardando 1º acesso**) com os totais **enviados**, **faltam** e **sem telefone**. **Enviar para o próximo: <nome>** abre o WhatsApp do próximo que ainda não recebeu, com a mensagem pronta; confira, toque em enviar no WhatsApp, volte ao app e toque de novo para o seguinte. Cada pessoa tem também o botão **Enviar** (ou **Reenviar**, para quem já recebeu, com "enviado em" dia e hora). Quem já recebeu fica marcado em qualquer aparelho dos gestores (migração 0053). O WhatsApp não deixa mandar para todos de uma vez sem a API paga da Meta: a lista faz a fila, uma conversa por vez.

**Importar corredores** (Admin → **Importar corredores**, ou o link **Importar corredores de uma planilha** em **Corredores da corrida**):
1. Monte a planilha com as colunas obrigatórias **Nome, E-mail e Corrida** e as opcionais **Telefone, Instagram e KM**, que podem ficar em branco ou nem existir (a 1ª linha é o cabeçalho). **Baixar modelo da planilha (.xlsx)** baixa o modelo pronto, com a corrida escolhida na linha de exemplo e uma aba **Como preencher**; **Copiar modelo da planilha** copia o mesmo cabeçalho para colar. Sem cabeçalho, o app reconhece cada coluna pelo conteúdo (e-mail, @, telefone, km; o 1º texto é o nome e o 2º, a corrida).
2. Toque em **Escolher planilha (.xlsx ou .csv)** ou cole as células copiadas do Excel/Google Planilhas em **Ou cole as linhas da planilha** → **Conferir**.
3. Na conferência, cada linha mostra se a pessoa é **Novo: cria o acesso** (e-mail que não está na base), **Já cadastrado: entra na corrida** (já está na base, mas não nesta corrida) ou **Já está nesta corrida: só atualiza**, e a corrida e a distância encontradas. A corrida é casada pelo nome cadastrado. Na coluna **KM** vai a distância em que a pessoa se inscreveu (ex.: 5, 10, 21): se a corrida já tem esses km, o corredor é vinculado a essa distância; se não tem, a linha mostra **"10K · distância nova"** e a importação **cria essa distância na corrida** e vincula o corredor (dá para trocar por uma existente ou voltar para **Criar 10K** nos botões da linha). Sem KM, corrida com uma distância só já vem marcada e, com várias, você escolhe. O que não casou aparece em amarelo para escolher na hora; e-mail inválido e linha repetida ficam de fora.
4. **Importar N corredores** → confirmação. Para cada linha, o sistema confere pelo e-mail se a pessoa já está na base e na corrida:
   - **Não está na base**: cria o login com **senha provisória**, associa à corrida (com nome, telefone e Instagram no cadastro) e envia o e-mail com o acesso e a senha. No 1º login o app obriga a criar a própria senha.
   - **Já está na base, fora desta corrida**: atualiza o que a planilha trouxe de novo (telefone e Instagram diferentes; o nome só quando o cadastro não tem um nome de verdade), associa à corrida e manda o e-mail de boas-vindas. A senha dela não muda.
   - **Já está nesta corrida**: só atualiza os dados novos e a distância, se mudou. Não manda e-mail de novo.
5. Todo corredor que entra na corrida pela planilha recebe o **e-mail de boas-vindas** dela (quem já estava na corrida, não): quem ganhou login novo recebe nele o acesso e a senha provisória; quem já tinha login recebe as boas-vindas e continua com a senha dele. O resultado mostra quantos foram associados, quantos **já estavam nesta corrida**, quantos cadastros foram **atualizados** (o cartão **Já estavam na base** diz o que mudou em cada um: nome, telefone, Instagram ou distância), quantos e-mails de boas-vindas saíram, as **distâncias criadas pela coluna KM**, os logins novos, quem já tinha login e os erros. Se o e-mail de alguém falhar, a senha provisória aparece ali com o botão de copiar, para repassar.
6. **Enviar boas-vindas pelo WhatsApp (N)**: abre a mesma lista de **Boas-vindas pelo WhatsApp** só com os importados agora, para mandar uma por uma com a mensagem pronta.

**Desativação automática dos importados**: em **Personalizar corrida → Desativar corredores importados (dias após a corrida)**, o gestor define quantos dias depois da data da corrida os corredores **que entraram pela planilha** são desativados no sistema (vazio = nunca). O job de hora em hora desativa só essas pessoas, e só se não estiverem em outra corrida que ainda vale; gestores e quem se cadastrou de outro jeito não são tocados. Em **Controle de acesso** elas aparecem com os selos **Importado** e **Desativado após a corrida**. Associar a pessoa a uma corrida nova (planilha ou **Corredores da corrida**) reativa o acesso.

## Estrutura

```
supabase/
  migrations/20261126000001_st_schema.sql ← TODAS as tabelas (prefixo corre_), funções, RLS e storage
  migrations/20261126000002_st_demo.sql   ← funções do antigo modelo de demonstração (sem uso no app)
  migrations/20261126000003_st_corredores.sql ← associar corredores à corrida (admin)
  migrations/20261126000004_st_gestores.sql   ← gestores (cada um com as suas corridas), comentários no mural
  migrations/20261126000005_st_atualizacoes.sql ← feed de atualizações das corridas no Início
  migrations/20261126000006_st_senha_inicial.sql ← cadastro de usuário com senha inicial
  migrations/20261126000007_st_sessao_detalhada.sql ← sessões de treino com etapas, aquecimento e esteira
  migrations/20261126000008_st_relogio.sql ← colunas extras dos treinos (a importação do relógio foi removida)
  migrations/20261126000009_st_anamnese.sql ← anamnese do corredor + plano de treino pessoal gerado automaticamente
  migrations/20261126000010_st_encerramento.sql ← corrida fecha para os corredores 24 h após a largada
  migrations/20261126000011_st_strava.sql      ← antiga integração com o Strava (removida pelo 0020)
  corre_reset.sql                             ← apaga todos os dados do app (recomeçar do zero)
mobile/                                    ← app Expo (SDK 58, expo-router)
  src/app/(auth)      login e cadastro
  src/app/(tabs)      Início · Treino · Evolução · Mural · Corrida · Admin
  src/app/guiado      treino guiado e corrida livre (voz + GPS)
  src/app/corridas.tsx  escolher corrida · src/app/livres.tsx  histórico das corridas livres
  src/app/admin       área do administrador
desktop/                                   ← versão para computador (Electron com a versão web do app)
.github/workflows/build.yml                ← o único workflow: verificações, APK, IPA, instalador do Windows, Corre+ Dev e Release
```

## 1. Banco de dados (Supabase)

Tudo o que o app usa no banco começa com **`corre_`**: tabelas, funções, tipos, triggers e o bucket de fotos `corre_media`. Não existe mais nada com `st_`. O app usa o mesmo projeto Supabase do assistencia-ml, e nada `assistencia_*` é alterado.

1. No painel do projeto, abra **SQL Editor → New query**.
2. Cole **todo** o conteúdo de `supabase/migrations/20261126000001_st_schema.sql` e clique em **Run**. O script pode ser rodado mais de uma vez e também remove as tabelas antigas sem prefixo do app.
3. Pronto: o banco começa vazio. Entre no app com `mapl11@hotmail.com` e cadastre tudo pela área do administrador (corridas, distâncias, planos, dicas, patrocinadores, publicações).

4. Cole também `supabase/migrations/20261126000002_st_demo.sql` e clique em **Run**. Ele cria no banco as funções do antigo modelo de demonstração, que o app não mostra mais: a aba **Admin** não tem mais os botões de preencher e limpar dados de exemplo. Rode o arquivo assim mesmo, para manter a ordem das migrações.
5. Cole também `supabase/migrations/20261126000003_st_corredores.sql` e clique em **Run**. Ele permite ao administrador associar pessoas do controle de acesso a uma corrida (inclusive outros administradores, que também podem correr). Quem ainda não fez o 1º acesso é inscrito automaticamente ao entrar. O mural de cada corrida é visto só pelos corredores inscritos nela.
6. Cole também `supabase/migrations/20261126000004_st_gestores.sql` e clique em **Run**. Ele ativa o modelo de venda: o administrador geral cadastra **gestores**; cada gestor cria as próprias corridas, associa os corredores pelo e-mail e não vê as corridas de outros gestores. O corredor vê só as corridas em que foi associado, e o mural (fotos e comentários) é só entre os corredores da mesma corrida.

7. Cole também `supabase/migrations/20261126000005_st_atualizacoes.sql` e clique em **Run**. Tudo o que o gestor adicionar ou alterar numa corrida (publicações, patrocinadores, distâncias, dicas, planos e dados da corrida) aparece no **Início** dos corredores associados, com a marcação **Novo**.
8. Cole também `supabase/migrations/20261126000006_st_senha_inicial.sql` e clique em **Run**. Assim o administrador cadastra gestores e corredores já com uma **senha inicial** (digitada ou gerada), e a pessoa entra direto no app com e-mail + senha.
9. Cole também `supabase/migrations/20261126000007_st_sessao_detalhada.sql` e clique em **Run**. As sessões dos planos de treino ganham faixa de duração, aquecimento, etapas (aquecimento, tiros, recuperação…) e o campo de instruções para esteira (o app não mostra mais: todo treino é ao ar livre).
10. Cole também `supabase/migrations/20261126000008_st_relogio.sql` e clique em **Run**. Ele cria colunas extras nos treinos (origem, frequência cardíaca, calorias). O app não importa mais do relógio, mas as migrações seguintes dependem dessas colunas.
11. Cole também `supabase/migrations/20261126000009_st_anamnese.sql` e clique em **Run**. O corredor responde a anamnese na aba **Treino** (objetivo, triagem de saúde, rotina, experiência e histórico de corrida, tudo informado pelo corredor) e o app gera um plano de treino só dele até o dia da prova. Se a triagem apontar risco, o plano fica bloqueado. O gestor vê as respostas em **Corredores da corrida**.
12. Cole também `supabase/migrations/20261126000010_st_encerramento.sql` e clique em **Run**. 24 horas depois da largada (prazo ajustável por corrida em **Personalizar corrida**) a corrida fecha para os corredores: eles deixam de ver o conteúdo e os Stories dela, mas os treinos continuam deles. O gestor segue vendo tudo, e a corrida passa para **Finalizada**.
13. Cole também `supabase/migrations/20261126000011_st_strava.sql` e clique em **Run** (a integração com o Strava foi removida depois, pelo 0020; o arquivo fica para manter a ordem).
14. Banco que já existia com tabelas `st_*`: cole `supabase/migrations/20261130000018_corre_arrumar_tudo.sql` e clique em **Run** (ele já faz o que o 0016 e o 0017 fazem). Renomeia as tabelas para `corre_*`, corrige as funções e as regras de acesso e cria views `st_*` para quem ainda usa o app 1.0.9. A tabela do final deve mostrar tudo como `ok`. 15. Cole `supabase/migrations/20261201000019_corre_remover_st.sql` e clique em **Run**. Ele apaga tudo o que ainda tem `st_` (views da ponte, funções, tipos, triggers, índices, policies, agendamento), cria o bucket `corre_media` e a função que o login usa para dizer "e-mail não cadastrado". A tabela do final deve mostrar tudo como `ok` (menos as fotos, que são movidas no passo seguinte). **Os apps até a versão 1.0.11 param de funcionar depois dele.**
16. Mova as fotos do bucket antigo: no terminal, na pasta do projeto, rode `$env:SUPABASE_SERVICE_ROLE_KEY = "<chave service_role>"; node supabase/scripts/mover-fotos.mjs` (a chave fica em Project Settings → API Keys). O script copia as fotos para `corre_media`, troca os links nas tabelas e apaga o `st_media`.
17. Cole `supabase/migrations/20261201000020_corre_remover_strava.sql` e clique em **Run**. Ele apaga as tabelas do Strava (o app não importa mais do Strava nem do Apple Saúde / Health Connect).
18. Cole `supabase/migrations/20261201000021_corre_limpeza_final_st.sql` e clique em **Run**. Limpeza final: apaga o que ainda tiver `st_` no banco e lista no fim o que sobrou (o esperado é "nada"). Se o bucket `st_media` ainda tiver fotos, rode antes o passo 16.
19. Cole `supabase/migrations/20261201000022_corre_atualizacoes_vistas.sql` e clique em **Run**. Ele guarda no banco, **por corrida**, até quando cada pessoa já viu as atualizações: a marcação **Novo** do Início vale em todos os aparelhos e no computador, e ver as novidades de uma corrida não apaga as da outra.
20. Cole `supabase/migrations/20261201000023_corre_ranking_postagens.sql` e clique em **Run**. Ele cria o **ranking de postagens de treino** (aba Stories: top 5 e a lista completa).
21. Cole `supabase/migrations/20261201000024_corre_whatsapp.sql` e clique em **Run**. Ele criava o histórico dos lembretes de kit pelo WhatsApp (recurso removido; o arquivo fica para manter a ordem).
22. Edge Functions: publique de novo a de boas-vindas (`supabase functions deploy st-boas-vindas`) e apague a do Strava (`supabase functions delete st-strava`).
23. Cole `supabase/migrations/20261212000029_corre_plano_ia.sql` e clique em **Run**. Ele prepara o **plano de treino montado pela IA** a partir da anamnese (veja a seção "Plano de treino pela IA").
24. Cole `supabase/migrations/20261212000030_corre_sem_kits.sql` e clique em **Run**. Os **kits saíram do app**: nenhuma corrida exige mais o código do kit e as retiradas de kit saem das atualizações. As tabelas e os dados de kit continuam no banco. Se a função `corre-whatsapp-kit` estiver publicada, apague: `npx supabase functions delete corre-whatsapp-kit --project-ref gchvpknsxvxozbfmsplf`.
25. Cole `supabase/migrations/20261212000031_corre_verificador.sql` e clique em **Run**. Cria a **Verificação da corrida** (Admin → corrida): o sistema confere cadastro, acesso dos corredores, planos de treino e triagem de saúde e mostra o que resolver. Também garante no banco: não se publica corrida com data passada, e quem está com a triagem de saúde bloqueada não vê plano nenhum (nem o geral).
26. Cole `supabase/migrations/20261212000032_corre_checks_treino.sql` e clique em **Run**. O corredor marca com um toque (✓) os treinos do plano que conseguiu fazer, sem precisar registrar foto, km e tempo. O check conta no progresso do plano, mas não entra no km, nos gráficos nem no ranking.
27. Sem migration: o **treino guiado por voz** (botão **"Iniciar treino"** no card do próximo treino, no Início e na aba Treino, e na tela do treino) usa os módulos nativos `expo-speech`, `expo-keep-awake`, `expo-location` e `expo-task-manager`, então precisa de um **build novo** do app (APK/IPA). Na largada, a voz diz só a primeira etapa; em cada etapa seguinte diz o que fazer agora (ex.: "Acelere por 400 metros, mantenha o ritmo de 4 e 50") e qual é o próximo passo, e avisa de novo 10 segundos (ou 100 metros) antes de trocar. O **GPS do celular mede a distância**, também com o celular bloqueado no bolso: as etapas por distância (ex.: tiros de 400 m) terminam quando o corredor completa a distância de verdade, e a voz avisa cada quilômetro com o tempo do último km. Pontos imprecisos, saltos de GPS e localização simulada (app de GPS falso) não contam. Sem a permissão de localização, o treino segue só pelo tempo. No iPhone, a voz não toca com a chave do silencioso ligada.
28. Cole `supabase/migrations/20261212000033_corre_treino_gps.sql` e clique em **Run**. Ao terminar o treino guiado, o registro já vem com a **distância e o tempo do GPS preenchidos** e o corredor pode ajustar. Sem ajuste, o treino entra como **medido pelo GPS** (`source = 'gps'`); ajustado (na hora ou depois), entra como digitado (`manual`), para o selo de GPS valer só para o número medido.
    - **Google Play:** o app **não** pede mais a localização "o tempo todo" (`ACCESS_BACKGROUND_LOCATION` saiu do Android). Com a corrida em andamento, a localização vem de um serviço em primeiro plano (tipo `location`, com a notificação fixa), ligado com o app aberto: para a Google isso é acesso **durante o uso**, então a declaração de localização em segundo plano no Play Console não é mais necessária. Continua valendo a declaração de **serviço em primeiro plano** (tipo localização, com vídeo curto) em *Conteúdo do app*: mantenha-a preenchida.
    - **App Store:** o painel da tela bloqueada (Live Activity) é uma extensão do app (`ExpoWidgetsTarget`, identificador `com.streetrunning.app.ExpoWidgetsTarget`, App Group `group.com.streetrunning.app`). No Corre+ Dev os identificadores são `com.streetrunning.app.dev.ExpoWidgetsTarget` e `group.com.streetrunning.app.dev`. A extensão precisa do próprio App ID e perfil, com o mesmo App Group. O build assinado do workflow (IPA assinado e envio ao TestFlight) ainda não configura o perfil da extensão: enquanto isso, mesmo com os secrets `IOS_*`, ele gera o IPA sem assinatura, com um aviso. O IPA sem assinatura assina a extensão com os próprios entitlements (App Group). No Sideloadly com Apple ID gratuito, a extensão usa mais um App ID (limite de 10 por semana). O painel pede iOS 16.4 ou mais novo, e os botões dele, iOS 17.
    - **App Store (localização):** o app pede só **Ao usar o app**; o modo de segundo plano `location` mantém o GPS com a tela bloqueada (indicador azul). Na revisão, explique que a localização e o áudio em segundo plano servem ao treino guiado por voz com GPS.
29. Cole `supabase/migrations/20261212000034_corre_check_adiantado.sql` e clique em **Run**. O check "Marcar como feito no plano" passa a aceitar treinos adiantados (com data até 6 dias à frente), para quem faz hoje pelo treino guiado o treino de outro dia. O resultado do treino guiado (distância e tempo) fica guardado no celular por 2 dias, e o registro daquele treino abre já preenchido por qualquer caminho (fim do treino guiado ou atalho "Registrar").
30. Cole `supabase/migrations/20261212000035_corre_trajeto_treino.sql` e clique em **Run**. O treino guiado desenha o **percurso** do corredor pelo GPS (sem mapa ao fundo): o caminho no formato real, colorido pelo ritmo (verde mais rápido, vermelho mais lento), com a largada, a chegada e a marca de cada km, mais o pace de cada km. Aparece durante o treino (se desenhando em tempo real), no resumo do fim e no treino registrado (o percurso é salvo na coluna `trajeto`, até ~800 pontos).
31. Cole `supabase/migrations/20261212000036_corre_treinos_catalogo.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria o **catálogo de treinos** (`corre_treinos_catalogo`): todos os treinos possíveis do plano automático (fartleks, subidas, tiros de 200 m a 2 km, ritmo contínuo e em blocos, ritmo de prova, progressivo, longões, leves, regenerativo e fortalecimento), cada um com as regras de quando entra (objetivo, nível, fase até a prova, distância, local de treino, lesão). O app escolhe daqui conforme a anamnese. Para mudar um treino, edite a linha (os `parametros` ajustam metros, segundos, minutos e exercícios); para tirar, marque `ativo = false`. Sem conexão, o app usa a cópia embutida (`mobile/src/lib/treinosCatalogo.json`).
32. Cole `supabase/migrations/20261212000037_corre_treinos_catalogo_mais.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Amplia o catálogo de 39 para **116 treinos** e cria três filtros novos ligados à anamnese: `unidades` (quem prefere treinar por **tempo** ou por **distância**), `progressoes` (evolução **conservadora**, **equilibrada** ou **desafiadora**) e `frequencia_min` (treino só para quem corre pelo menos N dias por semana). Entram também pirâmides, escadas, tiros por tempo (1 a 5 min), tiros na pista (400, 800 e 1.600 m), km alternado, longão em dois ritmos, longões com caminhada (2+1 a 7+1) e novos fortalecimentos (glúteo e quadril, posterior, pés e tornozelos, mobilidade, pliometria, core avançado). Numa simulação com 34.992 combinações de respostas da anamnese, nenhuma ficou sem treino e saíram 1.392 conjuntos diferentes de opções.
33. Cole `supabase/migrations/20261213000038_corre_entrar_corrida.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). O corredor **entra sozinho** na corrida que quiser, pela tela **Escolher corrida**: `corre_corridas_abertas` lista as corridas publicadas e abertas, e `corre_entrar_corrida` inscreve o corredor na distância escolhida, sem precisar do organizador.
34. Cole `supabase/migrations/20261213000039_corre_excluir_conta.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_excluir_minha_conta`, usada em **Perfil → Excluir minha conta** (exigência das lojas): apaga os dados `corre_*` da pessoa e o login, **menos** quando o login também é usado pelo app Estoque (aí só os dados do Corre+ saem). Administradores gerais não podem se excluir.
35. Cole `supabase/migrations/20261213000040_corre_plano_foco.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_plano_focos` (os números do plano para cada foco: pace, km ou completar), as colunas `ajustado_em` e `ajuste_motivo` em `corre_training_plans` e a função `corre_reajustar_plano_pessoal`, que refaz só as próximas semanas do plano pessoal (troca de foco e ajuste semanal), mantendo os treinos já feitos. Hoje a função é usada quando o corredor refaz a estratégia (passo 3a); o foco e o ajuste semanal saíram do app.
36. Cole `supabase/migrations/20261213000041_corre_km_tres_casas.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). A distância do treino (`corre_workouts.distance_km`) e a do post do mural (`corre_community_posts.workout_km`) passam a guardar 3 casas (metros). O `avg_pace_seconds`, que é calculado, sai e volta com a mesma fórmula.
37. Cole `supabase/migrations/20261213000042_corre_post_layout.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_workouts.post_layout` (jsonb), que guarda o enquadramento da foto e a posição e o tamanho do mapa na arte do post. Assim o post abre do jeito que a pessoa deixou.
38. Cole `supabase/migrations/20261214000043_corre_importar_corredores.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Prepara a **importação de corredores por planilha** e a **desativação automática** dos importados: `corre_events.dias_desativar_importados` (dias depois da corrida; vazio = nunca), `corre_usuarios.importado_em` e `desativado_auto_em`, `corre_registrations.importado_em`; a função `corre_desativar_importados_vencidos`, chamada pelo job de hora em hora (`corre_fechar_corridas_vencidas`); e `corre_associar_corredor` passa a reativar quem foi desativado automaticamente. Depois, publique de novo a função `st-boas-vindas` (agora com `index.ts`, `template.ts` e `xlsx.ts`).
39. Cole `supabase/migrations/20261214000044_corre_informacoes.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_informacoes`, os avisos gerais da corrida (**Informações para os corredores**) que aparecem no topo do Início. Quem lê: os corredores inscritos na corrida (só os avisos ativos e dentro do **Mostrar até**) e quem gerencia a corrida; quem escreve: só quem gerencia.

40. Cole `supabase/migrations/20261214000045_corre_estrategia_desconforto.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Acrescenta em `corre_anamneses` as colunas `estrategia_em` (quando a estratégia foi montada) e `estrategia_aviso_dispensado_em` (o **Agora não** do cartão de 15 dias) e cria `corre_desconfortos`, o relato **Como você terminou o treino?** (um por treino): o corredor grava e lê os seus; quem gerencia a corrida lê e marca como resolvido.

41. Cole `supabase/migrations/20261214000046_corre_treinos_desafiadores.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Acrescenta **39 treinos de corrida** ao catálogo (fartlek, tiros, pirâmides, escadas, ritmo, ritmo de prova, subidas e longões), vários só para quem escolhe **Desafiadores** (`progressoes = {Desafiadora}`), e tira o fortalecimento do plano (`ativo = false` nas linhas de força). Fica com 143 treinos de corrida ativos.

42. Cole `supabase/migrations/20261214000047_corre_usuarios_removidos.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Quem foi removido do Corre+ **não volta sozinho**: cria `corre_usuarios_removidos` (login mantido de quem saiu), faz `corre_apagar_login_corre` anotar a remoção quando o login não é apagado, faz `corre_minha_conta` responder `removido` em vez de recriar o cadastro e libera a pessoa quando um administrador a cadastra de novo (gatilho `trg_corre_usuario_recadastrado`).

43. Cole `supabase/migrations/20261214000048_corre_responder_desconforto.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_responder_desconforto`, que grava ou troca a resposta de **Como você terminou o treino?** do próprio treino (enquanto não foi resolvida). Passar de "não" para "sim" faz o relato aparecer como novo na tela Desconfortos.
44. Cole `supabase/migrations/20261214000049_corre_desconforto_telefone.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_desconfortos.telefone` e troca `corre_responder_desconforto` por uma versão com `p_telefone`: o telefone para contato informado na tela **O que você sentiu?** fica no relato e, se o cadastro não tinha telefone, vai para `corre_usuarios.phone`.
45. Cole `supabase/migrations/20261214000050_corre_desempenho.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Desempenho para muitos corredores ao mesmo tempo: cria os índices que faltavam (plano por pessoa, comentários por corrida, treino por sessão e outras chaves) e troca, nas regras de acesso das tabelas `corre_*`, `auth.uid()`, `corre_is_active()`, `corre_is_admin()` e `corre_is_admin_geral()` por `(select ...)`, que o banco calcula uma vez por consulta em vez de uma vez por linha. Quem pode o quê não muda. Pode rodar de novo.
46. Cole `supabase/migrations/20261214000051_corre_ranking_prova.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria o **Ranking da prova**: a tabela `corre_resultados_prova` (um tempo por corredor e corrida, com a distância e a origem `gps` ou `oficial`), o gatilho que grava o tempo do GPS quando um treino marcado como prova é salvo no dia da prova (horário de Brasília), `corre_informar_tempo_prova` (tempo oficial digitado, do dia da prova em diante) e `corre_ranking_prova` (posição por distância, pelo menor tempo). Depois publique a Edge Function `corre-ranking-prova` (envio do ranking por e-mail; usa os mesmos segredos de e-mail da `st-boas-vindas`).
47. Cole `supabase/migrations/20261215000052_corre_plano_fora_das_atualizacoes.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Tira os planos de treino de **Atualizações da corrida**: os planos gerais da corrida apareciam no Início como vários "Plano de treino · novo" logo depois da anamnese. A função `corre_registrar_atualizacao` ignora planos e sessões, os gatilhos dessas tabelas saem e os avisos antigos são apagados.
48. Cole `supabase/migrations/20261215000053_corre_boas_vindas_whatsapp.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Deixa o gestor da corrida registrar em `corre_whatsapp_envios` (tipo `boas_vindas`) cada boas-vindas que ele manda pelo WhatsApp, para a lista **Boas-vindas pelo WhatsApp** marcar quem já recebeu. Depois publique de novo a Edge Function `st-boas-vindas` (a importação confere quem já está na base e na corrida e atualiza os dados novos).
49. Cole `supabase/migrations/20261215000054_corre_ajustar_carga_plano.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_ajustar_carga_plano` (o gestor da corrida aumenta ou diminui a carga do plano pessoal de hoje até a véspera da prova, ou troca os treinos fortes por corrida leve, e grava `ajustado_em` e `ajuste_motivo` no plano) e a tabela `corre_ajustes_plano` com o histórico de cada ajuste.
50. Cole `supabase/migrations/20261215000055_corre_excluir_apaga_tudo.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_apagar_dados_corre` e faz `corre_apagar_login_corre` apagar todos os dados do Corre+ da pessoa removida (anamnese, plano, treinos, inscrições, posts, relatos, ajustes e resultados), mesmo quando o login fica por ser usado em outro app do projeto: quem volta pela importação ou cadastro começa do zero.
51. Cole `supabase/migrations/20261215000056_corre_numero_peito.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria `corre_numero_peito_livre` e o trigger `trg_corre_zz_numero_peito` em `corre_registrations` (inscrição sem número, ou com o número apagado, ganha um número sorteado livre na corrida), o índice único `corre_registrations_numero_peito_unico` (corrida + número) e sorteia o número de quem já estava inscrito sem número.
52. Cole `supabase/migrations/20261215000057_corre_dicas_biblioteca.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Tira o autor (nome e cargo) de todas as dicas, cria `corre_dicas_biblioteca` com 24 dicas de alimentação e hidratação por tipo de treino (imagens em `corre_media/dicas/`), as colunas `treino` e `biblioteca_id` em `corre_tips`, o gatilho `trg_corre_zz_dicas_corrida_nova` (corrida nova recebe as dicas ativas da biblioteca) e `corre_dicas_da_biblioteca` (o admin põe dicas da biblioteca numa corrida). Dicas da biblioteca não entram em **Atualizações da corrida**.
53. Cole `supabase/migrations/20261217000058_corre_largada_grupo.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Cria a **Largada em grupo**: `corre_largadas_grupo` (corrida, título, horário, quem marcou) e `corre_largada_participantes` (quem vai e quem completou, com km, tempo e o treino ligado), a função `corre_ve_largada` e as políticas: só quem está na corrida vê e participa, cada um mexe só na própria participação, e a largada só é apagada por quem marcou ou por quem gere a corrida. `corre_apagar_dados_corre` passa a apagar também as largadas e participações de quem sai do app.
54. Cole `supabase/migrations/20261217000059_corre_largada_grupo_seguranca.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Concluir a participação passa a conferir que a pessoa vê a largada (não dá para mover a participação para a largada de outra corrida), e os gatilhos `trg_corre_largada_participante_perfil` e `trg_corre_largada_criador_nome` preenchem o nome e a foto a partir de `corre_usuarios`, ignorando o que vier do app.
55. Cole `supabase/migrations/20261217000060_corre_treinos_todas_combinacoes.sql` e clique em **Run** (no projeto `gchvpknsxvxozbfmsplf` já foi aplicada). Acrescenta **32 treinos de corrida** ao catálogo para cobrir todas as combinações da anamnese (distância de 5 a 42 km, nível, objetivo, fase, intensidade e lesão): longões de base para todos os níveis, longões de meia maratona e de maratona (final e blocos no ritmo da prova, dois ritmos, pausas para hidratar), treinos fortes de base e para provas longas, e opções para iniciante e para quem volta de lesão. Numa simulação, as combinações com poucas opções caíram de 342 para 6 (nenhuma sem opção). Fica com 175 treinos ativos. Não sobrescreve treinos existentes; pode rodar de novo.

> Banco novo: rode 0001 → 0002 → … → 0015, depois do 0019 ao 0060 em ordem (o 0016, o 0017 e o 0018 só servem para o banco que já existia). Se rodar o 0001 de novo, rode os outros depois dele.

Para apagar todos os dados e recomeçar do zero, rode `supabase/corre_reset.sql`. Ele mantém só o administrador geral e não altera nada do assistencia-ml.

> ⚠️ No SQL Editor, cole apenas arquivos **.sql**. Os scripts `.cjs`/`.mjs` são ferramentas do computador e não rodam no Supabase.

### Controle de acesso (`corre_usuarios`)
| Coluna | Significado |
|---|---|
| `email` | e-mail de login, único |
| `full_name` | nome |
| `role` | `athlete` = corredor · `admin` = administrador, que organiza as corridas e vê tudo |
| `ativo` | `false` bloqueia o acesso |
| `user_id` | ligado automaticamente no primeiro login |
| `trocar_senha` | `true` = entrou com senha provisória e precisa criar a própria senha no 1º login |
| `importado_em` | login criado pela importação de planilha (sujeito à desativação automática da corrida) |
| `desativado_auto_em` | desativado pelo prazo da corrida (não pelo gestor) |

- **Administrador geral fixo:** `mapl11@hotmail.com`, que é sempre admin e não pode ser desativado.
- O admin cadastra outros acessos em **Controle de acesso**. A pessoa cria a conta com aquele e-mail e já entra com o papel definido.
- Quem cria conta sozinho pelo app entra como **corredor**.
- **Remover** (lixeira em **Controle de acesso**, com a confirmação "…não volta sozinho") tira a pessoa do Corre+ de vez e **apaga tudo dela** (anamnese, plano, treinos, inscrições, posts, relatos): se for cadastrada ou importada de novo, começa a jornada do zero. Para guardar os dados, use **Desativar**. Se o login é só do Corre+, ele é apagado junto e a pessoa só volta fazendo o **cadastro completo** de novo. Se o login é usado por outro sistema do projeto e precisa ficar, a pessoa vai para `corre_usuarios_removidos`: ao tentar entrar, a tela de login mostra "Seu acesso ao Corre+ foi removido. Para voltar, peça para a organização da corrida cadastrar você de novo." e nada é recriado. Um administrador cadastrar o e-mail de novo (Controle de acesso ou planilha) libera a entrada. O mesmo vale para **Perfil → Excluir minha conta**.
- Só administradores organizam corridas. Corredores veem apenas a área do corredor e o mural da corrida em que estão inscritos.

### Teste de carga (muitos corredores ao mesmo tempo)
O script [supabase/teste-carga/carga.mjs](supabase/teste-carga/carga.mjs) simula o pico do pós-prova: cada corredor de teste abre o app (Início e Treino), salva a corrida da prova, abre o Ranking da prova e o Mural, curte e posta, com pausas como as de uma pessoa. No fim mostra, por operação, quantos pedidos, o tempo de resposta (p50, p95, p99) e os erros, e salva o resultado num JSON.

**Rode só num projeto de teste** (cópia do banco); no de produção, que é dividido com outros apps, o script se recusa. As chaves vêm do token pessoal (`~/.supabase-pat`) e não aparecem na tela.

```bash
node supabase/teste-carga/carga.mjs instalar --projeto <ref de teste>          # migrations 0001–0015 e 0019 em diante
node supabase/teste-carga/carga.mjs preparar --projeto <ref de teste> --usuarios 700
node supabase/teste-carga/carga.mjs rodar    --projeto <ref de teste> --usuarios 700 --minutos 10 --subida 2
node supabase/teste-carga/carga.mjs limpar   --projeto <ref de teste>
```

Use no projeto de teste o mesmo tamanho de servidor (compute) da produção, para o resultado valer. Como referência, uma tela abre bem com p95 abaixo de 1 s e erros perto de 0%.

## 2. Rodar o app

```bash
cd mobile
npm install               # o Supabase de testes já vem configurado em src/lib/supabase.ts
                          # (.env só se quiser apontar para outro projeto — veja .env.example)
npx expo start            # leia o QR code com o app Expo Go
```

## Fluxo de trabalho (mudança → versão nova)

Como uma mudança sai do código e chega no celular dos corredores:

```mermaid
flowchart LR
  A[Mudança no app<br/>mobile/src] --> C[tsc e lint<br/>em mobile/]
  M[Mudança no banco<br/>migration corre_*] --> N[Rodar o SQL<br/>no Supabase] --> C
  C --> T[Testar no Corre+ Dev<br/>push no ramo dev]
  T --> D[Commit no main]
  D --> E{Gerar versão?}
  E -- não --> F[Fica no main<br/>entra na próxima versão]
  E -- sim --> G[Subir a versão<br/>app.json + desktop/package.json]
  G --> H[Push no main]
  H --> I[Gerar versão<br/>Android · iOS · Windows]
  I --> J[Release vX.Y.Z<br/>APK · IPA · .exe]
  J --> K[Aviso de nova versão<br/>no Início do app]
  I -- com os secrets das lojas --> L[Google Play: Teste interno<br/>App Store: TestFlight]
```

1. **Código do app** em `mobile/src` (telas em `src/app`, componentes em `src/components`, regras em `src/lib`). Textos novos na tela entram em português no código e ganham a tradução em `src/i18n/en.ts`.
2. **Banco**: toda mudança vira uma migration nova em `supabase/migrations`, com o nome `AAAAMMDD0000NN_corre_<assunto>.sql` e o próximo número da sequência (a última é a 0060). Só se mexe em objetos `corre_*`: nada de `estoque_*`, `assistencia_*`, e-mails e modelos do Auth ou remetente. Rode o SQL no projeto `gchvpknsxvxozbfmsplf` e acrescente o passo na seção 1, atualizando o "do 0019 ao 00NN".
3. **Conferir**: `npx tsc --noEmit` e `npx expo lint` em `mobile/` têm de passar sem erros (o lint segue as regras do React Compiler: nada de `Date.now()` nem leitura de ref durante a renderização).
4. **Testar no Corre+ Dev** (opcional, recomendado): envie a mudança para o ramo `dev` (`git push origin HEAD:refs/heads/dev`). O workflow **Gerar versão** gera o Corre+ Dev e publica na Release de pré-lançamento `dev` (veja "Duas versões" na seção 3).
5. **Commit no `main`**. Sem mudar a versão, nenhum build oficial roda: a mudança espera a próxima versão.
6. **Versão nova**: suba `expo.version` em `mobile/app.json` e `version` em `desktop/package.json` (o mesmo número), faça o commit e o push no `main`. O workflow gera os três instaladores, cria a tag e publica a Release (veja a seção 3). **Não crie a tag à mão.**
7. **Build em andamento**: no `main`, nenhum push cancela o build que estiver rodando. Push sem versão nova (código, docs) só roda as verificações; push com versão nova gera a sua Release, mesmo que o build da anterior ainda não tenha acabado. No `dev`, o push mais novo cancela o build anterior do Corre+ Dev. Enquanto o build de uma versão nova roda, evite push que mexa no `build.yml`: ele geraria a mesma versão de novo.
8. **Acompanhar**: a página *Actions → Gerar versão (APK, IPA e Windows)* mostra o andamento; os arquivos saem em *Releases → vX.Y.Z*. Um build leva uns 15 a 20 minutos (Android ~13, iOS ~15, Windows ~3, em paralelo).
9. **Chegar ao corredor**: o Início avisa da versão nova (componente `NovaVersao`). No Android, o APK novo instala por cima do anterior.
10. **README e manual**: recurso novo ou mudança de comportamento entra no "Fluxo do app" abaixo, em [docs/JORNADA-DO-CORREDOR.md](docs/JORNADA-DO-CORREDOR.md) e no [manual de uso](docs/MANUAL-DE-USO.md).

## 3. Gerar a versão pelo GitHub Actions (APK, IPA e Windows)

Há **um workflow só**: `.github/workflows/build.yml`, **Gerar versão (APK, IPA e Windows)**. Ele roda as verificações (TypeScript e lint) em todo push e pull request e gera os instaladores completos, com o app inteiro dentro, que funcionam sozinhos:

- **versão nova no `main`** (mudou `mobile/app.json`): APK, IPA e Windows em paralelo, e a Release `vX.Y.Z`;
- **push no ramo `dev`** que mexa em `mobile/`: o Corre+ Dev (APK e IPA) na Release `dev`;
- **Actions → Run workflow**: sem marcar nada, completa a versão atual; marcando **teste**, gera tudo numa Release de teste.

Os arquivos:

- Android: `correplus-<versão>.apk`
- iOS: `correplus-<versão>-unsigned.ipa`, ou `correplus-<versão>.ipa` se houver os secrets IOS_*
- Windows: `correplus-<versão>-windows-setup.exe`

O workflow segue o mesmo modelo do `assistencia-ml` e funciona **sem configurar nenhum secret**:

| Plataforma | Sem secrets | Com secrets |
|---|---|---|
| Android | APK assinado com a chave de debug, que instala em qualquer Android | APK assinado com a sua keystore (`ANDROID_*`) |
| iOS | IPA **sem assinatura**, para instalar com Sideloadly ou AltStore | IPA assinado (`IOS_*`) |

O `versionCode` (Android) e o `buildNumber` (iOS) saem do número da versão: (maior × 1.000.000 + menor × 1.000 + correção) × 1000 + os 3 últimos dígitos da execução (a 1.0.100 da execução 35 vira 1000100035; cabe até a versão 2.099.x). Assim cada versão nova instala por cima da anterior, mesmo se a contagem das execuções recomeçar. Até a 1.0.100 eles eram só o número da execução: quando o `build.yml` novo recomeçou do 1, os APKs 1.0.81 a 1.0.100 saíram com número menor que o do 1.0.80 (execução 122 do workflow antigo), e o Android recusava instalar por cima (baixava, começava a instalar e parava). A partir da 1.0.101 o número volta a ficar acima de todos.

### Android (compilado no próprio GitHub, sem conta Expo)
1. No fim da execução, baixe o APK em **Artifacts**. Ele vem dentro de um .zip.
2. Passe o `.apk` para o celular e abra. O Android vai pedir para permitir *instalar apps desconhecidos*.

**Keystore própria (opcional).** Use para distribuir ou para a Play Store. Gere a keystore uma vez e guarde o arquivo e as senhas:
```bash
keytool -genkeypair -v -storetype PKCS12 -keystore release.keystore -alias streetrunning -keyalg RSA -keysize 2048 -validity 10000
```
Em PowerShell, converta para base64 com `[Convert]::ToBase64String([IO.File]::ReadAllBytes("release.keystore"))`. Depois crie estes secrets:

| Secret | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | a keystore em base64 |
| `ANDROID_KEYSTORE_PASSWORD` | senha da keystore |
| `ANDROID_KEY_ALIAS` | alias (ex.: `streetrunning`) |
| `ANDROID_KEY_PASSWORD` | senha da chave |

**O APK fica em "Instalando…" e não instala:**
1. Extraia o `.apk` do `.zip`.
2. Desinstale qualquer versão anterior assinada com outra chave.
3. Se o Play Protect bloquear, toque em *Mais detalhes → Instalar mesmo assim*.
4. Se ainda não instalar, instale pelo PC com `adb install arquivo.apk`.

**Outro projeto Supabase:** altere `DEFAULT_URL` e `DEFAULT_ANON_KEY` em `mobile/src/lib/supabase.ts`.

### iPhone (compilado no macOS do GitHub, sem EAS)
No fim da execução, o IPA fica na Release.

O job **iOS (IPA)** roda na imagem **`macos-26-intel`** (Mac Intel, Xcode 26.6; o Xcode até 26.3 da `macos-15` não compila o Expo 58) e leva uns 45 a 50 minutos, com limite de 80. Ele já rodou na `macos-26` (Apple Silicon, uns 15 a 20 minutos), mas o GitHub vive sem capacidade nessa fila: o job ficava 15 minutos sem Mac ("The job was not acquired by Runner… capacity constraints… macOS arm64"), saía cancelado e a execução inteira terminava como **falha**, mesmo com o IPA saindo na nova tentativa (v1.0.89 e v1.0.94 a v1.0.98). Na fila Intel o Mac chega na hora. Se não der certo (travou, estourou o tempo ou o GitHub não entregou o Mac), o job **iOS (IPA) - nova tentativa** roda **uma vez** na **`macos-26`** (Apple Silicon, mesmo Xcode, outra fila de máquinas), e a Release publica o IPA de qualquer uma das duas. A nova tentativa roda mesmo quando o GitHub marca o job do Mac como cancelado por falta de máquina; por isso, se você cancelar o build inteiro enquanto o iOS roda, a nova tentativa ainda começa e precisa ser cancelada também. Os passos do iOS são escritos uma vez só no `build.yml` (âncora YAML `&ios_steps`) e reaproveitados na nova tentativa e no envio ao TestFlight.

**Sem certificados (padrão, grátis).** O workflow gera um IPA **sem assinatura**, que você instala com seu Apple ID comum:
1. Instale o [Sideloadly](https://sideloadly.io) no PC (Windows ou Mac) e o iTunes ou os drivers da Apple.
2. Conecte o iPhone por cabo, arraste o `.ipa` para o Sideloadly, entre com seu Apple ID e clique em *Start*.
3. No iPhone:
   - em **Ajustes → Geral → VPN e Gerenciamento de Dispositivos**, confie no seu Apple ID;
   - ative **Ajustes → Privacidade e Segurança → Modo de Desenvolvedor** (iOS 16+).
4. Com Apple ID gratuito, o app **expira em 7 dias** e o limite é de 3 apps por vez. Para continuar usando, reinstale pelo Sideloadly ou use o AltStore, que renova sozinho.

**Com conta Apple Developer (IPA assinado, sem expirar em 7 dias).** Crie estes secrets no GitHub. O workflow passa a gerar o IPA assinado (*ad-hoc*) automaticamente.

| Secret | Conteúdo |
|---|---|
| `IOS_P12_BASE64` | certificado de distribuição/desenvolvimento `.p12` em base64 |
| `IOS_P12_PASSWORD` | senha do `.p12` |
| `IOS_PROVISION_PROFILE_BASE64` | perfil **Ad Hoc** `.mobileprovision` do bundle `com.streetrunning.app` (com os UDIDs dos iPhones), em base64 |
| `IOS_TEAM_ID` | Team ID da conta Apple |

Para gerar o base64 no PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.p12")) | Set-Clipboard`.

**Sem instalar nada:** o **Expo Go** (seção 2) também roda o app no iPhone. Com `npx expo start`, aperte `s` para entrar no modo Expo Go.

### Desktop (Windows)
O job **Desktop (Windows)** gera o `correplus-<versão>-windows-setup.exe`. Ele empacota a versão web do app (`expo export -p web`) num app Electron (pasta `desktop/`). Com a janela larga (a partir de 900 px), o app usa o **modelo desktop**: menu fixo do lado esquerdo, conteúdo centralizado e login numa coluna. No celular o layout não muda.

**Largura das telas:** gráficos, artes do post e do acumulado, carrossel de patrocinadores e mapa do percurso usam a largura da **área de conteúdo** (hook `useLarguraConteudo`): no computador, a janela menos o menu lateral (até 1100 px, com margem de 32 px); no celular, a tela menos 16 px de cada lado. Não use a largura da janela inteira, senão o conteúdo passa por baixo do menu. Textos ao lado de botões levam `flex: 1` ou `flexShrink: 1`, e números grandes usam `adjustsFontSizeToFit`, para caber em celulares de 320 px.

Para gerar no seu PC: `cd desktop && npm install && npm run web && npm run dist`.

### Release
Toda execução publica uma **GitHub Release** com o APK, o IPA e o instalador do Windows para baixar direto, sem .zip. Quando a versão do `mobile/app.json` muda na `main`, o build roda sozinho e publica a versão oficial `vX.Y.Z` (a tag é criada pelo próprio workflow). Pelo botão **Run workflow** com **teste** marcado, sai como pré-lançamento `build-<número>`. Um build novo no `main` não cancela o que ainda estiver rodando.

**Completar uma versão:** às vezes o GitHub não entrega a máquina macOS ("The job was not acquired by Runner"). O workflow tenta o iOS de novo uma vez (Mac Apple Silicon `macos-26`). A Release sai com o que deu certo. Se faltar algum instalador, rode o workflow de novo (**Actions → Gerar versão → Run workflow**, sem marcar nada): como a versão já saiu, ele gera **só o que falta** (APK, IPA ou `.exe`) e acrescenta na mesma Release, sem versão nova. Ele também roda sozinho quando o `build.yml` muda na `main`. Marcando **teste**, gera tudo numa Release de teste `build-<número>`.

**Tempo de build:** a compilação nativa usa cache (ccache no Android e no iOS, cache do Gradle) e o APK leva só arm64 e arm 32 bits (sem x86_64, que é de emulador). O cache só é compartilhado a partir da `main`, por isso o build roda nela e não na tag. A primeira versão depois de limpar o cache compila tudo; as seguintes só o que mudou. No Mac, o ccache vem **pronto** (binário oficial, `install: binary` da `ccache-action`, conferido pelo sha256), sem Homebrew: pelo Homebrew ele travou mais de 40 minutos na v1.0.80 e, no Mac Intel, instalava e atualizava 28 dependências, estourava o limite de 5 minutos e o app compilava do zero (uns 35 minutos) sem nunca salvar o cache (v1.0.94 a v1.0.98). A instalação continua com limite de 5 minutos e, se falhar, o build segue sem cache. Os downloads do CocoaPods (inclusive o React Native já compilado, `React-Core-prebuilt`) também ficam em cache (`~/Library/Caches/CocoaPods`), e o `xcodebuild` do iOS não gera o índice de código (`COMPILER_INDEX_STORE_ENABLE=NO`) nem, no IPA sem assinatura, o dSYM (`DEBUG_INFORMATION_FORMAT=dwarf`): nenhum dos dois é usado no IPA da Release.

**Gerar uma versão nova:**
1. Rode `npx tsc --noEmit` e `npx expo lint` em `mobile/` (os dois devem passar sem erros).
2. Suba a versão em `mobile/app.json` (`expo.version`) e em `desktop/package.json` (`version`).
3. Faça o commit e envie o `main`. A versão nova no `app.json` dispara o "Gerar versão", que cria a tag `vX.Y.Z` e a Release. **Não envie a tag à mão**: com a tag já existente, o build entende que a versão já foi gerada e não roda.
4. O app avisa os corredores da versão nova pela Release mais recente (componente `NovaVersao`).

### Duas versões: Corre+ Dev (para testar) e Corre+ oficial (lojas)

São dois apps que instalam **lado a lado** no mesmo celular. O [app.config.ts](mobile/app.config.ts) monta um ou outro pela variável `APP_VARIANT`:

| | **Corre+ Dev** | **Corre+** (oficial) |
|---|---|---|
| Identificador | `com.streetrunning.app.dev` | `com.streetrunning.app` |
| Nome e ícone | "Corre+ Dev", ícone com a faixa laranja **DEV** | "Corre+" |
| Banco | o mesmo do oficial (o que se faz no Dev aparece para os corredores) | o de sempre |
| Workflow | **Gerar versão** (`build.yml`), ramo `dev` | **Gerar versão** (`build.yml`), ramo `main` |
| Quando gera | a cada push no ramo `dev` que mexa em `mobile/`, ou **Run workflow** escolhendo o ramo `dev` | quando a versão sobe no `main` |
| Onde sai | Release de pré-lançamento `dev` (só a mais recente; a anterior é trocada): `correplus-dev-<versão>-build<n>.apk` e `-unsigned.ipa` | Release `vX.Y.Z` e, com os secrets, as lojas |
| Aviso de versão nova | não mostra (o Dev se atualiza pelo ramo `dev`) | mostra |

**Testar uma mudança:** `git push origin HEAD:refs/heads/dev` (ou trabalhe no ramo `dev` e envie). Em uns 25 minutos o **Corre+ Dev** novo está na Release `dev`: no Android, baixe o `.apk` e instale; no iPhone, use o Sideloadly. Ficou bom: junte no `main` e suba a versão. O Corre+ Dev sempre sai sem assinatura no iPhone e com a chave de debug no Android (os certificados são só do oficial).

#### Publicar nas lojas (Google Play e App Store)

O build oficial envia sozinho às lojas **em toda versão nova** (nunca no "teste" nem ao completar uma versão), cada loja só quando os secrets dela existem. O resumo do job **Versão** mostra "Lojas: Google Play=configurado/sem secrets · App Store=…".

**Google Play** (conta do Play Console: US$ 25, pagamento único):
1. Crie a keystore e os secrets `ANDROID_*` (seção Android acima). **Guarde a keystore e as senhas**: sem elas não dá para atualizar o app na loja.
2. No Play Console, crie o app "Corre+" com o pacote `com.streetrunning.app` e ative a assinatura de apps do Google Play.
3. A **primeira** versão o Google exige enviar à mão: gere uma versão (com os secrets `ANDROID_*` a Release passa a ter o `correplus-<versão>.aab`) e envie esse `.aab` em **Teste → Teste interno → Criar versão**.
4. Para os envios automáticos: no Google Cloud, crie uma conta de serviço, gere a chave JSON e, no Play Console, em **Usuários e permissões**, convide o e-mail dessa conta com permissão de lançar versões. Cadastre o JSON inteiro no secret `PLAY_SERVICE_ACCOUNT_JSON`.
5. A partir daí, cada versão nova entra sozinha no **Teste interno**. Enquanto o app não foi publicado, ela entra como **rascunho**; depois da primeira publicação, crie a variável do repositório `PLAY_RELEASE_STATUS` = `completed` (Settings → Secrets and variables → Actions → Variables) para ela já sair liberada para os testadores. Para os corredores, promova a versão para **Produção** no Play Console.

**App Store** (Apple Developer Program: US$ 99 por ano):
1. No [developer.apple.com](https://developer.apple.com), registre o identificador `com.streetrunning.app` e crie o certificado **Apple Distribution** (exporte o `.p12` com senha).
2. Crie o perfil de provisionamento **App Store** para esse identificador e baixe o `.mobileprovision`.
3. No [App Store Connect](https://appstoreconnect.apple.com), crie o app "Corre+" com esse identificador e, em **Usuários e acesso → Integrações → API do App Store Connect**, gere uma chave com acesso **App Manager** (baixe o `.p8`; ele só pode ser baixado uma vez).
4. Cadastre os secrets:

| Secret | Conteúdo |
|---|---|
| `IOS_P12_BASE64` / `IOS_P12_PASSWORD` | o certificado Apple Distribution `.p12` em base64 e a senha (os mesmos da seção iPhone) |
| `IOS_TEAM_ID` | Team ID da conta Apple |
| `IOS_APPSTORE_PROFILE_BASE64` | o perfil **App Store** `.mobileprovision` em base64 |
| `ASC_KEY_ID` | o Key ID da chave da API |
| `ASC_ISSUER_ID` | o Issuer ID (aparece no topo da página das chaves) |
| `ASC_KEY_P8` | o conteúdo do arquivo `.p8` (abra no Bloco de Notas e copie tudo) |

5. A partir daí, cada versão nova roda também o job **iOS (App Store / TestFlight)**: compila assinado com o perfil App Store e envia ao App Store Connect. Em uns 15 minutos o build aparece no **TestFlight**; para os corredores, envie para revisão da Apple e publique.

**Nas duas lojas** é preciso ainda: política de privacidade (link de uma página), descrição, capturas de tela, ícone, classificação etária e o questionário de dados coletados (o app usa localização, câmera e fotos, e guarda dados de saúde da anamnese). O app já tem a exclusão de conta pelo próprio usuário, que as lojas exigem.

### Verificações (lint e tipos)
O job **Verificações (lint e tipos)** do `build.yml` roda `npm run typecheck` e `npm run lint` em todo push (`main` e `dev`) e em pull requests, ao lado do build. Ele só avisa: não impede gerar os instaladores.

### Alternativa: EAS Build (nuvem da Expo)
O script `npm run setup:ios` / `setup:android`, em `mobile/`, gera os builds pela EAS, com login na Expo e na Apple. Ele é opcional e o workflow não depende dele.

## E-mail de boas-vindas (opcional)

Quando o gestor associa um corredor a uma corrida, o app chama a Edge Function `st-boas-vindas`, que envia um e-mail com o logo, o nome, as cores, a data e o local da corrida. Sem configurar, a associação funciona normalmente e o app só avisa que o e-mail não saiu.

A mesma função faz a **importação por planilha**: cria o login com senha provisória (service role), associa à corrida com as permissões do gestor e manda o e-mail com o bloco **Seu acesso ao app** (e-mail e senha provisória). Ela também lê o `.xlsx` (`xlsx.ts`, sem biblioteca externa), porque o app não tem leitor de Excel. No projeto atual o envio é por **SMTP** (segredos `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`).

1. Crie uma conta grátis em [resend.com](https://resend.com), adicione e verifique o **seu domínio** (ex.: `streetrunning.com.br`) e crie uma **API key**.
   Sem domínio verificado, o Resend só envia para o e-mail da própria conta (bom para testar).
2. No Supabase, em **Edge Functions → Secrets**, cadastre:
   - `RESEND_API_KEY` = a chave do Resend
   - `EMAIL_FROM` = o remetente no domínio verificado (ex.: `corridas@streetrunning.com.br`)
3. Em **Edge Functions → Deploy a new function → Via editor**, use o nome `st-boas-vindas` e cole os arquivos de `supabase/functions/st-boas-vindas/` (`index.ts`, `template.ts` e `xlsx.ts`).
   Ou pelo terminal: `npx supabase login` e depois `npx supabase functions deploy st-boas-vindas --project-ref gchvpknsxvxozbfmsplf`.
4. Associe um corredor em **Admin → Corredores da corrida**. O alerta confirma se o e-mail foi enviado.

## Plano de treino pela IA (opcional)

No fim da anamnese (etapa **Revisão**), o corredor escolhe como montar o plano:

- **Montado pela IA**: a Edge Function `corre-plano-ia` envia as respostas da anamnese (incluindo o campo livre **"Algo mais que seu treinador deve saber?"**) para a IA Claude, da Anthropic. Ela monta o plano até o dia da prova, e o plano é conferido e gravado com as mesmas regras do automático (corrida liberada e triagem de saúde liberada). Leva alguns minutos: o app mostra o andamento, e se a pessoa sair da tela o plano aparece na aba **Treino** quando ficar pronto. O plano aparece com o treinador **"Treinador IA Corre+"**.
- **Automático**: o gerador do app, na hora, como antes.

Enquanto a chave da IA não estiver configurada, a opção aparece como **"Montado pela IA · em breve"** e o app usa o automático. Se a IA falhar (sem créditos, fora do ar…), o app explica o motivo e oferece o plano automático na hora.

**Para ativar** (depois de contratar o pacote):
1. Crie a conta em **console.anthropic.com**, adicione créditos em **Billing** e crie uma chave em **API Keys**.
2. Rode a migração `20261212000029_corre_plano_ia.sql` (passo 23 acima).
3. Supabase → **Edge Functions → Secrets**: crie `ANTHROPIC_API_KEY` com a chave. Opcionais: `CORRE_IA_MODELO` (padrão `claude-opus-5-5`) e `CORRE_IA_ESFORCO` (`low`, `medium` ou `high`; padrão `medium`).
4. Publique a função: `npx supabase functions deploy corre-plano-ia --project-ref gchvpknsxvxozbfmsplf`.

Não precisa publicar uma versão nova do app para ligar ou desligar a IA: o app pergunta à função se a chave existe.

## Sobre a postagem no Instagram

O app gera a arte no formato Stories (1080×1920). Ela traz foto, distância, tempo, pace e o gráfico da evolução, que acumula o histórico de treinos até a data da prova. A legenda com as hashtags da corrida é **copiada automaticamente**. Depois, o compartilhamento nativo abre o Instagram com a imagem pronta, ou a imagem é salva na galeria.

Se a corrida tiver patrocinadores, a arte ganha a faixa **PATROCÍNIO** com o logo e o @ do Instagram de cada marca (campo **Instagram** no cadastro do patrocinador), e a legenda ganha a linha "Patrocínio: @marca1 @marca2".

O Instagram não permite que apps publiquem direto no perfil pessoal de um usuário. A publicação 100% automática só existe na Graph API, para contas Business/Creator, e exige app aprovado pela Meta. O fluxo atual deixa tudo pronto, e o usuário só confirma.

### Publicar direto nos Stories (recomendado)
Com o **Facebook App ID** configurado, o botão vira **Publicar nos Stories**: o app abre o Instagram já no editor de Stories com a arte carregada, e a pessoa só toca em publicar. Funciona com qualquer conta, no iPhone e no Android, sem revisão da Meta.

1. Em [developers.facebook.com](https://developers.facebook.com/apps), crie um app (tipo **Outro → Nenhum/Consumidor**) com qualquer nome, por exemplo "Corre+".
2. Copie o **ID do app** (App ID) que aparece no topo do painel.
3. Coloque em `mobile/app.json` → `expo.extra.facebookAppId` (ex.: `"facebookAppId": "1234567890"`).
4. Gere uma versão nova do app. Sem o App ID, o botão do registro da corrida continua como **Postar no Instagram, WhatsApp ou outro app** (no Acumulado, **Postar no Instagram**), que abre o menu de compartilhar do celular.
