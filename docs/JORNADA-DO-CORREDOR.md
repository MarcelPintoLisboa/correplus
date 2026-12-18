# Jornada do corredor no Corre+

Como um corredor usa o app, do convite até o dia da prova, e onde fica cada passo no código.
As telas estão em `mobile/src/app` (Expo Router: cada arquivo é uma rota).

```
Convite / cadastro → confirma e-mail → login → associado a uma corrida
   → anamnese (obrigatória) → plano de treino pessoal (só corrida, revisto a cada 15 dias)
   → treina (guiado por voz + GPS) → registra → conta se sentiu desconforto → publica (Instagram / mural)
   → acompanha evolução e acumulado → ranking → dia da prova → corrida encerra
```

---

## 1. Entrada no app

| Passo | O que o corredor vê | Código |
|---|---|---|
| Cadastro | Nome, e-mail, telefone e senha. A conta só passa a valer depois de clicar no link do e-mail. | `app/(auth)/signup.tsx` |
| Confirmação | O link do e-mail abre o app em `streetrunning://email-confirmado`. | `app/(auth)/email-confirmado.tsx` |
| Login | E-mail e senha. Depois do primeiro login, pode guardar a entrada com Face ID ou digital. | `app/(auth)/login.tsx` |
| Senha provisória | Quem foi cadastrado pelo organizador entra com uma senha provisória e precisa criar a própria. | `components/ForcePasswordChange.tsx` |
| Importado pela planilha | Recebe o e-mail "Seu acesso ao Corre+" com o e-mail de acesso e a **senha provisória** no corpo. Entra com eles, cria a própria senha e já encontra a corrida da planilha no Início. Quem já tinha login recebe só as boas-vindas. | `app/admin/importar.tsx`, função `st-boas-vindas` |

A cada login, o banco roda `corre_minha_conta`. Essa função:
- confere se o e-mail foi confirmado;
- cria o cadastro em `corre_usuarios` ou liga a conta ao cadastro que o admin já tinha feito pelo e-mail;
- devolve a situação da conta: `ok`, `nao_confirmado`, `desativado` ou `removido`.

**Removido do Corre+** (lixeira em Controle de acesso, `app/admin/users.tsx`, ou Perfil → Excluir minha conta): todos os dados do Corre+ da pessoa são apagados (`corre_apagar_dados_corre`: anamnese, plano, treinos, inscrições, posts, relatos), e quem volta pela importação ou cadastro começa a jornada do zero; **Desativar** é que guarda os dados. Quanto ao login: se o login é só do Corre+, ele é apagado e a pessoa só volta com um cadastro novo. Se o login fica (usado por outro sistema), ela entra em `corre_usuarios_removidos` e `corre_minha_conta` responde `removido`: o app mostra "Seu acesso ao Corre+ foi removido…" na tela de login e sai (`providers/AuthProvider.tsx`), sem recriar o cadastro. Um administrador cadastrar o e-mail de novo tira a pessoa da lista.

## 2. Associação a uma corrida

O corredor só usa o app dentro de uma corrida, e quem associa é o organizador (Admin → Inscrições).

- **Ainda sem corrida:** enquanto o admin não associa a pessoa a uma corrida, ela vê só o Início (boas-vindas, com **Corrida livre**, **Registrar treino** e **Minha evolução**), o registro de treino e a Evolução. As abas Treino, Stories e Corrida (e, no desktop, Ranking, Atualizações, Dicas e Patrocinadores) ficam escondidas (`useSemCorrida` em `providers/EventProvider.tsx`). Os treinos registrados nesse período ficam sem corrida e continuam na Evolução depois. Admin e organizadores veem tudo.
- **Mais de uma corrida:** o corredor escolhe qual está ativa pelo seletor de corrida (`components/RaceSwitcher.tsx`). Planos, treinos, mural e ranking seguem a corrida escolhida.
- **Fim do acesso:** a corrida fecha algumas horas depois da largada, conforme `acesso_horas_apos`. Depois disso, ela vai para "corridas encerradas" (`components/ClosedRaces.tsx`, `lib/raceAccess.ts`).
- **Importação por planilha** (Admin → **Importar corredores**, `app/admin/importar.tsx`, `lib/planilha.ts`): **Baixar modelo da planilha (.xlsx)** gera no próprio app (`lib/modeloXlsx.ts`) o modelo com as abas Corredores e Como preencher, já com a corrida escolhida na linha de exemplo. O organizador escolhe a planilha (.xlsx ou .csv) ou cola as células, com as colunas Nome, E-mail e Corrida (obrigatórias) e Telefone, Instagram e KM (opcionais: podem ficar em branco ou faltar; sem cabeçalho, as colunas são reconhecidas pelo conteúdo). Na conferência, a corrida é casada pelo nome; o KM vincula à distância da corrida com esses km ou, se ela não existir, aparece como **"10K · distância nova"** e a função `st-boas-vindas` cria a distância na corrida (`corre_event_distances`) antes de associar; o que não casou é escolhido na hora. **Importar** associa cada corredor à corrida e manda o **e-mail de boas-vindas** dela: com o acesso e a senha provisória para quem ganhou login novo, só as boas-vindas para quem já tinha login.
- **Boas-vindas pelo WhatsApp** (Admin → corrida → **Corredores da corrida**, `app/admin/registrations.tsx`, `lib/whatsapp.ts`): para quem tem telefone com DDD, o botão **Boas-vindas** (inscritos) ou o ícone do WhatsApp (**Aguardando 1º acesso**) abre a conversa da pessoa com a mensagem pronta (`mensagemBoasVindas`: nome, corrida, distância, dia da prova, como entrar no app, anamnese e treino do dia). Depois de **Associar à corrida**, o alerta oferece **Enviar boas-vindas pelo WhatsApp**. O gestor revisa e envia do WhatsApp dele; nada sai sozinho. **Boas-vindas pelo WhatsApp para todos** (`components/BoasVindasWhatsApp.tsx`) lista todos da corrida com **enviados / faltam / sem telefone** e o botão **Enviar para o próximo**; cada envio grava em `corre_whatsapp_envios` (tipo `boas_vindas`, migração 0053) e a lista marca quem já recebeu. O resultado da importação tem o botão **Enviar boas-vindas pelo WhatsApp (N)** com a mesma lista, só dos importados.
- **Número de peito** (`app/admin/registrations.tsx`, campo **Nº**): o trigger `trg_corre_zz_numero_peito` (migração 0056) dá a toda inscrição sem número um número sorteado livre na corrida (`corre_numero_peito_livre`: 1000–9999, ou 10000–99999 acima de 4000 inscritos); apagar o campo sorteia outro. O índice único por corrida recusa número repetido: o app mostra **Número de peito repetido** e recarrega a lista. O número fica só na gestão: o cartão **Minha inscrição** do corredor (`app/(tabs)/event.tsx`) não mostra mais o nº de peito.
- **Importação: quem já existe** (`st-boas-vindas`, `importarLinha`): a conferência marca cada e-mail como **Novo**, **Já cadastrado** ou **Já está nesta corrida** (consulta `corre_usuarios`, `corre_registrations` e `corre_inscricoes_pendentes`). Na importação, quem já está na base tem telefone, Instagram e (se faltava) nome atualizados e entra na corrida com o e-mail de boas-vindas; quem já estava na corrida só tem os dados e a distância atualizados (status `ja_na_corrida`, sem e-mail repetido).
- **Desativação dos importados:** com **Desativar corredores importados (dias após a corrida)** preenchido em Personalizar corrida (`corre_events.dias_desativar_importados`), o job de hora em hora desativa o corredor importado esse número de dias depois da corrida, se ele não estiver em outra corrida que ainda vale (`corre_desativar_importados_vencidos`). Ao entrar, o app mostra a conta como desativada. Ser associado a uma corrida nova reativa o acesso.

