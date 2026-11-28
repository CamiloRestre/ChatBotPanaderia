export function formatPhoneForDisplay(phone) {
  const rawPhone = String(phone ?? "").trim();
  const digits = rawPhone.replace(/\D/g, "");

  if (digits.length === 12 && digits.startsWith("57")) {
    return digits.slice(2);
  }

  return rawPhone;
}
