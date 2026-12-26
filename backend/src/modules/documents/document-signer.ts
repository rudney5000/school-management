import { accountsOf } from './document-accounts';

/** Who signs for the school without needing a delegation. */
const HEADS = ['director', 'super_admin'];

/** The title printed above the signature, by the role of the person issuing. */
const TITLES: Record<string, string> = {
  super_admin: 'L’administration de la plateforme',
  director: 'Le Directeur',
  secretary: 'Pour le Directeur et par délégation, la Secrétaire',
  admin: 'Pour le Directeur et par délégation, l’Administrateur',
  treasurer: 'Pour le Directeur et par délégation, le Trésorier',
};

export const signsByDelegation = (role: string): boolean => !HEADS.includes(role);

/**
 * What an issued document prints as its signature. It is read once, at issue:
 * the stored PDF keeps it even if the person later changes name or role.
 */
export async function signerOf(user: { id: string; role: string }) {
  const account = (await accountsOf([user.id])).get(user.id);
  return { title: TITLES[user.role] ?? '', name: account?.staffName ?? '' };
}
