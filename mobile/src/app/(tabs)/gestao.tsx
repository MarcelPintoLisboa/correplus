import { Ionicons } from '@/components/Icone';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { IconName } from '@/components/ui';

import { Avatar, Badge, Card, Chip, EmptyState, FadeIn, GradientButton, ListRow, Loading, Muted, Screen, SectionHeader, Title } from '@/components/ui';
import { resources } from '@/features/admin/resources';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import type { RaceEvent } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { alpha, colors, radius } from '@/theme';
import { t } from '@/i18n';

async function count(table: string) {
  const { count: n } = await supabase.from(table).select('*', { count: 'exact', head: true });
  return n ?? 0;
}

/** Menu do administrador: todas as funções de gestão, visível só para admins */
export default function GestaoScreen() {
  const { isAdmin, isAdminGeral, profile } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);

  const q = useAsync(async () => {
    const [events, registrations, leads, users] = await Promise.all([
      supabase.from('corre_events').select('*').order('event_date', { ascending: true }).then(unwrap) as Promise<RaceEvent[]>,
      count('corre_registrations'),
      count('corre_leads'),
      count('corre_usuarios'),
    ]);
    return { events, registrations, leads, users };
  }, []);

  const { reload } = q;
  useFocusEffect(
    useCallback(() => {
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!isAdmin) return <Redirect href="/" />;
  if (q.loading) return <Loading />;
  if (!q.data) {
    return (
      <Screen>
        <EmptyState icon="alert-circle" title={t('Não foi possível carregar')} message={q.error ? t(q.error) : undefined} action={t('Tentar de novo')} onAction={q.reload} />
      </Screen>
    );
  }

  const { events } = q.data;
  const upcoming = events.find((e) => new Date(e.event_date) >= new Date()) ?? events[events.length - 1];
  const ev = events.find((e) => e.id === selected) ?? upcoming ?? null;
  const c = colors.primary;
  const menu = Object.values(resources).filter((r) => r.showInMenu !== false);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Title>Administração</Title>
        <Badge label={isAdminGeral ? 'Admin geral' : 'Admin'} color={colors.lime} />
        <View style={{ flex: 1 }} />
        {/* foto do perfil: toca para abrir o perfil e trocar a foto */}
        <Pressable onPress={() => router.push('/profile')} hitSlop={6} accessibilityLabel={t('Meu perfil')}>
          <Avatar uri={profile?.avatar_url} name={profile?.full_name || profile?.email} size={44} />
        </Pressable>
      </View>
      <Muted style={{ marginBottom: 14 }}>{t(isAdminGeral ? 'Você vê todas as corridas de todos os gestores.' : 'Suas corridas, o conteúdo delas e os corredores associados.')}</Muted>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <Stat icon="flag" label="Corridas" value={events.length} color={colors.primary} />
        <Stat icon="people" label="Inscritos" value={q.data.registrations} color={colors.cyan} />
        <Stat icon="magnet" label="Leads" value={q.data.leads} color={colors.lime} />
        <Stat icon="key" label="Acessos" value={q.data.users} color={colors.warning} />
      </View>

      <GradientButton title="Nova corrida" icon="add" onPress={() => router.push('/admin/event-form')} />

      {!ev ? (
        <EmptyState icon="flag" title="Nenhuma corrida cadastrada" message="Crie a primeira corrida. Depois cadastre distâncias, planos de treino, dicas, patrocinadores e publicações aqui." />
      ) : (
        <>
          <SectionHeader title="Gerenciar corrida" action="Todas" onAction={() => router.push('/admin')} />
          {events.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {events.map((e) => (
                <Chip key={e.id} label={e.name} active={e.id === ev.id} onPress={() => setSelected(e.id)} />
              ))}
            </ScrollView>
          ) : null}

          <FadeIn>
            <View style={{ borderRadius: radius.lg, padding: 14, marginBottom: 12, backgroundColor: alpha(c, 0.15), borderWidth: 1, borderColor: alpha(c, 0.4) }}>
              <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14 }}>{ev.name}</Text>
              <Muted style={{ fontSize: 11 }}>
                {formatDate(ev.event_date, true)} · {ev.city ?? t('local a definir')} · {t(ev.status === 'published' ? 'Publicada' : ev.status === 'draft' ? 'Rascunho' : ev.status === 'finished' ? 'Finalizada' : 'Cancelada')}
              </Muted>
            </View>
          </FadeIn>

          <Card animated={false}>
            <ListRow icon="speedometer" color={c} title="Painel e resultados" subtitle="Indicadores e geração automática de planos" onPress={() => router.push(`/admin/event/${ev.id}`)} />
            <ListRow icon="color-palette" color={c} title="Personalizar corrida" subtitle="Nome, ícone, imagens, cores, local e links" onPress={() => router.push(`/admin/event-form?id=${ev.id}`)} />
          </Card>

          <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, marginBottom: 8, marginTop: 4 }}>{t('CONTEÚDO')}</Text>
          <Card animated={false}>
            {menu.map((r) => (
              <ListRow key={r.key} icon={r.icon} color={c} title={r.title} subtitle={r.description} onPress={() => router.push(`/admin/crud/${r.key}?parentId=${ev.id}`)} />
            ))}
          </Card>

          <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, marginBottom: 8, marginTop: 4 }}>{t('PARTICIPANTES E MARKETING')}</Text>
          <Card animated={false}>
            <ListRow icon="people" color={c} title="Corredores da corrida" subtitle="Associar corredores cadastrados e nº de peito" onPress={() => router.push(`/admin/registrations?eventId=${ev.id}`)} />
            <ListRow icon="cloud-upload" color={c} title="Importar corredores" subtitle="Planilha com nome, e-mail, telefone, Instagram e corrida" onPress={() => router.push(`/admin/importar?eventId=${ev.id}`)} />
            <ListRow icon="medkit" color={colors.warning} title="Desconfortos" subtitle="O que os corredores sentiram depois do treino, para ajustar o plano" onPress={() => router.push(`/admin/desconfortos?eventId=${ev.id}`)} />
            <ListRow icon="magnet" color={c} title="Leads (CRM)" subtitle="Funil, contatos, WhatsApp e exportação" onPress={() => router.push(`/admin/leads?eventId=${ev.id}`)} />
          </Card>
        </>
      )}

      <SectionHeader title="Geral" />
      <Card animated={false}>
        <ListRow icon="flag" color={colors.primary} title="Corridas de rua" subtitle="Criar, editar e excluir corridas" onPress={() => router.push('/admin')} />
        <ListRow icon="key" color={colors.warning} title={isAdminGeral ? 'Controle de acesso' : 'Meus corredores'} subtitle={isAdminGeral ? 'Gestores e corredores, ativar ou desativar' : 'Corredores que você cadastrou ou associou'} onPress={() => router.push('/admin/users')} />
        <ListRow icon="person-circle" color={colors.textMuted} title="Meu perfil" onPress={() => router.push('/profile')} />
      </Card>
    </Screen>
  );
}

function Stat({ icon, label, value, color }: { icon: IconName; label: string; value: number; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: colors.border }}>
      <Ionicons name={icon} size={16} color={color} />
      <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14, marginTop: 4 }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 9 }}>{t(label)}</Text>
    </View>
  );
}
