import { Asset } from '../assets/entities/asset.entity.js';
import { User } from '../users/entities/user.entity.js';

/** Elenco esplicito delle entità (niente glob: funziona uguale in app, CLI e test). */
export const entities = [User, Asset];
