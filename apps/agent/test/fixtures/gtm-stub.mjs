#!/usr/bin/env node
// Stands in for ZoomInfo's gtm CLI in local tests. Answers `companies search --domain` with invented companies.
const args = process.argv.slice(2);
const domain = (args[args.indexOf('--domain') + 1] || '').replace(/^https?:\/\//, '');
const company = (id, name, website) => ({ id, type: 'Company', attributes: { name, website, employeeCount: '420', city: 'London', country: 'United Kingdom' } });
const data =
  domain === 'example.com' ? [company('900100', 'Example Holdings', 'www.example-holdings.com'), company('900200', 'Example Systems', 'www.example.com')]
  : domain === 'whole.example' ? [company('900400', 'Whole Company', 'https://whole.example')]
  : domain === 'lookalike.com' ? [company('900300', 'Lookalike Labs', 'www.lookalike.io')]
  : [];
process.stdout.write(JSON.stringify({ data, meta: { page: { number: 1, total: data.length }, totalResults: data.length } }));
