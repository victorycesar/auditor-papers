import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  OPENROUTER_API_KEY: z
    .string()
    .min(1, "Falta OPENROUTER_API_KEY en el entorno o archivo .env"),
  OPENROUTER_MODEL: z
    .string()
    .min(1)
    .default("meta/muse-ember-1.1:free"),
  OPENROUTER_BASE_URL: z
    .string()
    .url()
    .default("https://openrouter.ai/api/v1"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Error de configuración en variables de entorno:");
  for (const issue of parsed.error.issues) {
    console.error(`- ${issue.path.join(".") || "env"}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;