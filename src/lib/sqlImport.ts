// Parser for FlyBook MySQL backup dumps (.sql)

export const ATTACHED_SQL_BACKUP_URL = '/assets/aistudio/flybook_backup_2026-12-11_025024_ae7c4f0c.sql';

export type SqlValue = string | number | null;
export type SqlRowObject = Record<string, SqlValue>;

export interface ParsedFlybookSql {
  generatedAt?: string;
  transactions: SqlRowObject[];
  member_coins: SqlRowObject[];
  daily_notes: SqlRowObject[];
  daily_denomination: SqlRowObject[];
  members: SqlRowObject[];
  branches: SqlRowObject[];
  day_status: SqlRowObject[];
  day_courier: SqlRowObject[];
  flyncnd_entries: SqlRowObject[];
  abou10k_entries: SqlRowObject[];
  app_users: SqlRowObject[];
  user_permissions: SqlRowObject[];
  counts: {
    transactions: number;
    member_coins: number;
    daily_notes: number;
    daily_denomination: number;
    members: number;
    branches: number;
    day_status: number;
    day_courier: number;
    flyncnd_entries: number;
    abou10k_entries: number;
    totalOperational: number;
  };
}

function unescapeMysqlString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else if (next === '0') out += '\0';
      else if (next === '\\') out += '\\';
      else if (next === "'") out += "'";
      else if (next === '"') out += '"';
      else if (next === 'Z') out += '\x1a';
      else out += next;
      i += 1;
    } else if (ch === "'" && i + 1 < raw.length && raw[i + 1] === "'") {
      out += "'";
      i += 1;
    } else {
      out += ch;
    }
  }
  return out;
}

function parseValuesTuples(valuesBlock: string): SqlValue[][] {
  const rows: SqlValue[][] = [];
  let i = 0;
  const len = valuesBlock.length;

  const skipWs = () => {
    while (i < len && (valuesBlock[i] === ' ' || valuesBlock[i] === '\t' || valuesBlock[i] === '\n' || valuesBlock[i] === '\r')) {
      i += 1;
    }
  };

  while (i < len) {
    skipWs();
    if (i >= len) break;
    if (valuesBlock[i] === ',' || valuesBlock[i] === ';') {
      i += 1;
      continue;
    }
    if (valuesBlock[i] !== '(') {
      i += 1;
      continue;
    }
    i += 1; // consume '('

    const row: SqlValue[] = [];
    while (i < len) {
      skipWs();
      if (i >= len) break;
      if (valuesBlock[i] === ')') {
        i += 1;
        break;
      }
      if (valuesBlock[i] === ',') {
        i += 1;
        continue;
      }

      if (valuesBlock[i] === "'") {
        // Quoted string
        i += 1;
        const start = i;
        while (i < len) {
          if (valuesBlock[i] === '\\') {
            i += 2;
            continue;
          }
          if (valuesBlock[i] === "'") {
            if (i + 1 < len && valuesBlock[i + 1] === "'") {
              i += 2;
              continue;
            }
            break;
          }
          i += 1;
        }
        const rawStr = valuesBlock.slice(start, i);
        if (valuesBlock[i] === "'") i += 1;
        row.push(unescapeMysqlString(rawStr));
      } else {
        // NULL or numeric/unquoted token
        const start = i;
        while (i < len && valuesBlock[i] !== ',' && valuesBlock[i] !== ')') {
          i += 1;
        }
        const token = valuesBlock.slice(start, i).trim();
        if (token.toUpperCase() === 'NULL' || token === '') {
          row.push(null);
        } else {
          const num = Number(token);
          row.push(Number.isFinite(num) ? num : token);
        }
      }
    }
    rows.push(row);
  }

  return rows;
}

function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  let start = 0;

  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        start = i + 1;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
        start = i + 1;
      }
      continue;
    }

    if (!inSingle) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        continue;
      }
      if (ch === "'") {
        inSingle = true;
        continue;
      }
      if (ch === ';') {
        const stmt = sqlText.slice(start, i).trim();
        if (stmt) statements.push(stmt);
        start = i + 1;
      }
    } else {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === "'") {
        if (next === "'") {
          i += 1;
        } else {
          inSingle = false;
        }
      }
    }
  }

  const tail = sqlText.slice(start).trim();
  if (tail) statements.push(tail);
  return statements;
}

