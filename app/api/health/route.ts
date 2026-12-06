import { NextResponse } from "next/server";
import { ENGINE_VERSION, DECISION_MAP, LEXICON } from "@/lib/engine/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const provider = process.env.MODEL_PROVIDER ?? (process.env.GEMINI_API_KEY ? "gemini" : process.env.OPENAI_API_KEY ? "openai" : "none");
  return NextResponse.json({
    ok: true,
    engine: ENGINE_VERSION,
    decisionMapEntries: DECISION_MAP.length,
    lexiconEntries: LEXICON.length,
    model: provider === "gemini" && process.env.GEMINI_API_KEY ? process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" : provider === "openai" && process.env.OPENAI_API_KEY ? process.env.OPENAI_MODEL || "gpt-4o-mini" : "code-only",
  });
}
