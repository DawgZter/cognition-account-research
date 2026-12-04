// What the competitive reference tool says and takes. The account agent and the signals specialist each
// have their own tool file, as eve requires, and both take their wording and input from here, so the two
// are told the same thing about the same operation. The operation itself is in lib/competition.ts.
import { z } from 'zod';
import { THREATS } from './competition.ts';

export const competitionTools = {
  competitive_reference: {
    description:
      'Read one part of Cognition’s competitive reference: the full research behind the `cognition-competition` skill. It holds three documents: the company-level battlecards, the landscape for each Devin product (rivals with dated moves, prices and traction as reported, the watchlist, public sentiment, how each tool shows up at a company, landmines and corrections), and a roster with one row for each of some 450 tools. Call it with no input for the contents: every section with its id, and the roster’s categories. Then ask for one thing: `section` for a section’s own text with its sources, `query` for the rows and lines that name a tool or a vendor, or `category` and `threat` for the roster’s rows. Use it when the skill names something and you need the detail, the source or the date behind it, or when a tool comes up that the skill does not name. It reads text held on this server: it asks no page, searches nothing and spends nothing, so it is never a search and never a check of what a vendor offers today. Every answer carries the snapshot date and its age, the cautions its text is marked with (unverified, a vendor’s own figure, the authors’ judgement), and any day the text speaks of as ahead that has since passed. It is Cognition’s dated research about vendors. It is never evidence that an account uses, trials or dropped a tool.',
    inputSchema: z.object({
      section: z.string().min(1).max(80).optional().describe('The id of one section, as the contents list it, such as `by-product/9`, `by-product/16a` or `landscape/2/factory-droids`. The start of an id is enough when it names one section.'),
      query: z.string().min(2).max(80).optional().describe('A tool’s, a vendor’s or a bot account’s name, as it is written, such as “Capy”, “Kiro Crew” or “coderabbitai”. One name to a call. It is matched as a name, not by meaning.'),
      category: z.string().min(2).max(60).optional().describe('A roster category, or part of its name, such as “review”, “pentest” or “cloud agent”. Alone it lists that category’s rows. With `query` it holds the roster’s rows to that category.'),
      threat: z
        .array(z.enum(THREATS))
        .max(THREATS.length)
        .optional()
        .describe('Only the roster’s rows at these threat levels, which are the authors’ judgement. H: can displace Devin in a deal now. M-H: targets Devin by name or copies a flagship product. M: credible in some segments. L-M: niche or regional. L: small or adjacent. exited: shut down or absorbed.'),
      offset: z.number().int().min(0).optional().describe('Where to carry on from, as an earlier answer’s `more.offset` gave it: for the rest of a long section, or the next rows of the roster.'),
    }),
  },
} as const;
