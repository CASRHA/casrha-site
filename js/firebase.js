/* =====================================================================
   CASRHA FOUNDATION — Firebase & Firestore Integration
   js/firebase.js
   Handles Google Auth, Firestore DB, Certificate Logging & Verification,
   Partner Inquiries, and strict Error Reporting.
   ===================================================================== */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged 
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { 
  getFirestore, 
  doc, 
  getDoc, 
  setDoc, 
  getDocs, 
  collection, 
  query, 
  where, 
  orderBy, 
  limit,
  serverTimestamp, 
  getDocFromServer 
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

// Operation types enum for Firestore error handling
export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

// 1. Load Firebase Configuration from firebase-applet-config.json
let firebaseConfig = null;
try {
  const configResponse = await fetch('/firebase-applet-config.json');
  if (!configResponse.ok) {
    throw new Error(`Failed to fetch /firebase-applet-config.json: ${configResponse.statusText}`);
  }
  firebaseConfig = await configResponse.json();
} catch (err) {
  console.error('[CASRHA Firebase] Configuration loading error:', err);
}

// 2. Initialize Firebase App & Services
export const app = initializeApp(firebaseConfig);
/* CRITICAL: The app will break without specifying firestoreDatabaseId */
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// 3. Test Connection to Firestore on initial boot
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log('[CASRHA Firebase] Successfully validated Firestore connection.');
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('[CASRHA Firebase] Please check your Firebase configuration: Client is offline.');
    } else {
      console.log('[CASRHA Firebase] Firestore test ping completed.');
    }
  }
}
testConnection();

// 4. Centralized Firestore Error Handler
export function handleFirestoreError(error, operationType, path) {
  const user = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: user?.emailVerified || null,
      isAnonymous: user?.isAnonymous || null,
      tenantId: user?.tenantId || null,
      providerInfo: user?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    }
  };
  console.error('[CASRHA Firestore Error]:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// 5. Auth State & Profile Management
export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    await syncUserProfile(user);
    return user;
  } catch (err) {
    console.error('[CASRHA Auth] Google Sign-In error:', err);
    throw err;
  }
}

export async function logOut() {
  try {
    await signOut(auth);
    console.log('[CASRHA Auth] User signed out successfully.');
  } catch (err) {
    console.error('[CASRHA Auth] Sign-out error:', err);
    throw err;
  }
}

