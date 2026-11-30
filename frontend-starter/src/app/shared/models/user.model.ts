/** Public user data returned by the API. */
export interface User {
  id: string;
  name: string;
  email: string;
  bio: string;
  hasAvatar: boolean;
  createdAt: string;
}