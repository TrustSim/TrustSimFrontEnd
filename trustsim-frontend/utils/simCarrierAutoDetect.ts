import type { PhonePrefixDto, SimCarrierDto } from "@/services/carrierService";

export interface DetectedCarrierResult {
  carrier: SimCarrierDto;
  prefix?: PhonePrefixDto;
  matchedPrefixValue: string;
}

const FALLBACK_PREFIX_RULES: { keys: string[]; prefixes: string[] }[] = [
  {
    keys: ["viettel", "vtt"],
    prefixes: ["086", "096", "097", "098", "032", "033", "034", "035", "036", "037", "038", "039"],
  },
  {
    keys: ["mobi", "mobifone", "mbf"],
    prefixes: ["089", "090", "093", "070", "079", "077", "076", "078"],
  },
  {
    keys: ["vina", "vinaphone", "vnp"],
    prefixes: ["088", "091", "094", "083", "084", "085", "081", "082"],
  },
  {
    keys: ["vietnamobile", "vnm"],
    prefixes: ["092", "056", "058"],
  },
  {
    keys: ["wintel", "reddi", "wtl"],
    prefixes: ["0559", "055"],
  },
  {
    keys: ["itelecom", "itel", "dong duong", "itl"],
    prefixes: ["087"],
  },
  {
    keys: ["gmobile", "beeline", "gmb"],
    prefixes: ["099", "059"],
  },
];

function normalizeText(value?: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Chuẩn hóa số điện thoại Việt Nam khi người dùng gõ hoặc dán (+84 -> 0).
 */
export function normalizeVietnamPhoneInput(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length >= 4) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Tự động nhận diện Nhà mạng và Đầu số dựa theo số điện thoại đang nhập.
 * Ưu tiên đối chiếu theo bảng đầu số thật trong DB (khớp đầu số dài nhất trước, vd 0559 trước 055),
 * sau đó mới fallback theo bảng đầu số chuẩn 7 nhà mạng Việt Nam.
 */
export function detectCarrierAndPrefix(
  rawPhone: string,
  carriers: SimCarrierDto[],
  allPrefixes?: PhonePrefixDto[]
): DetectedCarrierResult | null {
  const digits = normalizeVietnamPhoneInput(rawPhone);
  if (digits.length < 3 || carriers.length === 0) {
    return null;
  }

  // 1. Gom toàn bộ đầu số từ DB (từ allPrefixes và carrier.prefixes)
  const prefixEntries: { carrier: SimCarrierDto; prefix: PhonePrefixDto; value: string }[] = [];
  const seen = new Set<string>();

  for (const carrier of carriers) {
    for (const p of carrier.prefixes ?? []) {
      const value = p.prefixValue?.replace(/\D/g, "") || "";
      if (!value) continue;
      const key = `${carrier.id}:${value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prefixEntries.push({ carrier, prefix: p, value });
    }
  }

  if (allPrefixes && allPrefixes.length > 0) {
    const carrierById = new Map(carriers.map((c) => [c.id, c]));
    for (const p of allPrefixes) {
      const carrier = carrierById.get(p.simCarrierId);
      const value = p.prefixValue?.replace(/\D/g, "") || "";
      if (!carrier || !value) continue;
      const key = `${carrier.id}:${value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prefixEntries.push({ carrier, prefix: p, value });
    }
  }

  // Ưu tiên khớp đầu số dài nhất (vd: 0559 trước 055)
  prefixEntries.sort((a, b) => b.value.length - a.value.length);
  for (const entry of prefixEntries) {
    if (digits.startsWith(entry.value)) {
      return {
        carrier: entry.carrier,
        prefix: entry.prefix,
        matchedPrefixValue: entry.value,
      };
    }
  }

  // 2. Fallback theo bảng đầu số chuẩn 7 nhà mạng Việt Nam
  let bestFallback: { carrier: SimCarrierDto; matchedPrefixValue: string } | null = null;
  for (const rule of FALLBACK_PREFIX_RULES) {
    const matchedPrefix = rule.prefixes
      .slice()
      .sort((a, b) => b.length - a.length)
      .find((pref) => digits.startsWith(pref));
    if (!matchedPrefix) continue;

    const carrier = carriers.find((c) => {
      const nameNorm = normalizeText(c.carrierName);
      const codeNorm = normalizeText(c.carrierCode);
      return rule.keys.some((k) => nameNorm.includes(k) || codeNorm === k);
    });

    if (
      carrier &&
      (!bestFallback || matchedPrefix.length > bestFallback.matchedPrefixValue.length)
    ) {
      bestFallback = { carrier, matchedPrefixValue: matchedPrefix };
    }
  }

  if (!bestFallback) {
    return null;
  }

  const matchedDbPrefix =
    bestFallback.carrier.prefixes?.find(
      (p) => p.prefixValue?.replace(/\D/g, "") === bestFallback.matchedPrefixValue
    ) ||
    allPrefixes?.find(
      (p) =>
        p.simCarrierId === bestFallback.carrier.id &&
        p.prefixValue?.replace(/\D/g, "") === bestFallback.matchedPrefixValue
    );

  return {
    carrier: bestFallback.carrier,
    prefix: matchedDbPrefix,
    matchedPrefixValue: bestFallback.matchedPrefixValue,
  };
}
