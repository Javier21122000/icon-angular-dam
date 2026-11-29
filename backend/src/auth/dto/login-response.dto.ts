import type { UserResponseDto } from '../../users/dto/user-response.dto.js';

/**
 * Risposta di login e di GET /api/auth/session. Il JWT non è nel body: arriva
 * solo nel cookie HttpOnly della sessione.
 */
export class LoginResponseDto {
  /** Da inviare in memoria nell'header X-CSRF-Token per POST/PATCH/DELETE. */
  csrfToken: string;
  /** Secondi residui della sessione. */
  expiresIn: number;
  user: UserResponseDto;
}
