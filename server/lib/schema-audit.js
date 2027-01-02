const fs = require('fs');
const path = require('path');

const CONSTRAINT_WORDS = new Set(['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'EXCLUDE']);

function splitTopLevel(source) {
  const parts = [];
  let start = 0;
  let depth = 0;
  let quote = null;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote && source[i + 1] === quote) i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(source.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(source.slice(start));
  return parts;
}

function addRequirement(map, table, column = null) {
  const name = String(table || '').replaceAll('"', '').toLowerCase();
  if (!name) return;
  if (!map.has(name)) map.set(name, new Set());
  if (column) map.get(name).add(String(column).replaceAll('"', '').toLowerCase());
}

function migrationRequirements(root = path.join(__dirname, '..', '..')) {
  const directory = path.join(root, 'supabase', 'migrations');
  const requirements = new Map();
  if (!fs.existsSync(directory)) return { requirements, files: [] };
  const files = fs.readdirSync(directory).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(directory, file), 'utf8').replace(/--[^\r\n]*/g, '');
    const createPattern = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\s*\.\s*)?"?([\w$]+)"?\s*\(/gi;
    let match;
    while ((match = createPattern.exec(sql))) {
      const open = createPattern.lastIndex - 1;
      let depth = 0;
      let close = -1;
      let quote = null;
      for (let i = open; i < sql.length; i += 1) {
        const ch = sql[i];
        if (quote) {
          if (ch === quote && sql[i + 1] === quote) i += 1;
          else if (ch === quote) quote = null;
          continue;
        }
        if (ch === "'" || ch === '"') quote = ch;
        else if (ch === '(') depth += 1;
        else if (ch === ')') {
          depth -= 1;
          if (depth === 0) {
            close = i;
            break;
          }
        }
      }
      if (close < 0) continue;
      addRequirement(requirements, match[1]);
      for (const segment of splitTopLevel(sql.slice(open + 1, close))) {
        const column = segment.trim().match(/^"?([\w$]+)"?\s+/);
        if (column && !CONSTRAINT_WORDS.has(column[1].toUpperCase())) addRequirement(requirements, match[1], column[1]);
      }
    }
    const alterPattern = /ALTER\s+TABLE\s+(?:ONLY\s+)?(?:"?public"?\s*\.\s*)?"?([\w$]+)"?[\s\S]*?\bADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([\w$]+)"?/gi;
    while ((match = alterPattern.exec(sql))) addRequirement(requirements, match[1], match[2]);
  }
  return { requirements, files };
}

async function inspectDatabase(db) {
  let tableNames;
  const columnsByTable = new Map();
  let identity = { driver: db.driver || 'unknown' };
  let security = [];
  if (db.driver === 'postgres') {
    const [tables, columns, role, securityRows] = await Promise.all([
      db.prepare("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name").all(),
      db.prepare("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'").all(),
      db.prepare("SELECT current_user AS role, current_database() AS database, has_schema_privilege(current_user, 'public', 'USAGE') AS public_usage, has_schema_privilege(current_user, 'public', 'CREATE') AS public_create, has_schema_privilege('anon', 'public', 'USAGE') AS anon_public_usage, has_schema_privilege('authenticated', 'public', 'USAGE') AS authenticated_public_usage, COALESCE((SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user), false) AS bypass_rls").get(),
      db.prepare("SELECT c.relname AS table_name, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced, (SELECT COUNT(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policy_count, COALESCE(ARRAY_AGG(DISTINCT (CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END) || ':' || a.privilege_type) FILTER (WHERE a.grantee = 0 OR pg_get_userbyid(a.grantee) IN ('anon', 'authenticated')), ARRAY[]::text[]) AS exposed_role_privileges FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace LEFT JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a ON true WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') GROUP BY c.oid, c.relname, c.relowner, c.relrowsecurity, c.relforcerowsecurity ORDER BY c.relname").all()
    ]);
    tableNames = tables.map((row) => row.table_name);
    identity = { ...identity, ...role };
    security = securityRows;
    for (const row of columns) {
      if (!columnsByTable.has(row.table_name)) columnsByTable.set(row.table_name, new Set());
      columnsByTable.get(row.table_name).add(row.column_name);
    }
  } else {
    const tables = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    tableNames = tables.map((row) => row.name);
    for (const table of tableNames) {
      const safeName = table.replaceAll('"', '""');
      const columns = await db.prepare(`PRAGMA table_info("${safeName}")`).all();
      columnsByTable.set(table, new Set(columns.map((row) => row.name)));
    }
    identity.database = db.dbPath || 'sqlite';
  }
  return { identity, tableNames, columnsByTable, security };
}

async function auditSchema(db, root) {
  const { requirements, files } = migrationRequirements(root);
  const { identity, tableNames, columnsByTable, security } = await inspectDatabase(db);
  const present = new Set(tableNames.map((name) => name.toLowerCase()));
  const missingTables = [];
  const missingColumns = [];
  for (const [table, columns] of requirements) {
    if (!present.has(table)) {
      missingTables.push(table);
      continue;
    }
    const actual = columnsByTable.get(table) || new Set();
    for (const column of columns) if (!actual.has(column)) missingColumns.push(`${table}.${column}`);
  }
  const counts = {};
  for (const table of ['users', 'services', 'tickets', 'orders', 'clients', 'attendance', 'service_categories']) {
    if (!present.has(table)) continue;
    const result = await db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get();
    counts[table] = Number(result.count || 0);
  }
  const compactSecurity = security.map((row) => {
    const grants = Array.isArray(row.exposed_role_privileges) ? row.exposed_role_privileges : [];
    return {
      table: row.table_name,
      owner: row.owner,
      rls: row.rls_enabled,
      forced: row.rls_forced,
      policies: Number(row.policy_count || 0),
      publicSelect: grants.includes('PUBLIC:SELECT'),
      anonSelect: grants.includes('anon:SELECT'),
      authenticatedSelect: grants.includes('authenticated:SELECT')
    };
  });
  const rlsOff = compactSecurity.filter((row) => !row.rls);
  const securitySummary = {
    tableCount: compactSecurity.length,
    rlsEnabled: compactSecurity.filter((row) => row.rls).length,
    rlsForced: compactSecurity.filter((row) => row.forced).length,
    rlsUnforced: compactSecurity.filter((row) => !row.forced).length,
    rlsDisabled: rlsOff.length,
    anonSelectGrants: compactSecurity.filter((row) => row.anonSelect).length,
    authenticatedSelectGrants: compactSecurity.filter((row) => row.authenticatedSelect).length,
    publicSelectGrants: compactSecurity.filter((row) => row.publicSelect).length,
    rlsOffAnonReadable: rlsOff.filter((row) => row.anonSelect).map((row) => row.table),
    rlsOffAuthenticatedReadable: rlsOff.filter((row) => row.authenticatedSelect).map((row) => row.table)
  };
  securitySummary.ok = db.driver !== 'postgres' || (!identity.bypass_rls && compactSecurity.every((row) => row.rls && row.forced && row.policies > 0 && !row.publicSelect && !row.anonSelect && !row.authenticatedSelect));
  return {
    ok: missingTables.length === 0 && missingColumns.length === 0 && securitySummary.ok,
    database: identity,
    publicTableCount: tableNames.length,
    publicTables: tableNames,
    securitySummary,
    securityTables: compactSecurity,
    migrationCount: files.length,
    migrationFiles: files,
    missingTables,
    missingColumns,
    coreRowCounts: counts
  };
}

module.exports = { auditSchema, migrationRequirements };
