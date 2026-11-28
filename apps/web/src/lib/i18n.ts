import { cookies } from "next/headers";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

export type Locale = "en" | "fr";

export type Dictionary = typeof en;

const dictionaries: Record<Locale, Dictionary> = { en, fr };

export const LOCALE_COOKIE = "fa_locale";

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "en" || value === "fr";
}

export async function getLocale(): Promise<Locale> {
  const jar = await cookies();
  const raw = jar.get(LOCALE_COOKIE)?.value;
  if (isLocale(raw)) return raw;
  return "en";
}

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

export async function getI18n(): Promise<{ locale: Locale; t: Dictionary }> {
  const locale = await getLocale();
  return { locale, t: getDictionary(locale) };
}
