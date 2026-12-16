/**
 * Live Activity da corrida (iPhone): o painel do Corre+ na tela bloqueada e na Dynamic Island,
 * com distância, tempo, pace, velocidade e os botões (iOS 17+). Os toques chegam ao app pelo
 * `addUserInteractionListener` do expo-widgets (veja lib/painelBloqueio/index.ts).
 *
 * O layout é convertido em texto pelo Babel ('widget') e roda isolado: nada de import, constante
 * de fora, hook ou `t()`. Por isso as cores estão escritas aqui dentro (as do tema escuro do app).
 */
import { Button, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, buttonStyle, controlSize, font, foregroundStyle, labelStyle, lineLimit, monospacedDigit, padding, tint } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity } from 'expo-widgets';

import type { PainelCorrida } from './tipos';

export const CorridaAoVivo = createLiveActivity<PainelCorrida>('CorridaAoVivo', (p) => {
  'widget';
  const verde = '#00E676';
  const lima = '#C7F753';
  const texto = '#F4F5EF';
  const apagado = '#BFC9BB';
  const aviso = '#FFC400';

  const metrica = (valor: string, rotulo: string, cor: string) => (
    <VStack spacing={0}>
      <Text modifiers={[font({ size: 16, weight: 'bold' }), monospacedDigit(), foregroundStyle(cor)]}>{valor}</Text>
      <Text modifiers={[font({ size: 10 }), foregroundStyle(apagado)]}>{rotulo}</Text>
    </VStack>
  );

  // com três botões (treino do plano rodando), só os ícones: em iPhone estreito ou em inglês o texto cortaria.
  // O texto continua como rótulo de acessibilidade (VoiceOver).
  const tres = p.temEtapas && !p.pausado;
  const botoes = (
    <HStack spacing={6} modifiers={tres ? [labelStyle('iconOnly')] : []}>
      {p.pausado ? (
        <Button target="continuar" label={p.r.continuar} systemImage="play.fill" modifiers={[buttonStyle('borderedProminent'), controlSize('small'), tint(verde)]} />
      ) : (
        <Button target="pausar" label={p.r.pausar} systemImage="pause.fill" modifiers={[buttonStyle('bordered'), controlSize('small'), tint(lima)]} />
      )}
      {p.temEtapas && !p.pausado ? (
        <Button target="proxima" label={p.r.proxima} systemImage="forward.end.fill" modifiers={[buttonStyle('bordered'), controlSize('small'), tint(texto)]} />
      ) : null}
      <Button target="encerrar" label={p.r.encerrar} systemImage="stop.fill" modifiers={[buttonStyle('bordered'), controlSize('small'), tint('#FF5252')]} />
    </HStack>
  );

  return {
    // tela bloqueada: até ~160 pt de altura, então tudo em 4 linhas compactas
    banner: (
      <VStack spacing={4} modifiers={[padding({ all: 12 }), activityBackgroundTint('#0C1511')]}>
        <HStack spacing={4}>
          <Text modifiers={[font({ size: 13, weight: 'heavy' }), foregroundStyle(verde)]}>CORRE+</Text>
          <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(p.pausado ? aviso : verde)]}>{p.estado}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 26, weight: 'heavy' }), monospacedDigit(), foregroundStyle(texto)]}>{p.km}</Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(apagado)]}>km</Text>
        </HStack>
        <HStack>
          {metrica(p.tempo, p.r.tempo, texto)}
          <Spacer />
          {metrica(p.paceAtual, p.r.paceAtual, verde)}
          <Spacer />
          {metrica(p.paceMedio, p.r.paceMedio, texto)}
          <Spacer />
          {metrica(p.velAtual, p.r.velAtual, verde)}
        </HStack>
        {p.etapa ? <Text modifiers={[font({ size: 11, weight: 'semibold' }), lineLimit(1), foregroundStyle(lima)]}>{p.etapa}</Text> : null}
        {botoes}
      </VStack>
    ),
    compactLeading: <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(verde)]}>{p.km} km</Text>,
    compactTrailing: <Text modifiers={[font({ size: 13, weight: 'semibold' }), monospacedDigit(), foregroundStyle(texto)]}>{p.tempo}</Text>,
    minimal: <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(verde)]}>{p.km}</Text>,
    expandedLeading: metrica(p.km + ' km', p.r.distancia, texto),
    expandedTrailing: metrica(p.tempo, p.r.tempo, texto),
    expandedCenter: <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(p.pausado ? aviso : verde)]}>{p.estado}</Text>,
    expandedBottom: (
      <VStack spacing={6}>
        <HStack>
          {metrica(p.paceAtual, p.r.paceAtual, verde)}
          <Spacer />
          {metrica(p.paceMedio, p.r.paceMedio, texto)}
          <Spacer />
          {metrica(p.velAtual, p.r.velAtual, verde)}
        </HStack>
        {botoes}
      </VStack>
    ),
  };
});
