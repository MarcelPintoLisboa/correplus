import { exigeAnamnese } from '@/components/AnamneseObrigatoria';
import { useEffect, useState } from 'react';

import { BackHeader } from '@/components/Header';
import { EmptyState, Loading, Muted, Screen } from '@/components/ui';
import { UpdatesList, useUpdates } from '@/components/UpdatesFeed';
import { RaceSwitcher } from '@/components/RaceSwitcher';
import { t } from '@/i18n';
import { useActiveEvent } from '@/providers/EventProvider';

/** Todas as atualizações da corrida escolhida */
function UpdatesScreen() {
  const { registrations, event } = useActiveEvent();
  const u = useUpdates(event?.id, 100);
  const { loading, seenAt, markSeen } = u;
  // guarda o "visto até" de antes de abrir (para destacar o que é novo) e marca tudo como
  // visto. É por corrida: trocando a corrida aqui mesmo, faz de novo para a corrida nova.
  const [snapshot, setSnapshot] = useState<{ eventId: string; at: string } | null>(null);
  useEffect(() => {
    if (loading || !seenAt || !event || snapshot?.eventId === event.id) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSnapshot({ eventId: event.id, at: seenAt });
    markSeen();
  }, [loading, seenAt, snapshot, markSeen, event]);

  if (u.loading) return <Loading />;
  return (
    <Screen refreshing={false} onRefresh={u.refresh} bottomInset={false}>
      <BackHeader title="Atualizações" />
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>
        {event ? t('Tudo o que a organização adicionou ou mudou na {name}.', { name: event.name }) : t('Tudo o que a organização adicionou ou mudou na sua corrida.')}
      </Muted>
      <RaceSwitcher />
      {!u.items.length ? <EmptyState icon="notifications-outline" title="Nada por aqui ainda" message="Quando a organização publicar algo nas suas corridas, aparece aqui." /> : null}
      {u.items.length ? <UpdatesList items={u.items} seenAt={snapshot?.eventId === event?.id ? snapshot?.at ?? null : null} registrations={registrations} /> : null}
    </Screen>
  );
}

// só depois da anamnese respondida (obrigatória para o corredor)
export default exigeAnamnese(UpdatesScreen);
