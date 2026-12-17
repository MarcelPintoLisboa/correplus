import { Ionicons } from '@/components/Icone';
import { useRef, type ReactNode } from 'react';
import { Pressable, Text, View, type GestureResponderEvent } from 'react-native';

import { AJUSTE_PADRAO, MAPA_ESCALA, MAPA_PADRAO, limitesFoto, type AjusteFoto, type PosicaoMapa, type TamanhoFoto } from '@/components/ShareCard';
import { t } from '@/i18n';
import { alpha, colors, onColor, radius } from '@/theme';

const ZOOM_MAX = 4;
const limitar = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** mantém zoom e posição dentro do que a foto cobre (nunca mostra borda vazia) */
export function normalizarAjuste(a: AjusteFoto, tam: TamanhoFoto | null | undefined, largura: number, altura: number): AjusteFoto {
  const escala = limitar(a.escala, 1, ZOOM_MAX);
  const { mx, my } = limitesFoto(tam, largura, altura, escala);
  return { escala, x: limitar(a.x, -mx, mx), y: limitar(a.y, -my, my), escuro: limitar(a.escuro, 0, 0.7) };
}

const distancia = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
};

/**
 * Ajuste da foto de fundo do post: com `ativo`, arrastar move a foto e pinçar (dois dedos) dá zoom;
 * embaixo, botões de zoom, clarear/escurecer, centralizar e concluir.
 */
export function AjusteFotoArea({ ativo, ajuste, onAjuste, tamanho, largura, altura, cor, onPronto, onCancelar, onAlturaPainel, children }: {
  ativo: boolean;
  ajuste: AjusteFoto;
  onAjuste: (a: AjusteFoto) => void;
  tamanho: TamanhoFoto | null;
  largura: number;
  altura: number;
  cor: string;
  onPronto: () => void;
  /** desfaz o que foi mexido nesta edição e fecha o ajuste */
  onCancelar: () => void;
  /** altura real do painel de controles (a tela encolhe a arte para o botão Salvar caber acima da barra do celular) */
  onAlturaPainel?: (h: number) => void;
  children: ReactNode;
}) {
  // início do gesto: ajuste de partida, distância entre os dedos (pinça) e posição do dedo (arrasto)
  const inicio = useRef({ aj: ajuste, dist: 0, px: 0, py: 0 });

  const recomecar = (e: GestureResponderEvent) => {
    inicio.current = { aj: ajuste, dist: distancia(e), px: e.nativeEvent.pageX, py: e.nativeEvent.pageY };
  };
  const mover = (e: GestureResponderEvent) => {
    const ini = inicio.current;
    const doisDedos = e.nativeEvent.touches.length >= 2;
    // trocou entre um e dois dedos: recomeça a partir daqui (sem pulo)
    if (doisDedos !== ini.dist > 0) return recomecar(e);
    if (doisDedos) {
      onAjuste(normalizarAjuste({ ...ini.aj, escala: ini.aj.escala * (distancia(e) / ini.dist) }, tamanho, largura, altura));
      return;
    }
    const dx = e.nativeEvent.pageX - ini.px;
    const dy = e.nativeEvent.pageY - ini.py;
    onAjuste(normalizarAjuste({ ...ini.aj, x: ini.aj.x + dx / largura, y: ini.aj.y + dy / altura }, tamanho, largura, altura));
  };

  const mudar = (parcial: Partial<AjusteFoto>) => onAjuste(normalizarAjuste({ ...ajuste, ...parcial }, tamanho, largura, altura));

  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: largura, minHeight: altura }}>
        {children}
        {ativo ? (
          <View
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={recomecar}
            onResponderMove={mover}
            style={{ position: 'absolute', top: 0, left: 0, width: largura, height: altura, borderRadius: 18 * (largura / 360), borderWidth: 2, borderColor: cor, borderStyle: 'dashed' }}
          />
        ) : null}
      </View>
      {ativo ? (
        <View onLayout={(e) => onAlturaPainel?.(e.nativeEvent.layout.height)} style={{ alignSelf: 'stretch', marginTop: 12, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 }}>
          <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center' }}>{t('Arraste a foto para posicionar e pince com dois dedos para dar zoom.')}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
            <Controle icon="remove" rotulo={t('Menos zoom')} onPress={() => mudar({ escala: ajuste.escala / 1.15 })} />
            <Controle icon="add" rotulo={t('Mais zoom')} onPress={() => mudar({ escala: ajuste.escala * 1.15 })} />
            <Controle icon="sunny" rotulo={t('Clarear')} onPress={() => mudar({ escuro: ajuste.escuro - 0.1 })} />
            <Controle icon="moon" rotulo={t('Escurecer')} onPress={() => mudar({ escuro: ajuste.escuro + 0.1 })} />
            <Controle icon="refresh" rotulo={t('Centralizar')} onPress={() => onAjuste(AJUSTE_PADRAO)} />
          </View>
          <BotoesFim cor={cor} onCancelar={onCancelar} onSalvar={onPronto} />
        </View>
      ) : null}
    </View>
  );
}

