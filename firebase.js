// Firebase connection. These keys are public by Firebase's design:
// the data is protected by Firestore rules, not by keeping apiKey secret.
// The key is also restricted to this site's domains in Google Cloud.
// The organizer's email lives only in the Firestore rules, not in the site's code.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { getAuth, GoogleAuthProvider } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDVtyVc8Dfg_U79eHyN9osX9c3E0pifTgk',
  authDomain: 'secret-santa-2027-21cf5.firebaseapp.com',
  projectId: 'secret-santa-2027-21cf5',
  storageBucket: 'secret-santa-2027-21cf5.firebasestorage.app',
  messagingSenderId: '69757450234',
  appId: '1:69757450234:web:8d2ad93d27742c5aef5643',
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Human-readable text for a failed Google sign-in ('' when the user just closed the window).
export function signInErrorText(err) {
  switch (err && err.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/unauthorized-domain':
      return `The domain ${location.hostname} isn't authorized. Add it in Firebase → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'Google sign-in is turned off. Enable it in Firebase → Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return "Can't reach Google. Check your connection and try again.";
    default:
      return "Couldn't sign in. If you opened this link inside an app, open it in Safari or Chrome and try again.";
  }
}
