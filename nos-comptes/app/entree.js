// L'entrée dans l'appli (connexion, invitation), l'état du réseau, l'installation, les notifications et les mises à jour.
{
  const $ = id => document.getElementById(id), montrer = (id, v) => { $(id).hidden = !v; };
  const appliInstallee = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function ecran(quoi) {
    montrer('top', !quoi); montrer('v-entree', !!quoi); document.body.classList.toggle('dehors', !!quoi);
    for (const k of ['login', 'join', 'emsg']) montrer(k, quoi === k);
  }
  function message(titre, texte, bouton, action) { $('emt').textContent = titre; $('ems').textContent = texte; $('emb').textContent = bouton; $('emb').onclick = action; ecran('emsg'); }
  const erreur = (id, m) => { $(id).textContent = m || ''; $(id).hidden = !m; };

  let lance = false;
  function dedans() { ecran(null); if (!lance) { lance = true; App.start(); reglages(); } if (location.hash === '#ajouter') App.saisir(); }
  const suite = r => {
    if (r === 'ok') return dedans();
    if (r === 'entree') return ecran('login');
    if (r === 'reseau') return message('Pas de réseau', 'La première ouverture a besoin d\'une connexion.', 'Réessayer', () => location.reload());
    message('Pas de place ici', 'Ces comptes sont réservés à deux personnes, et ce compte n\'en fait pas partie.', 'Changer de compte', async () => { await Base.sortir(); location.reload(); });
  };

  // ---- connexion ----
  const occuper = async (form, f) => { const b = form.querySelector('[type=submit]'); b.disabled = true; try { await f(); } finally { b.disabled = false; } };
  $('login').onsubmit = ev => { ev.preventDefault(); erreur('lerr'); occuper($('login'), async () => {
    const r = await Base.entrer($('le').value, $('lm').value);
    if (r === 'refus') { erreur('lerr', 'E-mail ou mot de passe incorrect.'); $('lm').select(); }
    else if (r === 'trop') erreur('lerr', 'Trop d\'essais. Attends une minute.');
    else if (r === 'reseau') erreur('lerr', 'Pas de réseau. Réessaie dans un instant.');
    else suite(r);
  }); };

  // ---- invitation : le code est après le #, il n'est donc jamais envoyé à l'hébergeur de la page ----
  const REFUS = { code: 'Ce lien n\'est plus valable. Demande-en un nouveau.', email: 'Cet e-mail ne semble pas correct.', mdp: 'Il faut entre 8 et 72 caractères.', faible: 'Ce mot de passe est trop facile à deviner. Choisis-en un autre.', compte: 'Cet e-mail est déjà utilisé ici. Essaie avec un autre.', reseau: 'Pas de réseau. Réessaie dans un instant.', serveur: 'Le serveur n\'a pas répondu. Réessaie dans un instant.' };
  async function invitation(code) {
    const r = await Base.rejoindre({ code });
    if (r.erreur === 'code') { if (await Base.ouvrir() === 'ok') return dedans(); return message('Lien expiré', REFUS.code, 'Se connecter', () => { ecran('login'); }); }
    if (r.erreur) return message('Oups', REFUS[r.erreur] || REFUS.serveur, 'Réessayer', () => location.reload());
    const toi = r.noms?.[r.cote] || '', autre = r.noms?.[r.cote === 'a' ? 'b' : 'a'] || '';
    $('ehero').className = 'hero ' + r.cote; $('ewho').textContent = 'Bienvenue'; $('esum').textContent = toi || 'Nos comptes';
    $('jt').textContent = r.existe ? 'Refaire ton accès' : 'Crée ton accès';
    $('js').textContent = r.existe ? 'Choisis un nouveau mot de passe. Tes anciens appareils seront déconnectés.' : r.cote === 'b' && autre ? `${autre} t'invite à partager vos comptes. Choisis de quoi te connecter, et c'est tout.` : 'Choisis de quoi te connecter, et c\'est tout.';
    $('join').querySelector('[type=submit]').textContent = r.existe ? 'Enregistrer' : 'Créer mon accès';
    $('jv').onchange = () => { $('jm').type = $('jv').checked ? 'text' : 'password'; };
    $('join').onsubmit = ev => { ev.preventDefault(); erreur('jerr'); occuper($('join'), async () => {
      const email = $('je').value.trim(), mdp = $('jm').value, x = await Base.rejoindre({ code, email, mdp });
      if (!x.ok) return erreur('jerr', REFUS[x.erreur] || REFUS.serveur);
      history.replaceState(null, '', '/#accueil');
      const e = await Base.entrer(email, mdp); if (e === 'refus' || e === 'trop') return ecran('login');
      suite(e); if (e === 'ok' && !appliInstallee && /Android|iPhone|iPad/.test(navigator.userAgent)) { location.hash = '#reglages'; setTimeout(() => $('instrow').scrollIntoView({ block: 'center' }), 300); }
    }); };
    ecran('join');
  }

  // ---- réseau ----
  Base.ecoute.etat = ({ coupe, attente }) => {
    const b = $('reseau'); b.hidden = !coupe;
    b.textContent = 'Hors ligne. ' + (attente ? `${attente > 1 ? attente + ' modifications partiront' : 'Ta modification partira'} dès le retour du réseau.` : 'Tu vois la dernière version connue.');
  };
  Base.ecoute.refus = o => App.toast(o.path.startsWith('expenses/') ? `Refusé par la base : ${o.data?.label || 'une ligne'}.` : 'Une modification a été refusée par la base.');
  Base.ecoute.place = () => App.draw();
  Base.ecoute.sortie = () => { if ($('dlg').open) $('dlg').close(); message('Session fermée', 'Reconnecte-toi pour retrouver vos comptes. Ce que tu as saisi est gardé.', 'Se connecter', () => location.reload()); };

  // ---- réglages de l'appareil ----
  let invite = null;
  addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); invite = ev; $('instb').hidden = false; });
  function reglages() {
    $('compte').textContent = Base.moi.email || 'Connecté';
    $('sortir').onclick = async () => { if (await Base.sortir()) { location.hash = ''; location.reload(); } else App.toast('Attends le réseau : des lignes ne sont pas encore parties.'); };
    montrer('instrow', !appliInstallee);
    $('instt').textContent = iphone ? 'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ». À la première ouverture, reconnecte-toi une fois.' : 'Une icône sur ton écran, comme une vraie appli. Si le bouton n\'apparaît pas : menu du navigateur, puis « Installer » ou « Ajouter à l\'écran d\'accueil ».';
    $('instb').onclick = async () => { if (!invite) return; invite.prompt(); if ((await invite.userChoice).outcome === 'accepted') montrer('instrow', false); invite = null; $('instb').hidden = true; };
    const n = Base.notif, dit = t => { $('notift').textContent = t; };
    montrer('notifsw', n.possible);
    if (!n.possible) return dit(iphone && !appliInstallee ? 'Installe d\'abord l\'appli sur ton écran d\'accueil.' : 'Ce navigateur ne les gère pas.');
    const base = 'Un mot quand l\'autre ajoute une dépense.';
    dit(base); n.active().then(v => { $('notif').checked = v; });
    $('notif').onchange = async () => {
      const veut = $('notif').checked; $('notif').disabled = true;
      const r = veut ? await n.activer() : await n.couper().then(() => 'ok', () => 'erreur');
      $('notif').disabled = false; if (r !== 'ok') $('notif').checked = !veut;
      dit(r === 'refus' ? 'Bloquées par ton téléphone. Autorise-les dans ses réglages.' : r === 'erreur' ? 'Ça n\'a pas marché. Réessaie avec du réseau.' : base);
    };
  }

  // ---- hors ligne et mises à jour : une nouvelle version s'installe quand on quitte l'appli, jamais pendant une saisie ----
  if ('serviceWorker' in navigator) {
    const avait = !!navigator.serviceWorker.controller; let deja = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (avait && !deja) { deja = true; location.reload(); } });
    navigator.serviceWorker.register('/sw.js').then(r => {
      const passer = () => { if (document.hidden && r.waiting && !App.occupe()) r.waiting.postMessage('passer'); };
      document.addEventListener('visibilitychange', () => { if (document.hidden) passer(); else r.update().catch(() => {}); });
    }).catch(() => {});
  }

  const code = location.hash.match(/^#invite=([\w-]{24})$/)?.[1];
  if (code) invitation(code); else Base.ouvrir().then(suite);
  addEventListener('hashchange', () => { if (/^#invite=/.test(location.hash)) location.reload(); });
}
