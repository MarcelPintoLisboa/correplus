// Versão web/desktop: o "Compartilhar nos Stories" só existe no celular
// (a versão do celular fica em instagramStories.native.ts).
export const facebookAppId = '';

export async function storiesDisponivel(): Promise<boolean> {
  return false;
}

export async function compartilharNosStories(_imagemUri: string): Promise<void> {
  throw new Error('Compartilhar nos Stories só funciona no celular.');
}
