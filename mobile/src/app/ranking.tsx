import { exigeAnamnese } from '@/components/AnamneseObrigatoria';
import { BackHeader } from '@/components/Header';
import { RaceSwitcher } from '@/components/RaceSwitcher';
import { RankingRow, useRanking } from '@/components/PostRanking';
import { Card, EmptyState, Loading, Muted, Screen } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';

/** Lista completa do ranking de postagens de treino da corrida */
function RankingScreen() {
  const { session } = useAuth();
  const { event, accent } = useActiveEvent();
  const q = useRanking(event?.id);
  const uid = session?.user.id;
  const lista = q.data ?? [];
  const eu = lista.find((r) => r.user_id === uid);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <BackHeader title="Ranking de postagens" />
      <RaceSwitcher />
      {event ? (
        <Muted style={{ marginBottom: 12 }}>
          {t('Treinos postados no Instagram ou no mural da {name}. Cada treino conta uma vez.', { name: event.name })}
        </Muted>
      ) : null}

      {q.loading ? (
        <Loading />
      ) : !lista.length ? (
        <EmptyState icon="trophy" title="Ranking indisponível" message="Quando os corredores postarem treinos, o ranking aparece aqui." />
      ) : (
        <>
          {eu ? (
            <Card animated={false}>
              <Muted style={{ fontSize: 12, marginBottom: 4 }}>{t('Sua posição')}</Muted>
              <RankingRow item={eu} destaque accent={accent} />
            </Card>
          ) : null}
          <Card animated={false}>
            {lista.map((r) => (
              <RankingRow key={r.user_id} item={r} destaque={r.user_id === uid} accent={accent} />
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

// só depois da anamnese respondida (obrigatória para o corredor)
export default exigeAnamnese(RankingScreen);
