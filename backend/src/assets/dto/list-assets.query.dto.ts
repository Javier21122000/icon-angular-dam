import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsUUID,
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

/** Filtri comuni a galleria ed export CSV (combinati in AND). */
export class AssetFiltersDto {
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsEnum(AssetStatus, {
    message: 'status deve essere PENDING_REVIEW, APPROVED o REJECTED',
  })
  status?: AssetStatus;

  /**
   * Corrispondenza parziale su ciascun tag, senza distinzione maiuscole/minuscole
   * ("tazz" trova "tazzina"); valore normalizzato (spazi compattati).
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const v = trimOrUndefined({ value });
    return typeof v === 'string' ? normalizeTag(v) : v;
  })
  @IsString({ message: 'tag deve essere una stringa singola' })
  @MaxLength(50, { message: 'tag troppo lungo' })
  tag?: string;

  /** Ricerca parziale, senza distinzione maiuscole/minuscole, in nome file, tag e descrizione. */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString({ message: 'q deve essere una stringa singola' })
  @MaxLength(100, { message: 'q troppo lungo' })
  q?: string;
}

export class ListAssetsQueryDto extends AssetFiltersDto {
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
}

/** Limiti dell'export (vedi docs/API.md). */
export const EXPORT_MAX_LATEST = 10000;
export const EXPORT_MAX_IDS = 1000;

/** GET /api/assets/export.csv: filtri della galleria, più le ultime N. */
export class ExportAssetsQueryDto extends AssetFiltersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'latest deve essere un intero' })
  @Min(1, { message: 'latest deve essere almeno 1' })
  @Max(EXPORT_MAX_LATEST, {
    message: `latest non può superare ${EXPORT_MAX_LATEST}`,
  })
  latest?: number;
}

/** POST /api/assets/export.csv: come la GET, più la selezione per ID (anche numerosa). */
export class ExportAssetsBodyDto extends ExportAssetsQueryDto {
  @IsOptional()
  @IsArray({ message: 'ids deve essere un array' })
  @ArrayNotEmpty({ message: 'ids non può essere vuoto' })
  @ArrayMaxSize(EXPORT_MAX_IDS, {
    message: `ids può contenere al massimo ${EXPORT_MAX_IDS} elementi`,
  })
  @ArrayUnique({ message: 'ids contiene duplicati' })
  @IsUUID('all', { each: true, message: 'ids deve contenere solo UUID validi' })
  ids?: string[];
}
