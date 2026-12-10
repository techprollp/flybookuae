import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, makeDocId } from './firebase';
import {
  buildSqlImportOps,
  type ParsedFlybookSql,
  type SqlImportActor,
  type SqlTargetCollection,
} from './sqlImport';

export interface SqlImportProgress {
  stage: string;
  committed: number;
  total: number;
}

export interface SqlImportResult {
  imported: number;
  skipped: number;
  totalInSql: number;
}

const ALL_TARGET_COLLECTIONS: SqlTargetCollection[] = [
  'branches',
  'members',
  'dayStatuses',
  'dayCouriers',
  'transactions',
  'memberCoins',
  'dailyNotes',
  'dailyDenominations',
  'flyncndEntries',
  'abou10kEntries',
];

export async function importParsedSqlToFirestore(
  parsed: ParsedFlybookSql,
  actor: SqlImportActor,
  onProgress?: (progress: SqlImportProgress) => void,
): Promise<SqlImportResult> {
  onProgress?.({ stage: 'Scanning existing Firestore records...', committed: 0, total: parsed.counts.totalOperational });

  const existingDocIds: Partial<Record<SqlTargetCollection, Set<string>>> = {};
  const existingBranchNames = new Set<string>();
  const existingMemberNames = new Set<string>();

  const snaps = await Promise.all(
    ALL_TARGET_COLLECTIONS.map((colName) =>
      getDocs(query(collection(db, colName), limit(2500))),
    ),
  );

  ALL_TARGET_COLLECTIONS.forEach((colName, idx) => {
    const idSet = new Set<string>();
    snaps[idx].docs.forEach((d) => {
      idSet.add(d.id);
      if (colName === 'branches') {
        const name = d.data().name;
        if (typeof name === 'string' && name.trim()) {
          existingBranchNames.add(name.trim().toLowerCase());
        }
      } else if (colName === 'members') {
        const name = d.data().name;
        if (typeof name === 'string' && name.trim()) {
          existingMemberNames.add(name.trim().toLowerCase());
        }
      }
    });
    existingDocIds[colName] = idSet;
  });

  const { ops, skippedExisting } = buildSqlImportOps(parsed, actor, {
    docIds: existingDocIds,
    branchNames: existingBranchNames,
    memberNames: existingMemberNames,
  });

  if (ops.length === 0) {
    onProgress?.({ stage: 'All records already exist in Firestore.', committed: 0, total: 0 });
    return {
      imported: 0,
      skipped: skippedExisting,
      totalInSql: parsed.counts.totalOperational,
    };
  }

  // Commit in chunks of 320 ops (well within Firestore 500-op writeBatch limit)
  const CHUNK_SIZE = 320;
  let committed = 0;

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const slice = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of slice) {
      const payload: Record<string, unknown> = { ...op.data };
      for (const tsKey of op.timestampKeys) {
        payload[tsKey] = serverTimestamp();
      }
      batch.set(doc(db, op.collection, op.docId), payload);
    }
    const batchNum = Math.floor(i / CHUNK_SIZE) + 1;
    const totalBatches = Math.ceil(ops.length / CHUNK_SIZE);
    onProgress?.({
      stage: `Writing batch ${batchNum} of ${totalBatches} (${committed}/${ops.length})...`,
      committed,
      total: ops.length,
    });
    await batch.commit();
    committed += slice.length;
    onProgress?.({
      stage: `Committed ${committed} of ${ops.length} records...`,
      committed,
      total: ops.length,
    });
  }

  await setDoc(doc(db, 'dualMirror', makeDocId('sqlimp')), {
    label: `SQL Backup Import (${committed} new, ${skippedExisting} existing)`.slice(0, 120),
    recordCount: committed,
    createdBy: actor.uid,
    createdByName: actor.displayName.slice(0, 120),
    createdAt: serverTimestamp(),
  });

  return {
    imported: committed,
    skipped: skippedExisting,
    totalInSql: parsed.counts.totalOperational,
  };
}
