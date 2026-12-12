const filters = document.querySelector('.filters');
if (filters) {
  const links = Array.from(filters.querySelectorAll('a'));
  const cards = document.querySelectorAll('[data-topic]');
  const archive = document.querySelector('.archive');

  function showTopic() {
    const active = links.find(link => link.hash === location.hash) || links[0];
    for (const link of links) {
      if (link === active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    const topic = active.dataset.filter;
    for (const card of cards) {
      card.hidden = topic !== 'all' && !card.dataset.topic.split(',').includes(topic);
    }
    if (archive) archive.hidden = !archive.querySelector('[data-topic]:not([hidden])');
  }

  filters.hidden = false;
  showTopic();
  window.addEventListener('hashchange', showTopic);
}

for (const pre of document.querySelectorAll('.prose pre')) {
  pre.tabIndex = 0;
  const box = pre.closest('div.highlighter-rouge, .snippet');
  if (!box || !navigator.clipboard) continue;

  const bar = document.createElement('div');
  bar.className = 'code-tools';
  bar.lang = 'en';
  const language = box.className.match(/language-([\w-]+)/)?.[1];
  bar.textContent = language?.toUpperCase() || 'SHELL';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy';
  copy.setAttribute('aria-live', 'polite');
  let reset;
  copy.addEventListener('click', async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(pre.textContent.trimEnd());
      copy.textContent = 'Copied!';
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(pre);
      copy.textContent = 'Selected — copy manually';
    }
    reset = setTimeout(() => { copy.textContent = 'Copy'; }, 2200);
  });
  bar.append(copy);
  box.prepend(bar);
}
