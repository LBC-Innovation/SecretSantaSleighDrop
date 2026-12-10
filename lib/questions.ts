// The questionnaire. Edit this file to change the questions; the
// registration page, admin page and reveal card all read from it.

export type Question =
  | { id: string; type: "choice"; label: string; options: string[]; required?: boolean }
  | { id: string; type: "truefalse"; label: string; required?: boolean }
  | { id: string; type: "text"; label: string; placeholder?: string; long?: boolean; required?: boolean };

export const QUESTIONS: Question[] = [
  {
    id: "vibe",
    type: "choice",
    label: "Pick your character class",
    options: ["Cozy Homebody", "Outdoor Adventurer", "Foodie", "Tech Wizard", "Creative Artisan", "Fitness Fanatic"],
    required: true,
  },
  {
    id: "fuel",
    type: "choice",
    label: "What fuels your workday?",
    options: ["Coffee", "Tea", "Energy drinks", "Sparkling water", "Pure willpower"],
    required: true,
  },
  {
    id: "snackType",
    type: "choice",
    label: "Sweet or salty?",
    options: ["Sweet", "Salty", "Spicy", "All of the above", "I don't snack (allegedly)"],
    required: true,
  },
  {
    id: "giftStyle",
    type: "choice",
    label: "The perfect gift is...",
    options: ["Practical & useful", "Funny / gag gift", "Something for my desk", "A treat-yo-self indulgence", "Surprise me!"],
    required: true,
  },
  {
    id: "gagGifts",
    type: "truefalse",
    label: "I think gag gifts are hilarious",
    required: true,
  },
  {
    id: "giftCard",
    type: "truefalse",
    label: "Honestly, a gift card would make me happy",
    required: true,
  },
  {
    id: "pets",
    type: "truefalse",
    label: "I have a pet (and gifts for them count!)",
    required: true,
  },
  {
    id: "favColor",
    type: "text",
    label: "Favorite color",
    placeholder: "e.g. forest green",
    required: true,
  },
  {
    id: "favTreat",
    type: "text",
    label: "Favorite snack, candy or treat",
    placeholder: "e.g. peanut M&Ms, sour gummies",
    required: true,
  },
  {
    id: "intoNow",
    type: "text",
    label: "3 things you're into right now",
    placeholder: "hobbies, shows, sports teams, games...",
    long: true,
    required: true,
  },
  {
    id: "please_no",
    type: "text",
    label: "Please, Santa, NO...",
    placeholder: "things you don't like or don't want",
    long: true,
    required: true,
  },
  {
    id: "allergies",
    type: "text",
    label: "Allergies or dietary restrictions",
    placeholder: "leave blank if none",
  },
  {
    id: "wildcard",
    type: "text",
    label: "Wildcard: anything else your Santa should know?",
    placeholder: "optional",
    long: true,
  },
];

export type Answers = Record<string, string>;

export function validateAnswers(input: unknown): { ok: true; answers: Answers } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Missing answers" };
  const raw = input as Record<string, unknown>;
  const answers: Answers = {};
  for (const q of QUESTIONS) {
    const v = typeof raw[q.id] === "string" ? (raw[q.id] as string).trim() : "";
    if (!v) {
      if (q.required) return { ok: false, error: `Please answer: "${q.label}"` };
      continue;
    }
    if (q.type === "choice" && !q.options.includes(v)) return { ok: false, error: `Invalid choice for "${q.label}"` };
    if (q.type === "truefalse" && v !== "true" && v !== "false") return { ok: false, error: `Invalid answer for "${q.label}"` };
    if (q.type === "text" && v.length > 500) return { ok: false, error: `"${q.label}" is too long (500 chars max)` };
    answers[q.id] = v;
  }
  return { ok: true, answers };
}

export function formatAnswer(q: Question, value: string | undefined): string {
  if (!value) return "—";
  if (q.type === "truefalse") return value === "true" ? "TRUE" : "FALSE";
  return value;
}
