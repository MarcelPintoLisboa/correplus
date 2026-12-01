import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentRef, Ref } from 'react';
import { Text, View } from 'react-native';

import { instagramHandle } from '@/components/ShareCard';
import { formatDate } from '@/lib/format';
import type { KitPickup, RaceEvent, Sponsor } from '@/lib/types';

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Arte quadrada do lembrete de kit (vai no cabeçalho da mensagem do WhatsApp):
 * capa da corrida + nome + retirada + logos dos patrocinadores.
 */
export function KitReminderCard({ ref, event, pickups, sponsors, width }: {
  ref?: Ref<ComponentRef<typeof View>>;
  event: RaceEvent;
  pickups: KitPickup[];
  sponsors: Sponsor[];
  width: number;
}) {
  const s = width / 360;
  const c1 = event.primary_color || '#C7F753';
  const c2 = event.secondary_color || '#24463A';
  const p = pickups[0];
  const marcas = sponsors.slice(0, 6);

  return (
    <View ref={ref} collapsable={false} style={{ width, height: width, backgroundColor: '#000', overflow: 'hidden' }}>
      {event.cover_image_url ? (
        <Image source={{ uri: event.cover_image_url }} style={{ position: 'absolute', width, height: width }} contentFit="cover" cachePolicy="memory-disk" />
      ) : (
        <LinearGradient colors={[c2, '#0C1511', c1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', width, height: width }} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.92)']} locations={[0, 0.35, 0.75]} style={{ position: 'absolute', width, height: width }} />

      {/* topo: logo + nome */}
      <View style={{ padding: 18 * s, flexDirection: 'row', alignItems: 'center', gap: 10 * s }}>
        {event.logo_url ? (
          <View style={{ width: 52 * s, height: 52 * s, borderRadius: 14 * s, backgroundColor: '#fff', padding: 4 * s, overflow: 'hidden' }}>
            <Image source={{ uri: event.logo_url }} style={{ width: '100%', height: '100%' }} contentFit="contain" cachePolicy="memory-disk" />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 * s }} numberOfLines={2}>{event.name}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 * s, fontWeight: '700' }}>{formatDate(event.event_date)}</Text>
        </View>
      </View>

      {/* base: retirada + patrocinadores */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18 * s }}>
        <View style={{ alignSelf: 'flex-start', backgroundColor: c1, borderRadius: 99, paddingHorizontal: 10 * s, paddingVertical: 4 * s, marginBottom: 6 * s }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 10 * s, letterSpacing: 1.5 }}>LEMBRETE</Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 30 * s, fontWeight: '900', letterSpacing: -0.5, lineHeight: 33 * s }}>Retire seu kit</Text>
        {p ? (
          <Text style={{ color: 'rgba(255,255,255,0.92)', fontSize: 12 * s, fontWeight: '700', marginTop: 4 * s }} numberOfLines={2}>
            📍 {p.location_name} · {formatDate(p.starts_at)} {hhmm(new Date(p.starts_at))}–{hhmm(new Date(p.ends_at))}
            {pickups.length > 1 ? ` (+${pickups.length - 1})` : ''}
          </Text>
        ) : null}

        {marcas.length ? (
          <View style={{ marginTop: 12 * s }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 8 * s, fontWeight: '800', letterSpacing: 2, marginBottom: 5 * s }}>PATROCÍNIO</Text>
            <View style={{ flexDirection: 'row', gap: 6 * s }}>
              {marcas.map((m) => {
                const arroba = instagramHandle(m.instagram);
                return (
                  <View key={m.id} style={{ flex: 1, maxWidth: 60 * s, alignItems: 'center' }}>
                    <View style={{ width: '100%', aspectRatio: 1.6, borderRadius: 8 * s, backgroundColor: '#fff', padding: 4 * s, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {m.logo_url ? (
                        <Image source={{ uri: m.logo_url }} style={{ width: '100%', height: '100%' }} contentFit="contain" cachePolicy="memory-disk" />
                      ) : (
                        <Text style={{ color: '#0C1511', fontWeight: '900', fontSize: 8 * s, textAlign: 'center' }} numberOfLines={2}>{m.name}</Text>
                      )}
                    </View>
                    {arroba ? <Text style={{ color: '#fff', fontSize: 6.5 * s, fontWeight: '700', marginTop: 2 * s }} numberOfLines={1}>{arroba}</Text> : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
