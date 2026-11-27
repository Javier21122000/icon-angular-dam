import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Rende pubblica una rotta: per default tutte richiedono il JWT. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
