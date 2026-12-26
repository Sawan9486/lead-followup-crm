/** Everything about the (fictional) firm that the site, the scoring and the checks share. */
export const FIRM = {
  name: "Halvorsen & Ruiz Renovation",
  short: "Halvorsen & Ruiz",
  phone: "(303) 555-0148",
  base: "Sunnyside, Denver",
  license: "Denver contractor license Class C, DEMO-11482",
} as const;

export const TIME_ZONE = "America/Denver";
export const SIGNATURE = `Kari Halvorsen\n${FIRM.name}\n${FIRM.phone}`;

/** From this score on a lead is hot, and from the second one it is warm. */
export const HOT_FROM = 75;
export const WARM_FROM = 45;

export const PROJECTS = {
  kitchen: "Kitchen",
  bathroom: "Bathroom",
  basement: "Basement",
  deck_porch: "Deck or porch",
  windows_doors: "Windows and doors",
  addition: "Addition or whole home",
  small_repair: "Small repair",
  other: "Something else",
} as const;
export const BUDGETS = {
  under_10k: "Under $10,000",
  "10k_25k": "$10,000–$25,000",
  "25k_50k": "$25,000–$50,000",
  "50k_100k": "$50,000–$100,000",
  over_100k: "Over $100,000",
  not_sure: "Not sure yet",
} as const;
/** The lower end, in dollars. */
export const BUDGET_FROM: Record<keyof typeof BUDGETS, number | null> = {
  under_10k: null,
  "10k_25k": 10_000,
  "25k_50k": 25_000,
  "50k_100k": 50_000,
  over_100k: 100_000,
  not_sure: null,
};
export const TIMELINES = {
  within_a_month: "Within a month",
  "1_3_months": "1–3 months",
  "3_6_months": "3–6 months",
  over_6_months: "More than 6 months",
  researching: "Just researching",
} as const;
export const CONTACTS = { email: "Email", phone: "Phone call", text: "Text" } as const;

export type Project = keyof typeof PROJECTS;
export type Budget = keyof typeof BUDGETS;
export type Timeline = keyof typeof TIMELINES;
export type Contact = keyof typeof CONTACTS;

export interface Service {
  name: string;
  short: string;
  price: string;
  length: string;
  includes: string;
  extra: string;
}
export const SERVICES: Service[] = [
  {
    name: "Kitchen remodel",
    short: "Kitchens",
    price: "$38,000–$95,000",
    length: "8–14 weeks",
    includes:
      "Layout, permits, demolition, cabinets, counters, tile, and electrical and plumbing by licensed people",
    extra: "Appliances. You buy them, we install them",
  },
  {
    name: "Bathroom remodel",
    short: "Bathrooms",
    price: "$16,000–$42,000",
    length: "4–7 weeks",
    includes: "Waterproofing, tile, fixtures, vanity, ventilation, permits",
    extra: "Custom glass beyond standard sizes, $1,200–$2,800",
  },
  {
    name: "Basement finish",
    short: "Basements",
    price: "$45,000–$85,000",
    length: "8–12 weeks",
    includes: "Framing, insulation, drywall, one bathroom, flooring, permits",
    extra: "Egress window, $6,500–$9,000 each",
  },
  {
    name: "Deck and porch",
    short: "Decks and porches",
    price: "$12,000–$35,000",
    length: "3–6 weeks",
    includes: "Structure, decking, railings, repairs to historic porches",
    extra: "Landmark commission fees",
  },
  {
    name: "Windows and exterior doors",
    short: "Windows and doors",
    price: "$9,000–$28,000",
    length: "2–4 weeks",
    includes: "Removal, install, trim, restoring wood windows in older homes",
    extra: "Storm windows",
  },
  {
    name: "Additions and whole homes",
    short: "Additions",
    price: "from $120,000",
    length: "5–9 months",
    includes: "Design and build with an outside architect, structural work, permits",
    extra: "Architect fees, billed by the architect",
  },
];
export const CONSULTATION = { price: "$250", length: "90 minutes" } as const;
export const MINIMUM_JOB = "$8,000";

/** Where the firm works. The name is shown when a request doesn't mention the neighbourhood. */
export const AREA: Record<string, string> = {
  "80202": "Downtown",
  "80203": "Capitol Hill",
  "80204": "Lincoln Park",
  "80205": "Whittier",
  "80206": "Congress Park",
  "80207": "North Park Hill",
  "80209": "Washington Park",
  "80210": "Platt Park",
  "80211": "Highland",
  "80212": "Berkeley",
  "80218": "Capitol Hill",
  "80219": "Mar Lee",
  "80220": "Park Hill",
  "80222": "Virginia Village",
  "80223": "Athmar Park",
  "80224": "Virginia Village",
  "80230": "Lowry",
  "80238": "Central Park",
  "80214": "Edgewater",
  "80226": "Lakewood",
  "80033": "Wheat Ridge",
  "80110": "Englewood",
  "80113": "Englewood",
};
export const inArea = (zip: string): boolean => Object.hasOwn(AREA, zip);
