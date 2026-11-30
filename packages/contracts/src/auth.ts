export type RegisterInput = { email: string; displayName: string; password: string };
export type LoginInput = Pick<RegisterInput, 'email' | 'password'>;
export type AccountProfile = { userId: string; email: string; displayName: string };
