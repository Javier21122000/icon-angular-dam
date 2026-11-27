/** Stato di revisione, deciso dall'operatore (mai dall'AI). */
export enum AssetStatus {
  PENDING_REVIEW = 'PENDING_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/** Stato dell'analisi AI (fase 4). */
export enum AiStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}
