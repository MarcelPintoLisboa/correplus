import { Stack } from 'expo-router';
import { View } from 'react-native';

import { useIsDesktop } from '@/hooks/useIsDesktop';
import { colors } from '@/theme';

export default function AuthLayout() {
  const isDesktop = useIsDesktop();
  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="signup" />
      <Stack.Screen name="email-confirmado" />
    </Stack>
  );
  if (!isDesktop) return stack;
  // desktop: login e cadastro numa coluna centralizada (no celular fica igual)
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 480 }}>{stack}</View>
    </View>
  );
}
