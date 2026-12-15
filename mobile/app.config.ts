/**
 * Duas versões do mesmo app, instaláveis lado a lado no mesmo celular:
 *
 *   oficial (padrão)      → "Corre+",     com.streetrunning.app      → lojas (Google Play e App Store) e Release do GitHub
 *   APP_VARIANT=dev        → "Corre+ Dev", com.streetrunning.app.dev → para testar antes (workflow build-dev.yml, ramo dev)
 *
 * O resto da configuração fica no app.json (versão, permissões, plugins). Este arquivo só troca,
 * na versão Dev, o nome, o identificador, o esquema de links e o ícone (com a faixa DEV).
 * As duas usam o mesmo banco (EXPO_PUBLIC_SUPABASE_URL, se definido, troca o banco do build).
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const dev = process.env.APP_VARIANT === 'dev';
  const base = config as ExpoConfig;
  const extra = { ...base.extra, variante: dev ? 'dev' : 'oficial' };
  if (!dev) return { ...base, extra };

  return {
    ...base,
    name: 'Corre+ Dev',
    scheme: 'streetrunning-dev',
    icon: './assets/images/icon-dev.png',
    ios: {
      ...base.ios,
      icon: './assets/images/icon-dev.png',
      bundleIdentifier: 'com.streetrunning.app.dev',
    },
    android: {
      ...base.android,
      package: 'com.streetrunning.app.dev',
      adaptiveIcon: {
        ...base.android?.adaptiveIcon,
        foregroundImage: './assets/images/android-icon-foreground-dev.png',
      },
    },
    extra,
  };
};
