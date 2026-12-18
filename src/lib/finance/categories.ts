export const CATEGORIES: Record<string, { color: string; emoji: string }> = {
  Housing: { color: "#6C5CE7", emoji: "🏠" },
  Groceries: { color: "#00B894", emoji: "🥬" },
  Dining: { color: "#FF7675", emoji: "🍜" },
  Coffee: { color: "#B7791F", emoji: "☕" },
  Transport: { color: "#0984E3", emoji: "🚇" },
  Shopping: { color: "#E17055", emoji: "🛍️" },
  Subscriptions: { color: "#A29BFE", emoji: "🔁" },
  Utilities: { color: "#00CEC9", emoji: "💡" },
  Health: { color: "#55EFC4", emoji: "🩺" },
  Travel: { color: "#FDCB6E", emoji: "✈️" },
  Entertainment: { color: "#FD79A8", emoji: "🎟️" },
  Fitness: { color: "#74B9FF", emoji: "🏋️" },
  Gifts: { color: "#E84393", emoji: "🎁" },
  Insurance: { color: "#636E72", emoji: "🛡️" },
  Savings: { color: "#12A66B", emoji: "🏦" },
  Other: { color: "#95A5A6", emoji: "•" },
  Income: { color: "#2ECC71", emoji: "💰" },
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
