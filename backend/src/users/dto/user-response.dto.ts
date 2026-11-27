import type { User } from '../entities/user.entity.js';

/** Rappresentazione pubblica di un utente: mai passwordHash. */
export class UserResponseDto {
  id: string;
  email: string;
  displayName: string;

  static fromEntity(user: User): UserResponseDto {
    return { id: user.id, email: user.email, displayName: user.displayName };
  }
}
