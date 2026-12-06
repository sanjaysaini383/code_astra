import type { Language } from "./types";

const DEVANAGARI = /[ऀ-ॿ]/g;
const HINGLISH_MARKERS = [
  "hai", "hain", "chahiye", "chahiya", "nahi", "nhi", "karna", "karo", "kar", "ke liye", "ke lie", "bhai", "bhaiya",
  "aur", "ka", "ki", "ke", "ho", "se", "mein", "me", "hum", "ham", "de denge", "denge", "jaldi", "sasta", "kya",
  "wala", "wali", "waala", "chahte", "matlab", "bata", "batao", "banana", "banwana", "banwani", "banani", "chahta",
  "chahti", "zyada", "jyada", "thoda", "kuch", "accha", "acha", "ji", "bhejenge", "bhej", "dunga", "doonga",
  "hoga", "hogi", "abhi", "tak", "liye", "dekh", "sakte", "sakta", "sakti", "please bhai", "yaar", "apna", "apni",
  "mera", "meri", "hamara", "hamari", "ek", "do", "teen", "paise", "rupay", "lakh", "hazaar", "hazar",
];

export function detectLanguage(text: string): Language {
  const total = Array.from(text).length || 1;
  const dev = (text.match(DEVANAGARI) || []).length;
  if (dev / total > 0.3) return "hi";
  const lower = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ")} `;
  let hits = 0;
  for (const m of HINGLISH_MARKERS) {
    if (lower.includes(` ${m} `)) hits++;
  }
  const words = lower.trim().split(" ").length;
  if (hits >= 3 || (hits >= 2 && words < 25)) return "hinglish";
  return "en";
}
