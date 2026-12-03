import { useEffect, useState } from 'react';
import { lireClients, ajouterClient, modifierClient, lireVentes, enregistrerPaiement } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

export default function Clients({ onRetour }) {
  const [clients, setClients] = useState([]);
  const [dettes, setDettes] = useState({});
  const [vue, setVue] = useState('liste');
  const [selection, setSelection] = useState(null);
  const [rech, setRech] = useState('');

  // Formulaire
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [message, setMessage] = useState('');

  // Paiement
  const [montantPaiement, setMontantPaiement] = useState('');
  const [ventesClient, setVentesClient] = useState([]);

  async function charger() {
    const [cls, ventes] = await Promise.all([lireClients(), lireVentes()]);
    setClients(cls.sort((a, b) => a.nom.localeCompare(b.nom)));

    // Calculer les dettes par client
    const d = {};
    for (const v of ventes) {
      if (v.statut === 'actif' && v.clientId && v.montantPaye < v.montantTotal) {
        d[v.clientId] = (d[v.clientId] || 0) + (v.montantTotal - v.montantPaye);
      }
    }
    setDettes(d);
  }

  useEffect(() => { charger(); }, []);

  function nouveau() {
    setSelection(null);
    setNom(''); setTelephone(''); setMessage('');
    setVue('form');
  }

  function preparer(c) {
    setSelection(c);
    setNom(c.nom);
    setTelephone(c.telephone || '');
    setMessage('');
    setVue('form');
  }

  async function voirDettes(c) {
    setSelection(c);
    const ventes = await lireVentes();
    const impayees = ventes.filter(v => v.statut === 'actif' && v.clientId === c.id && v.montantPaye < v.montantTotal);
    setVentesClient(impayees.sort((a, b) => a.dateHeure.localeCompare(b.dateHeure)));
    setMontantPaiement('');
    setMessage('');
    setVue('dettes');
  }

  async function sauver(e) {
    e.preventDefault();
    if (!nom.trim()) return setMessage('Le nom est obligatoire.');
    try {
      if (selection) {
        await modifierClient(selection.id, { nom: nom.trim(), telephone: telephone.trim() });
      } else {
        await ajouterClient({ nom: nom.trim(), telephone: telephone.trim() });
      }
      await charger();
      setVue('liste');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function payerDette(vente) {
    const montant = parseInt(montantPaiement);
    if (!montant || montant <= 0) return setMessage('Entrez un montant valide.');
    const reste = vente.montantTotal - vente.montantPaye;
    if (montant > reste) return setMessage(`Le reste à payer est ${formatMontant(reste)}.`);

    await enregistrerPaiement({
      venteId: vente.id,
      clientId: selection.id,
      montant,
      motif: 'Paiement de dette',
    });

    setMontantPaiement('');
    setMessage('Paiement enregistré !');
    await voirDettes(selection);
    await charger();
  }

  const dateFr = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Bamako', dateStyle: 'short' });
  const liste = clients.filter(c => !rech || c.nom.toLowerCase().includes(rech.toLowerCase()) || (c.telephone || '').includes(rech));

  if (vue === 'dettes') {
    const totalDette = ventesClient.reduce((s, v) => s + (v.montantTotal - v.montantPaye), 0);
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVue('liste')}>← Retour</button>
          <h1>Dettes de {selection.nom}</h1>
        </div>
        <div className="carte">
          <span className="info">Total des dettes</span>
          <div className="gros neg">{formatMontant(totalDette)}</div>
        </div>
        {message && <div className="carte" style={{ textAlign: 'center', color: '#047857' }}>{message}</div>}
        {ventesClient.map(v => {
          const reste = v.montantTotal - v.montantPaye;
          return (
            <div className="carte" key={v.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{dateFr(v.dateHeure)}</span>
                <span className="neg">Reste : {formatMontant(reste)}</span>
              </div>
              <span className="info">Total : {formatMontant(v.montantTotal)} · Payé : {formatMontant(v.montantPaye)}</span>
              <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                <input type="number" inputMode="numeric" value={montantPaiement} onChange={e => setMontantPaiement(e.target.value)} placeholder="Montant" style={{ flex: 1 }} />
                <button className="petit" onClick={() => payerDette(v)} style={{ width: 'auto' }}>Payer</button>
              </div>
            </div>
          );
        })}
        {ventesClient.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucune dette.</p>}
      </main>
    );
  }

  if (vue === 'form') {
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVue('liste')}>← Retour</button>
          <h1>{selection ? 'Modifier client' : 'Nouveau client'}</h1>
        </div>
        <form className="bloc-edition" onSubmit={sauver}>
          <label>Nom *<input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom du client" /></label>
          <label>Téléphone<input type="tel" inputMode="tel" value={telephone} onChange={e => setTelephone(e.target.value)} placeholder="Numéro" /></label>
          {message && <p className="erreur">{message}</p>}
          <button type="submit">{selection ? 'Enregistrer' : 'Ajouter'}</button>
        </form>
      </main>
    );
  }

  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={onRetour}>← Accueil</button>
        <h1>Clients ({clients.length})</h1>
      </div>
      <button onClick={nouveau}>+ Ajouter un client</button>
      <div className="bloc-recherche">
        <input value={rech} onChange={e => setRech(e.target.value)} placeholder="🔍 Rechercher un client..." />
      </div>
      {liste.map(c => (
        <div className="carte" key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div onClick={() => preparer(c)} style={{ cursor: 'pointer', flex: 1 }}>
            <strong>{c.nom}</strong>
            {c.telephone && <span className="info"> · {c.telephone}</span>}
          </div>
          {(dettes[c.id] || 0) > 0 && (
            <button className="petit danger" onClick={() => voirDettes(c)} style={{ width: 'auto' }}>
              Dette : {formatMontant(dettes[c.id])}
            </button>
          )}
        </div>
      ))}
      {liste.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun client.</p>}
    </main>
  );
}
