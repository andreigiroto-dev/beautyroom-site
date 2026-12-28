import { Binary, MongoClient, type Collection, type Db, type ObjectId } from 'mongodb';
import type { AnamnesisData } from '$lib/anamnesis';
import {
  DEFAULT_MODALITIES_CONFIG,
  normalizeModalitiesConfig,
  type LoyaltyModalitiesConfig,
  type LoyaltyModality
} from '$lib/loyalty';
import { readSecret } from './secrets';

export interface UserDoc {
  _id?: ObjectId;
  name: string;
  email: string;
  phone: string;
  cpf?: string;
  passwordHash: string;
  pointsBalance: number;
  lifetimePoints: number;
  rewardsRedeemed: number;
  referralPointsBalance?: number;
  referralLifetimePoints?: number;
  referralRewardsRedeemed?: number;
  socialPointsBalance?: number;
  socialLifetimePoints?: number;
  socialRewardsRedeemed?: number;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
}

export interface SessionDoc {
  _id?: ObjectId;
  tokenHash: string;
  role: 'client' | 'admin' | 'admin_2fa_pending';
  userId?: ObjectId | null;
  adminUsername?: string | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface PointLedgerDoc {
  _id?: ObjectId;
  userId: ObjectId;
  modality?: LoyaltyModality;
  type: 'earn' | 'redeem' | 'adjust';
  delta: number;
  balanceAfter: number;
  serviceId?: string | null;
  serviceName: string;
  note?: string;
  createdAt: Date;
  createdBy: string;
}

export interface AdminUserDoc {
  _id?: ObjectId;
  username: string;
  displayName: string;
  role: 'owner' | 'admin';
  passwordHash: string;
  totpSecretEnc: string;
  pendingTotpSecretEnc?: string;
  totpEnabled: boolean;
  isConfigured: boolean;
  lastTotpStep?: number | null;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
}

export interface LoyaltySettingsDoc {
  _id: string;
  pointsPerReward: number;
  rewardTitle: string;
  rewardDescription: string;
  isActive: boolean;
  modalities?: LoyaltyModalitiesConfig;
  updatedAt: Date;
}

export interface ClientRecordDoc {
  _id?: ObjectId;
  name: string;
  phone: string;
  birthDate: string;
  birthMonth: number | null;
  services: string[];
  notes: string;
  anamnesis?: AnamnesisData;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClientPhotoDoc {
  _id?: ObjectId;
  recordId: ObjectId;
  slotIndex: number; // 0..9 (10 fotos em HD por cliente)
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: Binary;
  sizeBytes: number;
  caption: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AppointmentDoc {
  _id?: ObjectId;
  userId?: ObjectId | null;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  date: string;
  time: string;
  startAt: Date;
  durationMinutes: number;
  serviceIds: string[];
  serviceNames: string[];
  priceTotal: number;
  sinalValue: number;
  balanceValue: number;
  paymentMethod: 'pix' | 'card' | 'manual';
  paymentStatus: 'confirmed' | 'pending_pix';
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_LOYALTY_SETTINGS: Omit<LoyaltySettingsDoc, '_id' | 'updatedAt'> & {
  modalities: LoyaltyModalitiesConfig;
} = {
  pointsPerReward: DEFAULT_MODALITIES_CONFIG.attendance.pointsPerReward,
  rewardTitle: DEFAULT_MODALITIES_CONFIG.attendance.rewardTitle,
  rewardDescription: DEFAULT_MODALITIES_CONFIG.attendance.rewardDescription,
  isActive: true,
  modalities: DEFAULT_MODALITIES_CONFIG
};

export class DatabaseUnavailableError extends Error {
  constructor(message = 'Banco de dados do Clube Fidelidade não configurado.') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

let clientPromise: Promise<MongoClient> | null = null;
let indexesInitialized = false;

function getDbNameFromUri(uri: string): string {
  try {
    const parsed = new URL(uri);
    const dbFromPath = parsed.pathname.replace(/^\/+/, '').trim();
    if (dbFromPath) return dbFromPath;
  } catch {
    // Usa fallback padrão
  }
  return 'beautyroom';
}

export async function getDb(): Promise<Db> {
  const uri = readSecret('mongodb_uri', 'MONGODB_URI');
  if (!uri) {
    throw new DatabaseUnavailableError(
      'MONGODB_URI não configurada. Defina MONGODB_URI no .env local ou o Docker Secret mongodb_uri.'
    );
  }

  if (!clientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000
    });
    clientPromise = client.connect().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }

  const connectedClient = await clientPromise;
  const db = connectedClient.db(getDbNameFromUri(uri));

  if (!indexesInitialized) {
    indexesInitialized = true;
    await ensureIndexes(db).catch(() => {
      indexesInitialized = false;
    });
  }

  return db;
}

export const SEEDED_ADMIN_USERS: Array<{
  username: string;
  displayName: string;
  role: 'owner' | 'admin';
}> = [
  { username: 'andrei.giroto', displayName: 'Andrei Giroto', role: 'admin' },
  { username: 'thais.leite', displayName: 'Thais Leite', role: 'owner' }
];

async function ensureIndexes(db: Db): Promise<void> {
  const users = db.collection<UserDoc>('users');
  const sessions = db.collection<SessionDoc>('sessions');
  const ledger = db.collection<PointLedgerDoc>('point_ledger');
  const records = db.collection<ClientRecordDoc>('client_records');
  const adminUsers = db.collection<AdminUserDoc>('admin_users');
  const appointments = db.collection<AppointmentDoc>('appointments');
  const photos = db.collection<ClientPhotoDoc>('client_photos');

  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true, name: 'uniq_user_email' }),
    users.createIndex({ phone: 1 }, { unique: true, name: 'uniq_user_phone' }),
    sessions.createIndex({ tokenHash: 1 }, { unique: true, name: 'uniq_session_token' }),
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'ttl_session_exp' }),
    ledger.createIndex({ userId: 1, createdAt: -1 }, { name: 'idx_ledger_user_date' }),
    records.createIndex({ phone: 1 }, { unique: true, name: 'uniq_record_phone' }),
    records.createIndex({ birthMonth: 1 }, { name: 'idx_record_birth_month' }),
    records.createIndex({ services: 1 }, { name: 'idx_record_services' }),
    adminUsers.createIndex({ username: 1 }, { unique: true, name: 'uniq_admin_username' }),
    photos.createIndex(
      { recordId: 1, slotIndex: 1 },
      { unique: true, name: 'uniq_photo_record_slot' }
    ),
    appointments.createIndex({ clientPhone: 1, startAt: -1 }, { name: 'idx_appt_phone_start' }),
    appointments.createIndex({ userId: 1, startAt: -1 }, { name: 'idx_appt_user_start' }),
    appointments.createIndex({ clientEmail: 1, startAt: -1 }, { name: 'idx_appt_email_start' }),
    appointments.createIndex(
      { clientPhone: 1, date: 1, time: 1 },
      { unique: true, name: 'uniq_appt_phone_slot' }
    )
  ]);

  const now = new Date();
  await Promise.all(
    SEEDED_ADMIN_USERS.map((seed) =>
      adminUsers.updateOne(
        { username: seed.username },
        {
          $setOnInsert: {
            username: seed.username,
            displayName: seed.displayName,
            role: seed.role,
            passwordHash: '',
            totpSecretEnc: '',
            pendingTotpSecretEnc: '',
            totpEnabled: false,
            isConfigured: false,
            lastTotpStep: null,
            createdAt: now,
            updatedAt: now
          }
        },
        { upsert: true }
      )
    )
  );
}

