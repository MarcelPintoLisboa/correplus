import { Ionicons } from '@/components/Icone';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';

import { t } from '@/i18n';
import { alpha, colors, radius } from '@/theme';

/**
 * Aviso de versão nova (sem loja e sem serviço pago): consulta a última Release do GitHub,
 * onde o build publica o APK, o IPA e o instalador do Windows, e compara com a versão instalada.
 * No Android, o toque baixa o APK direto; nas outras plataformas, abre a página da Release.
 * "Depois" esconde o aviso daquela versão por 3 dias.
 */
const RELEASE_API = 'https://api.github.com/repos/MarcelPintoLisboa/correplus/releases/latest';
const ADIADO = 'nova-versao-adiada';

interface Release {
  tag_name: string;
  html_url: string;
  assets: { name: string; browser_download_url: string }[];
}

/** "1.0.38" > "1.0.37"? (compara número a número) */
function maior(a: string, b: string) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

export function NovaVersao() {
  const [nova, setNova] = useState<{ versao: string; url: string } | null>(null);

  useEffect(() => {
    // no navegador o site já é sempre o mais novo
    if (Platform.OS === 'web') return;
    // o Corre+ Dev é atualizado pelo build do ramo dev, não pelas versões oficiais
    if (Constants.expoConfig?.extra?.variante === 'dev') return;
    const atual = Constants.expoConfig?.version;
    if (!atual) return;
    let vivo = true;
    (async () => {
      try {
        const r = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
        if (!r.ok) return;
        const rel = (await r.json()) as Release;
        const versao = rel.tag_name.replace(/^v/, '');
        if (!/^\d+(\.\d+)*$/.test(versao) || !maior(versao, atual)) return;
        const adiado = await AsyncStorage.getItem(ADIADO).catch(() => null);
        if (adiado) {
          const [v, ate] = adiado.split('|');
          if (v === versao && Date.now() < Number(ate)) return;
        }
        const apk = rel.assets.find((a) => a.name.endsWith('.apk'));
        const url = Platform.OS === 'android' && apk ? apk.browser_download_url : rel.html_url;
        if (vivo) setNova({ versao, url });
      } catch {
        // sem internet ou GitHub fora: tenta de novo na próxima abertura
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  if (!nova) return null;

  const depois = () => {
    AsyncStorage.setItem(ADIADO, `${nova.versao}|${Date.now() + 3 * 86400000}`).catch(() => {});
    setNova(null);
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: alpha(colors.primary, 0.12), borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(colors.primary, 0.45), padding: 12, marginBottom: 14 }}>
      <Ionicons name="cloud-download" size={24} color={colors.primary} />
      <Pressable onPress={() => Linking.openURL(nova.url)} style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Nova versão {v} disponível', { v: nova.versao })}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 10 }}>
          {t(Platform.OS === 'android' ? 'Toque para baixar e instalar por cima. Seus dados continuam.' : 'Toque para ver como atualizar.')}
        </Text>
      </Pressable>
      <Pressable onPress={depois} hitSlop={10}>
        <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: 10 }}>{t('Depois')}</Text>
      </Pressable>
    </View>
  );
}
