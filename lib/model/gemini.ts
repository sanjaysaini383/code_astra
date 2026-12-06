import { GoogleGenAI } from "@google/genai";
import type { CompletionRequest, ModelProvider } from "./provider";

export class GeminiProvider implements ModelProvider {
  readonly name = "gemini";
  private client: GoogleGenAI;

  constructor(apiKey: string, readonly model: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async complete(req: CompletionRequest): Promise<string> {
    const res = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: "user", parts: [{ text: req.user }] }],
      config: {
        systemInstruction: req.system,
        responseMimeType: "application/json",
        responseJsonSchema: req.jsonSchema,
        temperature: 0,
        maxOutputTokens: 4096,
        httpOptions: { timeout: req.timeoutMs },
      },
    });
    const text = res.text;
    if (!text) throw new Error("Gemini returned an empty response");
    return text;
  }
}
