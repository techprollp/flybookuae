import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  type AppPageKey,
  type AppUser,
  createFullPermissions,
  type PermAction,
} from '../types/flybook';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: AppUser | null;
  authReady: boolean;
  isAdmin: boolean;
  isActiveStaff: boolean;
  authError: string | null;
  can: (page: AppPageKey, action?: PermAction) => boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_BRANCHES = ['Main Branch', 'North Hub', 'South Hub', 'City Counter'];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const ensureAdminSeed = useCallback(async (user: User) => {
    try {
      const settingsRef = doc(db, 'settings', 'security');
      const settingsSnap = await getDoc(settingsRef);
      if (!settingsSnap.exists()) {
        await setDoc(settingsRef, {
          dualMirrorEnabled: false,
          dualMirrorLabel: 'Secondary Mirror Standby',
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });

        // Seed initial default branches once when settings/security is first initialized
        const branchSnap = await getDocs(query(collection(db, 'branches'), limit(1)));
        if (branchSnap.empty) {
          const batch = writeBatch(db);
          DEFAULT_BRANCHES.forEach((name, idx) => {
            const ref = doc(db, 'branches', `br_seed_${idx + 1}`);
            batch.set(ref, {
              name,
              isActive: true,
              createdBy: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
      }
    } catch (err) {
      console.error('Seed check error:', err);
    }
  }, []);

  const loadOrProvisionProfile = useCallback(
    async (user: User) => {
      const userPath = `appUsers/${user.uid}`;
      const isBootstrapAdmin =
        Boolean(user.emailVerified) &&
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      try {
        const userRef = doc(db, 'appUsers', user.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const data = snap.data() as AppUser;
          setProfile(data);
          if (isBootstrapAdmin || data.isAdmin) {
            await ensureAdminSeed(user);
          }
          return;
        }

        // Provision user profile on first sign-in
        const displayName = (user.displayName || user.email?.split('@')[0] || 'Operator').slice(0, 120);
        const email = user.email || '';

        if (isBootstrapAdmin) {
          const adminRef = doc(db, 'admins', user.uid);
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              uid: user.uid,
              email,
              grantedBy: user.uid,
              createdAt: serverTimestamp(),
            });
          }
          const newProfile: AppUser = {
            uid: user.uid,
            email,
            displayName,
            isAdmin: true,
            isActive: true,
            permissions: createFullPermissions(),
          };
          await setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile(newProfile);
          await ensureAdminSeed(user);
        } else {
          // Non-admin starts inactive with empty permissions until Admin approves in Users
          const pendingProfile: AppUser = {
            uid: user.uid,
            email,
            displayName,
            isAdmin: false,
            isActive: false,
            permissions: {},
          };
          await setDoc(userRef, {
            ...pendingProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile(pendingProfile);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    },
    [ensureAdminSeed],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        await loadOrProvisionProfile(user);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load user profile');
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [loadOrProvisionProfile]);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await loadOrProvisionProfile(auth.currentUser);
  }, [loadOrProvisionProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      setAuthError(msg);
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setFirebaseUser(null);
  }, []);

  const isBootstrappedAdmin =
    Boolean(firebaseUser?.emailVerified) &&
    firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const isAdmin = Boolean(profile?.isAdmin || isBootstrappedAdmin);
  const isActiveStaff = Boolean(isAdmin || profile?.isActive);

  const can = useCallback(
    (page: AppPageKey, action: PermAction = 'view'): boolean => {
      if (isAdmin) return true;
      if (!profile || !profile.isActive) return false;
      const pagePerm = profile.permissions?.[page];
      return Boolean(pagePerm?.[action]);
    },
    [isAdmin, profile],
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        isAdmin,
        isActiveStaff,
        authError,
        can,
        signInWithGoogle,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
