import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { IconName } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent, useSemCorrida } from '@/providers/EventProvider';
import { alpha, colors, themed } from '@/theme';

export const SIDEBAR_WIDTH = 248;

// exigeAnamnese: item travado (cadeado) até o corredor responder a anamnese
type Item = { href: string; label: string; icon: IconName; iconActive: IconName; match: (p: string) => boolean; adminOnly?: boolean; exigeAnamnese?: boolean };

// mesmas abas do celular, na mesma ordem
const MAIN: Item[] = [
  { href: '/', label: 'Início', icon: 'home-outline', iconActive: 'home', match: (p) => p === '/' || p === '/index' },
  { href: '/training', label: 'Treino', icon: 'barbell-outline', iconActive: 'barbell', exigeAnamnese: true, match: (p) => p.startsWith('/training') || p.startsWith('/session') || p.startsWith('/workout') },
  { href: '/results', label: 'Evolução', icon: 'stats-chart-outline', iconActive: 'stats-chart', exigeAnamnese: true, match: (p) => p.startsWith('/results') },
  { href: '/community', label: 'Stories', icon: 'people-outline', iconActive: 'people', exigeAnamnese: true, match: (p) => p.startsWith('/community') },
  { href: '/event', label: 'Corrida', icon: 'flag-outline', iconActive: 'flag', exigeAnamnese: true, match: (p) => p.startsWith('/event') },
  { href: '/gestao', label: 'Admin', icon: 'construct-outline', iconActive: 'construct', match: (p) => p.startsWith('/gestao') || p.startsWith('/admin'), adminOnly: true },
];

const MORE: Item[] = [
  { href: '/ranking', label: 'Ranking', icon: 'trophy-outline', iconActive: 'trophy', exigeAnamnese: true, match: (p) => p.startsWith('/ranking') },
  { href: '/updates', label: 'Atualizações', icon: 'notifications-outline', iconActive: 'notifications', exigeAnamnese: true, match: (p) => p.startsWith('/updates') },
  { href: '/tips', label: 'Dicas', icon: 'bulb-outline', iconActive: 'bulb', exigeAnamnese: true, match: (p) => p.startsWith('/tips') },
  { href: '/sponsors', label: 'Patrocinadores', icon: 'pricetag-outline', iconActive: 'pricetag', exigeAnamnese: true, match: (p) => p.startsWith('/sponsors') },
  { href: '/profile', label: 'Meu perfil', icon: 'person-circle-outline', iconActive: 'person-circle', match: (p) => p.startsWith('/profile') },
];

/** Menu lateral do modelo desktop (substitui a barra de abas de baixo) */
export function DesktopSidebar() {
  const pathname = usePathname();
  const { profile, isAdmin, signOut } = useAuth();
  const { event, accent, anamnesePendente } = useActiveEvent();
  // sem corrida: só Início, Evolução e Meu perfil (o resto depende de uma corrida)
  const semCorrida = useSemCorrida();

  const renderItem = (it: Item) => {
    if (it.adminOnly && !isAdmin) return null;
    if (semCorrida && it.exigeAnamnese && it.href !== '/results') return null;
    const active = it.match(pathname);
    return (
      <NavButton key={it.href} active={active} accent={accent} onPress={() => router.navigate(it.href as never)}>
        <Ionicons name={active ? it.iconActive : it.icon} size={20} color={active ? accent : colors.textMuted} />
        <Text style={[s.itemText, { color: active ? colors.text : colors.textMuted }]}>{t(it.label)}</Text>
        {it.exigeAnamnese && anamnesePendente ? <Ionicons name="lock-closed" size={14} color={colors.textDim} style={{ marginLeft: 'auto' }} /> : null}
      </NavButton>
    );
  };

  return (
    <View style={s.bar}>
      <View style={s.brand}>
        <Image source={require('../../assets/images/logo.png')} style={s.logo} contentFit="contain" />
        <View style={{ flex: 1 }}>
          <Text style={s.brandName}>Corre+</Text>
          {event ? <Text style={s.brandEvent} numberOfLines={1}>{event.name}</Text> : null}
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8 }} showsVerticalScrollIndicator={false}>
        {MAIN.map(renderItem)}
        <Text style={s.section}>{t('Mais')}</Text>
        {MORE.map(renderItem)}
      </ScrollView>

      <View style={s.footer}>
        <View style={[s.avatar, { backgroundColor: alpha(accent, 0.2) }]}>
          <Text style={[s.avatarText, { color: accent }]}>{(profile?.full_name || profile?.email || '?').trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.userName} numberOfLines={1}>{profile?.full_name || t('Minha conta')}</Text>
          <Text style={s.userEmail} numberOfLines={1}>{profile?.email ?? ''}</Text>
        </View>
        <Pressable onPress={() => signOut()} hitSlop={8} accessibilityLabel={t('Sair')}>
          <Ionicons name="log-out-outline" size={20} color={colors.textDim} />
        </Pressable>
      </View>
    </View>
  );
}

function NavButton({ active, accent, onPress, children }: { active: boolean; accent: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      style={(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        return [
          s.item,
          active ? { backgroundColor: alpha(accent, 0.16) } : hovered ? { backgroundColor: colors.surfaceAlt } : null,
        ];
      }}>
      {active ? <View style={[s.indicator, { backgroundColor: accent }]} /> : null}
      {children}
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  bar: {
    width: SIDEBAR_WIDTH,
    height: '100%',
    backgroundColor: colors.bgElevated,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingHorizontal: 12,
    paddingTop: 20,
    paddingBottom: 12,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingBottom: 18, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  logo: { width: 36, height: 36, borderRadius: 10 },
  brandName: { color: colors.text, fontSize: 18, fontWeight: '800' },
  brandEvent: { color: colors.textDim, fontSize: 12, marginTop: 1 },
  section: { color: colors.textDim, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 18, marginBottom: 6, paddingHorizontal: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, marginVertical: 1 },
  indicator: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  itemText: { fontSize: 14, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, paddingHorizontal: 6, borderTopWidth: 1, borderTopColor: colors.border },
  avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontWeight: '800' },
  userName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  userEmail: { color: colors.textDim, fontSize: 11 },
}));
