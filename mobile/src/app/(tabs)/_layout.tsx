import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Redirect, Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/components/ui';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { agendarSaudades } from '@/lib/saudades';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent, useSemCorrida } from '@/providers/EventProvider';
import { t as tr } from '@/i18n';
import { alpha, colors, getThemeMode, themed } from '@/theme';

// exigeAnamnese: aba travada (cadeado) até o corredor responder a anamnese (só o Treino: o plano sai dela)
// exigeCorrida: aba escondida para quem ainda não tem corrida (só Início e Evolução)
const TABS: { name: string; label: string; icon: IconName; iconActive: IconName; adminOnly?: boolean; exigeAnamnese?: boolean; exigeCorrida?: boolean }[] = [
  { name: 'index', label: 'Início', icon: 'home-outline', iconActive: 'home' },
  { name: 'training', label: 'Treino', icon: 'barbell-outline', iconActive: 'barbell', exigeAnamnese: true, exigeCorrida: true },
  { name: 'results', label: 'Evolução', icon: 'stats-chart-outline', iconActive: 'stats-chart' },
  { name: 'community', label: 'Mural', icon: 'people-outline', iconActive: 'people', exigeCorrida: true },
  { name: 'event', label: 'Corrida', icon: 'flag-outline', iconActive: 'flag', exigeCorrida: true },
  // menu exclusivo do administrador (escondido para corredores)
  { name: 'gestao', label: 'Admin', icon: 'construct-outline', iconActive: 'construct', adminOnly: true },
];

// SDK 58: a tab bar customizada recebe emitter + navigateToTab (não há mais `navigation`)
type TabBarProps = Pick<BottomTabBarProps, 'state' | 'emitter' | 'navigateToTab'>;

function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { accent, anamnesePendente } = useActiveEvent();
  const { isAdmin } = useAuth();
  const semCorrida = useSemCorrida();
  return (
    <View style={[s.bar, { bottom: Math.max(insets.bottom, 12) }]}>
      {state.routes.map((route, i) => {
        const tab = TABS.find((t) => t.name === route.name);
        if (!tab || (tab.adminOnly && !isAdmin) || (tab.exigeCorrida && semCorrida)) return null;
        const focused = state.index === i;
        return (
          <TabItem
            key={route.key}
            tab={tab}
            focused={focused}
            accent={accent}
            locked={!!tab.exigeAnamnese && anamnesePendente}
            onPress={() => {
              const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !ev.defaultPrevented) {
                Haptics.selectionAsync().catch(() => {});
                navigateToTab(route.key);
              }
            }}
          />
        );
      })}
    </View>
  );
}

function TabItem({ tab, focused, accent, locked, onPress }: { tab: (typeof TABS)[number]; focused: boolean; accent: string; locked?: boolean; onPress: () => void }) {
  const v = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    v.value = withSpring(focused ? 1 : 0, { damping: 14 });
  }, [focused, v]);
  const pill = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: 0.6 + v.value * 0.4 }] }));
  const icon = useAnimatedStyle(() => ({ transform: [{ translateY: -v.value * 2 }, { scale: 1 + v.value * 0.1 }] }));
  return (
    <Pressable onPress={onPress} style={s.item}>
      <Animated.View style={[s.pill, { backgroundColor: alpha(accent, 0.2) }, pill]} />
      <Animated.View style={icon}>
        <Ionicons name={focused ? tab.iconActive : tab.icon} size={22} color={focused ? accent : locked ? colors.textDim : colors.textMuted} />
        {locked ? (
          <View style={s.lock}>
            <Ionicons name="lock-closed" size={9} color={colors.text} />
          </View>
        ) : null}
      </Animated.View>
      <Text style={[s.label, { color: focused ? colors.text : colors.textDim }]}>{tr(tab.label)}</Text>
    </Pressable>
  );
}

export default function TabsLayout() {
  const { session } = useAuth();
  const isDesktop = useIsDesktop();
  if (!session) return <Redirect href="/login" />;
  return (
    <>
    <LembreteSaudades />
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
      // no desktop o menu fica na lateral (DesktopSidebar, no layout raiz)
      tabBar={(props) => (isDesktop ? null : <TabBar {...props} />)}>
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: tr(t.label) }} />
      ))}
    </Tabs>
    </>
  );
}

/**
 * "Estamos com saudades": a cada vez que o app abre ou volta para a frente, as mensagens para quem
 * fica sem abrir o app são agendadas de novo (3, 7 e 14 dias), com o nome da corrida do corredor.
 */
function LembreteSaudades() {
  const { event } = useActiveEvent();
  const corrida = event?.name ?? null;
  useEffect(() => {
    void agendarSaudades(corrida);
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void agendarSaudades(corrida);
    });
    return () => sub.remove();
  }, [corrida]);
  return null;
}

const s = themed(() => StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    backgroundColor: alpha(colors.bgElevated, 0.97),
    borderRadius: 28,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: getThemeMode() === 'light' ? 0.12 : 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 20,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 6, right: 6, borderRadius: 20 },
  label: { fontSize: 9, fontWeight: '700', marginTop: 3 },
  lock: { position: 'absolute', right: -7, top: -4, width: 15, height: 15, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
}));