export function parseFlybookSql(sqlText: string): ParsedFlybookSql {
  const genMatch = sqlText.match(/--\s*Generated:\s*(.+)/);
  const buckets: Record<string, SqlRowObject[]> = {
    transactions: [],
    member_coins: [],
    daily_notes: [],
    daily_denomination: [],
    members: [],
    branches: [],
    day_status: [],
    day_courier: [],
    flyncnd_entries: [],
    abou10k_entries: [],
    app_users: [],
    user_permissions: [],
  };

  const stmts = splitSqlStatements(sqlText);
  const insertRe = /^INSERT\s+INTO\s+`?([a-zA-Z0-9_]+)`?\s*\(([^)]+)\)\s*VALUES\s*([\s\S]+)$/i;

  for (const stmt of stmts) {
    const match = stmt.match(insertRe);
    if (!match) continue;
    const tableName = match[1].toLowerCase();
    if (!(tableName in buckets)) continue;

    const cols = match[2]
      .split(',')
      .map((c) => c.trim().replace(/^`|`$/g, ''));

    const tuples = parseValuesTuples(match[3]);
    for (const tuple of tuples) {
      const obj: SqlRowObject = {};
      cols.forEach((col, idx) => {
        obj[col] = idx < tuple.length ? tuple[idx] : null;
      });
      buckets[tableName].push(obj);
    }
  }

  const counts = {
    transactions: buckets.transactions.length,
    member_coins: buckets.member_coins.length,
    daily_notes: buckets.daily_notes.length,
    daily_denomination: buckets.daily_denomination.length,
    members: buckets.members.length,
    branches: buckets.branches.length,
    day_status: buckets.day_status.length,
    day_courier: buckets.day_courier.length,
    flyncnd_entries: buckets.flyncnd_entries.length,
    abou10k_entries: buckets.abou10k_entries.length,
    totalOperational:
      buckets.transactions.length +
      buckets.member_coins.length +
      buckets.daily_notes.length +
      buckets.daily_denomination.length +
      buckets.members.length +
      buckets.branches.length +
      buckets.day_status.length +
      buckets.day_courier.length +
      buckets.flyncnd_entries.length +
      buckets.abou10k_entries.length,
  };

  return {
    generatedAt: genMatch?.[1]?.trim(),
    transactions: buckets.transactions,
    member_coins: buckets.member_coins,
    daily_notes: buckets.daily_notes,
    daily_denomination: buckets.daily_denomination,
    members: buckets.members,
    branches: buckets.branches,
    day_status: buckets.day_status,
    day_courier: buckets.day_courier,
    flyncnd_entries: buckets.flyncnd_entries,
    abou10k_entries: buckets.abou10k_entries,
    app_users: buckets.app_users,
    user_permissions: buckets.user_permissions,
    counts,
  };
}

export function strVal(v: SqlValue | undefined, fallback = ''): string {
  if (v === null || v === undefined) return fallback;
  return String(v);
}

export function numVal(v: SqlValue | undefined, fallback = 0): number {
  if (v === null || v === undefined) return fallback;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : fallback;
}

export interface SqlImportActor {
  uid: string;
  displayName: string;
}

export type SqlTargetCollection =
  | 'branches'
  | 'members'
  | 'dayStatuses'
  | 'dayCouriers'
  | 'transactions'
  | 'memberCoins'
  | 'dailyNotes'
  | 'dailyDenominations'
  | 'flyncndEntries'
  | 'abou10kEntries';

export interface SqlImportOp {
  collection: SqlTargetCollection;
  docId: string;
  data: Record<string, unknown>;
  /** Keys that should be populated with serverTimestamp() at write time */
  timestampKeys: string[];
}

