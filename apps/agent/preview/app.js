// The exporter places the shared card builders above this script.
const $ = s => document.querySelector(s);
const messages = $('#messages');
let key = 'arcwell';
let timer;
let running = false;
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}
function message(who, isPrivate = false) {
  const self = who === 'You';
  const row = el('article', 'msg' + (isPrivate ? ' private' : ''));
  const body = el('div');
  const heading = el('div','who',who);
  if (!self) heading.append(el('span','small tag','APP'));
  if (isPrivate) heading.append(el('span','small','Only visible to you'));
  body.append(heading);
  row.append(el('div','avatar' + (self ? '' : ' bot'),self ? 'K' : 'r.'),body);
  messages.append(row);
  return body;
}
function markdown(parent, text) {
  for (const [index, part] of text.split('*').entries()) {
    parent.append(index % 2 ? el('strong','',part) : document.createTextNode(part));
  }
}
function cardView(data) {
  const node = el('div','card');
  for (const b of data.blocks) {
    if (b.type === 'header') node.append(el('h3','',b.text.text));
    if (b.type === 'context') node.append(el('div','context',b.elements[0].text));
    if (b.type === 'section') {
      const part = el('div','section');
      markdown(part,b.text.text); node.append(part);
    }
    if (b.type === 'actions') {
      const bar = el('div','controls');
      for (const item of b.elements) {
        const btn = el('button','btn' + (item.style ? ' primary' : ''),item.text.text);
        btn.onclick = () => openDetail(item.action_id.slice(4));
        bar.append(btn);
      }
      node.append(bar);
    }
  }
  return node;
}
function bottom() { $('#scroll').scrollTop = $('#scroll').scrollHeight; }
function openDetail(view) {
  const data = detail(key,view);
  if (!data) return false;
  message('Research desk',true).append(cardView(data)); bottom();
  return true;
}
function run(account, animate = true) {
  clearTimeout(timer); key = account; running = animate;
  $('.composer input').value = '';
  document.querySelectorAll('.account').forEach(b => {
    b.classList.toggle('active',b.dataset.account === key);
    b.setAttribute('aria-pressed', String(b.dataset.account === key));
  });
  $('#thread').textContent = '# ' + accounts[key].name.toLowerCase();
  messages.replaceChildren();
  const prompt = el('p');
  prompt.append(el('span','mention','@Research desk'), ' Research ' + accounts[key].name + '.');
  message('You').append(prompt);
  const agent = message('Research desk');
  const plan = el('details','plan');
  plan.open = animate;
  agent.append(plan);
  const status = el('div','muted');
  status.setAttribute('role','status'); agent.append(status);
  function draw(index) {
    const block = progress(key,index).blocks[0];
    const complete = index === steps.length;
    plan.replaceChildren(el('summary','',complete ? 'Research complete · 3 steps' : block.title));
    for (const task of block.tasks) {
      const [mark,cls] = {complete:['✓','done'],in_progress:['◉','current'],pending:['○','pending']}[task.status];
      plan.append(el('div','task ' + cls,mark + '  ' + task.title));
    }
    status.textContent = complete ? '' : steps[index] + '…';
    if (complete) {
      running = false; plan.open = false;
      agent.append(cardView(brief(key)));
    } else timer = setTimeout(() => draw(index+1),1200);
  }
  draw(animate ? 0 : steps.length); $('#scroll').scrollTop = 0;
}
document.querySelectorAll('.account').forEach(b => b.onclick = () => run(b.dataset.account));
$('#replay').onclick = () => run(key);
$('.composer').onsubmit = e => {
  e.preventDefault();
  const input = $('.composer input'), query = input.value.trim();
  if (!query) return;
  input.value = '';
  const account = query.toLowerCase().match(/\b(arcwell|meridian)\b/)?.[1];
  if (account) return run(account);
  message('You').append(el('p','',query));
  const view = sampleView(query);
  if (!running && view && openDetail(view)) return;
  const hint = running ? 'The sample is running. Its evidence and draft controls will appear here.' :
    key === 'arcwell' ? 'Try “show evidence”, “draft email”, “LinkedIn”, or “make it shorter”.' :
    'The packet has too little evidence for a draft. Try “show evidence” or “what’s missing?”.';
  message('Research desk').append(el('p','',hint)); bottom();
};
run('arcwell',false);
