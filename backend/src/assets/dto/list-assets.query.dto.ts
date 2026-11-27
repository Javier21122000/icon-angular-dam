import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AssetStatus } from '../entities/asset-status.enum.js';
import { normalizeTag } from '../tags.util.js';

const trimOrUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class ListAssetsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page deve essere un intero' })
  @Min(1, { message: 'page deve essere almeno 1' })
  @Max(100000, { message: 'page troppo grande' })
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit deve essere un intero' })
  @Min(1, { message: 'limit deve essere almeno 1' })
  @Max(100, { message: 'limit non può superare 100' })
  limit: number = 24;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsEnum(AssetStatus, {
    message: 'status deve essere PENDING_REVIEW, APPROVED o REJECTED',
  })
  status?: AssetStatus;

  /** Confrontato in forma normalizzata (minuscolo, spazi compattati). */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const v = trimOrUndefined({ value });
    return typeof v === 'string' ? normalizeTag(v) : v;
  })
  @IsString({ message: 'tag deve essere una stringa singola' })
  @MaxLength(50, { message: 'tag troppo lungo' })
  tag?: string;

  /** Ricerca parziale, senza distinzione maiuscole/minuscole, nel nome del file. */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString({ message: 'q deve essere una stringa singola' })
  @MaxLength(100, { message: 'q troppo lungo' })
  q?: string;
}
