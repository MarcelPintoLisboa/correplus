import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DesktopSidebar } from '@/components/DesktopSidebar';
import { ForcePasswordChange } from '@/components/ForcePasswordChange';
import { Loading } from '@/components/ui';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { LanguageProvider } from '@/i18n';
// registra a tarefa do GPS do treino guiado (precisa existir antes de qualquer tela)
import '@/lib/gps';
import { isSupabaseConfigured } from '@/lib/supabase';
import { instalarAlertWeb } from '@/lib/webAlert';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { EventProvider } from '@/providers/EventProvider';
import { colors, useThemeMode } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
// desktop/web: avisos e confirmações aparecem nas janelas do navegador
instalarAlertWeb();


function RootNavigator() {
  const { session, loading, profile } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  // Controle de acesso por redirecionamento: "/" sempre existe como rota
  // (evita a tela "Unmatched Route" no primeiro acesso sem login).
  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === '(auth)';
    if (!session && !inAuth) router.replace('/login');
    else if (session && inAuth) router.replace('/');
  }, [session, loading, segments, router]);

  if (!isSupabaseConfigured) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>Configure o Supabase</Text>
        <Text style={{ color: colors.textMuted, marginTop: 8 }}>
          Crie o arquivo mobile/.env com EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY (veja .env.example) e reinicie o Expo.
        </Text>
      </View>
    );
  }

  if (loading) return <Loading />;

  const modal = { presentation: 'modal' as const, headerShown: false };

  // modelo desktop (web com tela larga): menu fixo à esquerda em todas as telas logadas
  const showSidebar = isDesktop && !!session && segments[0] !== '(auth)' && !profile?.trocar_senha;

  return (
    <View style={{ flex: 1, flexDirection: showSidebar ? 'row' : 'column', backgroundColor: colors.bg }}>
    {showSidebar ? <DesktopSidebar /> : null}
    <View style={{ flex: 1 }}>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      <Stack.Screen name="corridas" />
      <Stack.Screen name="livres" />
      <Stack.Screen name="marcas" />
      <Stack.Screen name="workout/new" options={modal} />
      <Stack.Screen name="workout/[id]" />
      <Stack.Screen name="tips" />
      <Stack.Screen name="sponsors" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="ajuda" />
      <Stack.Screen name="updates" />
      <Stack.Screen name="ranking" />
      <Stack.Screen name="ranking-prova" />
      <Stack.Screen name="acumulado" />
      <Stack.Screen name="session/[id]" />
      <Stack.Screen name="guiado/[id]" options={{ gestureEnabled: false }} />
      <Stack.Screen name="anamnese" options={modal} />
      <Stack.Screen name="admin" />
    </Stack>
    </View>
    {/* 1º acesso com senha provisória: cobre o app até a pessoa criar a própria senha */}
    {session && profile?.trocar_senha ? (
      <View style={StyleSheet.absoluteFill}>
        <ForcePasswordChange />
      </View>
    ) : null}
    </View>
  );
}

export default function RootLayout() {
  const mode = useThemeMode();
  const base = mode === 'light' ? DefaultTheme : DarkTheme;
  const theme = { ...base, colors: { ...base.colors, background: colors.bg, card: colors.bg, primary: colors.primary, text: colors.text, border: colors.border } };
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ThemeProvider value={theme}>
        <LanguageProvider>
          {(lang) => (
            <AuthProvider>
              <EventProvider>
                <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
                {/* trocar o idioma ou o tema remonta as telas com os textos/cores novos */}
                <RootNavigator key={lang + '-' + mode} />
              </EventProvider>
            </AuthProvider>
          )}
        </LanguageProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
