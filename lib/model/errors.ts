/**
 * Plain-language reason for a failed model call, for the mode banner. Provider errors arrive as raw strings,
 * often a JSON body ({"error":{"code":503,"message":"This model is currently experiencing high demand..."}});
 * a user should never see that JSON. Pure and dependency-free so the browser bundle can import it.
 */
export function describeModelError(raw: string): string {
  if (/\b429\b|RESOURCE_EXHAUSTED|rate limit|Too Many Requests/i.test(raw)) {
    return "The model provider rate-limited this call, so this draft comes from the rule-based extractor alone. Review again in a minute.";
  }
  if (/\b503\b|UNAVAILABLE|overloaded|high demand/i.test(raw)) {
    return "The model provider is overloaded right now, so this draft comes from the rule-based extractor alone. Review again in a minute for the AI-assisted draft.";
  }
  if (/timed? ?out|timeout|deadline exceeded|aborted/i.test(raw)) {
    return "The model took too long to answer, so this draft comes from the rule-based extractor alone.";
  }
  const message = raw.match(/"message"\s*:\s*"([^"]{1,200})/)?.[1] ?? raw;
  const short = message.length > 120 ? `${message.slice(0, 117)}...` : message;
  return `The model call failed (${short}); this draft comes from the rule-based extractor alone.`;
}
