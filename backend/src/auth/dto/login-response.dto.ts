import type { UserResponseDto } from '../../users/dto/user-response.dto.js';

export class LoginResponseDto {
  accessToken: string;
  tokenType: 'Bearer';
  /** Durata del token in secondi. */
  expiresIn: number;
  user: UserResponseDto;
}
