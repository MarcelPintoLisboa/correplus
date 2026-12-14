import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Switch, Text, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { RaceSwitcher, RaceTag } from '@/components/RaceSwitcher';
import { PercursoSalvo } from '@/components/Trajeto';
import { GradientButton, Input, Muted, Screen, SectionHeader } from '@/components/ui';
import { DateTimeFields } from '@/components/DateTimeFields';
import { formatPace, parseDateTimeBR, parseDuration, toDateInputBR, toTimeInput } from '@/lib/format';
import { relogio } from '@/lib/guiado';
import { lerResultado, limparResultado } from '@/lib/resultadoTreino';
import type { TrajetoSalvo } from '@/lib/trajeto';
import { supabase } from '@/lib/supabase';
import { pickImage, uploadImage } from '@/lib/upload';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, radius } from '@/theme';
import { isEn, t } from '@/i18n';

const FEELINGS = ['😫', '😕', '🙂', '😄', '🔥'];

export default function NewWorkout() {
  // vindo do treino guiado: tempo cronometrado; com gps=1, distância medida pelo GPS.
  // Os campos já vêm preenchidos e o corredor pode editar; editado, o treino deixa de ser "medido pelo GPS".
  const params = useLocalSearchParams<{ sessionId?: string; livre?: string; title?: string; km?: string; tempo?: string; gps?: string }>();
  // resultado guardado do treino guiado: da sessão do plano ou da corrida livre
  const chaveResultado = params.sessionId || (params.livre ? 'livre' : '');
  const { session } = useAuth();
  const { event, accent, accent2 } = useActiveEvent();
  const kmTexto = (v: string | number) => (isEn() ? String(v) : String(v).replace('.', ','));

  // resultado do treino (o que veio do treino guiado): base para o preenchimento e para o selo de GPS
  const [medido, setMedido] = useState<{ km: string; tempo: string; gps: boolean } | null>(() =>
    params.km || params.tempo ? { km: params.km ?? '', tempo: params.tempo ?? '', gps: params.gps === '1' } : null,
  );
  const porGps = !!medido?.gps;

  const [title, setTitle] = useState(params.title ?? '');
  const [km, setKm] = useState(params.km ? kmTexto(params.km) : '');
  const [time, setTime] = useState(params.tempo ?? '');

  // percurso do GPS do treino guiado (salvo junto com o treino para o desenho do trajeto)
  const [trajeto, setTrajeto] = useState<TrajetoSalvo | null>(null);

  // último treino guiado da sessão: traz o percurso e, se o registro abriu sem o resultado
  // (atalho "Registrar" da sessão, voltou depois…), preenche a distância e o tempo
  useEffect(() => {
    if (!chaveResultado) return;
    let vivo = true;
    lerResultado(chaveResultado).then((r) => {
      if (!vivo || !r) return;
      setTrajeto(r.trajeto ?? null);
      if (params.km && params.tempo) return;
      const kmR = r.km != null ? String(r.km) : '';
      const tempoR = relogio(r.segundos);
      setMedido({ km: kmR, tempo: tempoR, gps: r.gps });
      if (kmR) setKm((atual) => (atual && !r.gps ? atual : kmTexto(kmR)));
      setTime((atual) => atual || tempoR);
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveResultado]);
  const [when, setWhen] = useState(() => { const now = new Date().toISOString(); return { date: toDateInputBR(now), time: toTimeInput(now) }; });
  const [feeling, setFeeling] = useState(3);
  const [notes, setNotes] = useState('');
  const [isRace, setIsRace] = useState(false);
  const [photo, setPhoto] = useState<{ uri: string; mime: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const distance = Number(km.replace(',', '.'));
  const seconds = parseDuration(time);
  const pace = distance > 0 && seconds ? seconds / distance : null;
  const kmGps = Number(medido?.km);
  const segGps = medido?.tempo ? parseDuration(medido.tempo) : null;
  const editouGps = porGps && (Math.abs(distance - kmGps) > 0.005 || seconds !== segGps);
  const salvaComoGps = porGps && !editouGps;

  async function onSave() {
    if (!(distance > 0)) return Alert.alert(t('Informe a distância em km'));
    if (!seconds) return Alert.alert(t('Informe o tempo'), t('Formato: 45:30 ou 1:05:20'));
    const performedAt = parseDateTimeBR(when.date, when.time) ?? new Date().toISOString();
    setSaving(true);
    try {
      const photoUrl = photo ? await uploadImage(photo.uri, 'workouts', photo.mime) : null;
      const inserir = (extra: { source?: 'gps'; trajeto?: TrajetoSalvo }) => supabase
        .from('corre_workouts')
        .insert({
          ...extra,
          user_id: session!.user.id,
          event_id: event?.id ?? null,
          session_id: params.sessionId || null,
          title: title || t(isRace ? 'Prova' : 'Treino'),
          distance_km: distance,
          duration_seconds: seconds,
          performed_at: performedAt,
          feeling: feeling + 1,
          notes: notes || null,
          is_race: isRace,
          photo_url: photoUrl,
        })
        .select('id')
        .single();
      const extra = { ...(salvaComoGps ? { source: 'gps' as const } : {}), ...(trajeto ? { trajeto } : {}) };
      let { data, error } = await inserir(extra);
      // banco sem as migrations novas (source 'gps' recusado = 0033; coluna trajeto inexistente = 0035):
      // salva o treino mesmo assim, sem o que o banco ainda não aceita
      if (error && trajeto && (error.code === 'PGRST204' || error.code === '42703')) ({ data, error } = await inserir(salvaComoGps ? { source: 'gps' } : {}));
      if (error && error.code === '23514') ({ data, error } = await inserir({}));
      if (error || !data) throw error ?? new Error(t('Erro ao salvar'));
      if (chaveResultado) limparResultado(chaveResultado);
      // treino salvo: a pessoa decide se quer criar o post agora (não é obrigatório)
      const id = (data as { id: string }).id;
      const sair = () => (router.canGoBack() ? router.back() : router.replace('/'));
      const postar = () => router.replace(`/workout/${id}?fresh=1`);
      if (Platform.OS === 'web') {
        if (window.confirm(t('Treino registrado! Quer criar o post agora?'))) postar();
        else sair();
      } else {
        Alert.alert(t('Treino registrado! ✓'), t('Quer criar o post agora?'), [
          { text: t('Agora não'), style: 'cancel', onPress: sair },
          { text: t('Criar post'), onPress: postar },
        ], { cancelable: false });
      }
    } catch (e) {
      Alert.alert(t('Erro ao salvar'), (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen bottomInset={false} pullToRefresh={false}>
        <BackHeader title="Registrar treino" />
        {/* o treino fica na corrida escolhida aqui (vindo de uma sessão do plano, a corrida é a do plano) */}
        {params.sessionId ? <RaceTag prefix="Treino da corrida" /> : <RaceSwitcher label="Para qual corrida é este treino?" />}

        {/* percurso do GPS do treino feito com o app: vai junto e aparece no mapa da arte do post */}
        {trajeto ? (
          <View style={{ marginBottom: 16 }}>
            <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('PERCURSO DO GPS (VAI PARA O POST)')}</Text>
            <PercursoSalvo trajeto={trajeto} cor={accent} />
          </View>
        ) : null}

        <Pressable
          onPress={async () => {
            // sem recorte fixo: o enquadramento é ajustado depois, na arte do post
            const a = await pickImage();
            if (a) setPhoto({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
          }}
          style={{ height: 170, borderRadius: radius.lg, borderWidth: 2, borderStyle: 'dashed', borderColor: alpha(accent, 0.6), backgroundColor: alpha(accent, 0.06), alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 16 }}>
          {photo ? (
            <Image source={photo.uri} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          ) : (
            <>
              <Ionicons name="camera" size={32} color={accent} />
              <Text style={{ color: colors.text, fontWeight: '800', marginTop: 6 }}>{t('Adicionar foto')}</Text>
              <Muted style={{ fontSize: 10 }}>Vai para o fundo do seu post no Instagram</Muted>
            </>
          )}
        </Pressable>

        <Input label="Título" placeholder="Longão de domingo" value={title} onChangeText={setTitle} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Input label="Distância (km)" icon="map" placeholder={isEn() ? '10.0' : '10,0'} keyboardType="decimal-pad" value={km} onChangeText={setKm} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Tempo" icon="timer" placeholder="52:30" keyboardType="numbers-and-punctuation" value={time} onChangeText={setTime} />
          </View>
        </View>
        {porGps ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -6, marginBottom: 12 }}>
            <Ionicons name={editouGps ? 'create-outline' : 'navigate'} size={15} color={editouGps ? colors.warning : colors.success} />
            <Muted style={{ fontSize: 10, flex: 1 }}>
              {t(editouGps ? 'Você alterou o que o GPS mediu: o treino será salvo como digitado por você.' : 'Distância e tempo medidos pelo GPS no treino guiado. Pode ajustar se precisar.')}
            </Muted>
            {editouGps ? (
              <Pressable
                onPress={() => {
                  setKm(medido?.km ? kmTexto(medido.km) : '');
                  setTime(medido?.tempo ?? '');
                }}
                hitSlop={8}
              >
                <Text style={{ color: accent, fontWeight: '800', fontSize: 10 }}>{t('Usar o do GPS')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={{ backgroundColor: alpha(accent, 0.12), borderRadius: radius.md, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700', flexShrink: 1 }}>{t('PACE MÉDIO')}</Text>
          <Text style={{ color: accent, fontSize: 20, fontWeight: '900' }}>{formatPace(pace)} <Text style={{ fontSize: 12 }}>/km</Text></Text>
        </View>

        <DateTimeFields dateLabel="Data do treino" value={when} onChange={setWhen} />

        <SectionHeader title="Como você se sentiu?" />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
          {FEELINGS.map((f, i) => (
            <Pressable key={f} onPress={() => setFeeling(i)} style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: feeling === i ? alpha(accent, 0.25) : colors.surface, borderWidth: 2, borderColor: feeling === i ? accent : 'transparent', transform: [{ scale: feeling === i ? 1.1 : 1 }] }}>
              <Text style={{ fontSize: 20 }}>{f}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12, gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{t('Foi uma prova oficial?')}</Text>
            <Muted style={{ fontSize: 10 }}>Provas preparatórias aparecem com troféu 🏆</Muted>
          </View>
          <Switch value={isRace} onValueChange={setIsRace} trackColor={{ true: accent }} />
        </View>

        <Input label="Anotações" multiline placeholder="Como foi o treino?" value={notes} onChangeText={setNotes} />

        <GradientButton title="Salvar e gerar post" icon="logo-instagram" colorsPair={[accent, accent2]} onPress={onSave} loading={saving} style={{ marginTop: 8, marginBottom: 30 }} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
