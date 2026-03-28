function normalizeVietnameseNumber(value) {
  return value.replace(/\./g, "").replace(/,/g, ".");
}

function stripAccents(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function parsePriceText(rawPrice) {
  if (!rawPrice) {
    return null;
  }

  const normalized = stripAccents(
    String(rawPrice)
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/\u20ab/g, "d")
      .replace(/\u0111/g, "d")
  );

  if (!normalized) {
    return null;
  }

  if (/(mien phi|free)/i.test(normalized)) {
    return 0;
  }

  const compact = normalized.replace(/\s+/g, "");
  const billionMatch = compact.match(/(\d+(?:[.,]\d+)?)\s*(ty)/i);
  if (billionMatch) {
    return Math.round(Number(normalizeVietnameseNumber(billionMatch[1])) * 1_000_000_000);
  }

  const millionMatch = compact.match(/(\d+(?:[.,]\d+)?)\s*(tr|trieu)/i);
  if (millionMatch) {
    return Math.round(Number(normalizeVietnameseNumber(millionMatch[1])) * 1_000_000);
  }

  const thousandMatch = compact.match(/(\d+(?:[.,]\d+)?)\s*(k|nghin)/i);
  if (thousandMatch) {
    return Math.round(Number(normalizeVietnameseNumber(thousandMatch[1])) * 1_000);
  }

  if (/(^|[^a-z])(d|dong|vnd)([^a-z]|$)/i.test(normalized)) {
    const digits = compact.match(/\d[\d.,]*/);
    if (digits) {
      return Number(digits[0].replace(/[.,]/g, ""));
    }
  }

  if (/^\d[\d.,\s]*$/.test(normalized)) {
    const plainNumber = compact.match(/\d[\d.,]*/);
    if (plainNumber) {
      return Number(plainNumber[0].replace(/[.,]/g, ""));
    }
  }

  return null;
}

function formatVnd(value) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "";
  }

  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value);
}

module.exports = {
  formatVnd,
  parsePriceText,
};
