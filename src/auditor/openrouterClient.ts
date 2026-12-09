import { z } from "zod";
import { env } from "../config/env.js";

export interface JsonSchemaDefinition {
  name: string;
  strict?: boolean;
  schema: Record<string, unknown>;
}

export interface StructuredChatRequest<T> {
  systemPrompt: string;
  userPrompt: string;
  jsonSchema: JsonSchemaDefinition;
  zodSchema: z.ZodType<T>;
  temperature?: number;
}

interface OpenRouterChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

export async function callOpenRouterStructured<T>(
  req: StructuredChatRequest<T>
): Promise<T> {
  const endpoint = `${env.OPENROUTER_BASE_URL.replace(/\/$/, "")}/chat/completions`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL,
      temperature: req.temperature ?? 0.1,
      messages: [
        { role: "system", content: req.systemPrompt },
        { role: "user", content: req.userPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: req.jsonSchema.name,
          strict: req.jsonSchema.strict ?? true,
          schema: req.jsonSchema.schema,
        },
      },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `OpenRouter error (${response.status}): ${errorBody.slice(0, 500)}`
    );
  }

  const payload = (await response.json()) as OpenRouterChatResponse;
  const rawContent = payload.choices?.[0]?.message?.content;

  if (!rawContent || typeof rawContent !== "string") {
    throw new Error("OpenRouter devolvió una respuesta vacía sin contenido de texto.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawContent);
  } catch {
    throw new Error(
      `La respuesta del modelo no fue JSON válido: ${rawContent.slice(0, 300)}`
    );
  }

  return req.zodSchema.parse(parsedJson);
}