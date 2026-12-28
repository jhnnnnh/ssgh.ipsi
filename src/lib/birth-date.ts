/** "080315", "20080315", "2008.3.15"를 YYMMDD 6자리로. 날짜가 아니면 null. */
export function parseBirthDate(raw: string): string | null {
  const parts = raw.trim().split(/\D+/).filter(Boolean);
  const digits = parts.length === 3 ? parts[0].slice(-2) + parts[1].padStart(2, "0") + parts[2].padStart(2, "0") : parts.join("");
  const six = digits.length === 8 ? digits.slice(2) : digits;
  if (!/^\d{6}$/.test(six)) return null;
  const [y, m, d] = [2000 + Number(six.slice(0, 2)), Number(six.slice(2, 4)), Number(six.slice(4))];
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? six : null;
}
