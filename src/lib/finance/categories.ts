// Printing-ink tones: each holds white text and none competes with seal red for money out.
export const CATEGORIES: Record<string, { color: string; emoji: string }> = {
  Housing: { color: "#25467A", emoji: "🏠" },
  Groceries: { color: "#3E7A4C", emoji: "🥬" },
  Dining: { color: "#B0573A", emoji: "🍜" },
  Coffee: { color: "#7A5230", emoji: "☕" },
  Transport: { color: "#2D6E7A", emoji: "🚇" },
  Shopping: { color: "#8E3B5E", emoji: "🛍️" },
  Subscriptions: { color: "#5B4E8C", emoji: "🔁" },
  Utilities: { color: "#3F6F66", emoji: "💡" },
  Health: { color: "#4F7F45", emoji: "🩺" },
  Travel: { color: "#94671C", emoji: "✈️" },
  Entertainment: { color: "#9A4470", emoji: "🎟️" },
  Fitness: { color: "#41679E", emoji: "🏋️" },
  Gifts: { color: "#A24D5E", emoji: "🎁" },
  Insurance: { color: "#56625D", emoji: "🛡️" },
  Savings: { color: "#23704A", emoji: "🏦" },
  Other: { color: "#7D8D87", emoji: "•" },
  Income: { color: "#23704A", emoji: "💰" },
};

export function categoryMeta(name: string) {
  return CATEGORIES[name] ?? CATEGORIES.Other;
}

/** Keyword rules used to categorize uploaded statements. First match wins. */
const RULES: [RegExp, string][] = [
  [/payroll|salary|direct dep|lương|income|deposit from|freelance|invoice/i, "Income"],
  [/rent|mortgage|landlord|property|hoa\b|thuê nhà/i, "Housing"],
  [/netflix|spotify|hulu|disney|youtube premium|icloud|apple\.com|google storage|chatgpt|openai|adobe|audible|duolingo|nytimes|new york times|patreon|substack|peloton|prime video|max\.com|hbo/i, "Subscriptions"],
  [/trader joe|whole foods|safeway|kroger|aldi|costco|walmart|grocery|market|bách hóa|winmart|coop/i, "Groceries"],
  [/starbucks|blue bottle|coffee|cafe|café|highlands|phúc long|cộng/i, "Coffee"],
  [/uber eats|doordash|grubhub|restaurant|chipotle|sweetgreen|pizza|sushi|ramen|pho|bistro|grill|kitchen|deli|shake shack|grab food|shopeefood|bbq/i, "Dining"],
  [/uber|lyft|grab|metro|transit|mta|shell|chevron|exxon|parking|gas station|be\b|xăng/i, "Transport"],
  [/airline|airlines|delta|united|jetblue|hotel|airbnb|booking\.com|expedia|vietjet|vietnam airlines/i, "Travel"],
  [/amazon|target|uniqlo|zara|h&m|ikea|best buy|apple store|shopee|lazada|tiki|etsy/i, "Shopping"],
  [/electric|power|water|internet|comcast|verizon|at&t|t-mobile|phone|utility|con ed|evn|viettel|fpt/i, "Utilities"],
  [/cvs|walgreens|pharmacy|clinic|dental|doctor|hospital|nhà thuốc/i, "Health"],
  [/gym|fitness|yoga|equinox|climbing/i, "Fitness"],
  [/cinema|movie|amc|concert|ticketmaster|steam|playstation|xbox|museum/i, "Entertainment"],
];

export function categorize(merchant: string, amount: number): string {
  for (const [re, cat] of RULES) {
    if (re.test(merchant)) {
      if (cat === "Income" && amount < 0) continue;
      return cat;
    }
  }
  return amount > 0 ? "Income" : "Other";
}

/** Rough type of a subscription, used to spot overlaps (two streaming services, etc). */
export function subscriptionKind(name: string): string {
  if (/netflix|hulu|disney|max|hbo|prime video|youtube/i.test(name)) return "Streaming video";
  if (/spotify|apple music|tidal|audible/i.test(name)) return "Audio";
  if (/peloton|gym|fitness|planet fitness|equinox|strava|classpass/i.test(name)) return "Fitness";
  if (/icloud|google storage|dropbox/i.test(name)) return "Cloud storage";
  if (/chatgpt|openai|claude|adobe|notion|figma/i.test(name)) return "Work tools";
  if (/nytimes|new york times|substack|patreon|medium/i.test(name)) return "News & reading";
  if (/metro|transit|mta|\bpass\b/i.test(name)) return "Transit pass";
  if (/duolingo|masterclass|coursera/i.test(name)) return "Learning";
  return "Other";
}
