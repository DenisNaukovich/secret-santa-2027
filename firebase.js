// Подключение к Firebase. Эти ключи публичные по задумке Firebase:
// доступ к данным защищают правила Firestore, а не секретность apiKey.
// Email организатора записан только в правилах Firestore, в коде сайта его нет.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';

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
