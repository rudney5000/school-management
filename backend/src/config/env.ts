import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT_BACKEND: z.coerce.number().int().positive().default(3000),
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
  REDIS_HOST: z.string().min(1).optional(),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_TLS: z.coerce.boolean().default(false),
  // Where uploaded files go: an S3-compatible server in the cloud, or a folder
  // on the disk of a school's local server (ADR-010 D8).
  STORAGE_DRIVER: z.enum(['s3', 'disk']).default('s3'),
  // s3: the server and bucket (SeaweedFS locally).
  MINIO_ENDPOINT: z.string().url().optional(),
  MINIO_ROOT_USER: z.string().min(1).optional(),
  MINIO_ROOT_PASSWORD: z.string().min(1).optional(),
  MINIO_BUCKET_NAME: z.string().min(1).optional(),
  // disk: the folder, and the address browsers reach this API at, since they
  // send and fetch the files through it (e.g. http://192.168.1.10:3000).
  STORAGE_DIR: z.string().min(1).optional(),
  API_PUBLIC_URL: z
    .string()
    .url()
    .transform((url) => url.replace(/\/+$/, ''))
    .optional(),
  LIVEKIT_URL: z.string().url(),
  LIVEKIT_API_KEY: z.string().min(1),
  LIVEKIT_API_SECRET: z.string().min(1),
});

/** The settings each storage driver cannot run without. */
const REQUIRED_BY_DRIVER = {
  s3: ['MINIO_ENDPOINT', 'MINIO_ROOT_USER', 'MINIO_ROOT_PASSWORD', 'MINIO_BUCKET_NAME'],
  disk: ['STORAGE_DIR', 'API_PUBLIC_URL'],
} as const;

const checkedEnvSchema = envSchema.superRefine((value, ctx) => {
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
