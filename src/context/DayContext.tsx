import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  type BranchRecord,
  type DayStatusRecord,
  type MemberRecord,
  todayDateStr,
} from '../types/flybook';
import { useAuth } from './AuthContext';

interface DayContextValue {
  dayStatuses: DayStatusRecord[];
  openDate: string | null;
  selectedDate: string;
  setSelectedDate: (d: string) => void;
  isSelectedDateOpen: boolean;
  branches: BranchRecord[];
  activeBranches: BranchRecord[];
  members: MemberRecord[];
  loadingDayData: boolean;
  refreshDayData: () => Promise<void>;
}

const DayContext = createContext<DayContextValue | null>(null);

export const DayProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, firebaseUser, isActiveStaff } = useAuth();
  const [dayStatuses, setDayStatuses] = useState<DayStatusRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(todayDateStr());
  const [loadingDayData, setLoadingDayData] = useState(false);
  const [hasInitializedSelected, setHasInitializedSelected] = useState(false);

  const refreshDayData = useCallback(async () => {
    if (!authReady || !firebaseUser || !isActiveStaff) return;
    setLoadingDayData(true);
    try {
      const [daySnap, branchSnap, memberSnap] = await Promise.all([
        getDocs(query(collection(db, 'dayStatuses'), orderBy('date', 'desc'), limit(365))),
        getDocs(query(collection(db, 'branches'), orderBy('name', 'asc'), limit(150))),
        getDocs(query(collection(db, 'members'), orderBy('name', 'asc'), limit(500))),
      ]);

      const days = daySnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DayStatusRecord, 'id'>) }));
      const brs = branchSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BranchRecord, 'id'>) }));
      const mems = memberSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemberRecord, 'id'>) }));

      setDayStatuses(days);
      setBranches(brs);
      setMembers(mems);

      const currentOpen = days.find((d) => d.status === 'open');
      if (!hasInitializedSelected) {
        if (currentOpen) {
          setSelectedDate(currentOpen.date);
        } else if (days[0]) {
          setSelectedDate(days[0].date);
        }
        setHasInitializedSelected(true);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'dayStatuses|branches|members');
    } finally {
      setLoadingDayData(false);
    }
  }, [authReady, firebaseUser, hasInitializedSelected, isActiveStaff]);

  useEffect(() => {
    if (authReady && firebaseUser && isActiveStaff) {
      void refreshDayData();
    } else if (!firebaseUser) {
      setDayStatuses([]);
      setBranches([]);
      setMembers([]);
      setHasInitializedSelected(false);
    }
  }, [authReady, firebaseUser, isActiveStaff, refreshDayData]);

  const openDate = useMemo(() => {
    return dayStatuses.find((d) => d.status === 'open')?.date ?? null;
  }, [dayStatuses]);

  const isSelectedDateOpen = useMemo(() => {
    return Boolean(openDate && selectedDate === openDate);
  }, [openDate, selectedDate]);

  const activeBranches = useMemo(
    () => branches.filter((b) => b.isActive),
    [branches],
  );

  return (
    <DayContext.Provider
      value={{
        dayStatuses,
        openDate,
        selectedDate,
        setSelectedDate,
        isSelectedDateOpen,
        branches,
        activeBranches,
        members,
        loadingDayData,
        refreshDayData,
      }}
    >
      {children}
    </DayContext.Provider>
  );
};

export function useDay(): DayContextValue {
  const ctx = useContext(DayContext);
  if (!ctx) throw new Error('useDay must be used inside DayProvider');
  return ctx;
}