## 3. Anamnese (obrigatória)

Enquanto a anamnese não é respondida, as abas Treino, Evolução, Stories e Corrida ficam com cadeado. O Início mostra só o convite para responder (`components/AnamneseObrigatoria.tsx`).

A anamnese segue as regras do protótipo correplus.com.br/demo.html (`app/anamnese.tsx`, regras em `lib/estrategia.ts`, gravação em `lib/gravarEstrategia.ts`). Até 7 etapas:
Sem distância cadastrada na corrida (`corre_event_distances`), a anamnese não abre: a tela **Cadastre a distância da corrida** pede que a organização cadastre os km antes. No cadastro da distância (Admin → corrida → Distâncias, `app/admin/crud/[resource].tsx` com `features/admin/resources.ts`), a distância nova já abre com a **Data da largada** e a **Hora da largada** iguais às da corrida (`loadDefaults` lê `corre_events.event_date`); o gestor muda se a largada for em outro horário.

1. **Objetivo**: **Qual é o seu próximo passo?** (primeira corrida, retomar, chegar mais longe, chegar mais rápido ou preparar uma prova), a distância (só os km cadastrados na corrida; a da inscrição já vem marcada, também ao refazer: `daInscricao ?? anterior` em `app/anamnese.tsx`) e a meta (completar ou bater um tempo).
2. **Nível de corrida**: some para quem vai à primeira corrida.
3. **Seu ritmo**: corridas por semana nas últimas 4 semanas, treino mais longo, tempo correndo sem caminhar e tempo recente na distância (para quem quer velocidade).
4. **Rotina**: treinos por semana, tempo por treino, **Onde você costuma treinar?** (filtra `locais` do catálogo) e **Como você quer que os treinos sejam?** (Leves, Equilibrados ou Desafiadores). A **maior dificuldade** (etapa Seu ritmo) dá peso 3 no rodízio aos tipos de treino que ajudam nela (`FOCO_DA_DIFICULDADE` em `lib/estrategia.ts`). A pergunta **Prefere treinar por tempo ou por distância?** saiu: `gerarPlanoEstrategia` usa sempre `unidade: 'Indiferente'` (o filtro `unidades` do catálogo aceita os dois) e corridas em km, mesmo com `unit` antigo gravado na anamnese.
5. **Prazo**: data da prova, semanas que faltam e o prazo recomendado (`faixaDeSemanas`); prazo curto mostra o aviso **Prazo mais curto que o recomendado** (`viabilidadePrazo` e `textosPrazoCurto` em `lib/estrategia.ts`): dificilmente completa o plano, quantas semanas a mais seriam precisas (`faixaDeSemanas[0]` − semanas) e quantos treinos por semana caberiam no prazo (`ceil(recomendadas × frequência ÷ semanas)`, ou "nem todos os dias"). Aparece também em **Plano pronto** e na aba Treino (`components/AvisoPrazoPlano.tsx`, contando de `estrategia_em`).
6. **Segurança** (`avaliarSeguranca`): Não → liberado; Sim → marca as situações e responde como está cada uma. Sintoma agora → **Procure atendimento de urgência** (SAMU 192); situação não resolvida → **Confirme com um profissional antes de treinar** e o plano fica bloqueado (`safety_state` diferente de `eligible`).
7. **Revisão**: **Seu ponto de partida**, termo de responsabilidade e **Gerar meu plano**.

Rascunho: a cada resposta ou troca de etapa, `app/anamnese.tsx` guarda `{ data, stage }` no AsyncStorage (`corre:anamnese-rascunho:<usuário>:<corrida>`). Ao abrir de novo, o rascunho (até 30 dias, mesma `VERSAO_ESTRATEGIA`) vale por cima das respostas anteriores, e a distância só fica se ainda estiver cadastrada na corrida. O rascunho é apagado quando a anamnese é gravada. A volta do app ao primeiro plano recarrega a corrida (`EventProvider`), mas as respostas só são carregadas uma vez por pessoa e corrida, então nada é zerado.

