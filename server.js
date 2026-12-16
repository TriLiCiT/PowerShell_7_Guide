const express = require('express');
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const app = express();
const PORT = process.env.PORT || 3000;
const HTML_FILE = path.join(__dirname, 'PowerShell7_1.html');

const VERB_GUIDE = {
  Get: {
    category: 'Common / Read-Only',
    risk: 'Safe (Read-Only)',
    summary: 'Retrieves data, objects, or current configuration state without modifying the system.'
  },
  Set: {
    category: 'Common / State Change',
    risk: 'Modifies State',
    summary: 'Replaces or updates existing data, properties, or system settings.'
  },
  New: {
    category: 'Common / Lifecycle',
    risk: 'Creates Resource',
    summary: 'Creates a new resource, object, file, session, or configuration entry.'
  },
  Remove: {
    category: 'Common / Lifecycle',
    risk: 'Destructive',
    summary: 'Deletes or unregisters an existing resource. Often supports -WhatIf and -Confirm.'
  },
  Add: {
    category: 'Common / Lifecycle',
    risk: 'Modifies State',
    summary: 'Appends an item, member, rule, or capability to an existing container or collection.'
  },
  Clear: {
    category: 'Common / Lifecycle',
    risk: 'Destructive',
    summary: 'Removes contents, caches, or values while keeping the underlying container intact.'
  },
  Enable: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Turns on or activates a feature, adapter, rule, or scheduled task.'
  },
  Disable: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Turns off or deactivates a feature, adapter, rule, or scheduled task.'
  },
  Start: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Initiates an operation, service, job, trace, or background process.'
  },
  Stop: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Halts a running operation, service, job, or process.'
  },
  Restart: {
    category: 'Lifecycle',
    risk: 'Disruptive',
    summary: 'Stops and immediately starts a service, adapter, or computer.'
  },
  Test: {
    category: 'Diagnostic',
    risk: 'Safe (Read-Only)',
    summary: 'Verifies connectivity, configuration validity, or prerequisites and returns True/False or diagnostic details.'
  },
  Invoke: {
    category: 'Lifecycle',
    risk: 'Executes Action',
    summary: 'Runs a command, method, expression, or web request directly.'
  },
  Export: {
    category: 'Data',
    risk: 'Writes File',
    summary: 'Serializes objects or configuration into an external file format (CSV, XML, JSON, etc.).'
  },
  Import: {
    category: 'Data',
    risk: 'Reads File / State',
    summary: 'Loads external files, modules, or serialized objects into the current session.'
  },
  ConvertTo: {
    category: 'Data',
    risk: 'Safe (In-Memory)',
    summary: 'Transforms PowerShell objects into another structured text or data format in the pipeline.'
  },
  ConvertFrom: {
    category: 'Data',
    risk: 'Safe (In-Memory)',
    summary: 'Parses formatted text (JSON, CSV, XML, Markdown) into rich PowerShell objects.'
  },
  Update: {
    category: 'Data',
    risk: 'Modifies State',
    summary: 'Refreshes existing data, help files, modules, or firmware with the latest state.'
  },
  Register: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Binds or subscribes a task, event, repository, or session configuration.'
  },
  Unregister: {
    category: 'Lifecycle',
    risk: 'Destructive',
    summary: 'Removes a previously registered subscription, task, or repository.'
  },
  Mount: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Attaches a disk image, volume, or package store so its contents can be accessed.'
  },
  Dismount: {
    category: 'Lifecycle',
    risk: 'Modifies State',
    summary: 'Safely detaches a mounted disk image, volume, or package store.'
  }
};

const MODULE_GUIDE = {
  'Microsoft.PowerShell.Management': 'Core file system, registry, process, service, and computer management cmdlets.',
  'Microsoft.PowerShell.Utility': 'Essential pipeline utilities for formatting, filtering, converting data, and debugging.',
  'Microsoft.PowerShell.Core': 'Foundational PowerShell engine commands for modules, jobs, remoting, and help.',
  'Microsoft.PowerShell.Security': 'ACLs, execution policies, certificates, and CMS message encryption.',
  Dism: 'Deployment Image Servicing and Management for Windows images, features, capabilities, and drivers.',
  Storage: 'Disks, partitions, volumes, storage pools, SMB file shares, and storage health.',
  NetTCPIP: 'IP addresses, routes, DNS interfaces, TCP/UDP connections, and network profiles.',
  NetAdapter: 'Physical and virtual network adapter hardware properties, bindings, and offloading.',
  NetSecurity: 'Windows Defender Firewall rules, profiles, and IPsec connection security policies.',
  Appx: 'Modern Windows AppX/MSIX package installation, provisioning, and volume management.',
  ScheduledTasks: 'Creating, querying, starting, and managing Windows Task Scheduler jobs.',
  BitLocker: 'Drive encryption status, key protectors, auto-unlock, and volume locking.',
  DnsClient: 'DNS name resolution, client cache management, and DNS-over-HTTPS settings.',
  SmbShare: 'Server Message Block (SMB) network shares, sessions, open files, and mappings.',
  PKI: 'Public Key Infrastructure certificates, enrollment policies, and self-signed cert generation.',
  PowerShellGet: 'Discovering, installing, updating, and publishing modules and scripts from repositories.',
  'Microsoft.PowerShell.PSResourceGet': 'Next-generation fast package manager for PowerShell modules and scripts.'
};

