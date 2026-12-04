// What the knowledge tools say and take. Each agent that has one of them has its own tool file, as eve
// requires, and those files take their wording and input from here, so every agent is told the same thing
// about the same operation. The operations themselves are in lib/knowledge.ts.
import { z } from 'zod';
import { CHANGES, TOPICS } from './knowledge.ts';

const topicInput = z
  .enum(TOPICS)
  .describe('product: a Devin surface, launch, rename, retirement, plan or list price. positioning: Cognition’s own wording and claims for Devin. use_case: a use case Cognition shows with a named customer, and what that customer reported.');
// One source of an update, as it is cited. The server reads the page again before saving it.
const sourceInput = z.object({
  url: z.string().min(12).describe('The https address of the page on one of Cognition’s own sites, exactly as you read it.'),
  passage: z.string().min(20).max(600).describe('The page’s own words that the update rests on, copied exactly: one to three sentences. It is checked against the page, and a paraphrase is refused.'),
  title: z.string().max(200).optional().describe('The page’s own title or headline.'),
  date: z.string().optional().describe('When the page was published or the change took effect, as the page states it: YYYY-MM-DD, YYYY-MM or YYYY. Leave it out when the page gives no date. Never the day you read it.'),
});

export const knowledgeTools = {
  // The one way in for every agent that uses the Cognition knowledge.
  cognition_knowledge: {
    description:
      'Read the current Cognition knowledge beyond the `cognition-*` skills: every change Cognition’s own pages have shown since the skills’ snapshot, about the Devin products, how Cognition positions them, and the customer use cases it shows. Each update says what changed, the date the source gives, the page it is on with the passage quoted, and which skill it replaces on that point. It also says when Cognition’s own pages were last checked, so you know how far to trust what you hold. It reads a saved record, asks no page and spends nothing, so call it before you rely on a product, a plan, a price, a use case or a proof point. An update is Cognition’s own dated statement. It is never a fact about an account.',
    inputSchema: z.object({
      topics: z.array(topicInput).max(3).optional().describe('Only the updates on these topics. Leave it out for all of them.'),
    }),
  },
  check_cognition_sources: {
    description:
      'Start the knowledge check: read the watched pages on Cognition’s own sites and compare each with its last reading. For a page that changed it returns the lines that were added and the lines that were removed, and nothing for a page that did not. When there is nothing to read it closes the check itself: `finished` is true, there is nothing more to do, and `status` says which case it is. `unchanged`: every page was read and none differs. `incomplete`: some pages could not be read and the rest do not differ. `failed`: no page could be read. `already_checked`: every page was already read today, so none was read again. `in_progress`: another run is working an open check. These are different outcomes and are reported as what they are: a failed or incomplete check is never a day without change. Otherwise the check stays open for you to read from, publish and finish.',
    inputSchema: z.object({}),
  },
  read_cognition_source: {
    description:
      'Read one page on Cognition’s own sites and get its text: a post or a customer story that a changed page links to, or a watched page in full. Only pages on cognition.com, cognition.ai, devin.ai and their subdomains are read. Any other address is refused. It needs an open check, and a check allows a set number of these reads.',
    inputSchema: z.object({ url: z.string().min(12).describe('The full https address of the page. Resolve a relative link against the page it was on.') }),
  },
  publish_cognition_update: {
    description:
      'Publish one change to the Cognition knowledge, for the agents that plan research and write to prospects. One update is one fact: a new product or use case, a fact that changed, or something Cognition has retired. Give every source it rests on. Each is read again by the server and kept only when it is a page on Cognition’s own sites that holds the passage you quoted. With no source left, nothing is published. Publishing an update that already exists replaces it and adds no duplicate: pass its `id` to be sure.',
    inputSchema: z.object({
      id: z.string().max(64).optional().describe('The id of an update already published, to replace it. Leave out for a new update.'),
      topic: topicInput,
      change: z.enum(CHANGES).describe('new: something Cognition did not show before. changed: a fact that now reads differently, such as a price, a plan’s availability or a name. retired: something a page states has been withdrawn, ended or replaced.'),
      title: z.string().min(12).max(140).describe('What changed, in a short plain line, such as “Devin Bots are available on the Pro plan”.'),
      statement: z.string().min(30).max(500).describe('The fact as it now stands, in one or two plain sentences. State only what the sources say, with the scope they give it.'),
      supersedes: z.string().max(300).optional().describe('What this replaces, in words: the earlier fact a reader may still hold, such as “Bots were on Max, Teams and Enterprise only”. Leave out when it replaces nothing.'),
      date: z.string().optional().describe('When the change took effect or was announced, as a source states it: YYYY-MM-DD, YYYY-MM or YYYY. Leave out when no source gives one, and the latest dated source stands for it.'),
      sources: z.array(sourceInput).min(1).max(4).describe('Every source this rests on, the most direct first.'),
    }),
  },
  finish_cognition_check: {
    description:
      'Close the open knowledge check: record how it ended, and keep its readings as the starting point of the next check. It looks nothing up and publishes nothing. Call it once, after your last publish, also when nothing was worth publishing. Until it is called the readings are not kept, and the same changes are reported again.',
    inputSchema: z.object({
      note: z.string().min(12).max(400).describe('What changed and what you did about it, in a sentence or two.'),
      unresolved: z
        .array(z.string().min(8).max(240))
        .max(8)
        .optional()
        .describe('What a page showed that you could not publish because no passage states it, such as a customer story that is no longer listed. It is kept for a person to look at and is not served as knowledge.'),
    }),
  },
} as const;