export function buildSqlImportOps(
  parsed: ParsedFlybookSql,
  actor: SqlImportActor,
  existing?: {
    docIds?: Partial<Record<SqlTargetCollection, Set<string>>>;
    branchNames?: Set<string>;
    memberNames?: Set<string>;
  },
): { ops: SqlImportOp[]; skippedExisting: number } {
  const ops: SqlImportOp[] = [];
  let skippedExisting = 0;

  const hasId = (col: SqlTargetCollection, id: string) =>
    existing?.docIds?.[col]?.has(id) ?? false;

  const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const safeName = (s: string, fallback: string, maxLen = 120) =>
    (s.trim() || fallback).slice(0, maxLen);

  // 1. Branches
  parsed.branches.forEach((r, idx) => {
    const id = `sql_br_${strVal(r.id, String(idx + 1))}`;
    const name = strVal(r.name).trim().slice(0, 100);
    if (!name || hasId('branches', id) || existing?.branchNames?.has(name.toLowerCase())) {
      skippedExisting += 1;
      return;
    }
    ops.push({
      collection: 'branches',
      docId: id,
      data: {
        name,
        isActive: numVal(r.is_active, 1) === 1,
        createdBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  // 2. Members
  parsed.members.forEach((r, idx) => {
    const id = `sql_mem_${strVal(r.id, String(idx + 1))}`;
    const name = strVal(r.name).trim().slice(0, 190);
    if (!name || hasId('members', id) || existing?.memberNames?.has(name.toLowerCase())) {
      skippedExisting += 1;
      return;
    }
    ops.push({
      collection: 'members',
      docId: id,
      data: {
        name,
        phone: strVal(r.phone).trim().slice(0, 40),
        notes: strVal(r.notes).slice(0, 500),
        createdBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  // 3. Day Statuses
  parsed.day_status.forEach((r) => {
    const dayDate = strVal(r.day_date).trim();
    if (!isDate(dayDate) || hasId('dayStatuses', dayDate)) {
      skippedExisting += 1;
      return;
    }
    const status = numVal(r.is_open, 0) === 1 ? 'open' : 'closed';
    const notesStr = strVal(r.notes).trim().slice(0, 300);
    const data: Record<string, unknown> = {
      date: dayDate,
      status,
      openedBy: actor.uid,
      openedByName: safeName(strVal(r.opened_by), actor.displayName, 120),
    };
    const timestampKeys = ['openedAt', 'updatedAt'];
    if (status === 'closed') {
      data.closedBy = actor.uid;
      data.closedByName = safeName(strVal(r.closed_by), actor.displayName, 120);
      timestampKeys.push('closedAt');
    }
    if (notesStr) {
      data.notes = notesStr;
    }
    ops.push({
      collection: 'dayStatuses',
      docId: dayDate,
      data,
      timestampKeys,
    });
  });

  // 4. Day Courier / Amount Calculations
  parsed.day_courier.forEach((r) => {
    const dayDate = strVal(r.day_date).trim();
    if (!isDate(dayDate) || hasId('dayCouriers', dayDate)) {
      skippedExisting += 1;
      return;
    }
    const notesStr = strVal(r.notes).trim().slice(0, 500);
    const data: Record<string, unknown> = {
      date: dayDate,
      invoiceAmount: numVal(r.invoice_amount, 0),
      ncndCourierCharge: numVal(r.ncnd_courier_charge, 0),
      courierCharge: numVal(r.courier_charge, 0),
      shortExcess: numVal(r.short_excess, 0),
      invCashRcvd: numVal(r.inv_cash_rcvd, 0),
      updatedBy: actor.uid,
    };
    if (notesStr) data.notes = notesStr;
    ops.push({
      collection: 'dayCouriers',
      docId: dayDate,
      data,
      timestampKeys: ['updatedAt'],
    });
  });

  // 5. Transactions (Daily Bills)
  parsed.transactions.forEach((r, idx) => {
    const id = `sql_tx_${strVal(r.id, String(idx + 1))}`;
    const txDate = strVal(r.transaction_date).trim();
    if (!isDate(txDate) || hasId('transactions', id)) {
      skippedExisting += 1;
      return;
    }
    const rawTime = strVal(r.transaction_time).trim();
    const txTime = (rawTime ? rawTime.slice(0, 5) : '00:00').slice(0, 20);
    ops.push({
      collection: 'transactions',
      docId: id,
      data: {
        billName: safeName(strVal(r.bill_name), 'Bill', 190),
        memberName: safeName(strVal(r.member_name), 'Member', 190),
        branch: safeName(strVal(r.branch), 'Dubai', 100),
        amount: Math.max(0, numVal(r.amount, 0)),
        invoiceAmount: Math.max(0, numVal(r.invoice_amount, 0)),
        courierCharge: Math.max(0, numVal(r.courier_charge, 0)),
        transactionType: strVal(r.transaction_type) === 'credit' ? 'credit' : 'debit',
        transactionDate: txDate,
        transactionTime: txTime,
        notes: strVal(r.notes).slice(0, 1000),
        isDeleted: numVal(r.is_deleted, 0) === 1,
        isTicked: numVal(r.is_ticked, 0) === 1,
        createdBy: actor.uid,
        createdByName: safeName(strVal(r.created_by), actor.displayName, 120),
        updatedBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  // 6. Member Coins
  parsed.member_coins.forEach((r, idx) => {
    const id = `sql_coin_${strVal(r.id, String(idx + 1))}`;
    const coinDate = strVal(r.coin_date).trim();
    if (!isDate(coinDate) || hasId('memberCoins', id)) {
      skippedExisting += 1;
      return;
    }
    const todayPay = numVal(r.today_payment, 0);
    const oldPay = numVal(r.old_payment, 0);
    const totalPay = numVal(r.total_payment, todayPay + oldPay);
    const coinBal = numVal(r.coin_balance, 0);
    ops.push({
      collection: 'memberCoins',
      docId: id,
      data: {
        memberName: safeName(strVal(r.member_name), 'Member', 190),
        branch: strVal(r.branch).trim().slice(0, 100),
        coins: totalPay,
        todayPayment: todayPay,
        oldPayment: oldPay,
        totalPayment: totalPay,
        coinBalance: coinBal,
        coinDate,
        notes: strVal(r.notes).slice(0, 500),
        isDeleted: false,
        createdBy: actor.uid,
        createdByName: safeName(strVal(r.created_by), actor.displayName, 120),
        updatedBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  // 7. Daily Notes
  parsed.daily_notes.forEach((r, idx) => {
    const id = `sql_note_${strVal(r.id, String(idx + 1))}`;
    const noteDate = strVal(r.note_date).trim();
    if (!isDate(noteDate) || hasId('dailyNotes', id)) {
      skippedExisting += 1;
      return;
    }
    ops.push({
      collection: 'dailyNotes',
      docId: id,
      data: {
        noteDate,
        title: safeName(strVal(r.title), 'Note', 255),
        content: strVal(r.content).slice(0, 4000),
        createdBy: actor.uid,
        createdByName: safeName(strVal(r.created_by), actor.displayName, 120),
        updatedBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  // 8. Daily Denomination
  parsed.daily_denomination.forEach((r, idx) => {
    const id = `sql_denom_${strVal(r.id, String(idx + 1))}`;
    const denomDate = strVal(r.denom_date).trim();
    if (!isDate(denomDate) || hasId('dailyDenominations', id)) {
      skippedExisting += 1;
      return;
    }
    ops.push({
      collection: 'dailyDenominations',
      docId: id,
      data: {
        denomDate,
        title: strVal(r.title).trim().slice(0, 120),
        n1000: Math.max(0, numVal(r.n1000, 0)),
        n500: Math.max(0, numVal(r.n500, 0)),
        n200: Math.max(0, numVal(r.n200, 0)),
        n100: Math.max(0, numVal(r.n100, 0)),
        n50: Math.max(0, numVal(r.n50, 0)),
        n20: Math.max(0, numVal(r.n20, 0)),
        n10: Math.max(0, numVal(r.n10, 0)),
        n5: Math.max(0, numVal(r.n5, 0)),
        c1: Math.max(0, numVal(r.c1, 0)),
        c050: Math.max(0, numVal(r.c050, 0)),
        c025: Math.max(0, numVal(r.c025, 0)),
        c010: Math.max(0, numVal(r.c010, 0)),
        c005: Math.max(0, numVal(r.c005, 0)),
        coinsLoose: 0,
        totalAmount: Math.max(0, numVal(r.total_amount, 0)),
        notes: strVal(r.notes).slice(0, 500),
        updatedBy: actor.uid,
        updatedByName: safeName(strVal(r.updated_by || r.created_by), actor.displayName, 120),
      },
      timestampKeys: ['updatedAt'],
    });
  });

  // 9. FLYNCND Entries
  parsed.flyncnd_entries.forEach((r, idx) => {
    const id = `sql_fly_${strVal(r.id, String(idx + 1))}`;
    const entryDate = strVal(r.entry_date).trim();
    if (!isDate(entryDate) || hasId('flyncndEntries', id)) {
      skippedExisting += 1;
      return;
    }
    ops.push({
      collection: 'flyncndEntries',
      docId: id,
      data: {
        entryDate,
        awbRef: safeName(strVal(r.awb_number), 'AWB', 120),
        partyName: safeName(strVal(r.member_name), 'Member', 190),
        branch: '',
        amount: Math.max(0, numVal(r.amount, 0)),
        courierCharge: 0,
        status: 'pending',
        notes: strVal(r.notes).slice(0, 500),
        createdBy: actor.uid,
        createdByName: safeName(strVal(r.created_by), actor.displayName, 120),
        updatedBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  // 10. ABOVE 10K Entries
  parsed.abou10k_entries.forEach((r, idx) => {
    const id = `sql_a10_${strVal(r.id, String(idx + 1))}`;
    const entryDate = strVal(r.entry_date).trim();
    if (!isDate(entryDate) || hasId('abou10kEntries', id)) {
      skippedExisting += 1;
      return;
    }
    const memberName = strVal(r.member_name).trim().slice(0, 190);
    const pvNo = strVal(r.pv_no).trim().slice(0, 120);
    const customerName = strVal(r.customer_name).trim().slice(0, 190);
    ops.push({
      collection: 'abou10kEntries',
      docId: id,
      data: {
        entryDate,
        memberName,
        pvNo,
        customerName,
        partyName: (customerName || memberName || 'Customer').slice(0, 190),
        branch: '',
        amount: Math.max(0, numVal(r.amount, 0)),
        paymentMode: 'Cash',
        notes: strVal(r.notes).slice(0, 500),
        createdBy: actor.uid,
        createdByName: safeName(strVal(r.created_by), actor.displayName, 120),
        updatedBy: actor.uid,
      },
      timestampKeys: ['createdAt', 'updatedAt'],
    });
  });

  return { ops, skippedExisting };
}

