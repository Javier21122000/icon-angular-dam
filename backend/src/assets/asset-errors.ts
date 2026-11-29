import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';

/** Errori del dominio asset, nel formato { statusCode, code, message }. */
export const AssetErrors = {
  noFile: () =>
    new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'Nessun file ricevuto nel campo "file".',
    }),
  invalidName: (detail: string) =>
    new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'Nome non valido.',
      details: [detail],
    }),
  notFound: () =>
    new NotFoundException({
      code: 'ASSET_NOT_FOUND',
      message: 'Asset non trovato.',
    }),
  unsupportedFormat: () =>
    new HttpException(
      {
        code: 'UNSUPPORTED_FORMAT',
        message: 'Formato non supportato: sono accettati solo JPEG e PNG.',
      },
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    ),
  rawNotSupported: () =>
    new HttpException(
      {
        code: 'UNSUPPORTED_FORMAT',
        message:
          'I file RAW (es. CR2, NEF, ARW, DNG) non sono supportati: carica un JPEG o PNG.',
      },
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    ),
  invalidImage: () =>
    new UnprocessableEntityException({
      code: 'INVALID_IMAGE',
      message: 'Immagine non leggibile o danneggiata.',
    }),
  imageTooLarge: (maxPixels: number) =>
    new PayloadTooLargeException({
      code: 'IMAGE_TOO_LARGE',
      message: `L'immagine supera il limite di ${Math.round(maxPixels / 1_000_000)} megapixel.`,
    }),
  storageUnavailable: () =>
    new HttpException(
      {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Archiviazione non disponibile. Riprova più tardi.',
      },
      HttpStatus.SERVICE_UNAVAILABLE,
    ),
};
