import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { UploadRateLimit } from '../common/rate-limit/rate-limit.decorators.js';
import type { User } from '../users/entities/user.entity.js';
import { AssetIdPipe } from './asset-id.pipe.js';
import { AssetsService, type UploadedImageFile } from './assets.service.js';
import type {
  AssetDetailDto,
  AssetListResponseDto,
} from './dto/asset-response.dto.js';
import { ListAssetsQueryDto } from './dto/list-assets.query.dto.js';
import { UpdateAssetStatusDto } from './dto/update-status.dto.js';

/** Tutte le rotte richiedono il JWT (guard globale) e operano solo sugli asset dell'utente. */
@Controller('assets')
export class AssetsController {
  constructor(private readonly assetsService: AssetsService) {}

  /**
   * Un file per richiesta, nel campo multipart `file`.
   * Rate limit per utente, verificato prima di ricevere il file.
   */
  @Post()
  @UploadRateLimit()
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @CurrentUser() user: User,
    @UploadedFile() file: UploadedImageFile | undefined,
  ): Promise<AssetDetailDto> {
    return this.assetsService.upload(user.id, file);
  }

  @Get()
  list(
    @CurrentUser() user: User,
    @Query() query: ListAssetsQueryDto,
  ): Promise<AssetListResponseDto> {
    return this.assetsService.list(user.id, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
  ): Promise<AssetDetailDto> {
    return this.assetsService.findOne(user.id, id);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
    @Body() dto: UpdateAssetStatusDto,
  ): Promise<AssetDetailDto> {
    return this.assetsService.updateStatus(user.id, id, dto.status);
  }
}
