// Both languages have real URLs. Carry over section links and the active notes filter.
const languages = document.querySelectorAll('.languages a');
function linkLanguagesTo(section) {
  for (const link of languages) link.hash = section;
}

function syncSection() {
  // Keep existing bookmarks to the former home-page section working.
  if (location.hash === '#experience') {
    const profile = document.querySelector('.home .profile-link');
    if (profile) {
      location.replace(profile.href + location.search + location.hash);
      return;
    }
  }
  if (location.hash.startsWith('#projects-')) {
    const company = document.getElementById(location.hash.slice(1));
    const projects = company?.querySelector('.projects');
    if (projects) projects.open = true;
  }
  linkLanguagesTo(location.hash);
}
syncSection();
window.addEventListener('hashchange', syncSection);

// Keep the company being read in view when switching languages.
for (const projects of document.querySelectorAll('.positions .projects')) {
  projects.addEventListener('toggle', () => {
    const active = projects.open ? projects : document.querySelector('.projects[open]');
    linkLanguagesTo(active ? active.parentElement.id : 'experience');
  });
}

const thai = document.documentElement.lang === 'th';
const copyLabel = thai ? 'คัดลอก' : 'Copy';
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
  pre.setAttribute('role', 'region');
  pre.setAttribute('aria-label', thai ? 'ตัวอย่างโค้ด' : 'Code sample');
  const box = pre.closest('div.highlighter-rouge, .snippet');
  if (!box || !navigator.clipboard) continue;

  const bar = document.createElement('div');
  bar.className = 'code-tools';
  bar.lang = document.documentElement.lang;
  const language = box.className.match(/language-([\w-]+)/)?.[1];
  bar.textContent = language?.toUpperCase() || 'SHELL';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = copyLabel;
  copy.setAttribute('aria-live', 'polite');
  let reset;
  copy.addEventListener('click', async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(pre.textContent.trimEnd());
      copy.textContent = thai ? 'คัดลอกแล้ว' : 'Copied!';
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(pre);
      copy.textContent = thai ? 'เลือกแล้ว กรุณาคัดลอกเอง' : 'Selected — copy manually';
    }
    reset = setTimeout(() => { copy.textContent = copyLabel; }, 2200);
  });
  bar.append(copy);
  box.prepend(bar);
}
