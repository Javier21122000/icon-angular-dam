import { IsEnum } from 'class-validator';
import { AssetStatus } from '../entities/asset-status.enum.js';

export class UpdateAssetStatusDto {
  @IsEnum(AssetStatus, {
    message: 'status deve essere PENDING_REVIEW, APPROVED o REJECTED',
  })
  status: AssetStatus;
}
