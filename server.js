const express = require('express');
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const app = express();
const PORT = process.env.PORT || 3000;
const HTML_FILE = path.join(__dirname, 'PowerShell7_1.html');

function loadCommands() {
  const html = fs.readFileSync(HTML_FILE, 'utf8');
  const $ = cheerio.load(html);
  const commands = [];

  $('table tr').each((index, row) => {
    if (index === 0) return; // Skip header row (<th>)

    const cells = $(row).find('td');
    if (cells.length >= 4) {
      const name = $(cells[0]).text().trim();
      const commandType = $(cells[1]).text().trim();
      const moduleName = $(cells[2]).text().trim() || 'Built-in / Core';
      const version = $(cells[3]).text().trim() || 'N/A';
      const verb = name.includes('-') ? name.split('-')[0] : 'Other';
      const noun = name.includes('-') ? name.split('-').slice(1).join('-') : name;

      commands.push({
        id: `${name}::${moduleName}::${version}`,
        name,
        verb,
        noun,
        commandType,
        moduleName,
        version
      });
    }
  });

  return commands;
}

const allCommands = loadCommands();

app.use(express.static(path.join(__dirname, 'public')));

// GET /api/commands?q=&type=&module=&verb=
app.get('/api/commands', (req, res) => {
  const { q = '', type = 'ALL', module = 'ALL', verb = 'ALL' } = req.query;
  const search = q.trim().toLowerCase();

  // Support basic '*' wildcards in search queries
  const regex = search
    ? new RegExp('^' + search.split('*').map(escapeRegex).join('.*') + '$', 'i')
    : null;

  const filtered = allCommands.filter((cmd) => {
    if (type !== 'ALL' && cmd.commandType !== type) return false;
    if (module !== 'ALL' && cmd.moduleName !== module) return false;
    if (verb !== 'ALL' && cmd.verb !== verb) return false;

    if (regex) {
      const matchesName = regex.test(cmd.name) || cmd.name.toLowerCase().includes(search);
      const matchesModule = cmd.moduleName.toLowerCase().includes(search);
      const matchesNoun = cmd.noun.toLowerCase().includes(search);
      return matchesName || matchesModule || matchesNoun;
    }
    return true;
  });

  const modules = [...new Set(allCommands.map((c) => c.moduleName))].sort();
  const verbs = [...new Set(allCommands.map((c) => c.verb))].sort();

  const counts = {
    total: filtered.length,
    cmdlets: filtered.filter((c) => c.commandType === 'Cmdlet').length,
    functions: filtered.filter((c) => c.commandType === 'Function').length,
    aliases: filtered.filter((c) => c.commandType === 'Alias').length
  };

  res.json({
    counts,
    filters: { modules, verbs },
    results: filtered
  });
});

// GET /api/commands/:name -> Detailed view & related commands in the same module
app.get('/api/commands/:name', (req, res) => {
  const target = req.params.name.toLowerCase();
  const matches = allCommands.filter((c) => c.name.toLowerCase() === target);

  if (!matches.length) {
    return res.status(404).json({ error: 'Command not found' });
  }

  const primary = matches[0];
  const sameModule = allCommands
    .filter((c) => c.moduleName === primary.moduleName && c.name.toLowerCase() !== target)
    .slice(0, 12);

  res.json({
    command: primary,
    variants: matches,
    relatedInModule: sameModule
  });
});

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

app.listen(PORT, () => {
  console.log(`Loaded ${allCommands.length} PowerShell commands -> http://localhost:${PORT}`);
});