export async function syncUserProfile(user) {
  if (!user) return;
  const userDocRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const existingSnap = await getDoc(userDocRef);
    if (!existingSnap.exists()) {
      const newProfile = {
        id: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'CASRHA Member',
        role: user.email === 'info@casrhafoundation.org' ? 'facilitator' : 'user',
        createdAt: serverTimestamp(),
      };
      if (user.photoURL) {
        newProfile.photoURL = user.photoURL;
      }
      await setDoc(userDocRef, newProfile);
    } else {
      const updateData = {
        displayName: user.displayName || existingSnap.data().displayName || 'CASRHA Member',
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        updateData.photoURL = user.photoURL;
      }
      await setDoc(userDocRef, updateData, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// 6. Certificate Management (Save & Verification)
export async function saveCertificateToFirestore(certData) {
  const certId = certData.certificateId || ('CASRHA-' + Math.random().toString(36).substring(2, 9).toUpperCase());
  const path = `certificates/${certId}`;
  
  const payload = {
    certificateId: certId,
    fullName: String(certData.fullName || '').trim(),
    phone: String(certData.phone || '').trim(),
    batch: String(certData.batch || '').trim(),
    outreachType: String(certData.outreachType || '').trim(),
    audience: String(certData.audience || '').trim(),
    participants: String(certData.participants || '').trim(),
    outreachDates: String(certData.outreachDates || '').trim(),
    venue: String(certData.venue || '').trim(),
    report: String(certData.report || '').trim(),
    trainingDate: String(certData.trainingDate || '').trim(),
    telegramUpload: String(certData.telegramUpload || 'Yes').trim(),
    declaration: 'true',
    status: 'pending',
    createdAt: serverTimestamp(),
  };

  if (auth.currentUser) {
    payload.userId = auth.currentUser.uid;
  }

  try {
    await setDoc(doc(db, 'certificates', certId), payload);
    console.log('[CASRHA Firestore] Certificate recorded:', certId);
    return { success: true, certificateId: certId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function verifyCertificateFromFirestore(certId) {
  const cleanId = String(certId || '').trim();
  if (!cleanId) return null;
  const path = `certificates/${cleanId}`;
  try {
    const certSnap = await getDoc(doc(db, 'certificates', cleanId));
    if (certSnap.exists()) {
      return { found: true, data: certSnap.data() };
    }
    return { found: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchUserCertificates(userId) {
  const path = 'certificates';
  try {
    const q = query(
      collection(db, 'certificates'),
      where('userId', '==', userId)
    );
    const snap = await getDocs(q);
    const certs = [];
    snap.forEach((doc) => {
      certs.push({ id: doc.id, ...doc.data() });
    });
    return certs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// 7. Partner / Volunteer Inquiries
export async function submitPartnerInquiryToFirestore(inquiryData) {
  const inquiryId = 'INQ-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase();
  const path = `partnerInquiries/${inquiryId}`;

  const payload = {
    name: String(inquiryData.name || '').trim(),
    email: String(inquiryData.email || '').trim(),
    phone: String(inquiryData.phone || '').trim(),
    organization: String(inquiryData.organization || '').trim(),
    inquiryType: inquiryData.inquiryType || 'partner',
    message: String(inquiryData.message || '').trim(),
    status: 'new',
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'partnerInquiries', inquiryId), payload);
    console.log('[CASRHA Firestore] Inquiry recorded:', inquiryId);
    return { success: true, inquiryId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// 8. Global UI Helpers
export function initAuthHeader(containerId = 'authContainer') {
  const container = document.getElementById(containerId);
  if (!container) return;

  function render(user) {
    if (!user) {
      container.innerHTML = `
        <button id="navSignInBtn" class="btn btn--auth" type="button" aria-label="Sign in with Google">
          <svg viewBox="0 0 24 24" width="16" height="16" style="margin-right:6px;"><path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.4 8.9 5 12 5z"/><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z"/><path fill="#FBBC05" d="M5.3 14.7c-.2-.7-.4-1.5-.4-2.7s.2-2 .4-2.7L1.6 6.4C.6 8.3 0 10.1 0 12s.6 3.7 1.6 5.6l3.7-2.9z"/><path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.4-6.7-5.3L1.6 15.9C3.5 19.7 7.4 23 12 23z"/></svg>
          <span>Sign In</span>
        </button>
      `;
      const btn = container.querySelector('#navSignInBtn');
      if (btn) {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.innerHTML = `<span>Connecting…</span>`;
          try {
            await signInWithGoogle();
          } catch (err) {
            console.error(err);
            btn.disabled = false;
            render(null);
          }
        });
      }
    } else {
      const displayName = user.displayName || 'Member';
      const firstInitial = displayName.charAt(0).toUpperCase();
      const photo = user.photoURL 
        ? `<img src="${user.photoURL}" alt="${displayName}" class="auth-avatar" />`
        : `<span class="auth-initial">${firstInitial}</span>`;

      container.innerHTML = `
        <div class="auth-user-menu" style="position:relative;">
          <button id="userProfileBtn" class="auth-user-chip" aria-haspopup="true" aria-expanded="false" type="button">
            ${photo}
            <span class="auth-name">${displayName.split(' ')[0]}</span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
          <div id="userDropdownMenu" class="auth-dropdown" style="display:none;" role="menu">
            <div class="auth-dropdown__header">
              <strong>${displayName}</strong>
              <small>${user.email || ''}</small>
            </div>
            <a href="/certificate-request/index.html" class="auth-dropdown__item" role="menuitem">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
              <span>My Certificates</span>
            </a>
            <a href="/training/index.html" class="auth-dropdown__item" role="menuitem">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
              <span>Training Modules</span>
            </a>
            <button id="authSignOutBtn" class="auth-dropdown__item auth-dropdown__item--danger" type="button" role="menuitem">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      `;

      const chip = container.querySelector('#userProfileBtn');
      const dropdown = container.querySelector('#userDropdownMenu');
      const signOutBtn = container.querySelector('#authSignOutBtn');

      if (chip && dropdown) {
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = dropdown.style.display !== 'none';
          dropdown.style.display = isOpen ? 'none' : 'block';
          chip.setAttribute('aria-expanded', !isOpen);
        });

        document.addEventListener('click', (e) => {
          if (!container.contains(e.target)) {
            dropdown.style.display = 'none';
            chip.setAttribute('aria-expanded', 'false');
          }
        });
      }

      if (signOutBtn) {
        signOutBtn.addEventListener('click', async () => {
          await logOut();
        });
      }
    }
  }

  onAuthStateChanged(auth, (user) => {
    render(user);
    window.dispatchEvent(new CustomEvent('casrha-auth-changed', { detail: { user } }));
  });
}

// Auto-init on DOMContentLoaded
if (typeof window !== 'undefined') {
  window.CASRHA_FIREBASE = {
    app,
    db,
    auth,
    signInWithGoogle,
    logOut,
    saveCertificateToFirestore,
    verifyCertificateFromFirestore,
    fetchUserCertificates,
    submitPartnerInquiryToFirestore,
    handleFirestoreError,
    OperationType
  };

  document.addEventListener('DOMContentLoaded', () => {
    initAuthHeader('authContainer');
  });
}
