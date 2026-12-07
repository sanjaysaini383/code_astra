import { NextResponse } from "next/server";
import { z } from "zod";
import { detectLanguage, maskPII, review } from "@/lib/engine/review";
import type { Candidate } from "@/lib/engine/types";
import { extractCandidates, getProvider, MODEL_OUTPUT_JSON_SCHEMA } from "@/lib/model";
import { clientKey, MAX_REQUEST_CHARS, rateLimited, reserveModelCall } from "@/lib/server/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The model call can take a 20 s timeout, a short pause and one retry. Without this, a platform with a 10 s
// function limit would kill the request instead of letting it fall back to code-only.
export const maxDuration = 60;

const Body = z.object({
  text: z.string().min(1).max(MAX_REQUEST_CHARS),
  projectType: z.enum(["website", "webapp", "mobile", "brand", "content", "other"]).optional(),
  language: z.enum(["en", "hi", "hinglish"]).optional(),
  useModel: z.boolean().optional(),
});

export async function POST(req: Request) {
  if (rateLimited(clientKey(req.headers))) {
    return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
  }
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid request" : "Invalid JSON body";
    return NextResponse.json({ error: msg, maxChars: MAX_REQUEST_CHARS }, { status: 400 });
  }

  const text = body.text.replace(/\r\n/g, "\n");
  const projectType = body.projectType ?? "website";
  const language = body.language ?? detectLanguage(text);

  // Stage 1 + 3: mask, then (optionally) ask the model for candidates in masked coordinates.
  let modelCandidates: Candidate[] | undefined;
  let modelName: string | undefined;
  let modelError: string | undefined;
  let modelSkipped: "busy" | undefined;
  let modelMs = 0;
  const provider = body.useModel === false ? null : await getProvider();
  if (provider && !reserveModelCall()) {
    // The shared model budget for this minute is spent. Code-only output, and the UI says why.
    modelSkipped = "busy";
  } else if (provider) {
    const { masked } = maskPII(text);
    const result = await extractCandidates(provider, masked, projectType, language, MODEL_OUTPUT_JSON_SCHEMA);
    modelMs = result.ms;
    if (result.error && !result.candidates.length) {
      modelError = result.error;
    } else {
      modelCandidates = result.candidates;
      modelName = `${provider.name}/${provider.model}`;
    }
  }

  const out = review(text, { projectType, language, modelCandidates, modelName });
  return NextResponse.json({
    ...out,
    meta: { ...out.meta, modelError: modelError ?? null, modelSkipped: modelSkipped ?? null, modelMs, modelAvailable: !!provider },
  });
}
