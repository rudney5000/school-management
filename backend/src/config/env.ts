import { z } from 'zod';

/**
 * An optional setting. Left empty (`NAME=` in a .env file, or an empty value
 * on a host), it counts as not set, rather than failing as an invalid value.
 */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT_BACKEND: z.coerce.number().int().positive().default(3000),
  // cloud: the hosted API. school: a campus's own server (ADR-010, ADR-013),
  // which has no chat and no video, and announces it through /api/capabilities.
  DEPLOYMENT_MODE: z.enum(['cloud', 'school']).default('cloud'),
  // On a school's server: who it is to the cloud, written by server:activate
  // (ADR-013 D4). Its sync starts only once this file exists.
  SERVER_IDENTITY_FILE: z.string().min(1).default('server-identity.json'),
  // On a school's server: where its nightly and pre-update backups go
  // (ADR-015 D8). Unset, nothing is backed up (the cloud has its own).
  BACKUP_DIR: optional(z.string().min(1)),
  // The folder of pg_dump and pg_restore; unset, they are looked up in PATH.
  PG_BIN_DIR: optional(z.string().min(1)),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  ALLOWED_ORIGINS: z
    .string()
    .min(1)
    .transform((value) => value.split(',').map((origin) => origin.trim())),
  // Optional: without it the API runs without Redis, as a school's local
  // server does (ADR-010 D7). The cloud sets it for the chat across instances.
  REDIS_HOST: optional(z.string().min(1)),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_TLS: z.coerce.boolean().default(false),
  // Where uploaded files go: an S3-compatible server in the cloud, or a folder
  // on the disk of a school's local server (ADR-010 D8).
  STORAGE_DRIVER: z.enum(['s3', 'disk']).default('s3'),
  // s3: the server and bucket (SeaweedFS locally).
  MINIO_ENDPOINT: optional(z.string().url()),
  MINIO_ROOT_USER: optional(z.string().min(1)),
  MINIO_ROOT_PASSWORD: optional(z.string().min(1)),
  MINIO_BUCKET_NAME: optional(z.string().min(1)),
  // disk: the folder, and the address browsers reach this API at, since they
  // send and fetch the files through it (e.g. http://192.168.1.10:3000).
  STORAGE_DIR: optional(z.string().min(1)),
  API_PUBLIC_URL: optional(
    z
      .string()
      .url()
      .transform((url) => url.replace(/\/+$/, '')),
  ),
  // Optional, all three or none: video calls and live classes need LiveKit,
  // which a school's local server does not run (ADR-010 D7).
  LIVEKIT_URL: optional(z.string().url()),
  LIVEKIT_API_KEY: optional(z.string().min(1)),
  LIVEKIT_API_SECRET: optional(z.string().min(1)),
});

/** The settings each storage driver cannot run without. */
const REQUIRED_BY_DRIVER = {
  s3: ['MINIO_ENDPOINT', 'MINIO_ROOT_USER', 'MINIO_ROOT_PASSWORD', 'MINIO_BUCKET_NAME'],
  disk: ['STORAGE_DIR', 'API_PUBLIC_URL'],
} as const;

const LIVEKIT_SETTINGS = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const;

const checkedEnvSchema = envSchema.superRefine((value, ctx) => {
  const livekitSet = LIVEKIT_SETTINGS.filter((name) => value[name]);
  if (livekitSet.length > 0 && livekitSet.length < LIVEKIT_SETTINGS.length) {
    for (const name of LIVEKIT_SETTINGS.filter((name) => !value[name])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [name],
        message: `${name} is required with ${livekitSet.join(', ')}: set all three LiveKit settings or none`,
      });
    }
  }

  for (const name of REQUIRED_BY_DRIVER[value.STORAGE_DRIVER]) {
    if (!value[name]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [name],
        message: `${name} is required when STORAGE_DRIVER=${value.STORAGE_DRIVER}`,
      });
    }
  }
});

export type Env = z.infer<typeof checkedEnvSchema>;

export const env: Env = checkedEnvSchema.parse(process.env);