Ao gerar, a anamnese é gravada em `corre_anamneses` (com `estrategia_em`) e `gerarPlanoEstrategia` monta o plano (quem já corre 11 min ou mais sem parar recebe um plano pelos km da prova, em vez da progressão com caminhada do protótipo: `perfilDaDistancia` dá o longão alvo, a fração dos treinos leves e as semanas de polimento; o **Longão em ritmo de conversa** cresce 1 km por semana até 10 km e 2 km acima, com semana 20% menor a cada 4 e polimento de 1 a 3 semanas, e pode passar do tempo por treino até 1,5× acima de 5 km e 2× acima de 10 km; as outras sessões são **Corrida leve contínua**): **só treinos de corrida** (aquecimento, corrida por tempo ou distância, caminhada nas fases de adaptação, volta à calma), nos dias que cabem na rotina, de hoje até o **dia da prova**, que fecha com a corrida da distância. Sem plano pessoal, ele é criado (`corre_salvar_plano_pessoal`); com plano, os treinos de hoje em diante são trocados e os anteriores ficam (`corre_reajustar_plano_pessoal`). Com Equilibrados ou Desafiadores, parte das sessões vira treino do catálogo (`corre_treinos_catalogo`, carregado por `carregarCatalogo` em `lib/treinosCatalogo.ts` e montado em `lib/treinosEstrategia.ts`): 1 treino forte por semana (Equilibrados) ou até 2 e longão com variação toda semana (Desafiadores, com treinos exclusivos `progressoes = {Desafiadora}`). Só depois que o corredor corre uns 12 min sem parar, nunca nos 4 dias antes da prova, e com uma semana mais leve a cada 4. Antes de gerar, `carregarEvolucao` (`lib/reajustePlano.ts`) lê as corridas, o plano pessoal e os checks e `resumirEvolucao` (`lib/evolucaoCorredor.ts`) resume as últimas 6 semanas: maior corrida, ritmo típico, previsão para a prova (Riegel), adesão ao plano nas últimas 4 semanas e faltas; com 2 corridas ou mais, isso entra em `gerarPlanoEstrategia` (ponto de partida, ritmos sem tempo recente e longão mais lento com adesão abaixo de 60%). A tela **Plano pronto** mostra semanas, sessões, treinos fortes, até onde o longão chega, as semanas de polimento, as corridas consideradas e os avisos; com a segurança bloqueando, aparece **Respostas salvas**. O fortalecimento saiu do plano, inclusive dos planos antigos (filtrado em `planFor`, `lib/api.ts`).

O resultado é um **plano de treino pessoal**, semana a semana, até o dia da prova.

### 3a. Rever a estratégia a cada 15 dias

`components/RevisarEstrategia.tsx`, no Início e na aba Treino: 15 dias depois de `estrategia_em` (ou do último **Agora não**, `estrategia_aviso_dispensado_em`), aparece **Hora de rever sua estratégia**. **Refazer** abre a anamnese com as respostas anteriores marcadas; **Agora não** esconde o cartão por mais 15 dias. Ao gerar de novo, `app/anamnese.tsx` lê antes os treinos de hoje até a prova do plano atual (`carregarPlanoFuturo`, `lib/comparacaoPlano.ts`) e, depois de gravar, `compararPlanos` monta o cartão **O que mudou no seu plano** (`components/MudancasDoPlano.tsx`) na tela **Plano pronto**: treinos que mudaram, **VOCÊ MUDOU** (as linhas de `linhasEstrategia` diferentes, sem termo e observações) e **ANTES → AGORA** (treinos por semana, km por semana, maior longão, treinos fortes). Em `gerarPlanoEstrategia`, toda resposta pesa: `rodagem` (corridas por semana) no ponto de partida, `ritmoDoNivel` e `calmaDoObjetivo` (Retomar) no passo do longão, `longaoAlvo` +10% com **Aumentar a distância**, `fracaoLeve` pelo tempo por treino; o longão sobe nesse passo e se mantém no pico até o polimento. A qualquer hora, o botão **Refazer anamnese** do Início (abaixo do cartão de progresso) e a linha **Refazer** da aba Treino (`components/AnamneseCard.tsx`) abrem a mesma tela. O corredor tem um plano pessoal só (`corre_training_plans` com `user_id`); refazer troca os treinos de hoje em diante desse plano (`lib/gravarEstrategia.ts`). Os planos não entram em **Atualizações da corrida** (migração 0052).

### 3b. Faltou aos treinos: reajuste do plano

`components/ReajustarPlano.tsx`, no Início e na aba Treino (só plano pessoal): `resumirEvolucao` conta os treinos atrasados (`treinoAtrasado`) de semanas que acabaram nas últimas 3 semanas e depois de `ajustado_em`. Com 2 ou mais (`FALTAS_PARA_REAJUSTE`), aparece **Seu plano precisa de reajuste** ("Você deixou de fazer N treinos nas últimas 3 semanas…"). **Reajustar meu plano** chama `reajustarPlanoPorFaltas` (`lib/reajustePlano.ts`): lê as respostas de `corre_anamneses`, o catálogo e a evolução, gera o plano de novo e grava com `gravarPlanoEstrategia(..., motivo)` ("Plano reajustado pelas faltas em …": troca só os treinos de hoje em diante). Aparece **Plano reajustado**, com `textosPrazoCurto` quando `viabilidadePrazo` acusa prazo curto, e **Fechar**. **Agora não** guarda no AsyncStorage (`corre:reajuste-dispensado:<plano>`) o número de faltas; o cartão volta com uma falta a mais. Sem anamnese da estratégia liberada, o erro pede para refazer e o botão vira **Refazer** (abre `/anamnese`).

### 3c. Lembrete de saudades

`lib/saudades.ts`, chamado em `app/(tabs)/_layout.tsx` sempre que o app volta para a frente: agenda três notificações locais (canal `corre-lembretes`) para 3, 7 e 14 dias sem abrir o app (**Estamos com saudades! 🏃**, **Seu plano sente a sua falta**, **Bora voltar a correr?**), com o nome da corrida. Abrir o app reagenda; sair da conta cancela (`providers/AuthProvider.tsx`).

## Ajuste de carga pela organização

