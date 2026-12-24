import { Router, Request, Response } from 'express';
import { CateringPackage } from '../models/Package';
import { cleanString } from '../utils/helpers';

const router = Router();

// POST /api/ai/assistant { message, history? } -> { reply, packages, source }
// Guests allowed. The Gemini key stays on the server and the prompt is
// grounded in real visible packages from the database. Without a key (or on
// any Gemini error) a fallback recommender answers from the same real
// packages — this endpoint never 500s because of the AI provider.

const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/wedding|walima|reception|nikah|holud|mehndi|engagement/i, 'Wedding Catering'],
  [/birthday/i, 'Birthday Catering'],
  [/corporate|office|conference|seminar|meeting|workshop/i, 'Corporate Catering'],
  [/outdoor|picnic|garden|rooftop|open.?air/i, 'Outdoor Catering'],
  [/family|gathering|reunion|get.?together|dawat/i, 'Family Gathering'],
];

const parseGuests = (message: string): number | null => {
  const match =
    message.match(/(\d[\d,]*)\s*(?:guests?|people|persons?|pax|heads?|attendees?)/i) ||
    message.match(/for\s+(?:about\s+|around\s+|approx\.?\s*)?(\d[\d,]*)\b/i);
  if (!match) return null;
  const guests = parseInt(match[1].replace(/,/g, ''), 10);
  return Number.isFinite(guests) && guests > 0 ? guests : null;
};

const parseBudget = (message: string): number | null => {
  const match =
    message.match(
      /(?:budget|under|within|below|max(?:imum)?|around|upto|up to)\s*(?:of\s*)?(?:tk\.?|bdt|taka|৳)?\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lac)?/i
    ) || message.match(/(?:tk\.?|bdt|taka|৳)\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lac)?/i) ||
    message.match(/([\d,]+(?:\.\d+)?)\s*(k|lakh|lac)?\s*(?:tk\.?|bdt|taka)\b/i);
  if (!match) return null;
  let budget = parseFloat(match[1].replace(/,/g, ''));
  const unit = (match[2] || '').toLowerCase();
  if (unit === 'k') budget *= 1000;
  if (unit === 'lakh' || unit === 'lac') budget *= 100000;
  return Number.isFinite(budget) && budget > 0 ? budget : null;
};

const detectCategory = (message: string): string | null => {
  for (const [pattern, category] of CATEGORY_KEYWORDS) {
    if (pattern.test(message)) return category;
  }
  return null;
};

interface Matched {
  packages: any[];
  category: string | null;
  guests: number | null;
  budget: number | null;
}

/** Rank real visible packages against the message (category / guests / budget). */
const matchPackages = (all: any[], message: string): Matched => {
  const category = detectCategory(message);
  const guests = parseGuests(message);
  const budget = parseBudget(message);
  // A small "budget" is read as per-person; a large one as the event total.
  const perPersonBudget = budget !== null && budget <= 3000 ? budget : null;

  const fits = (pkg: any, useCategory: boolean, useBudget: boolean) => {
    if (useCategory && category && pkg.category !== category) return false;
    if (guests !== null && pkg.minGuests > guests) return false;
    if (useBudget && budget !== null) {
      if (perPersonBudget !== null) {
        if (pkg.pricePerPerson > perPersonBudget) return false;
      } else if (guests !== null) {
        if (pkg.pricePerPerson * guests > budget) return false;
      } else if (pkg.pricePerPerson * pkg.minGuests > budget) {
        return false;
      }
    }
    return true;
  };

  // Relax constraints step by step so the user always gets real options.
  let matched = all.filter((pkg) => fits(pkg, true, true));
  if (matched.length === 0) matched = all.filter((pkg) => fits(pkg, true, false));
  if (matched.length === 0) matched = all.filter((pkg) => fits(pkg, false, true));
  if (matched.length === 0) matched = [...all];

  matched.sort((a, b) => {
    const featuredDiff = Number(b.featured === true) - Number(a.featured === true);
    if (featuredDiff !== 0) return featuredDiff;
    return a.pricePerPerson - b.pricePerPerson;
  });

  return { packages: matched.slice(0, 4), category, guests, budget };
};

const taka = (amount: number) => `৳${amount.toLocaleString('en-IN')}`;

const fallbackReply = (matched: Matched): string => {
  const { packages, category, guests, budget } = matched;
  if (packages.length === 0) {
    return 'Thanks for asking! Our caterers are adding new packages right now — please browse the Packages page in a little while, or tell me your event type, guest count and budget and I will help you plan.';
  }

  const intro = category
    ? `Great choice — here are real ${category} packages from our caterers that could suit your event:`
    : 'Here are some real packages from our caterers that could suit your event:';

  const lines = packages.map((pkg) => {
    const highlights = (pkg.menuItems || [])
      .slice(0, 3)
      .map((item: any) => item.name)
      .join(', ');
    const total =
      guests !== null
        ? ` For ${guests} guests that comes to ${taka(pkg.pricePerPerson * guests)} in total.`
        : '';
    return `• ${pkg.name} (${pkg.businessName || 'CaterPro partner'}) — ${taka(pkg.pricePerPerson)} per person, minimum ${pkg.minGuests} guests.${total}${highlights ? ` Menu highlights: ${highlights}.` : ''}`;
  });

  const budgetNote =
    budget !== null
      ? `\nI kept your budget of about ${taka(budget)} in mind while picking these.`
      : '';
  const closing =
    guests === null
      ? '\nTell me how many guests you are expecting and your budget, and I can narrow this down with exact totals. You can book any package from its details page — you only pay after the event is completed.'
      : '\nYou can book any of these from the package details page — remember, on CaterPro you only pay after the event is completed.';

  return `${intro}\n${lines.join('\n')}${budgetNote}${closing}`;
};

