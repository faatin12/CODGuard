/** ৳1,234 with ASCII digits, so amounts line up in lists and charts. */
export function taka(value: number) {
  const n = Math.round(value);
  return `${n < 0 ? "−" : ""}৳${Math.abs(n).toLocaleString("en-US")}`;
}

export function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

/** ASCII digits in both languages, like every other number on the page. */
export function dateTime(iso: string, lang: "bn" | "en") {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Dhaka",
  }).format(new Date(iso));
}