function describeCommand(cmd) {
  const verbInfo = VERB_GUIDE[cmd.verb] || {
    category: cmd.commandType === 'Alias' ? 'Shortcut / Alias' : 'Specialized Action',
    risk: cmd.commandType === 'Alias' ? 'Depends on Target' : 'Standard Execution',
    summary:
      cmd.commandType === 'Alias'
        ? `Shorthand alias or legacy mapping provided by ${cmd.moduleName}.`
        : `Performs the '${cmd.verb}' operation on ${cmd.noun || 'the target resource'}.`
  };

  const moduleSummary =
    MODULE_GUIDE[cmd.moduleName] ||
    (cmd.moduleName === 'Built-in / Core'
      ? 'Built-in shell helper function or drive navigation shortcut loaded into every session.'
      : `Provides specialized PowerShell automation cmdlets for ${cmd.moduleName}.`);

  const humanNoun = cmd.noun ? cmd.noun.replace(/([a-z])([A-Z])/g, '$1 $2') : cmd.name;
  const plainEnglish =
    cmd.commandType === 'Alias'
      ? `Acts as a shortcut alias for "${cmd.name}" within the ${cmd.moduleName} module.`
      : `${verbInfo.summary.replace(/\.$/, '')} — specifically targeting ${humanNoun}.`;

  return {
    ...verbInfo,
    moduleSummary,
    plainEnglish,
    supportsShouldProcess: ['Set', 'New', 'Remove', 'Add', 'Clear', 'Enable', 'Disable', 'Stop', 'Restart', 'Update'].includes(
      cmd.verb
    )
  };
}

function loadCommands() {
  const html = fs.readFileSync(HTML_FILE, 'utf8');
  const $ = cheerio.load(html);
  const commands = [];

  $('table tr').each((index, row) => {
    if (index === 0) return;

    const cells = $(row).find('td');
    if (cells.length >= 4) {
      const name = $(cells[0]).text().trim();
      const commandType = $(cells[1]).text().trim();
      const moduleName = $(cells[2]).text().trim() || 'Built-in / Core';
      const version = $(cells[3]).text().trim() || 'N/A';
      const verb = name.includes('-') ? name.split('-')[0] : 'Other';
      const noun = name.includes('-') ? name.split('-').slice(1).join('-') : name;

      const base = {
        id: `${name}::${moduleName}::${version}`,
        name,
        verb,
        noun,
        commandType,
        moduleName,
        version
      };

      commands.push({
        ...base,
        explanation: describeCommand(base)
      });
    }
  });

  return commands;
}

const allCommands = loadCommands();

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/commands', (req, res) => {
  const { q = '', type = 'ALL', module = 'ALL', verb = 'ALL' } = req.query;
  const search = q.trim().toLowerCase();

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
      const matchesDesc = cmd.explanation.plainEnglish.toLowerCase().includes(search);
      return matchesName || matchesModule || matchesNoun || matchesDesc;
    }
    return true;
  });

  const modules = [...new Set(allCommands.map((c) => c.moduleName))].sort();
  const verbs = [...new Set(allCommands.map((c) => c.verb))].sort();

  const topVerbs = Object.entries(
    allCommands.reduce((acc, c) => {
      if (c.verb !== 'Other') acc[c.verb] = (acc[c.verb] || 0) + 1;
      return acc;
    }, {})
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  const counts = {
    total: filtered.length,
    cmdlets: filtered.filter((c) => c.commandType === 'Cmdlet').length,
    functions: filtered.filter((c) => c.commandType === 'Function').length,
    aliases: filtered.filter((c) => c.commandType === 'Alias').length
  };

  res.json({
    counts,
    filters: { modules, verbs, topVerbs },
    moduleInfo: module !== 'ALL' ? MODULE_GUIDE[module] || `Commands provided by the ${module} module.` : null,
    results: filtered
  });
});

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

  const sameNoun = allCommands
    .filter((c) => c.noun && c.noun === primary.noun && c.name.toLowerCase() !== target)
    .slice(0, 8);

  res.json({
    command: primary,
    variants: matches,
    relatedInModule: sameModule,
    relatedByNoun: sameNoun
  });
});

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

app.listen(PORT, () => {
  console.log(`Loaded ${allCommands.length} PowerShell commands -> http://localhost:${PORT}`);
});