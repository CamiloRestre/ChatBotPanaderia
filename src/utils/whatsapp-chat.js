export function createWhatsAppChatUrl(phone) {
  const rawDigits = String(phone ?? "").replace(/\D/g, "");
  const digits = rawDigits.startsWith("00") ? rawDigits.slice(2) : rawDigits;
  const internationalDigits = digits.length === 10 ? `57${digits}` : digits;
  if (!/^[1-9]\d{7,14}$/.test(internationalDigits)) return null;
  return `https://wa.me/${internationalDigits}`;
}
