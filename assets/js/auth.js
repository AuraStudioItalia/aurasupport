// Login Aura per il Centro Supporto.
// Il sito resta pubblico: l'accesso serve solo per usare Nyra, che richiede un ID token Firebase.
// Usa il login unificato (account.aurastudioitalia.it, script aura-auth.js) e Firebase compat.
(function () {
  'use strict';

  var LOGIN_FLAG = 'aura-support-login'; // impostato prima di andare al login centrale
  var PENDING_KEY = 'aura-support-nyra-pending'; // domanda da inviare dopo il login

  var firebaseConfig = {
    apiKey: 'AIzaSyDsrHAtIh5bsYDHa1wz0LMcmciChAoRikU',
    authDomain: 'myauraid-f03c6.firebaseapp.com',
    projectId: 'myauraid-f03c6',
    appId: '1:190478237725:web:0d39907473f511b85a06f4',
  };

  var Aura = window.Aura = window.Aura || {};
  var available = !!(window.firebase && window.AuraAuth);
  var auth = null;
  var readyResolve;
  var ready = new Promise(function (r) { readyResolve = r; });

  function session(key, value) {
    try {
      if (value === undefined) return sessionStorage.getItem(key);
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch (e) { /* storage non disponibile */ }
    return null;
  }

  if (available) {
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    var first = true;
    auth.onAuthStateChanged(function (user) {
      // Ritorno dal login centrale: uso il token arrivato nell'indirizzo.
      // onAuthStateChanged scatterà di nuovo con l'utente.
      if (!user && session(LOGIN_FLAG)) {
        session(LOGIN_FLAG, null);
        window.AuraAuth.toLogin();
        return;
      }
      if (first) { first = false; readyResolve(); }
      document.dispatchEvent(new CustomEvent('aura:auth', { detail: { user: user } }));
    });
  } else {
    console.error('[Supporto] Firebase o aura-auth.js non caricati: login non disponibile.');
    readyResolve();
  }

  Aura.auth = {
    available: available,
    ready: ready,
    user: function () { return auth ? auth.currentUser : null; },

    // ID token dell'utente collegato, oppure null
    token: function () {
      return ready.then(function () {
        var u = auth && auth.currentUser;
        return u ? u.getIdToken() : null;
      });
    },

    // Va al login centrale; dopo il ritorno Nyra si riapre e invia `question`, se c'è
    login: function (question) {
      if (!available) return;
      session(LOGIN_FLAG, '1');
      session(PENDING_KEY, question && String(question).trim() ? String(question) : '#open');
      window.AuraAuth.toLogin();
    },

    // Domanda lasciata in sospeso prima del login (letta una volta sola)
    takePending: function () {
      var q = session(PENDING_KEY);
      session(PENDING_KEY, null);
      return q;
    },
  };
}());
