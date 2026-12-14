// Google sign-in (Firebase) settings for the BriefReady website. These are Firebase's public web
// settings (safe to publish: the web key only identifies the project, and sign-in is limited to the
// authorised domains set in Firebase console > Authentication > Settings).
// Set to null to switch sign-in off.
window.BRIEFREADY_FIREBASE = {
  apiKey: 'AIzaSyBwKLzWI8hHb5mIBf6kCiv763WcnaS0St8',
  authDomain: 'briefreadyai-10ab9.firebaseapp.com',
  projectId: 'briefreadyai-10ab9',
  appId: '1:769715548490:web:696b6ecc5beccdf8acd1b3',
};

// Cloud Firestore project for Client Answer Links (/answer/#<id>).
// Kept separate from Google sign-in above; access is enforced by Firestore Security Rules.
window.BRIEFREADY_FIRESTORE = {
  apiKey: 'AIzaSyCrYc13Ew_hqjdhvuUuLoJELzVZmIsXiug',
  projectId: 'briefready-answers',
};

// Gmail import (email-import.js). The OAuth client ID of a "Web application" client in the same
// Google Cloud project (public: it only names the app). Empty = the Gmail button explains that Gmail
// import is not switched on and offers the .eml file import instead. Setup: docs/email-import.md.
window.BRIEFREADY_GMAIL = {
  clientId: '56051360284-67mggpi13l0f3lpple09b2th7cuvmrs0.apps.googleusercontent.com',
};
