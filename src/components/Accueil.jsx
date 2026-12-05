import { useEffect, useState } from 'react';
import { lireVentes, lireProduits, lireClients, lireLignesVente } from '../db/repository.js';
import { useMode } from '../contexts/ModeContext.jsx';
import { lirePinEtTentatives } from '../db/pinRepository.js';
import { verifierPin } from '../security/pin.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const aujourdHui = () => new Date().toISOString().slice(0, 10);

export default function Accueil({ rappel, message, onNaviguer, onSauvegarder, onRestaurer }) {
  const { mode, setMode } = useMode();
  const estP = mode === 'patron';
  const [stats, setStats] = useState(null);
  const [alertesStock, setAlertesStock] = useState([]);
  const [pinPopup, setPinPopup] = useState(false);
  const [pinSaisie, setPinSaisie] = useState('');
  const [pinErreur, setPinErreur] = useState('');

  useEffect(() => {
    (async () => {
      const [ventes, produits, clients] = await Promise.all([lireVentes(), lireProduits(), lireClients()]);
      const today = aujourdHui();
      const ventesJour = ventes.filter(v => v.statut === 'actif' && v.dateHeure.startsWith(today));
      const totalJour = ventesJour.reduce((s, v) => s + v.montantTotal, 0);
      const encaisseJour = ventesJour.reduce((s, v) => s + (v.montantPaye || 0), 0);

      // Bénéfices du jour (prixVente - prixAchat par ligne)
      let beneficeJour = 0;
      for (const v of ventesJour) {
        const lignes = await lireLignesVente(v.id);
        for (const l of lignes) {
          beneficeJour += l.quantite * (l.prixUnitaire - (l.prixAchat || 0));
        }
      }

      // Dettes clients
      const ventesCredit = ventes.filter(v => v.statut === 'actif' && v.montantPaye < v.montantTotal);
      const totalDettes = ventesCredit.reduce((s, v) => s + (v.montantTotal - v.montantPaye), 0);

      // Stock faible (< 5)
      const stockBas = produits.filter(p => p.actif && p.stock < 5);

      setStats({
        ventesJour: ventesJour.length,
        totalJour,
        encaisseJour,
        beneficeJour,
        totalProduits: produits.filter(p => p.actif).length,
        totalClients: clients.length,
        totalDettes,
        creditJour: totalJour - encaisseJour,
      });
      setAlertesStock(stockBas);
    })();
  }, []);

  async function basculerMode() {
    if (estP) {
      // Patron → Employé : pas besoin de PIN
      setMode('employe');
      return;
    }
    // Employé → Patron : demander le PIN
    setPinPopup(true);
    setPinSaisie('');
    setPinErreur('');
  }

  async function validerPinPatron(e) {
    e.preventDefault();
    try {
      const { empreinte } = await lirePinEtTentatives();
      if (!empreinte) {
        setPinErreur('Aucun PIN configuré. Créez un PIN d\'abord.');
        return;
      }
      const ok = await verifierPin(pinSaisie, empreinte);
      if (ok) {
        setMode('patron');
        setPinPopup(false);
        setPinSaisie('');
      } else {
        setPinErreur('PIN incorrect');
        setPinSaisie('');
      }
    } catch (err) {
      setPinErreur('Erreur : ' + err.message);
    }
  }

  return (
    <main>
      <h1>🏪 Gestion Boutique</h1>

      {/* Bouton de bascule Patron / Employé */}
      <div style={{
        display: 'flex', justifyContent: 'center', margin: '0 0 12px',
      }}>
        <button onClick={basculerMode} style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: estP ? '#1e40af' : '#f59e0b',
          color: '#fff', padding: '10px 20px', borderRadius: 30,
          fontSize: 15, fontWeight: 700, border: 'none',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        }}>
          {estP ? '👔 Mode PATRON' : '🧑‍💼 Mode EMPLOYÉ'}
          <span style={{
            fontSize: 11, background: 'rgba(255,255,255,0.25)',
            padding: '2px 8px', borderRadius: 12,
          }}>Changer</span>
        </button>
      </div>

      {message && <div className="carte" style={{ textAlign: 'center' }}>{message}</div>}
      {rappel && <div className="carte rappel">{rappel}</div>}

      {stats && (
        <>
          <div className="grille">
            <div className="carte">
              <span className="info">Ventes du jour</span>
              <div className="gros">{stats.ventesJour}</div>
              <span className="info">{formatMontant(stats.totalJour)}</span>
            </div>
            <div className="carte">
              <span className="info">Encaissé</span>
              <div className="gros pos">{formatMontant(stats.encaisseJour)}</div>
              {stats.creditJour > 0 && <span className="info neg">Crédit : {formatMontant(stats.creditJour)}</span>}
            </div>
          </div>
          <div className="grille" style={{ marginTop: 8 }}>
            {estP && (
              <div className="carte">
                <span className="info">Bénéfices du jour</span>
                <div className="gros pos">{formatMontant(stats.beneficeJour)}</div>
              </div>
            )}
            <div className="carte">
              <span className="info">Produits</span>
              <div className="gros">{stats.totalProduits}</div>
            </div>
          </div>
          {estP && (
            <div className="grille" style={{ marginTop: 8 }}>
              <div className="carte">
                <span className="info">Dettes clients</span>
                <div className="gros neg">{formatMontant(stats.totalDettes)}</div>
              </div>
              <div className="carte">
                <span className="info">Clients</span>
                <div className="gros">{stats.totalClients}</div>
              </div>
            </div>
          )}
        </>
      )}

      {alertesStock.length > 0 && (
        <div className="carte alerte">
          ⚠️ Stock faible : {alertesStock.map(p => `${p.nom} (${p.stock})`).join(', ')}
        </div>
      )}

      <div className="grille-accueil">
        <button onClick={() => onNaviguer('vente')}>🛒 Nouvelle vente</button>
        <button onClick={() => onNaviguer('produits')}>📦 Produits</button>
        <button onClick={() => onNaviguer('clients')}>👥 Clients</button>
        <button onClick={() => onNaviguer('appro')}>🚚 Approvisionner</button>
        <button onClick={() => onNaviguer('historique')}>📋 Historique</button>
        {estP && <button onClick={() => onNaviguer('parametres')}>⚙️ Paramètres</button>}
      </div>

      {estP && (
        <div className="actions-haut">
          <button className="secondaire" onClick={onSauvegarder}>💾 Sauvegarder</button>
          <button className="secondaire" onClick={onRestaurer}>📂 Restaurer</button>
        </div>
      )}

      {/* Popup PIN pour passer en mode Patron */}
      {pinPopup && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 1000,
        }} onClick={() => setPinPopup(false)}>
          <div style={{
            background: '#fff', borderRadius: 16, padding: 24, width: '85%',
            maxWidth: 320, boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 4px', textAlign: 'center', fontSize: 18 }}>🔒 Accès Patron</h3>
            <p style={{ margin: '0 0 16px', textAlign: 'center', fontSize: 14, color: '#6b7280' }}>
              Entrez le PIN patron pour accéder au mode complet
            </p>
            <form onSubmit={validerPinPatron}>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinSaisie}
                onChange={e => { setPinSaisie(e.target.value); setPinErreur(''); }}
                placeholder="PIN à 4 chiffres"
                autoFocus
                style={{ textAlign: 'center', fontSize: 24, letterSpacing: 8 }}
              />
              {pinErreur && <p style={{ color: '#dc2626', fontSize: 13, textAlign: 'center', margin: '8px 0 0' }}>{pinErreur}</p>}
              <button type="submit" style={{ marginTop: 12, background: '#1e40af' }}>Valider</button>
              <button type="button" onClick={() => setPinPopup(false)} style={{
                background: '#f3f4f6', color: '#666', marginTop: 6,
              }}>Annuler</button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
