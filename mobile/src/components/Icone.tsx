import { Ionicons as IoniconsBase, MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

/**
 * Ícones do app: o Ionicons de sempre, mais o ícone de corrida.
 * O Ionicons não tem um boneco correndo (o `walk` está andando), então `corrida`
 * desenha o `run-fast` do MaterialCommunityIcons. Use `corrida` em tudo o que é
 * corrida, treino ou plano (aba Treino, Corrida livre, histórico, Admin...).
 */
export type NomeIcone = ComponentProps<typeof IoniconsBase>['name'] | 'corrida';

type Props = Omit<ComponentProps<typeof IoniconsBase>, 'name'> & { name: NomeIcone };

export function Ionicons({ name, ...rest }: Props) {
  if (name === 'corrida') return <MaterialCommunityIcons name="run-fast" {...(rest as Omit<ComponentProps<typeof MaterialCommunityIcons>, 'name'>)} />;
  return <IoniconsBase name={name} {...rest} />;
}
Ionicons.glyphMap = IoniconsBase.glyphMap;
