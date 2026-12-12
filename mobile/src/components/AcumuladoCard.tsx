import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { Ref } from 'react';
import { Text, View } from 'react-native';

import { t, tn } from '@/i18n';
import type { Acumulado } from '@/lib/acumulado';
import { formatDate, formatDuration, formatKm, formatPace } from '@/lib/format';
import type { RaceEvent } from '@/lib/types';

import { EvolutionChart } from './charts';
import type { ShareCardRef } from './ShareCard';

const APP_LOGO = require('../../assets/images/logo.png');

interface Props {
  ref?: Ref<ShareCardRef>;
  dados: Acumulado;
  /** rótulo do período em maiúsculas, ex.: ÚLTIMOS 30 DIAS */
  periodo: string;
  event: RaceEvent | null;
  width: number;
  athleteName?: string | null;
  daysToRace?: number | null;
  photoUri?: string | null;
  /** stories = 9:16; feed = 4:5 (Feed do Instagram e mural da corrida, sem o gráfico) */
  formato?: 'stories' | 'feed';
}

/**
 * Arte 9:16 (Stories) com o acumulado dos treinos: km total em destaque,
 * os outros indicadores em grade e a curva de km acumulados.
 */
export function AcumuladoCard({ ref, dados, periodo, event, width, athleteName, daysToRace, photoUri, formato = 'stories' }: Props) {
  const height = width * (formato === 'feed' ? 5 / 4 : 16 / 9);
  const c1 = event?.primary_color ?? '#C7F753';
  const c2 = event?.secondary_color ?? '#24463A';
  const s = width / 360;

  const itens: { label: string; value: string }[] = [
    { label: t('TREINOS'), value: String(dados.treinos) },
    { label: t('TEMPO'), value: formatDuration(dados.segundos) },
    { label: t('PACE MÉDIO'), value: `${formatPace(dados.paceMedio)}/km` },
    { label: t('MELHOR PACE'), value: `${formatPace(dados.melhorPace)}/km` },
    { label: t('MAIS LONGO'), value: `${formatKm(dados.maisLongo, 1)} km` },
    { label: t('DIAS ATIVOS'), value: String(dados.diasAtivos) },
  ];

  return (
    <View ref={ref} collapsable={false} style={{ width, height, backgroundColor: '#000', overflow: 'hidden', borderRadius: 18 * s }}>
      {photoUri ? (
        <Image source={photoUri} style={{ position: 'absolute', width, height }} contentFit="cover" />
      ) : (
        <LinearGradient colors={[c2, '#0C1511', c1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', width, height }} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.92)']} locations={[0, 0.3, 0.62]} style={{ position: 'absolute', width, height }} />

      {/* Topo: corrida */}
      <View style={{ padding: 20 * s, flexDirection: 'row', alignItems: 'center', gap: 10 * s }}>
        <View style={{ width: 58 * s, height: 58 * s, borderRadius: 16 * s, backgroundColor: event?.logo_url ? '#fff' : '#0C1511', padding: event?.logo_url ? 4 * s : 0, overflow: 'hidden' }}>
          <Image source={event?.logo_url ? { uri: event.logo_url } : APP_LOGO} style={{ width: '100%', height: '100%', borderRadius: event?.logo_url ? 12 * s : 0 }} contentFit="contain" cachePolicy="memory-disk" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 * s }} numberOfLines={1}>
            {event?.name ?? t('Meus treinos')}
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 * s, fontWeight: '600' }}>
            {dados.de && dados.ate ? `${formatDate(dados.de)} – ${formatDate(dados.ate)}` : ''}
            {daysToRace != null && daysToRace > 0 ? `  ·  ${tn(daysToRace, 'falta {n} dia', 'faltam {n} dias')}` : ''}
          </Text>
        </View>
        <View style={{ backgroundColor: c1, paddingHorizontal: 10 * s, paddingVertical: 5 * s, borderRadius: 99 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 10 * s, letterSpacing: 1 }}>{t('ACUMULADO')}</Text>
        </View>
      </View>

      {/* Base */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 22 * s }}>
        <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 * s, fontWeight: '800', letterSpacing: 2 }}>{periodo}</Text>
        <Text style={{ color: '#fff', fontSize: 72 * s, fontWeight: '900', letterSpacing: -2, lineHeight: 78 * s }}>
          {formatKm(dados.km, 1)}
          <Text style={{ fontSize: 24 * s, color: c1 }}> km</Text>
        </Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 * s, marginBottom: 12 * s, rowGap: 10 * s }}>
          {itens.map((it) => (
            <View key={it.label} style={{ width: '33.33%' }}>
              <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 9 * s, fontWeight: '800', letterSpacing: 1.2 }} numberOfLines={1}>
                {it.label}
              </Text>
              <Text style={{ color: '#fff', fontSize: 19 * s, fontWeight: '900' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {it.value}
              </Text>
            </View>
          ))}
        </View>

        {formato === 'stories' && dados.serie.length > 1 ? (
          <View style={{ backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14 * s, padding: 10 * s, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 10 * s, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 * s }}>
              {t('KM ACUMULADOS')} · {t('{n} TREINOS', { n: dados.treinos })}
            </Text>
            <EvolutionChart data={dados.serie} width={width - 64 * s} height={80 * s} color={c1} color2={c2} showLabels={false} />
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 * s }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 * s }}>{athleteName ?? ''}</Text>
          <Text style={{ color: c1, fontWeight: '900', fontSize: 12 * s }}>{event?.hashtag ?? '#RumoAProva'}</Text>
        </View>
      </View>
    </View>
  );
}