- **Ajustar a carga do plano** (`components/AjusteCargaPlano.tsx`, dentro de `app/admin/anamnese.tsx` quando a triagem está liberada): mostra a carga dos próximos 7 dias e até a prova, as opções −30%, −15%, +10% e +20%, a chave **Trocar os treinos fortes por corrida leve** e o motivo. **Aplicar ajuste** chama `corre_ajustar_carga_plano` (migração 0054): só sessões de hoje até a véspera da prova, não feitas (sem registro nem check), fora prova, descanso e fortalecimento; repetições ou tempo/distância multiplicados pelo fator; aquecimento e volta à calma iguais. Grava `ajustado_em`/`ajuste_motivo` no plano e uma linha em `corre_ajustes_plano`. Depois oferece **Avisar pelo WhatsApp** com a mensagem pronta. O corredor vê **Plano ajustado em …** no cartão do plano da aba Treino (`app/(tabs)/training.tsx`).
- **Trocar um treino** (`components/TrocarTreinoPlano.tsx`, na mesma tela, abaixo do ajuste de carga): lista as sessões do plano pessoal de hoje até a véspera da prova ainda não feitas (sem check em `corre_treinos_feitos`). Tocar abre **Trocar treino** com as sessões dos planos gerais da corrida (`user_id` nulo, sem a prova, sem repetir o mesmo treino de planos diferentes), com filtro por tipo. **Trocar treino** copia título, tipo, resumo, distância, duração, pace, aquecimento, etapas e instruções de esteira para a sessão do corredor (semana e dia ficam), grava `ajustado_em`/`ajuste_motivo` ("Treino de <dia> trocado por <treino>: motivo") e oferece **Avisar pelo WhatsApp**. **Editar à mão** abre `app/admin/crud/[resource].tsx` (sessions) com o plano pessoal. `corre_generate_training_plans` só refaz os planos gerais, então a troca fica; refazer a anamnese troca o plano inteiro.

## Ajuda do corredor

- **Ajuda** (`app/ajuda.tsx`): só para corredores (`!isAdmin`). Entradas: o ícone **?** **Ajuda** no cabeçalho do Início (`app/(tabs)/index.tsx`) e **Perfil → Ajuda e contato** (`app/profile.tsx`). A pessoa escolhe o assunto, escreve o que aconteceu (mínimo 10 caracteres) e toca em **Enviar e-mail para a equipe**: abre um `mailto:` para **contato@clubecorporesano.com.br** com o assunto "[Corre+] <assunto> · <nome>" e, no corpo, a mensagem seguida dos dados (nome, e-mail, telefone, corrida e distância ativas, versão do app, sistema do aparelho). Sem app de e-mail, copia tudo para a área de transferência.

## 4. Início e plano de treino

- **Início** (`app/(tabs)/index.tsx`):
  - **Cabeçalho**: a marca **Corre+** (`assets/images/logo-wordmark.png`) acima do "Olá, nome"; no tema claro entra a versão de letras escuras e **+** verde, sem fundo (`assets/images/logo-wordmark-claro.png`, fundo transparente). Ícone único de corrida/treino/plano: o nome `corrida` (`components/Icone.tsx` desenha o `run-fast` do MaterialCommunityIcons, um boneco correndo; o `walk` do Ionicons estava andando; todo o app importa `Ionicons` de `@/components/Icone`) na barra de abas (`app/(tabs)/_layout.tsx`), barra lateral do desktop (`components/DesktopSidebar.tsx`), **Corrida livre** (Início e `components/ComecarCorrida.tsx`), `app/livres.tsx`, `steps.ts` (passo corrida), `UpdatesFeed`, `RaceOnboarding`, `AnamneseObrigatoria`, `VerificacaoCorrida`, `GeneratePlansCard`, `admin/resources.ts` e o painel da corrida; `barbell` só em Força/Fortalecimento (`format.ts`, `steps.ts`). O botão **Ver meu plano** do Início, a ação **Plano** da tela do treino e o aviso "Treino não encontrado" do treino guiado também usam `corrida`; `navigate` só indica GPS;
  - **Informações da corrida** no topo (`components/InformacoesCorrida.tsx`): os avisos gerais que o organizador escreveu em Admin → corrida → **Informações para os corredores** (`corre_informacoes`). Aparecem para todos os corredores associados à corrida, os **importantes** em amarelo e primeiro, com **Ver mais** no texto longo, imagem e botão de link opcionais. Somem na data **Mostrar até** ou quando o organizador desliga **Aparecendo no Início**. O bloco recarrega sempre que o Início volta à tela;
  - **Registrar treinos do plano** (`components/RegistrarPlano.tsx`): os treinos sem registro da semana atual e da anterior, cada um com **Registrar** (o registro fica ligado ao treino do plano) e, nos da semana atual, **Iniciar** (treino guiado); embaixo, o registro de um treino fora do plano;
  - **Corrida livre** (`app/guiado/[id].tsx` com o endereço `/guiado/livre`): corrida fora do plano, sem etapas, com GPS, voz a cada km, pace, parciais e o desenho do percurso; no fim, o registro abre preenchido e a corrida conta nos indicadores, no ranking e no acumulado (só não entra no % do plano);
  - **Próximo treino** (`proximoTreino` em `lib/plan.ts`: o primeiro não feito, na ordem, de uma semana que não acabou);
  - contagem até a prova;
  - totais de treinos e km;
  - dicas (sugestões, sem autor);
  - parceiros da prova;
  - atualizações da corrida.
- **Treino** (`app/(tabs)/training.tsx`):
  - o plano por semana;
  - quantos treinos já chegaram e quantos foram feitos.

  Sem dia da semana: cada semana mostra o período e "N treinos nesta semana" e os treinos em ordem, como **Treino 1 de 3** (`scheduleSessions` calcula `ordem`, `totalSemana`, `inicioSemana` e `fimSemana`; `rotuloTreino` e `periodoSemana` em `lib/plan.ts`). Descanso não aparece. Cada sessão aparece num cartão (`components/SessionCard.tsx`); o próximo treino fica em destaque com o botão **Iniciar treino**. O check vale para treinos de semanas que já começaram; semana encerrada sem o treino feito mostra **não feito**. O `day_of_week` continua no banco só como ordem (no Admin: **Ordem na semana**).
- **Sessão** (`app/session/[id].tsx`):
  - etapas do treino (aquecimento, blocos, desaquecimento), ritmo alvo e dicas;
  - atalhos para registrar, ver dicas e ver o plano;
  - **Marcar como feito no plano**, que vale para treinos até 6 dias à frente.

## 5. Treino guiado (voz + GPS)