const geminiReply = async (
  message: string,
  history: { role: string; content: string }[],
  catalogue: any[],
  matched: Matched
): Promise<string | null> => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  // Try the configured model first, then current stable models — older
  // model names get retired for new API keys and return 404.
  const models = [
    cleanString(process.env.GEMINI_MODEL),
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest',
  ].filter((model, index, list) => model && list.indexOf(model) === index);

  const catalogueText = catalogue
    .map((pkg) => {
      const highlights = (pkg.menuItems || [])
        .slice(0, 4)
        .map((item: any) => item.name)
        .join(', ');
      return `- ${pkg.name} | ${pkg.category} | ${taka(pkg.pricePerPerson)} per person | min ${pkg.minGuests} guests | by ${pkg.businessName || pkg.managerEmail} | menu: ${highlights}`;
    })
    .join('\n');

  const systemPrompt = [
    'You are the CaterPro Assistant for CaterPro, a catering booking platform in Bangladesh.',
    'Recommend ONLY from the real packages listed below. Never invent a package, price, menu item or availability.',
    'Always quote the exact price per person from the list. When the guest count is known, compute the exact total (price per person x guests).',
    'Prices are fixed per person in Bangladeshi Taka (৳) — there is no negotiation or quotation system, and customers pay only after the event is completed.',
    'Be warm and concise. Recommend at most 3 packages, explain briefly why each fits, and invite the user to open the package page to book.',
    'Write plain text only — no markdown, no asterisks, no bold, no headings. Use simple numbered lines.',
    'Respect the budget honestly: if a package total is above the stated budget, say it is above budget — never claim an over-budget option fits. Prefer options within budget when any exist in the list, even from another category, and say when the closest in-category option is over.',
    'If nothing in the list fits, say so honestly and suggest the closest real option.',
    matched.guests ? `The user mentioned about ${matched.guests} guests.` : '',
    matched.budget ? `The user mentioned a budget of about ${taka(matched.budget)}.` : '',
    '',
    'Real packages currently available:',
    catalogueText,
  ]
    .filter(Boolean)
    .join('\n');

  const contents = [
    ...history.slice(-10).map((entry) => ({
      role: entry.role === 'assistant' || entry.role === 'model' ? 'model' : 'user',
      parts: [{ text: entry.content }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ];

  for (const model of models) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 700 },
          }),
          signal: controller.signal,
        }
      );
      if (!response.ok) {
        console.error(
          'Gemini API error:',
          model,
          response.status,
          await response.text().catch(() => '')
        );
        continue;
      }
      const data: any = await response.json();
      const text = data?.candidates?.[0]?.content?.parts
        ?.map((part: any) => part?.text || '')
        .join('')
        .trim();
      if (text) return text;
    } catch (error) {
      console.error('Gemini request failed:', model, error);
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
};

router.post('/ai/assistant', async (req: Request, res: Response) => {
  try {
    const message = cleanString(req.body?.message);
    if (!message) {
      return res.status(400).json({ message: 'A message is required.' });
    }
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .filter(
            (entry: any) =>
              entry && typeof entry.content === 'string' && entry.content.trim()
          )
          .map((entry: any) => ({
            role: cleanString(entry.role) || 'user',
            content: entry.content.trim().slice(0, 2000),
          }))
      : [];

    const all = await CateringPackage.find({ isVisible: true })
      .sort({ featured: -1, createdAt: -1 })
      .limit(60)
      .lean();

    const matched = matchPackages(all, message);

    // Grounding catalogue: matched packages first, then fill up to ~14.
    const seen = new Set(matched.packages.map((pkg) => String(pkg._id)));
    const catalogue = [
      ...matched.packages,
      ...all.filter((pkg) => !seen.has(String(pkg._id))),
    ].slice(0, 14);

    const aiText = await geminiReply(message, history, catalogue, matched);

    res.json({
      reply: aiText ?? fallbackReply(matched),
      packages: matched.packages.map((pkg) => ({
        _id: pkg._id,
        name: pkg.name,
        category: pkg.category,
        pricePerPerson: pkg.pricePerPerson,
        minGuests: pkg.minGuests,
        image: pkg.image,
        businessName: pkg.businessName ?? '',
      })),
      source: aiText ? 'gemini' : 'fallback',
    });
  } catch (error) {
    // Even on an unexpected failure, answer helpfully instead of a 500.
    console.error('AI assistant failed:', error);
    res.json({
      reply:
        'Sorry, I could not check our packages just now. Please browse the Packages page, or try asking me again in a moment with your event type, guest count and budget.',
      packages: [],
      source: 'fallback',
    });
  }
});

export default router;
