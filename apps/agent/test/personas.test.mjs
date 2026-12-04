// The ICP and persona guide as the buying-group specialist gets it. A subagent cannot load its parent's
// skills, so the specialist mounts the account agent's own skill file as a skill of its own. These tests
// hold that arrangement: what the specialist loads is that file, whole and unchanged, there is no second
// copy of the persona details to drift, and it is told to plan with the guide and to treat every persona
// as a hypothesis. Nothing here reaches a provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
const specialist = join(agentDir, 'subagents', 'buying_group');
const guidePath = join(agentDir, 'skills', 'cognition-icp-personas', 'SKILL.md');
const mountPath = join(specialist, 'skills', 'cognition-icp-personas.ts');
const methodPath = join(specialist, 'skills', 'cognition-buying-center', 'SKILL.md');
const read = (path) => readFileSync(path, 'utf8');

const { PERSONA_SOURCE, SPECIALIST_NOTE, specialistPersonaGuide, splitSkill } = await import('../lib/persona-guide.ts');

// The rows of the guide's buying-center map, as staged: the role each names and the titles it lists.
// Read from the file, so the tests follow the guide when it is refreshed. Only the map's own section is
// read: the segments table further up has rows of the same form.
const mapRows = (body) => {
  const from = body.search(/^## .*buying center map/im);
  if (from < 0) return [];
  const rest = body.slice(from);
  const next = rest.slice(3).search(/^## /m);
  return (next < 0 ? rest : rest.slice(0, next + 3))
    .split(/\r?\n/)
    .filter((line) => /^\| \*\*/.test(line))
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .map((cells) => ({ role: cells[1], titles: (cells[2] ?? '').split(/[,;]/).map((title) => title.trim()).filter(Boolean) }));
};
// What a directory holds, without the files a desktop leaves behind.
const entries = (dir) => readdirSync(dir).filter((name) => !name.startsWith('.')).sort();

test('the specialist’s skill is the staged guide itself, imported as text, with nothing between but a note', () => {
  const source = read(guidePath);
  const { body, snapshot } = splitSkill(source);
  // What was staged is the persona guide: a dated file with a buying-center map of several roles.
  assert.match(snapshot, /^\d{4}-\d\d-\d\d$/);
  assert.match(body, /buying center map/i);
  assert.ok(mapRows(body).length >= 5);
  assert.ok(!body.startsWith('---') && !body.includes('\ndescription: "'));

  // The specialist's skill module imports that very file, by a path that resolves to it.
  const mount = read(mountPath);
  const imported = /import guide from '([^']+)\?raw';/.exec(mount)?.[1];
  assert.ok(imported, 'the skill module imports the guide as text');
  assert.equal(resolve(dirname(mountPath), imported), resolve(guidePath));
  assert.match(mount, /export default defineSkill\(specialistPersonaGuide\(guide\)\);/);
  assert.equal(resolve(agentDir, '..', PERSONA_SOURCE), resolve(guidePath));

  // What is put in front of it adds how to read it and no persona detail. The guide follows whole.
  const skill = specialistPersonaGuide(source);
  assert.deepEqual(Object.keys(skill).sort(), ['content', 'description', 'metadata']);
  assert.ok(skill.content.startsWith(SPECIALIST_NOTE));
  assert.ok(skill.content.endsWith('\n\n---\n\n' + body + '\n'));
  assert.equal(skill.content.length, SPECIALIST_NOTE.length + '\n\n---\n\n'.length + body.length + 1);
  assert.deepEqual(skill.metadata, { snapshot, source: PERSONA_SOURCE });
  // A file with no frontmatter is taken whole, and an empty one stops the build instead of mounting nothing.
  assert.equal(splitSkill('# Guide\n\nBody.\n').body, '# Guide\n\nBody.');
  assert.throws(() => specialistPersonaGuide('---\ndescription: "x"\n---\n'), /guide is empty/);
});

