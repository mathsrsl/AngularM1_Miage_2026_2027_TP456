/** Données visibles par les autres utilisateurs : jamais l'e-mail (§1.2). */
export interface PublicUser {
  id: string;
  name: string;
  hasAvatar: boolean;
}
