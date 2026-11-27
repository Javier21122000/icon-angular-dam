import { ParseUUIDPipe } from '@nestjs/common';
import { AssetErrors } from './asset-errors.js';

/** ID non UUID → 404 ASSET_NOT_FOUND, come un asset inesistente. */
export const AssetIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => AssetErrors.notFound(),
});
