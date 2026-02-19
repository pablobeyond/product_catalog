const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const { z } = require("zod");

function loadEnv() {
  const explicit = process.env.ENV_FILE;
  const defaultPath = path.resolve(__dirname, "..", "..", ".env");
  const envPath = explicit ? path.resolve(explicit) : defaultPath;

  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  } else {
    dotenv.config();
  }
}

loadEnv();

const envSchema = z.object({
  POSTGRES_HOST: z.string().min(1),
  POSTGRES_PORT: z.coerce.number().int().positive().default(5432),
  POSTGRES_DATABASE: z.string().min(1),
  POSTGRES_USER: z.string().min(1),
  POSTGRES_PASSWORD: z.string().min(1),
  POSTGRES_SSL: z
    .string()
    .optional()
    .transform((v) => (v ?? "false").toLowerCase())
    .refine((v) => v === "true" || v === "false")
    .transform((v) => v === "true"),
  POSTGRES_SSL_MODE: z.string().optional().default("disable"),

  APP_PORT: z.coerce.number().int().positive().default(3000),
});

const env = envSchema.parse(process.env);

module.exports = {
  env,
};

