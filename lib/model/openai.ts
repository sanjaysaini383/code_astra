import type { CompletionRequest, ModelProvider } from "./provider";

/** Any OpenAI-compatible chat endpoint (OpenAI, Groq, Together, Ollama with an API key, ...). */
export class OpenAICompatibleProvider implements ModelProvider {
  readonly name = "openai";

  constructor(
    private apiKey: string,
    private baseUrl: string,
    readonly model: string,
  ) {}

  async complete(req: CompletionRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: `${req.system}\n\nJSON schema:\n${JSON.stringify(req.jsonSchema)}` },
            { role: "user", content: req.user },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Model endpoint returned ${res.status}`);
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = json.choices?.[0]?.message?.content;
      if (!content) throw new Error("Model returned an empty response");
      return content;
    } finally {
      clearTimeout(timer);
    }
  }
}