test('loaded the way the build loads it, the specialist has every row of the map and is told they are hypotheses', async () => {
  // Stand-ins for the two things eve supplies when it builds the agent: an import ending in `?raw` is the
  // file's text, and defineSkill hands back the definition it was given. Everything else is real: the
  // specialist's own skill module, the staged guide it imports, and the code that joins them.
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'eve/skills') return { url: 'data:text/javascript,' + encodeURIComponent('export const defineSkill = (definition) => definition;'), shortCircuit: true };
      if (specifier.endsWith('?raw')) return { url: new URL(specifier, context.parentURL).href, shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (!url.endsWith('?raw')) return nextLoad(url, context);
      return { format: 'module', shortCircuit: true, source: 'export default ' + JSON.stringify(readFileSync(fileURLToPath(url.slice(0, -'?raw'.length)), 'utf8')) + ';' };
    },
  });
  let skill;
  try {
    skill = (await import(pathToFileURL(mountPath).href)).default;
  } finally {
    hooks.deregister();
  }

  // eve names a module skill after its file, and lists it by its description.
  assert.ok(entries(join(specialist, 'skills')).includes('cognition-icp-personas.ts'));
  assert.match(skill.description, /before your first role search/);
  assert.match(skill.description, /never evidence about the account/);

  // Every role of the staged map is in what the specialist loads, with its titles, exactly as staged.
  const { body } = splitSkill(read(guidePath));
  const rows = mapRows(body);
  for (const row of rows) {
    assert.ok(skill.content.includes(row.role), row.role);
    for (const title of row.titles) assert.ok(skill.content.includes(title), title);
  }
  assert.ok(skill.content.endsWith(body + '\n'));

  // Before any of it, how to read it: a persona is not authority, not a reporting line, not an account fact.
  const note = skill.content.slice(0, skill.content.indexOf('\n\n---\n\n'));
  assert.equal(note, SPECIALIST_NOTE);
  for (const rule of [/Everything in it is a hypothesis about this account until a lookup says otherwise/, /\*\*Not evidence of authority\.\*\*/, /\*\*Not evidence of a reporting line\.\*\*/, /\*\*Not a fact about the account\.\*\*/, /Reporting lines come from The Org's tree and nowhere else/, /None of them goes on the account page/])
    assert.match(note, rule);
});

test('the persona details have one source: nothing the specialist reads besides the guide restates them', () => {
  const { body } = splitSkill(read(guidePath));
  // The titles the map lists, long enough to be the map's own wording and not a common word.
  const titles = [...new Set(mapRows(body).flatMap((row) => row.titles))].filter((title) => title.length >= 15);
  assert.ok(titles.length >= 12, titles.join(' | '));
  const others = { 'the note in front of the guide': SPECIALIST_NOTE, 'the method skill': read(methodPath), 'the specialist’s instructions': read(join(specialist, 'instructions.md')) };
  for (const [name, text] of Object.entries(others)) for (const title of titles) assert.ok(!text.includes(title), `${name} restates “${title}”`);

  // The specialist has exactly two skills: the guide, mounted, and the method for planning with it.
  assert.deepEqual(entries(join(specialist, 'skills')), ['cognition-buying-center', 'cognition-icp-personas.ts']);
  assert.deepEqual(entries(join(specialist, 'skills', 'cognition-buying-center')), ['SKILL.md']);
  // The account agent keeps the same guide as the skill it always was, and is told the specialist has it.
  assert.match(read(guidePath), /^---\r?\ndescription: ".{20,}"\r?\n/);
  assert.match(read(join(agentDir, 'instructions', 'cognition.md')), /`cognition-icp-personas`, the same file, mounted for it unchanged/);
});