`app/guiado/[id].tsx`, com a lógica em `lib/guiado.ts` e `lib/gps.ts`.

1. **Treino ao ar livre.** Todo treino é ao ar livre: a tela não pergunta, só mostra o aviso **Treino ao ar livre** (`usarGps = Platform.OS !== 'web'`; no computador não há GPS). Não há mais a chave para desligar o GPS nem a escolha de esteira. A tela do treino (`app/session/[id].tsx`) não tem a chave rua/esteira: cada etapa mostra o ritmo da rua.
2. **GPS.** O app pede a localização e espera a precisão do GPS ficar em 10 m ou menos (3 leituras seguidas, todas ≤ 10 m) e no mínimo 5 s de espera (`ESPERA_MIN_MS` em `app/guiado/[id].tsx`, mesmo se o sinal já estiver bom) para largar sozinho. Na corrida livre, o seletor **Avisar a distância** (`seletorAviso`) aparece também nessa espera. Na espera, `ligarSondaPrecisao` (`lib/gps.ts`) lê o GPS a cada segundo mesmo parado, só para medir a precisão; ela desliga na largada. Basta a permissão "durante o uso": `iniciarGps` liga a tarefa de segundo plano (`startLocationUpdatesAsync`, com o serviço e a notificação fixa no Android e o indicador azul no iPhone) com o app aberto, na largada, e ela continua medindo com o celular bloqueado no bolso. O app não pede mais "o tempo todo" (no Android, `isAndroidBackgroundLocationEnabled: false` em `app.json`). Se a tarefa não ligar, mede só com o app aberto (aviso **GPS só com o app aberto**).
3. **Durante o treino:**
   - a tela mostra a distância percorrida em tempo real, o pace atual e o pace médio;
   - mostra também a etapa atual, com tempo ou distância restante, e o **desenho do percurso**. O mapinha (`TrajetoGrafico` com `aoVivo`, `components/Trajeto.tsx`) já aparece ao abrir a tela e na espera do GPS (`mapinha` em `app/guiado/[id].tsx`): sem pontos, mostra o parque com o ponto "você" no meio e o aviso "O percurso começa a ser desenhado nos primeiros passos."; com os primeiros metros do GPS, o caminho é preenchido em tempo real. A semente do parque (`sementeParque`) é fixada ao abrir a tela, então o parque não muda quando chegam os pontos; o resumo do fim usa a semente do treino salvo (`pontos[0].t`), igual ao histórico e ao post;
   - na largada, a voz diz **só a primeira etapa** (`falaInicio(..., comDepois = false)` em `lib/guiado.ts`; o roteiro do treino inteiro, `falaRoteiro`, saiu);
   - depois, a voz anuncia cada etapa, o que vem a seguir, a metade da etapa, os últimos 100 m ou 10 s e o tempo de cada km;
   - **contra o fantasma** (`lib/fantasma.ts`): `escolherFantasma` pega, entre os treinos com `trajeto` e pelo menos 1 km, o de pace médio mais rápido do mesmo tipo de sessão (plano) ou das corridas livres (sem `session_id`, sem prova); `montarFantasma` transforma o percurso na curva tempo em movimento → metros (as quebras de pausa não contam). O cartão **Correr contra o fantasma** (liga/desliga, guardado em `corre.fantasma` no AsyncStorage) aparece antes de largar e na espera do GPS. A cada km a voz diz `falaFantasma` (à frente, atrás ou lado a lado, < 10 m; atrás e lado a lado terminam com "Acelere para alcançar!" / "Acelere para passar à frente!") e a tela mostra **Você está X m à frente/atrás do fantasma** (`textoFantasma` com `difFantasma`; parado sem pausar, o fantasma segue e a diferença cresce). Depois do fim do treino do fantasma, nada é dito. A prova não tem fantasma;
   - a voz também **incentiva** na metade, nos 3/4 e na reta final do treino inteiro ("Vamos mais um pouco, que já está chegando!").
