export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}
export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: AuthUser;
}
