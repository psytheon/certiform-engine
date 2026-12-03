const BACK_VOWELS = "aıou";
const FRONT_VOWELS = "eiöü";
const APOSTROPHE = "’";

/**
 * Returns the dative (yönelme hâli) suffix for a person's name, apostrophe included:
 * "Ayşegül" -> "’e", "Burak" -> "’a", "Ayşe" -> "’ye", "Çağlayanoğlu" -> "’na".
 *
 * Proper names keep their final consonant (Burak’a, not Burağ’a). Surnames ending in
 * "-oğlu"/"-oğlu" carry the possessive and take the buffer "n" (Karaosmanoğlu’na).
 * Returns "" for input without a usable last word.
 */
export function turkishDativeSuffix(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = (words[words.length - 1] ?? "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-zçğıöşüâîû]/g, "")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u");
  if (last.length === 0) {
    return "";
  }

  let lastVowel: string | undefined;
  for (const ch of Array.from(last).reverse()) {
    if (BACK_VOWELS.includes(ch) || FRONT_VOWELS.includes(ch)) {
      lastVowel = ch;
      break;
    }
  }
  const vowel = lastVowel !== undefined && BACK_VOWELS.includes(lastVowel) ? "a" : "e";

  if (/oğl[uı]$/.test(last)) {
    return `${APOSTROPHE}n${vowel}`;
  }
  const endsInVowel =
    BACK_VOWELS.includes(last[last.length - 1]) || FRONT_VOWELS.includes(last[last.length - 1]);
  return `${APOSTROPHE}${endsInVowel ? "y" : ""}${vowel}`;
}
