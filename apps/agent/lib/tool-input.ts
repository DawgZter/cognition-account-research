// Input pieces the research tools share.
import { z } from 'zod';
import { normalizeDomain } from './domain.ts';
import { roleLabels } from './roles.ts';

// Every tool takes the account's domain and writes to that account's page.
export const domainInput = z
  .string()
  .describe('The account’s website domain, such as vercel.com.')
  .transform((value, ctx) => {
    const result = normalizeDomain(value);
    if (result.ok) return result.domain;
    ctx.addIssue({ code: 'custom', message: result.error });
    return z.NEVER;
  });

export const roleInput = z.object({
  label: z.enum(roleLabels),
  basis: z.enum(['title', 'evidence']).describe('“title” when only the job title supports the role. “evidence” when a source shows it.'),
  rationale: z.string().min(10).describe('Why this role fits. For “evidence”, name the source and what it says.'),
});
