function normalizeWhatsAppNumber(phone) {
  const rawDigits = String(phone ?? "").replace(/\D/g, "");
  const digits = rawDigits.startsWith("00") ? rawDigits.slice(2) : rawDigits;
  const internationalDigits = digits.length === 10 ? `57${digits}` : digits;
  return /^[1-9]\d{7,14}$/.test(internationalDigits) ? internationalDigits : null;
}

export function createWhatsAppChatUrl(phone) {
  const number = normalizeWhatsAppNumber(phone);
  return number ? `https://wa.me/${number}` : null;
}

export function createWhatsAppChatRedirectPath(phone) {
  const number = normalizeWhatsAppNumber(phone);
  return number ? `/whatsapp-chat/${number}` : null;
}