/** fim do ajuste: Cancelar (volta como estava) e Salvar */
function BotoesFim({ cor, onCancelar, onSalvar }: { cor: string; onCancelar: () => void; onSalvar: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Pressable onPress={onCancelar} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, borderRadius: radius.pill, paddingVertical: 11, alignItems: 'center', borderWidth: 1.5, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}>
        <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Cancelar')}</Text>
      </Pressable>
      <Pressable onPress={onSalvar} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, backgroundColor: cor, borderRadius: radius.pill, paddingVertical: 11, alignItems: 'center', opacity: pressed ? 0.85 : 1 })}>
        <Text style={{ color: onColor(cor), fontWeight: '900' }}>{t('Salvar')}</Text>
      </Pressable>
    </View>
  );
}

function Controle({ icon, rotulo, onPress }: { icon: keyof typeof Ionicons.glyphMap; rotulo: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={rotulo} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: radius.md, backgroundColor: alpha(colors.text, pressed ? 0.12 : 0.06) })}>
      <Ionicons name={icon} size={20} color={colors.text} />
      <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '700' }} numberOfLines={1}>
        {rotulo}
      </Text>
    </Pressable>
  );
}

/** mantém o mapa perto da arte (a arte ainda limita a posição final) e o tamanho entre o mínimo e o máximo */
function normalizarMapa(p: PosicaoMapa): PosicaoMapa {
  return { x: limitar(p.x, -0.5, 0.5), y: limitar(p.y, -0.15, 0.85), escala: limitar(p.escala, MAPA_ESCALA.min, MAPA_ESCALA.max) };
}

/**
 * Mover o mapa do percurso no post: com `ativo`, arrastar leva o mapa para onde a pessoa quiser na arte
 * e pinçar (dois dedos) muda o tamanho; embaixo, botões de tamanho, posição original e concluir.
 */
export function AjusteMapaArea({ ativo, pos, onPos, largura, altura, cor, onPronto, onCancelar, onAlturaPainel, children }: {
  ativo: boolean;
  pos: PosicaoMapa;
  onPos: (p: PosicaoMapa) => void;
  largura: number;
  altura: number;
  cor: string;
  onPronto: () => void;
  /** desfaz o que foi mexido nesta edição e fecha o ajuste */
  onCancelar: () => void;
  /** altura real do painel de controles (a tela encolhe a arte para o botão Salvar caber acima da barra do celular) */
  onAlturaPainel?: (h: number) => void;
  children: ReactNode;
}) {
  const inicio = useRef({ p: pos, dist: 0, px: 0, py: 0 });

  const recomecar = (e: GestureResponderEvent) => {
    inicio.current = { p: pos, dist: distancia(e), px: e.nativeEvent.pageX, py: e.nativeEvent.pageY };
  };
  const mover = (e: GestureResponderEvent) => {
    const ini = inicio.current;
    const doisDedos = e.nativeEvent.touches.length >= 2;
    if (doisDedos !== ini.dist > 0) return recomecar(e);
    if (doisDedos) return onPos(normalizarMapa({ ...ini.p, escala: ini.p.escala * (distancia(e) / ini.dist) }));
    onPos(normalizarMapa({ ...ini.p, x: ini.p.x + (e.nativeEvent.pageX - ini.px) / largura, y: ini.p.y + (e.nativeEvent.pageY - ini.py) / altura }));
  };
  const mudar = (parcial: Partial<PosicaoMapa>) => onPos(normalizarMapa({ ...pos, ...parcial }));

  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: largura, minHeight: altura }}>
        {children}
        {ativo ? (
          <View
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={recomecar}
            onResponderMove={mover}
            style={{ position: 'absolute', top: 0, left: 0, width: largura, height: altura, borderRadius: 18 * (largura / 360), borderWidth: 2, borderColor: cor, borderStyle: 'dashed' }}
          />
        ) : null}
      </View>
      {ativo ? (
        <View onLayout={(e) => onAlturaPainel?.(e.nativeEvent.layout.height)} style={{ alignSelf: 'stretch', marginTop: 12, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 }}>
          <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center' }}>{t('Arraste para mover o mapa e pince com dois dedos para mudar o tamanho.')}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
            <Controle icon="remove" rotulo={t('Menor')} onPress={() => mudar({ escala: pos.escala / 1.12 })} />
            <Controle icon="add" rotulo={t('Maior')} onPress={() => mudar({ escala: pos.escala * 1.12 })} />
            <Controle icon="refresh" rotulo={t('Posição original')} onPress={() => onPos(MAPA_PADRAO)} />
          </View>
          <BotoesFim cor={cor} onCancelar={onCancelar} onSalvar={onPronto} />
        </View>
      ) : null}
    </View>
  );
}
