import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function slugify(value) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function loadReception(file, source) {
  const text = await readFile(resolve(root, file), 'utf8');
  const rows = parseCsv(text);
  const guests = [];

  for (const row of rows) {
    let title;
    let name;
    if (row.length >= 5) {
      title = (row[2] || '').trim();
      name = (row[3] || '').trim();
    } else if (row.length === 4) {
      title = (row[1] || '').trim();
      name = (row[2] || '').trim();
    }
    if (!name) continue;
    const displayName = [title, name].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    guests.push({ source, template: 'wedding', displayName, baseSlug: slugify(displayName), title, name });
  }
  return guests;
}

async function loadChurchOnly(file) {
  const text = await readFile(resolve(root, file), 'utf8');
  const rows = parseCsv(text);
  const guests = [];

  for (const row of rows) {
    const name = (row[1] || '').trim();
    if (!name) continue;
    guests.push({
      source: 'christina',
      template: 'church',
      displayName: name,
      baseSlug: slugify(name),
      title: '',
      name,
    });
  }
  return guests;
}

function assignSlugs(guests) {
  const grouped = new Map();
  for (const guest of guests) {
    const group = grouped.get(guest.baseSlug) || [];
    group.push(guest);
    grouped.set(guest.baseSlug, group);
  }

  return guests.map((guest) => {
    const group = grouped.get(guest.baseSlug);
    let slug = guest.baseSlug;
    if (group.length > 1) {
      slug = `${guest.baseSlug}-${guest.source}`;
    }

    const matchingSource = guests.filter((item) => item.baseSlug === guest.baseSlug && item.source === guest.source);
    if (matchingSource.length > 1) {
      const sourceIndex = matchingSource.indexOf(guest);
      slug += sourceIndex ? `-${sourceIndex + 1}` : '';
    }
    return { ...guest, slug };
  });
}

const reception = assignSlugs([
  ...(await loadReception('public/church and reception/Guest List - E card - Shenal.csv', 'shenal')),
  ...(await loadReception('public/church and reception/Guest List - E card - Christina.csv', 'christina')),
]);
const churchOnly = assignSlugs(await loadChurchOnly('public/church only/Guest List - E card - Christina Church Only.csv'));
const guests = [...reception, ...churchOnly].map(({ source, template, displayName, slug }) => ({
  source,
  template,
  displayName,
  slug,
  url: `/${template === 'wedding' ? 'wedding-invitation' : 'church-invitation'}/${slug}`,
}));

await mkdir(resolve(root, 'src'), { recursive: true });
await mkdir(resolve(root, 'public'), { recursive: true });
await writeFile(resolve(root, 'src/generated-guests.json'), `${JSON.stringify(guests, null, 2)}\n`);
await writeFile(resolve(root, 'public/invitation-links.json'), `${JSON.stringify(guests, null, 2)}\n`);

console.log(`Generated ${guests.length} invitation links.`);