export async function getCollections(): Promise<{
  users: Collection<UserDoc>;
  sessions: Collection<SessionDoc>;
  ledger: Collection<PointLedgerDoc>;
  settings: Collection<LoyaltySettingsDoc>;
  records: Collection<ClientRecordDoc>;
  adminUsers: Collection<AdminUserDoc>;
  appointments: Collection<AppointmentDoc>;
  photos: Collection<ClientPhotoDoc>;
}> {
  const db = await getDb();
  return {
    users: db.collection<UserDoc>('users'),
    sessions: db.collection<SessionDoc>('sessions'),
    ledger: db.collection<PointLedgerDoc>('point_ledger'),
    settings: db.collection<LoyaltySettingsDoc>('loyalty_settings'),
    records: db.collection<ClientRecordDoc>('client_records'),
    adminUsers: db.collection<AdminUserDoc>('admin_users'),
    appointments: db.collection<AppointmentDoc>('appointments'),
    photos: db.collection<ClientPhotoDoc>('client_photos')
  };
}

export async function getLoyaltySettings(): Promise<
  LoyaltySettingsDoc & { modalities: LoyaltyModalitiesConfig }
> {
  const { settings } = await getCollections();
  const existing = await settings.findOne({ _id: 'default' });
  if (existing) {
    const modalities = normalizeModalitiesConfig(existing);
    return {
      ...existing,
      pointsPerReward: modalities.attendance.pointsPerReward,
      rewardTitle: modalities.attendance.rewardTitle,
      rewardDescription: modalities.attendance.rewardDescription,
      isActive: modalities.attendance.isActive,
      modalities
    };
  }

  const doc: LoyaltySettingsDoc & { modalities: LoyaltyModalitiesConfig } = {
    _id: 'default',
    ...DEFAULT_LOYALTY_SETTINGS,
    updatedAt: new Date()
  };
  await settings.updateOne({ _id: 'default' }, { $setOnInsert: doc }, { upsert: true });
  return doc;
}
