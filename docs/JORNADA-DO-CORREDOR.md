# Jornada do corredor no Corre+

Como um corredor usa o app, do convite até o dia da prova, e onde fica cada passo no código.
As telas estão em `mobile/src/app` (Expo Router: cada arquivo é uma rota).

```
Convite / cadastro → confirma e-mail → login → associado a uma corrida
   → anamnese (obrigatória) → plano de treino pessoal
   → treina (guiado por voz + GPS) → registra → publica (Instagram / mural)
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
- devolve a situação da conta: `ok`, `nao_confirmado` ou `desativado`.

## 2. Associação a uma corrida

O corredor só usa o app dentro de uma corrida, e quem associa é o organizador (Admin → Inscrições).

- **Ainda sem corrida:** enquanto o admin não associa a pessoa a uma corrida, ela vê só o Início (boas-vindas, com **Corrida livre**, **Registrar treino** e **Minha evolução**), o registro de treino e a Evolução. As abas Treino, Stories e Corrida (e, no desktop, Ranking, Atualizações, Dicas e Patrocinadores) ficam escondidas (`useSemCorrida` em `providers/EventProvider.tsx`). Os treinos registrados nesse período ficam sem corrida e continuam na Evolução depois. Admin e organizadores veem tudo.
- **Mais de uma corrida:** o corredor escolhe qual está ativa pelo seletor de corrida (`components/RaceSwitcher.tsx`). Planos, treinos, mural e ranking seguem a corrida escolhida.
- **Fim do acesso:** a corrida fecha algumas horas depois da largada, conforme `acesso_horas_apos`. Depois disso, ela vai para "corridas encerradas" (`components/ClosedRaces.tsx`, `lib/raceAccess.ts`).
- **Importação por planilha** (Admin → **Importar corredores**, `app/admin/importar.tsx`, `lib/planilha.ts`): **Baixar modelo da planilha (.xlsx)** gera no próprio app (`lib/modeloXlsx.ts`) o modelo com as abas Corredores e Como preencher, já com a corrida escolhida na linha de exemplo. O organizador escolhe a planilha (.xlsx ou .csv) ou cola as células, com as colunas Nome, E-mail e Corrida (obrigatórias) e Telefone, Instagram e KM (opcionais: podem ficar em branco ou faltar; sem cabeçalho, as colunas são reconhecidas pelo conteúdo). Na conferência, a corrida é casada pelo nome; o KM vincula à distância da corrida com esses km ou, se ela não existir, aparece como **"10K · distância nova"** e a função `st-boas-vindas` cria a distância na corrida (`corre_event_distances`) antes de associar; o que não casou é escolhido na hora. **Importar** associa cada corredor à corrida e manda o **e-mail de boas-vindas** dela: com o acesso e a senha provisória para quem ganhou login novo, só as boas-vindas para quem já tinha login.
- **Desativação dos importados:** com **Desativar corredores importados (dias após a corrida)** preenchido em Personalizar corrida (`corre_events.dias_desativar_importados`), o job de hora em hora desativa o corredor importado esse número de dias depois da corrida, se ele não estiver em outra corrida que ainda vale (`corre_desativar_importados_vencidos`). Ao entrar, o app mostra a conta como desativada. Ser associado a uma corrida nova reativa o acesso.

## 3. Anamnese (obrigatória)

Enquanto a anamnese não é respondida, as abas Treino, Evolução, Stories e Corrida ficam com cadeado. O Início mostra só o convite para responder (`components/AnamneseObrigatoria.tsx`).

A anamnese tem 5 etapas (`app/anamnese.tsx`, `lib/anamnese.ts`):
1. **Objetivo**: distância e meta na prova. As opções de distância são **só as cadastradas naquela corrida** (`corre_event_distances`); a da inscrição já vem marcada, e corrida com uma distância só já vem com ela. O plano usa os km exatos do cadastro (`distanceKm`).
2. **Saúde e segurança**: triagem de saúde.
   - Respostas que pedem avaliação médica, ou respondidas com "Não sei", **bloqueiam o plano** até a triagem ser liberada.
   - A organização da corrida vê as respostas.
3. **Rotina**: dias e minutos disponíveis.
4. **Experiência**: histórico de corrida.
5. **Revisão**: confere as respostas e escolhe como montar o plano: pela IA (função `corre-plano-ia`) ou pelo gerador automático do app, que escolhe os treinos no **catálogo de treinos** do banco (`corre_treinos_catalogo`) conforme objetivo, nível, fase até a prova, distância, local de treino, lesão, preferência por treinar por tempo ou distância, jeito de evoluir (conservador, equilibrado ou desafiador) e quantos dias por semana corre. São 116 treinos; cada semana alterna entre as opções que combinam com o perfil.

O resultado é um **plano de treino pessoal**, semana a semana, até o dia da prova.

## 4. Início e plano de treino

- **Início** (`app/(tabs)/index.tsx`):
  - **Informações da corrida** no topo (`components/InformacoesCorrida.tsx`): os avisos gerais que o organizador escreveu em Admin → corrida → **Informações para os corredores** (`corre_informacoes`). Aparecem para todos os corredores associados à corrida, os **importantes** em amarelo e primeiro, com **Ver mais** no texto longo, imagem e botão de link opcionais. Somem na data **Mostrar até** ou quando o organizador desliga **Aparecendo no Início**. O bloco recarrega sempre que o Início volta à tela;
  - **Registrar treinos do plano** (`components/RegistrarPlano.tsx`): os treinos do plano que já chegaram (hoje e os últimos 7 dias) e ainda não foram registrados, cada um com **Registrar** (o registro fica ligado ao treino do plano) e, no de hoje, **Iniciar** (treino guiado); embaixo, o registro de um treino fora do plano;
  - **Corrida livre** (`app/guiado/[id].tsx` com o endereço `/guiado/livre`): corrida fora do plano, sem etapas, com GPS, voz a cada km, pace, parciais e o desenho do percurso; no fim, o registro abre preenchido e a corrida conta nos indicadores, no ranking e no acumulado (só não entra no % do plano);
  - treino de hoje ou o próximo;
  - contagem até a prova;
  - totais de treinos e km;
  - dicas dos treinadores;
  - parceiros da prova;
  - atualizações da corrida.
- **Treino** (`app/(tabs)/training.tsx`):
  - o plano por semana;
  - quantos treinos já chegaram e quantos foram feitos.

  Cada sessão aparece num cartão (`components/SessionCard.tsx`), e o treino de hoje tem o botão **Iniciar treino**.
- **Sessão** (`app/session/[id].tsx`):
  - etapas do treino (aquecimento, blocos, desaquecimento), ritmo alvo e dicas;
  - atalhos para registrar, ver dicas e ver o plano;
  - **Marcar como feito no plano**, que vale para treinos até 6 dias à frente.

## 5. Treino guiado (voz + GPS)

`app/guiado/[id].tsx`, com a lógica em `lib/guiado.ts` e `lib/gps.ts`.

1. **Começar treino com voz.** O app pede a localização. Com "Permitir o tempo todo", o GPS mede a distância mesmo com o celular bloqueado no bolso.
2. **Durante o treino:**
   - a tela mostra a distância percorrida em tempo real, o pace atual e o pace médio;
   - mostra também a etapa atual, com tempo ou distância restante, e o **desenho do percurso**;
   - a voz anuncia cada etapa, o que vem a seguir, a metade da etapa, os últimos 100 m ou 10 s e o tempo de cada km;
   - a voz também **incentiva** na metade, nos 3/4 e na reta final do treino inteiro ("Vamos mais um pouco, que já está chegando!").
3. **Controles:**
   - pausar ou continuar;
   - pular a etapa;
   - encerrar;
   - **reiniciar do zero**: pelo botão quando o treino está pausado, ou ao tocar em parar.
4. **Fim:**
   - mostra tempo, distância do GPS, pace médio, o percurso desenhado com as cores do ritmo e as parciais por km;
   - **Fazer de novo** volta ao começo e descarta o resultado não registrado;
   - **Salvar corrida** grava o treino na hora, com a distância (GPS, planejada ou estimada) e o **percurso** do GPS, e abre direto o **Registro da corrida** (seção 7);
   - o percurso vai sempre que o GPS registrou um caminho, mesmo quando a distância veio do plano: é ele que aparece no mapa do post.

O GPS descarta leituras imprecisas e saltos impossíveis. Localização simulada (app de GPS falso) é detectada e a distância não conta.

A distância de cada trecho vem da **velocidade medida pelo GPS** (Doppler) integrada no tempo, conferida com a posição (entre 40% e 120% da linha reta + 2 m). Sem velocidade informada pelo aparelho, vale a posição. Em simulação de pista, o erro ficou dentro de ±2%.

## 6. Registro do treino

No fim do treino guiado (do plano ou corrida livre), o caminho é o mesmo: **Salvar corrida** grava o treino com a distância, o tempo e o **percurso do GPS**, e abre direto o **Registro da corrida** (`app/workout/[id].tsx`): a arte do post com a **foto**, os **indicadores**, os **patrocinadores** e o **mapa do traçado**, e os dados da corrida (título, sensação, prova oficial, anotações). **Abrir registro**, no fim da corrida, reabre essa tela. Vale também quando o treino do plano já tinha um registro e foi feito de novo: o novo registro é salvo e o antigo continua.

O formulário manual (`app/workout/new.tsx`, atalho **Registrar** do Início e da tela do treino) fica para quem correu sem salvar no fim:

- Distância, tempo e percurso vêm **preenchidos** pelo último treino guiado daquela sessão (até 2 dias), e o corredor pode editar. Com percurso, o formulário mostra o **mapa** ("Percurso do GPS (vai para o post)"), que vai junto para a arte.
- **Origem do treino:**
  - se ninguém editar, o treino fica marcado como medido por GPS (`source = 'gps'`);
  - se editar, passa a contar como registro manual.
- **Campos:** título, foto, sensação e anotações.
- **Salvar e gerar post** abre direto o **Registro da corrida** (seção 7).

Também dá para registrar sem o treino guiado (Evolução → **+ Treino**), digitando os dados do relógio ou de outro app.

Um treino já registrado pode ser refeito pela sessão, com **Fazer o treino de novo**. No fim aparece **Salvar corrida**, como na corrida livre; o registro antigo continua salvo.

## 7. Registro da corrida e post

`app/workout/[id].tsx` e a arte em `components/ShareCard.tsx`. Abre direto depois de **Salvar corrida** ou **Salvar e gerar post** (com `fresh=1`: aviso "Corrida salva ✓" e o botão **Concluir** no fim; publicar é opcional).

- **Indicadores:** distância, tempo, pace médio, velocidade média, km mais rápido (do percurso do GPS) e a distância da prova.
- **Patrocinadores:** os @ da corrida que vão na arte e na legenda; tocar liga ou desliga a faixa.
- **Dados da corrida:** título, como se sentiu, prova oficial e anotações, gravados em `corre_workouts` com **Salvar dados da corrida**.
- **Mapa do traçado:** o percurso do GPS com as parciais por km.

- **Arte 9:16:**
  - foto, distância, tempo e pace;
  - gráfico da evolução (pace ou km acumulados);
  - logo da corrida, contagem até a prova e patrocinadores.

  Cada item pode ser ligado ou desligado.
- **Marque a corrida no post** (`components/MarcarCorrida.tsx`): antes dos botões de publicar, um cartão mostra o **@ da comunidade da corrida** (`corre_events.instagram_handle`) com o botão **Copiar**. Ao tocar em publicar (Stories, Feed, Instagram ou salvar na galeria), aparece sempre a mensagem para marcar o @ do Instagram da corrida que vai correr; o @ já vai na legenda copiada. Sem @ cadastrado na corrida, o cartão e a mensagem pedem para marcar o Instagram da corrida pelo nome. Vale também para a arte do Acumulado.
- **Ajustar foto / Mover mapa:** a tela volta ao topo e a arte encolhe para o painel com o botão **Salvar** caber inteiro acima da barra do celular.
- **Publicar nos Stories:** abre o Instagram direto no editor. Os @ dos patrocinadores e da corrida vão copiados para marcar.
- **Também dá para:**
  - postar no Feed ou em outro app;
  - salvar na galeria (a legenda é copiada);
  - **publicar no mural da corrida**.
- **Percurso:** treinos feitos com GPS mostram o percurso desenhado.

## 8. Evolução e acumulado

- **Evolução** (`app/(tabs)/results.tsx`):
  - totais (km, tempo, treinos, melhor pace, pace médio, mais longo);
  - gráfico de pace, km acumulados ou distância;
  - km por semana;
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

- **Stories, o mural da corrida** (`app/(tabs)/community.tsx`):
  - só quem está na mesma corrida vê;
  - os corredores publicam fotos, treinos e o acumulado, curtem e comentam.
- **Ranking** (`app/ranking.tsx`, `components/PostRanking.tsx`):
  - posição pela quantidade de **treinos postados**, no Instagram ou no mural;
  - a função no banco é `corre_ranking_postagens`;
  - posts de acumulado não contam, porque não são de um treino.
- **Corrida** (`app/(tabs)/event.tsx`): informações, percurso e mural da prova.
- **Outras telas:**
  - **Atualizações** (`app/updates.tsx`): o que mudou na corrida;
  - **Dicas** (`app/tips.tsx`);
  - **Patrocinadores** (`app/sponsors.tsx`): ofertas, cupons e materiais.
- **Perfil** (`app/profile.tsx`): dados, foto, @ do Instagram (que vai nas artes), senha, biometria, tema e idioma.
  - **Foto**: tocar na foto (selo de câmera) ou em **Colocar foto** / **Trocar foto** → câmera ou galeria → recorte quadrado → envia para `corre_media/<usuário>/avatars/` e grava em `corre_usuarios.avatar_url`. **Remover foto** apaga o link. O `Avatar` (`components/ui.tsx`) mostra as iniciais quando a imagem não carrega.

## 10. Dia da prova e depois

- O plano termina com a sessão **DIA DA PROVA 🏁**. A prova pode ser registrada como treino marcado como prova.
- Depois da largada, a corrida fecha automaticamente no prazo configurado. O agendamento `corre_fechar_corridas` roda a cada hora.
- A corrida passa para "encerradas", e o corredor continua com o histórico dele.

---

### Onde ficam os dados

| O quê | Tabela |
|---|---|
| Cadastro do corredor | `corre_usuarios` |
| Informações da corrida (avisos no Início) | `corre_informacoes` |
| Associação à corrida | `corre_registrations` (`importado_em` = veio da planilha) |
| Anamnese | `corre_anamneses` |
| Plano e sessões | `corre_training_plans`, `corre_training_sessions` |
| Check "feito no plano" | `corre_treinos_feitos` |
| Treinos registrados (com `trajeto` do GPS) | `corre_workouts` |
| Mural (posts, curtidas, comentários) | `corre_community_posts`, `corre_community_likes`, `corre_community_comments` |
| Fotos | bucket `corre_media` (Storage) |

Banco: projeto Supabase `gchvpknsxvxozbfmsplf`. A migração está descrita em `supabase/migracao/README.md`.
