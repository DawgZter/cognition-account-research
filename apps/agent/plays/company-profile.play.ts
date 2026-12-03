/**
 * What one company does, in a sentence or two, from PredictLeads' company record for its website domain.
 *
 * The account page's company lookup (company-to-info) returns facts: industry, size, headquarters, funding.
 * It returns no description. This play adds one from a source that states it: the description PredictLeads
 * holds for the domain, which it reads from the company's own site. The text is returned as the provider
 * wrote it, with the field it came from, and is never rewritten or filled in.
 *
 * One request for one domain, at about 0.56 credits. A company the provider does not hold, or holds without
 * a description, comes back with no description and the reason, and the caller shows none.
 *
 * Run locally, without saving a named play:
 *   deepline run plays/company-profile.play.ts --max-credits 1 --input '{"company_domain":"example.com"}'
 */

/** @mermaid
 * flowchart TD
 *   record["Read the company's record"] --> answer["Return the description found"]
 */
import deepline from 'deepline';

// The input schema is read from types declared in this file.
type CompanyProfileInput = Record<string, unknown> & {
  /** The company's website domain, such as example.com. */
  company_domain: string;
};

type CompanyProfileResult = {
  /** What the company does, as the provider wrote it. Null when it returned none. */
  description: string | null;
  /** A shorter statement of the same, when the provider holds one. */
  summary: string | null;
  /** The provider field each text came from, such as description_short. */
  description_field: string | null;
  summary_field: string | null;
  /** The company name on the record, to check it is the company asked for. */
  company_name: string | null;
  /** The domain on the record. A record for another domain is not used. */
  company_domain: string | null;
  source: 'predictleads_company';
  miss_reason: string | null;
  /** What the provider said when the request failed. */
  detail: string | null;
};

export const config = {
  name: 'company-profile',
  description:
    "Read what a company does from PredictLeads' company record for its website domain. Returns the provider's own description and short description with the field each came from, or the reason none was found. States nothing the record does not.",
};

type Json = Record<string, unknown>;
const record = (value: unknown): Json | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null);
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record).filter((item): item is Json => Boolean(item)) : []);
const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.replace(/\s+/g, ' ').trim() : null);
const host = (value: unknown) =>
  (str(value) ?? '')
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#]/)[0];
// The first of these fields that holds text, with its name.
const pick = (attributes: Json, fields: string[]): [string, string] | null => {
  for (const field of fields) {
    const value = str(attributes[field]);
    // A few words are a name or a slogan, not a description of what the company does.
    if (value && value.split(' ').length >= 4) return [field, value.slice(0, 600)];
  }
  return null;
};

export default async function (input: CompanyProfileInput): Promise<CompanyProfileResult> {
  const domain = host(input.company_domain);
  const miss = (miss_reason: string, detail: string | null = null): CompanyProfileResult => ({
    description: null,
    summary: null,
    description_field: null,
    summary_field: null,
    company_name: null,
    company_domain: null,
    source: 'predictleads_company',
    miss_reason,
    detail,
  });
  if (!domain) return miss('needs_company_domain');

  // @mermaid-node record in:"company_domain" out:"record"
  let body: Json | null;
  try {
    const execution = await deepline.tools.execute({
      // A company's description changes rarely, so a record read in the last month is reused.
      staleAfterSeconds: 2_592_000,
      id: 'record',
      tool: 'predictleads_company',
      input: { id_or_domain: domain },
      description: 'Read the company’s record.',
    });
    body = record(execution.toolResponse?.rawV2);
  } catch (error: unknown) {
    return miss('provider_error', String((error as Error)?.message ?? error).slice(0, 300));
  }
  // The record arrives as a JSON:API document: `data` is a list holding the company, with its fields under
  // `attributes` (company_name, description, description_short, meta_description, domain).
  const data = records(body?.data)[0] ?? record(body?.data);
  const attributes = record(data?.attributes);
  if (!attributes) return miss('no_company_record');
  const listed = host(attributes.domain);
  // A record for a parent, a namesake or a redirect target describes another company.
  if (listed && listed !== domain) return miss('record_is_for_another_domain', listed);
  // `description` is the provider's summary of the company. The site's own meta description stands in
  // when the provider has written none.
  const description = pick(attributes, ['description', 'description_short', 'meta_description']);
  const summary = pick(attributes, ['description_short']);

  // @mermaid-node answer in:"record" out:"$output" show:"description_field,miss_reason"
  return {
    description: description?.[1] ?? null,
    summary: summary && summary[1] !== description?.[1] ? summary[1] : null,
    description_field: description?.[0] ?? null,
    summary_field: summary && summary[1] !== description?.[1] ? summary[0] : null,
    company_name: str(attributes.company_name) ?? str(attributes.friendly_company_name),
    company_domain: listed || null,
    source: 'predictleads_company',
    miss_reason: description ? null : 'record_has_no_description',
    detail: null,
  };
}