4. **Controles:**
   - pausar ou continuar;
   - pular a etapa;
   - encerrar;
   - **reiniciar do zero**: pelo botão quando o treino está pausado, ou ao tocar em parar;
   - **tela bloqueada** (`lib/controleBloqueio.ts` e `lib/painelBloqueio/`; `avisarBloqueio` em `app/guiado/[id].tsx`): o **painel do Corre+**, com o layout e as cores da tela da corrida (distância, tempo, pace atual e médio, velocidade atual e média, **Em treino**/**Pausado** e a etapa de `etapaAgora`), atualizado a cada 5 s. iPhone: Live Activity (`painelBloqueio/ios.tsx`, `createLiveActivity`), na tela bloqueada e na Dynamic Island. Android: notificação com layout (`painelBloqueio/android.tsx`, `createCustomNotification`), no canal silencioso da corrida. Botões **Pausar**/**Continuar**, **Próxima etapa** (plano) e **Encerrar** (no iPhone, com os três, só ícones: `labelStyle('iconOnly')`; sem App Group, ex.: Sideloadly com Apple ID gratuito, `grupoLiberado` em `index.ios.ts` volta para a notificação simples), que chegam pelo `addUserInteractionListener` do `expo-widgets` em `despachar` (a mesma ação repetida em menos de 1,5 s conta uma vez). Se o painel não ligar, volta a notificação simples (com **Ouvir status**, `falarStatus`); ela traz os dados do painel em linhas (km e tempo, pace, velocidade, etapa; sem GPS, só o tempo) e é repostada a cada 15 s (no iPhone com `interruptionLevel: 'passive'`, que não acende a tela; a primeira postagem e as mudanças de estado são 'active'). No iPhone cada postagem tira a anterior e entrega uma nova (atualizar a mesma a deixaria na Central de Notificações), e ao bloquear a tela a postagem sai na hora, sem esperar os 15 s (`postadaAberto` em `lib/controleBloqueio.ts`).
5. **Fim:**
   - mostra tempo, distância do GPS, pace médio, o percurso desenhado com as cores do ritmo e as parciais por km;
   - **Fazer de novo** volta ao começo e descarta o resultado não registrado;
   - **Salvar corrida** grava o treino na hora, com a distância (GPS, planejada ou estimada) e o **percurso** do GPS, e abre direto o **Registro da corrida** (seção 7);
   - o percurso vai sempre que o GPS registrou um caminho, mesmo quando a distância veio do plano: é ele que aparece no mapa do post.

O GPS descarta leituras imprecisas e saltos impossíveis. Localização simulada (app de GPS falso) é detectada e a distância não conta.

A distância de cada trecho vem da **velocidade medida pelo GPS** (Doppler) integrada no tempo, conferida com a posição (entre 40% e 120% da linha reta + 2 m). Sem velocidade informada pelo aparelho, vale a posição. O cálculo fica em `lib/gpsFiltro.ts` (classe `FiltroDistancia`, usada por `lib/gps.ts`):
- **Calibração automática da velocidade do GPS**: nos trechos retos de ~50 m (retidão ≥ 97%, precisão ≤ 12 m nas pontas), guarda a razão linha reta ÷ velocidade somada; depois de 6 trechos usa a mediana como fator (entre 0,8 e 1,3) e corrige o que já foi medido aos poucos (no máximo 25% de cada trecho seguinte). Corrige o aparelho cuja velocidade vem sempre baixa (caso real: 12% a menos).
- **GPS perdido**: sem leitura boa por mais de 8 s, vale o maior entre a linha reta e o ritmo do último minuto × o tempo sem sinal (até 5 min), só se chegaram leituras ruins no buraco (`marcarLeituraRuim`, chamado por `gps.ts` nas leituras com precisão pior que 30 m) ou se a linha reta mostra movimento (aí no máximo 1,5× a linha reta). Parado no semáforo sem pausar não recebe leituras (`distanceInterval` de 3 m) e não soma.
- Em simulação, o erro médio ficou entre −2,8% e +0,5% (antes, até −13% com a velocidade do GPS baixa).

## 6. Registro do treino

No fim do treino guiado (do plano ou corrida livre), o caminho é o mesmo: **Salvar corrida** grava o treino com a distância, o tempo e o **percurso do GPS**, e abre direto o **Registro da corrida** (`app/workout/[id].tsx`): a arte do post com a **foto**, os **indicadores**, os **patrocinadores** e o **mapa do traçado**, e os dados da corrida (título, sensação, prova oficial, anotações). **Abrir registro**, no fim da corrida, reabre essa tela. Vale também quando o treino do plano já tinha um registro e foi feito de novo: o novo registro é salvo e o antigo continua.

O formulário manual (`app/workout/new.tsx`, atalho **Registrar** da tela do treino) fica para quem correu sem salvar no fim:

- Distância, tempo e percurso vêm **preenchidos** pelo último treino guiado daquela sessão (até 2 dias), e o corredor pode editar. Com percurso, o formulário mostra o **mapa** ("Percurso do GPS (vai para o post)"), que vai junto para a arte.
- **Origem do treino:**
  - se ninguém editar, o treino fica marcado como medido por GPS (`source = 'gps'`);
  - se editar, passa a contar como registro manual.
- **Campos:** título, foto, sensação e anotações.
- **Fotos menores:** toda imagem enviada passa por `reduzir` em `lib/upload.ts` (expo-image-manipulator): no máximo 1080 px no maior lado (512 px em `avatars/`, 1200 px em `admin/`) e JPEG 75%. Logos PNG do admin continuam PNG. Se a redução falhar, vai a original.
- **Salvar e gerar post** abre direto o **Registro da corrida** (seção 7).

Também dá para registrar sem o treino guiado, digitando os dados do relógio ou de outro app (`app/workout/new.tsx`): pelo atalho **Registrar** de um treino do plano (`app/session/[id].tsx`) ou, com a Evolução vazia, por **Registrar treino à mão**. O botão **+ Treino** do topo da Evolução saiu (`app/(tabs)/results.tsx`).

Um treino já registrado pode ser refeito pela sessão, com **Fazer o treino de novo**. No fim aparece **Salvar corrida**, como na corrida livre; o registro antigo continua salvo.

## 7. Registro da corrida e post

`app/workout/[id].tsx` e a arte em `components/ShareCard.tsx`. Abre direto depois de **Salvar corrida** ou **Salvar e gerar post** (com `fresh=1`: aviso "Corrida salva ✓" e o botão **Concluir** no fim; publicar é opcional).

Ordem da tela (a mesma pelo histórico): arte → **Personalizar a imagem** (recolhível: botões da foto e **O que aparece na arte**) → **Detalhes do treino** (recolhível: Indicadores, Mapa do traçado, legenda) → **Dados da corrida** (sempre à vista: título, como se sentiu, prova oficial, anotações e **Salvar dados da corrida**) → **Publicar** (marcar a corrida, Stories, **Postar no Feed, WhatsApp ou outro app**, galeria, mural) → **Concluir**. As duas seções recolhíveis são o componente `Secao` no fim de `app/workout/[id].tsx` (`abertaImagem`, `abertaDetalhes`), começam fechadas e somem durante o ajuste da foto ou do mapa (`editando`).

- **O que aparece na arte** (`toggles` e `show` em `app/workout/[id].tsx`), dentro de **Personalizar a imagem**, logo abaixo dos botões da foto: liga e desliga cada item da arte e escolhe o gráfico (**Evolução do pace** ou **Km acumulados**).
- **Indicadores:** distância, tempo, pace médio, velocidade média, km mais rápido (do percurso do GPS) e a distância da prova.
- **Patrocinadores:** os da corrida vão sempre na arte (faixa PATROCÍNIO) e na legenda. Não há opção para tirar: `show.sponsors` é forçado a `true` em `app/workout/[id].tsx` e o item saiu de **O que aparece na arte**.
- **Dados da corrida:** título, como se sentiu, prova oficial e anotações, gravados em `corre_workouts` com **Salvar dados da corrida**.
- **Mapa do traçado:** o percurso do GPS com as parciais por km.
- **Como você terminou o treino?** (`components/DesconfortoTreino.tsx`): em treino seu dos últimos 3 dias ainda sem resposta. **Não, estou bem** grava que não houve desconforto e deixa o link **Senti algo: relatar** para trocar a resposta (função `corre_responder_desconforto`, enquanto não foi resolvido); **Sim, senti** (ou **Senti algo: relatar**) abre a tela **O que você sentiu?** (um `Modal` no mesmo componente): onde foi, a intensidade, a descrição e o **telefone para contato** (vem de `corre_usuarios.phone`; obrigatório, com DDD). Peito, tontura ou dor forte mostram o alerta do SAMU 192. **Enviar para a organização** grava em `corre_desconfortos` (com `telefone`, migração 0049) e fecha a tela. Os administradores veem em Admin → **Desconfortos** (`app/admin/desconfortos.tsx`): nome, **Relatado em** (dia e hora), **Corrida**, **Treino** (com dia e hora), locais, intensidade, descrição e **Telefone**; filtros Novos, Resolvidos e Todos, **Ver anamnese**, **Ligar**, **WhatsApp** (abre a conversa com a mensagem pronta: o resumo do relato e a pergunta se a pessoa precisa ajustar o treino ou pode passar mais detalhes; função `abrirWhatsApp`) e **Marcar como resolvido** com a nota do ajuste feito.

- **Arte 9:16:**
  - foto, distância, tempo e pace;
  - gráfico da evolução (pace ou km acumulados);
  - logo da corrida, contagem até a prova e patrocinadores.

  Cada item pode ser ligado ou desligado em **Personalizar a imagem → O que aparece na arte**.
- **Marque a corrida no post** (`components/MarcarCorrida.tsx`): antes dos botões de publicar, um cartão mostra o **@ da comunidade da corrida** (`corre_events.instagram_handle`) com o botão **Copiar**. Ao tocar em publicar (Stories, Feed, Instagram ou salvar na galeria), aparece sempre a mensagem para marcar o @ do Instagram da corrida que vai correr; o @ já vai na legenda copiada. Sem @ cadastrado na corrida, o cartão e a mensagem pedem para marcar o Instagram da corrida pelo nome. Vale também para a arte do Acumulado.
- **Ajustar foto / Mover mapa** (`components/AjusteFoto.tsx`): a tela volta ao topo, a arte encolhe e o resto da tela (Instagram, publicar, personalizar) some enquanto se ajusta (`editando` em `app/workout/[id].tsx`). O painel tem **Cancelar** (restaura o ajuste de antes, guardado em `antesDoAjuste`) e **Salvar** (`salvarLayout`). As áreas de ajuste não têm altura fixa, então o painel da foto não fica por baixo dos outros botões.
- **Remover foto** (`removerFoto` em `app/workout/[id].tsx`): pede confirmação, mostra **Removendo a foto…** com os botões da foto travados, espera a foto que ainda estiver subindo (se a pessoa trocou de foto nesse meio tempo, não remove) e grava `photo_url = null` no treino, com o enquadramento padrão. Só depois de gravar a foto some da tela; se der erro, a foto e o enquadramento ficam como estão e aparece o aviso.
- **Publicar nos Stories:** abre o Instagram direto no editor. Os @ dos patrocinadores e da corrida vão copiados para marcar.
- **Também dá para:**
  - postar no Feed ou em outro app;
  - salvar na galeria (a legenda é copiada);
  - **publicar no mural da corrida**.
- **Percurso:** treinos feitos com GPS mostram o percurso desenhado.

## 8. Evolução e acumulado

- **Evolução** (`app/(tabs)/results.tsx`):
  - totais (km, tempo, treinos, melhor pace, pace médio, mais longo);
  - gráfico de pace, km acumulados ou distância. Tocar num ponto (cada ponto é um dia) destaca o ponto e abre um popup (`components/CorridaDoDiaPopup.tsx`) com as corridas daquele dia: título, horário, distância, tempo, pace, FC média, como se sentiu, anotações e **Ver registro** (abre `/workout/[id]`). Com mais de uma corrida no dia, mostra o total do dia. O toque vale para o ponto mais perto do dedo (`onPonto` em `components/charts.tsx`); fecha no **X** ou tocando fora;
  - histórico de treinos.
- **Acumulado** (`app/acumulado.tsx`, cálculo em `lib/acumulado.ts`, arte em `components/AcumuladoCard.tsx`). Abre pelo botão **Ver e publicar acumulado**.
  - **Período:** últimos 7 dias, últimos 30 dias ou desde o início.
  - **Indicadores:**
    - km total, tempo e treinos;
    - pace médio (ponderado pela distância) e melhor pace (treinos de 1 km ou mais);
    - treino mais longo;
    - dias ativos, maior sequência de dias seguidos e média semanal;
    - elevação, calorias e provas, quando houver.
  - **Arte:** formato Stories (9:16) ou Feed (4:5), com foto opcional.
  - **Publicar:** nos Stories, no Feed ou outro app, na galeria ou no **mural da corrida**. A legenda com o resumo é copiada.

## 9. Comunidade, ranking e corrida

- **Imagens das dicas e dos patrocinadores sem corte**: as imagens das dicas são 16:9 (1280×720), então os cartões usam o mesmo formato (`aspectRatio: 16 / 9` em `app/tips.tsx` e `app/admin/dicas-biblioteca.tsx`; 256×144 no Início, `app/(tabs)/index.tsx`). No `SponsorCarousel` (`components/sponsors.tsx`) o banner ou logo vai inteiro na frente (`contentFit="contain"`) sobre a mesma imagem desfocada (`blurRadius`), com o nome e a oferta embaixo; os logos de `SponsorOfferCard` e `SponsorLogoStrip` usam `contain`.
- **Largada em grupo** (`components/LargadasGrupo.tsx`, no Mural logo abaixo do ranking de postagens, e `lib/largadaGrupo.ts`; tabelas `corre_largadas_grupo` e `corre_largada_participantes`, migração 0058):
  - **Marcar largada**: nome (padrão **Treino junto**), **Dia** e **Hora** (`DateTimeFields`), entre agora e 30 dias; quem marca entra na lista (`marcarLargada`).
  - **Participar** / **Sair** (`participar`, `sair`): guarda nome e foto do perfil na participação e agenda um lembrete local 10 min antes (`agendarLembrete` em `lib/saudades.ts`).
  - Situação (`situacao`): **Começa em…** até 10 min antes; **Começar agora** de 10 min antes a 3 h depois, que abre `/guiado/livre?grupo=<id>`; depois, **Encerrada**. O Mural mostra as próximas e as dos últimos 7 dias.
  - No treino guiado, com `grupo`, o cabeçalho diz "LARGADA EM GRUPO · CORRIDA LIVRE" e, ao **Salvar corrida**, `salvarTreino` grava a participação como concluída (`concluido_em`, `workout_id`, `distancia_km`, `duracao_s`). A largada lista **Completaram (N)** com foto, nome, km e tempo.
  - Apagar: quem marcou ou o administrador (lixeira, com confirmação).
- **Stories, o mural da corrida** (`app/(tabs)/community.tsx`):
  - só quem está na mesma corrida vê;
  - os corredores publicam fotos, treinos e o acumulado, curtem e comentam.
  - carrega 20 publicações por vez (**Ver mais publicações** traz mais 20) e só as curtidas e os comentários desses posts; curtir atualiza na hora, sem recarregar o mural.
- **Ranking** (`app/ranking.tsx`, `components/PostRanking.tsx`):
  - posição pela quantidade de **treinos postados**, no Instagram ou no mural;
  - a função no banco é `corre_ranking_postagens`;
  - posts de acumulado não contam, porque não são de um treino.
- **Corrida** (`app/(tabs)/event.tsx`): informações, percurso e mural da prova.
- **Outras telas:**
  - **Atualizações** (`app/updates.tsx`): o que mudou na corrida;
  - **Dicas** (`app/tips.tsx`): com o aviso de que são sugestões gerais, não orientação médica ou profissional (`components/AvisoSugestao.tsx`); sem nome nem cargo de autor; cada dica mostra a categoria e, se tiver, **Para: <treino>** (só informativo). Admin → corrida → **Dicas** (`app/admin/crud/[resource].tsx`, recurso `tips`) tem no topo **Biblioteca de dicas** (`app/admin/dicas-biblioteca.tsx`): as dicas de `corre_dicas_biblioteca` com **Na corrida** / **Fora da corrida**, **Tirar da corrida** (apaga a cópia em `corre_tips`), **Pôr na corrida** e **Adicionar todas que faltam** (`corre_dicas_da_biblioteca`). Corrida nova recebe as dicas ativas pelo gatilho `trg_corre_zz_dicas_corrida_nova` (migração 0057);
  - **Patrocinadores** (`app/sponsors.tsx`): ofertas, cupons e materiais.
- **Perfil** (`app/profile.tsx`): dados, foto, @ do Instagram (que vai nas artes), senha, biometria, tema e idioma.
  - **Foto**: tocar na foto (selo de câmera) ou em **Colocar foto** / **Trocar foto** → câmera ou galeria → recorte quadrado → envia para `corre_media/<usuário>/avatars/` e grava em `corre_usuarios.avatar_url`. **Remover foto** apaga o link. O `Avatar` (`components/ui.tsx`) mostra as iniciais quando a imagem não carrega.

## 10. Dia da prova e depois

- O plano termina com a sessão **DIA DA PROVA 🏁**.
- **Hoje é dia de prova!** (`components/DiaDaProva.tsx`, no Início e na aba Corrida): Aparece só no dia da prova. **Correr a prova** abre `/guiado/livre?prova=1` (`app/guiado/[id].tsx`): só no dia da prova (`ehDiaDaProva`), vira uma etapa única com os km da distância da inscrição (`active.distance`, "Prova de 10K"), que com GPS termina sozinha ao completar os km; a voz diz a cada km o pace e quanto falta. Salva com `is_race = true` e o título "Prova: <corrida>". O gatilho `trg_corre_resultado_do_treino` (migração 0051) grava o tempo em `corre_resultados_prova` (origem `gps`) quando um treino marcado como prova é salvo no dia da prova; desmarcar "prova" tira esse tempo. Por 30 dias depois, o cartão vira **Resultado da prova**.
- **Ranking da prova** (`app/ranking-prova.tsx`, dados em `lib/rankingProva.ts`): um ranking para cada distância (`corre_ranking_prova`, posição pelo menor tempo dentro da distância), **Seu tempo** com a posição e o compartilhar, e **Informar meu tempo oficial** (`corre_informar_tempo_prova`, origem `oficial`, que o GPS não troca). Abre pela aba Corrida (**Ranking da prova**) e, para quem organiza, pelo Painel e resultados (`?eventId=`).
- Quem organiza vê a lixeira em cada tempo e o cartão **Enviar para os corredores**: **Publicar no mural** (post com os 10 primeiros de cada distância), **Enviar por e-mail a todos** (Edge Function `supabase/functions/corre-ranking-prova`, ranking completo em Cco, lotes de 40) e **Compartilhar no WhatsApp** (`wa.me/?text=`, para o grupo da corrida).
- Depois da largada, a corrida fecha automaticamente no prazo configurado. O agendamento `corre_fechar_corridas` roda a cada hora.
- A corrida passa para "encerradas", e o corredor continua com o histórico dele.

---

### Onde ficam os dados

| O quê | Tabela |
|---|---|
| Cadastro do corredor | `corre_usuarios` |
| Quem foi removido com o login mantido | `corre_usuarios_removidos` |
| Informações da corrida (avisos no Início) | `corre_informacoes` |
| Associação à corrida | `corre_registrations` (`importado_em` = veio da planilha) |
| Anamnese (com `estrategia_em` e `estrategia_aviso_dispensado_em`) | `corre_anamneses` |
| Desconforto depois do treino | `corre_desconfortos` |
| Plano e sessões | `corre_training_plans`, `corre_training_sessions` |
| Check "feito no plano" | `corre_treinos_feitos` |
| Treinos registrados (com `trajeto` do GPS) | `corre_workouts` |
| Mural (posts, curtidas, comentários) | `corre_community_posts`, `corre_community_likes`, `corre_community_comments` |
| Ranking da prova (tempos do dia da prova) | `corre_resultados_prova` |
| Fotos | bucket `corre_media` (Storage) |

Banco: projeto Supabase `gchvpknsxvxozbfmsplf`. A migração está descrita em `supabase/migracao/README.md`.
