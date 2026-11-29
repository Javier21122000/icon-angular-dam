import { IsString, MaxLength, MinLength } from 'class-validator';

export class RenameAssetDto {
  /** Nuovo nome visualizzato; le regole complete sono in normalizeDisplayName. */
  @IsString({ message: 'name deve essere una stringa' })
  @MinLength(1, { message: 'name obbligatorio' })
  @MaxLength(300, { message: 'name troppo lungo' })
  name: string;
}