test('on a first pass the specialist plans from the guide, fits it to the account’s size, and keeps the persona out of what the rep reads', () => {
  const instructions = read(join(specialist, 'instructions.md'));
  // Always on: when to load the guide, and the three things a persona is never evidence of.
  for (const name of ['`cognition-icp-personas`', '`cognition-buying-center`']) assert.ok(instructions.includes(name), name);
  assert.match(instructions, /On a first pass, load both before your first `find_people`/);
  assert.match(instructions, /Start a first pass with `read_org_chart`, and load the two skills in the same step/);
  assert.match(instructions, /Whatever the guide says is a hypothesis about this account\. It is never evidence:/);
  for (const rule of [/^- of authority\./m, /^- of a reporting line\./m, /^- of a fact about the account\./m]) assert.match(instructions, rule);
  // Fitted to the account, not applied as a checklist.
  assert.match(instructions, /Weigh the account’s size and the shape of its engineering team/);
  assert.match(instructions, /Do not put an enterprise buying group on a small team/);
  // The guide plans the search and stays there. The page gets verified job facts and what to ask.
  assert.match(instructions, /The guide is for your planning and stays out of what the rep reads/);
  assert.match(instructions, /state what a lookup returned about the person’s job as fact, and put what you only expect from their title as something for the rep to ask or discuss/);
  assert.match(instructions, /about 15 to 25 words in all.*The first says what the person does here.*The second says why a rep would reach out, worded as one specific question/);
  assert.doesNotMatch(instructions, /rests on a persona|persona suggests/);
  // The rules a persona could be mistaken for overriding are still there, unchanged.
  assert.match(instructions, /A job title supports “Possible sponsor”, “Possible evaluator” or “Practitioner”/);
  assert.match(instructions, /You cannot record who reports to whom/);

  // On demand: the method, as a skill with a description the model can choose it by.
  const method = read(methodPath);
  assert.match(method, /^---\r?\ndescription: ".{20,}"\r?\n/);
  for (const part of [/A persona is a hypothesis about this account\. It is never evidence\./, /## 1\. Read the account before the guide/, /Do not put an enterprise buying group on a small team/, /When the size is unclear, plan for the smaller shape first/, /## 4\. Refine a search that missed/, /## 5\. Choose and word the recommendation/, /A persona can break a tie between two people\. It cannot outrank evidence/])
    assert.match(method, part);
  assert.match(method, /The persona decided where you looked\. It is not something the rep reads\./);
  assert.doesNotMatch(method, /persona suggests/);
  assert.match(SPECIALIST_NOTE, /\*\*What stays in your plan\.\*\* The guide itself\./);

  // The account agent sends the facts the plan needs and leaves the personas to the specialist. Its
  // answer goes to the rep, so it keeps them out of that too.
  const root = read(join(agentDir, 'instructions.md'));
  assert.match(root, /headcount, industry, what the company does/);
  assert.match(root, /do not paste the guide or pick the personas for it/);
  assert.match(root, /Do not mention a persona, a segment or the guide in your answer/);
  assert.doesNotMatch(root, /rests on a persona/);
  assert.ok(existsSync(guidePath));
});

test('the tools that write a person’s Context and the first-contact reason say what the rep should read', async () => {
  // The two fields a rep reads beside a person say what to write: the job as fact, then one question.
  const tool = (name) => read(join(specialist, 'tools', name));
  assert.match(tool('publish_person.ts'), /about 15 to 25 words in all\. First what they do here.*stated as fact\. Then why a rep would reach out, worded as one specific question to ask them/);
  assert.match(tool('finish_pass.ts'), /what is verified about their job, the one question to ask them first, and the one thing still not known that matters most/);
  assert.doesNotMatch(tool('publish_person.ts') + tool('finish_pass.ts'), /why this person matters for Devin|persona/i);

  // This is guidance and nothing validates the wording: a fact from a source can hold the word, as it
  // does for someone who works at, or came from, a company called Persona.
  const { roleInput } = await import('../lib/tool-input.ts');
  const sourced = { label: 'Evaluator', basis: 'evidence', rationale: 'Persona’s engineering blog (3 Nov 2026) names her as running the evaluation of code review tools.' };
  assert.deepEqual(roleInput.parse(sourced), sourced);
});
