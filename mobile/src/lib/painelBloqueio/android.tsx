/**
 * Notificação da corrida com o layout do Corre+ (Android): distância, tempo, pace e velocidade
 * no fundo escuro do app, e os botões. Os toques chegam ao app pelo `addUserInteractionListener`
 * do expo-widgets (veja lib/painelBloqueio/index.ts).
 *
 * O layout é convertido em texto pelo Babel ('widget') e roda isolado: nada de import, constante
 * de fora, hook ou `t()`. Por isso as cores estão escritas aqui dentro (as do tema escuro do app).
 */
import { Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxWidth, height, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createCustomNotification } from 'expo-widgets';

import type { PainelCorrida } from './tipos';

export const NotificacaoCorrida = createCustomNotification<PainelCorrida>('NotificacaoCorrida', (p) => {
  'widget';
  const fundo = '#0C1511';
  const verde = '#00E676';
  const lima = '#C7F753';
  const texto = '#F4F5EF';
  const apagado = '#BFC9BB';
  const aviso = '#FFC400';

  const metrica = (valor: string, rotulo: string, cor: string, w: number) => (
    <Column horizontalAlignment="center" modifiers={[width(w)]}>
      <Text color={cor} maxLines={1} style={{ fontSize: 18, fontWeight: 'bold' }}>{valor}</Text>
      {rotulo ? <Text color={apagado} maxLines={1} style={{ fontSize: 10 }}>{rotulo}</Text> : null}
    </Column>
  );

  const cabecalho = (
    <Row modifiers={[fillMaxWidth()]}>
      <Text color={verde} style={{ fontSize: 13, fontWeight: '900' }} modifiers={[width(150)]}>CORRE+</Text>
      <Text color={p.pausado ? aviso : verde} style={{ fontSize: 13, fontWeight: 'bold' }}>{p.estado}</Text>
    </Row>
  );

  const botao = (alvo: string, rotulo: string, cor: string) => (
    // target: o toque chega ao app como interação com este nome
    // @ts-expect-error o botão de widget aceita target (expo-widgets), o tipo do Button do app não
    <Button target={alvo} colors={{ containerColor: cor, contentColor: fundo }} modifiers={[width(86), height(38), cornerRadius(19)]}>
      <Text color={fundo} maxLines={1} style={{ fontSize: 12, fontWeight: 'bold' }}>{rotulo}</Text>
    </Button>
  );

  const botoes = (
    <Row modifiers={[fillMaxWidth()]}>
      {p.pausado ? botao('continuar', p.r.continuar, verde) : botao('pausar', p.r.pausar, lima)}
      <Spacer modifiers={[width(8)]} />
      {p.temEtapas && !p.pausado ? botao('proxima', p.r.proxima, texto) : null}
      {p.temEtapas && !p.pausado ? <Spacer modifiers={[width(8)]} /> : null}
      {botao('encerrar', p.r.encerrar, '#FF5252')}
    </Row>
  );

  return {
    // recolhida (~64 dp): o essencial numa linha
    collapsed: (
      <Row modifiers={[fillMaxWidth(), background(fundo), paddingAll(10)]}>
        <Column modifiers={[width(90)]}>
          <Text color={verde} style={{ fontSize: 12, fontWeight: '900' }}>CORRE+</Text>
          <Text color={p.pausado ? aviso : apagado} style={{ fontSize: 11 }}>{p.estado}</Text>
        </Column>
        {metrica(p.km + ' km', '', texto, 96)}
        {metrica(p.tempo, p.r.tempo, texto, 84)}
      </Row>
    ),
    // expandida (até 256 dp): o painel completo, como no app
    expanded: (
      <Column modifiers={[fillMaxWidth(), background(fundo), paddingAll(10)]}>
        {cabecalho}
        <Text color={apagado} style={{ fontSize: 11, fontWeight: 'bold' }}>{p.r.distancia}</Text>
        <Text color={texto} style={{ fontSize: 26, fontWeight: '900' }}>{p.km + ' km'}</Text>
        <Row modifiers={[fillMaxWidth()]}>
          {metrica(p.tempo, p.r.tempo, texto, 88)}
          {metrica(p.paceAtual, p.r.paceAtual, verde, 88)}
          {metrica(p.paceMedio, p.r.paceMedio, texto, 88)}
        </Row>
        <Row modifiers={[fillMaxWidth()]}>
          {metrica(p.velAtual, p.r.velAtual, verde, 132)}
          {metrica(p.velMedia, p.r.velMedia, texto, 132)}
        </Row>
        {p.etapa ? <Text color={lima} maxLines={1} style={{ fontSize: 12, fontWeight: 'bold' }}>{p.etapa}</Text> : null}
        {botoes}
      </Column>
    ),
  };
});
