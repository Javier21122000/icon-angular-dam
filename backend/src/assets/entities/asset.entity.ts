import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { AiStatus, AssetStatus } from './asset-status.enum.js';

/**
 * Una fotografia valida archiviata. Gli indici (owner_id, created_at DESC,
 * id DESC) e (owner_id, status) sono definiti nella migrazione.
 * Non viene mai restituita direttamente: si usa AssetResponseDto.
 */
@Entity('assets')
export class Asset {
  /** Generato dal backend prima dell'upload, per derivare le chiavi di storage. */
  @PrimaryColumn('uuid', { primaryKeyConstraintName: 'PK_assets' })
  id: string;

  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_id', foreignKeyConstraintName: 'FK_assets_owner' })
  owner?: User;

  /** Nome del file al caricamento: metadato immutabile. */
  @Column({ name: 'original_name', type: 'varchar', length: 255 })
  originalName: string;

  /** Nome visualizzato, modificabile (rinomina); non è mai un percorso. */
  @Column({ name: 'display_name', type: 'varchar', length: 255 })
  displayName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 20 })
  mimeType: 'image/jpeg' | 'image/png';

  @Column({ name: 'size_bytes', type: 'integer' })
  sizeBytes: number;

  /** Dimensioni come visualizzate, cioè dopo l'orientamento EXIF. */
  @Column({ type: 'integer' })
  width: number;

  @Column({ type: 'integer' })
  height: number;

  /**
   * Ora locale della fotocamera "YYYY-MM-DD HH:mm:ss", senza fuso orario.
   * Nel DB è `timestamp without time zone` (vedi migrazione); qui è dichiarata
   * varchar di proposito: TypeORM convertirebbe un `timestamp` in Date nel fuso
   * del server, alterando l'ora (es. nelle ore saltate dall'ora legale).
   * Il parser pg in typeorm.options.ts restituisce il valore grezzo.
   */
  @Column({ name: 'captured_at', type: 'varchar', nullable: true })
  capturedAt: string | null;

  @Column({ name: 'camera_make', type: 'varchar', length: 100, nullable: true })
  cameraMake: string | null;

  @Column({
    name: 'camera_model',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  cameraModel: string | null;

  @Column({ name: 'original_key', type: 'varchar', length: 255 })
  originalKey: string;

  @Column({ name: 'thumbnail_key', type: 'varchar', length: 255 })
  thumbnailKey: string;

  @Column({ name: 'preview_key', type: 'varchar', length: 255 })
  previewKey: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  color: string | null;

  @Column({
    name: 'product_type',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  productType: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  background: string | null;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  tags: string[];

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: AssetStatus,
    enumName: 'asset_status',
    default: AssetStatus.PENDING_REVIEW,
  })
  status: AssetStatus;

  @Column({
    name: 'ai_status',
    type: 'enum',
    enum: AiStatus,
    enumName: 'ai_status',
    default: AiStatus.PENDING,
  })
  aiStatus: AiStatus;

  @Column({
    name: 'ai_error_code',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  aiErrorCode: string | null;

  /** Inizio dell'analisi in corso: blocca richieste concorrenti, sblocca le analisi rimaste appese. */
  @Column({ name: 'ai_started_at', type: 'timestamptz', nullable: true })
  aiStartedAt: Date | null;

  /** Fine dell'ultima analisi riuscita. */
  @Column({ name: 'ai_analyzed_at', type: 'timestamptz', nullable: true })
  aiAnalyzedAt: Date | null;

  /** Provider che ha prodotto i dati AI correnti (tracciabilità, non esposto). */
  @Column({ name: 'ai_provider', type: 'varchar', length: 30, nullable: true })
  aiProvider: string | null;

  /** Modello che ha prodotto i dati AI correnti (tracciabilità, non esposto). */
  @Column({ name: 'ai_model', type: 'varchar', length: 100, nullable: true })
  aiModel: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
