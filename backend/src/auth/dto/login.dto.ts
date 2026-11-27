import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeEmail } from '../../users/email.util.js';

export class LoginDto {
  // normalizzata prima della validazione: " Demo@X.com " è accettata
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail({}, { message: 'email deve essere un indirizzo email valido' })
  @MaxLength(254, { message: 'email troppo lunga' })
  email: string;

  @IsString({ message: 'password deve essere una stringa' })
  @MinLength(1, { message: 'password obbligatoria' })
  // limite difensivo: evita di passare a bcrypt input arbitrariamente lunghi
  @MaxLength(128, { message: 'password troppo lunga' })
  password: string;
}
