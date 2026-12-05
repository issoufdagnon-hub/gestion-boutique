import { useEffect, useState } from 'react';
import LockScreen from './components/LockScreen.jsx';
import Accueil from './components/Accueil.jsx';
import Produits from './components/Produits.jsx';
import Clients from './components/Clients.jsx';
import NouvelleVente from './components/NouvelleVente.jsx';
import Approvisionnement from './components/Approvisionnement.jsx';
import Historique from './components/Historique.jsx';
import { Parametres } from './components/Parametres.jsx';
import Activation from './components/Activation.jsx';
import { demanderStockagePersistant } from './db/repository.js';
import { verifierFichier, restaurer, produireFichier, sauvegarderManuellement } from './db/sauvegarde.js';
import { lirePinEtTentatives } from './db/pinRepository.js';
import { estActivee, obtenirDeviceId } from './security/activation.js';
import { ModeProvider } from './contexts/ModeContext.jsx';

function AppContenu() {
  const [ecran, setEcran] = useState('chargement');
  const [message, setMessage] = useState('');
  const [deviceId, setDeviceId] = useState('');

  useEffect(() => {
    let canal = null;
    let autre = false;

    (async () => {
      try {
        const id = await obtenirDeviceId();
        setDeviceId(id);
        const active = await estActivee();
        if (!active) {
          setEcran('activation');
          return;
        }

        if ('BroadcastChannel' in window) {
          canal = new BroadcastChannel('gestionboutique-onglets');
          canal.onmessage = (ev) => {
            if (ev.data === 'ping') canal.postMessage('pong');
            if (ev.data === 'pong') autre = true;
          };
          canal.postMessage('ping');
        }
        setTimeout(async () => {
          try {
            if (autre) return setEcran('dejaOuvert');
            demanderStockagePersistant();
            const { empreinte } = await lirePinEtTentatives();
            setEcran(empreinte ? 'verrou' : 'creation');
          } catch (err) {
            console.error('Erreur PIN:', err);
            setEcran('creation');
          }
        }, 300);
      } catch (err) {
        console.error('Erreur initialisation:', err);
        setEcran('activation');
      }
    })();

    return () => { canal?.close(); };
  }, []);

  async function apresActivation() {
    demanderStockagePersistant();
    const { empreinte } = await lirePinEtTentatives();
    setEcran(empreinte ? 'verrou' : 'creation');
  }

  function ouvrirAccueil(msg = '') {
    setMessage(msg);
    setEcran('accueil');
  }

  async function sauvegarder() {
    try {
      const ok = await sauvegarderManuellement();
      ouvrirAccueil(ok ? 'Sauvegarde enregistrée.' : 'Sauvegarde annulée.');
    } catch (err) {
      ouvrirAccueil(err.message);
    }
  }

  async function choisirRestauration() {
    const saisie = document.createElement('input');
    saisie.type = 'file';
    saisie.accept = '.json,application/json';
    saisie.onchange = async () => {
      const fichier = saisie.files[0];
      if (!fichier) return;
      try {
        const v = await verifierFichier(await fichier.text());
        const resume = `${v.nombreProduits || 0} produit(s), ${v.nombreVentes || 0} vente(s)`;
        if (!window.confirm(`Restaurer la sauvegarde du ${v.date.slice(0, 10)} (${resume}) ? Les données actuelles seront remplacées.`)) return;
        const avant = await produireFichier('AVANT_RESTAURATION');
        if (!avant) return ouvrirAccueil("Restauration annulée : la sauvegarde de sécurité n'a pas été enregistrée.");
        await restaurer(v);
        setEcran('creation');
      } catch (err) {
        ouvrirAccueil(err.message);
      }
    };
    saisie.click();
  }

  if (ecran === 'chargement') return <main><p className="info">Chargement…</p></main>;
  if (ecran === 'activation') return <Activation deviceId={deviceId} onActive={apresActivation} />;
  if (ecran === 'dejaOuvert') return (
    <main>
      <h1>Déjà ouverte</h1>
      <p className="info">Gestion Boutique est déjà ouverte dans un autre onglet. Fermez l'autre onglet, puis rechargez cette page.</p>
      <button onClick={() => window.location.reload()}>Recharger</button>
    </main>
  );
  if (ecran === 'creation' || ecran === 'verrou') {
    return <LockScreen onDeverrouille={() => ouvrirAccueil()} onRestaurer={choisirRestauration} />;
  }
  if (ecran === 'parametres') return <Parametres onRetour={() => ouvrirAccueil()} />;
  if (ecran === 'produits') return <Produits onRetour={() => ouvrirAccueil()} />;
  if (ecran === 'clients') return <Clients onRetour={() => ouvrirAccueil()} />;
  if (ecran === 'vente') return <NouvelleVente onRetour={(msg) => ouvrirAccueil(msg || '')} />;
  if (ecran === 'appro') return <Approvisionnement onRetour={() => ouvrirAccueil()} />;
  if (ecran === 'historique') return <Historique onRetour={() => ouvrirAccueil()} />;

  return (
    <Accueil
      message={message}
      onNaviguer={(dest) => setEcran(dest)}
      onSauvegarder={sauvegarder}
      onRestaurer={choisirRestauration}
    />
  );
}

export default function App() {
  return (
    <ModeProvider>
      <AppContenu />
    </ModeProvider>
  );
}
