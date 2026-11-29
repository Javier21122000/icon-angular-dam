import { IsBoolean, IsOptional } from 'class-validator';

export class AnalyzeAssetDto {
  /** Necessario per ripetere un'analisi già completata (sostituisce i dati AI). */
  @IsOptional()
  @IsBoolean({ message: 'force deve essere true o false' })
  force?: boolean;
}
