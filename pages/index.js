import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, updateDoc, doc, onSnapshot } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export default function TrackApp() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [activeSection, setActiveSection] = useState('home');
  const [dossiers, setDossiers] = useState([]);
  const [historique, setHistorique] = useState([]);
  const [selectedDossier, setSelectedDossier] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [formData, setFormData] = useState({
    id: '', date: '', chauffeur: '', telephone: '', immatriculation: '',
    valeur: '0', location: '0', fraisGare: '0', fraisRoute: '0',
    fraisNzerekore: '0', fraisCaisse: '0', coupe: '0', details: ''
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    const dossiersRef = collection(db, `users/${user.uid}/dossiers`);
    const historiqueRef = collection(db, `users/${user.uid}/historique`);
    const unsubDossiers = onSnapshot(dossiersRef, (snapshot) => {
      const data = snapshot.docs.map(d => ({ docId: d.id, ...d.data() }));
      setDossiers(data);
    });
    const unsubHistorique = onSnapshot(historiqueRef, (snapshot) => {
      const data = snapshot.docs.map(d => ({ docId: d.id, ...d.data() }));
      setHistorique(data);
    });
    return () => {
      unsubDossiers();
      unsubHistorique();
    };
  }, [user]);

  const handleSignup = async () => {
    try {
      setAuthError('');
      await createUserWithEmailAndPassword(auth, email, password);
      alert('Compte cree avec succes !');
    } catch (error) {
      if (error.code === 'auth/email-already-in-use') {
        setAuthError('Cet email est deja utilise');
      } else if (error.code === 'auth/weak-password') {
        setAuthError('Mot de passe trop faible (minimum 6 caracteres)');
      } else {
        setAuthError('Erreur lors de la creation du compte');
      }
    }
  };

  const handleLogin = async () => {
    try {
      setAuthError('');
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      setAuthError('Email ou mot de passe incorrect');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setActiveSection('home');
  };

  const calculateTotals = (data) => {
    const depenses = [
      parseFloat(data.location) || 0,
      parseFloat(data.fraisGare) || 0,
      parseFloat(data.fraisRoute) || 0,
      parseFloat(data.fraisNzerekore) || 0,
      parseFloat(data.fraisCaisse) || 0,
      parseFloat(data.coupe) || 0
    ];
    const totalDepenses = depenses.reduce((a, b) => a + b, 0);
    const valeur = parseFloat(data.valeur) || 0;
    const revenus = valeur - totalDepenses;
    return { totalDepenses, revenus };
  };

  const isIdUnique = (id, year) => {
    return !dossiers.some(d => {
      const dossierYear = new Date(d.date).getFullYear();
      return d.id === id && dossierYear === year && (!editMode || d.docId !== selectedDossier?.docId);
    });
  };

  const handleSubmit = async () => {
    if (!formData.id || !formData.date || !formData.chauffeur || !formData.telephone || !formData.immatriculation) {
      alert('Veuillez remplir tous les champs obligatoires (*)');
      return;
    }
    const year = new Date(formData.date).getFullYear();
    if (!isIdUnique(formData.id, year)) {
      alert(`L'ID ${formData.id} existe deja pour l'annee ${year}`);
      return;
    }
    const { totalDepenses, revenus } = calculateTotals(formData);
    const dossier = {
      ...formData,
      totalDepenses,
      revenus,
      verrouille: false,
      dateCreation: editMode ? selectedDossier.dateCreation : new Date().toISOString()
    };
    try {
      if (editMode) {
        await updateDoc(doc(db, `users/${user.uid}/dossiers`, selectedDossier.docId), dossier);
        alert('Dossier mis a jour !');
      } else {
        await addDoc(collection(db, `users/${user.uid}/dossiers`), dossier);
        alert('Dossier enregistre !');
      }
      resetForm();
      setActiveSection('resume');
    } catch (error) {
      console.error(error);
      alert('Erreur lors de l\'enregistrement');
    }
  };

  const resetForm = () => {
    setFormData({
      id: '', date: '', chauffeur: '', telephone: '', immatriculation: '',
      valeur: '0', location: '0', fraisGare: '0', fraisRoute: '0',
      fraisNzerekore: '0', fraisCaisse: '0', coupe: '0', details: ''
    });
    setEditMode(false);
    setSelectedDossier(null);
  };

  const getCaisseInfo = () => {
    const dossiersNonVerrouilles = dossiers.filter(d => !d.verrouille);
    const total = dossiersNonVerrouilles.reduce((sum, d) => sum + d.revenus, 0);
    const count = dossiersNonVerrouilles.length;
    const dossiersInSerie = count % 50 === 0 && count > 0 ? 50 : count % 50;
    const displayCount = `${dossiersInSerie}/50`;
    const canVider = count >= 50 && dossiersInSerie === 50;
    return { total, count, displayCount, canVider };
  };

  const viderCaisse = async () => {
    const dossiersNonVerrouilles = dossiers.filter(d => !d.verrouille)
      .sort((a, b) => new Date(a.dateCreation) - new Date(b.dateCreation));
    const dossiersAVider = dossiersNonVerrouilles.slice(0, 50);
    if (dossiersAVider.length !== 50) {
      alert('Erreur: Il faut exactement 50 dossiers pour vider la caisse');
      return;
    }
    const montantTotal = dossiersAVider.reduce((sum, d) => sum + d.revenus, 0);
    const premierID = dossiersAVider[0].id;
    const dernierID = dossiersAVider[dossiersAVider.length - 1].id;
    const vidage = {
      date: new Date().toISOString(),
      plage: `${premierID} - ${dernierID}`,
      montant: montantTotal,
      nbDossiers: 50,
      dossiers: dossiersAVider.map(d => ({ id: d.id, date: d.date }))
    };
    try {
      await addDoc(collection(db, `users/${user.uid}/historique`), vidage);
      for (const d of dossiersAVider) {
        await updateDoc(doc(db, `users/${user.uid}/dossiers`, d.docId), { verrouille: true });
      }
      alert(`Caisse videe avec succes!\nMontant: ${montantTotal.toLocaleString()} GNF`);
    } catch (error) {
      console.error(error);
      alert('Erreur lors du vidage de la caisse');
    }
  };

  const editDossier = (dossier) => {
    if (dossier.verrouille) {
      alert('Ce dossier est verrouille et ne peut pas etre modifie');
      return;
    }
    setFormData(dossier);
    setSelectedDossier(dossier);
    setEditMode(true);
    setActiveSection('nouveau');
  };

  const viewDossier = (dossier) => {
    setSelectedDossier(dossier);
    setActiveSection('detail');
  };

  const formatCurrency = (amount) => {
    return `${amount.toLocaleString('fr-FR')} GNF`;
  };

  const styles = {
    container: { minHeight: '100vh', background: 'linear-gradient(to bottom right, #EFF6FF, #E0E7FF)' },
    card: { background: 'white', borderRadius: '16px', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)', padding: '32px' },
    button: { padding: '12px 24px', borderRadius: '8px', fontWeight: '600', border: 'none', cursor: 'pointer', fontSize: '16px' },
    buttonPrimary: { background: '#2563EB', color: 'white' },
    buttonSecondary: { background: '#F3F4F6', color: '#1F2937' },
    input: { width: '100%', padding: '12px 16px', border: '1px solid #D1D5DB', borderRadius: '8px', fontSize: '16px' },
    label: { display: 'block', fontSize: '14px', fontWeight: '500', color: '#374151', marginBottom: '4px' }
  };

  if (loading) {
    return (
      <div style={{...styles.container, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <div style={{textAlign: 'center'}}>
          <div style={{fontSize: '64px', marginBottom: '16px'}}>🚛</div>
          <p style={{fontSize: '20px', color: '#1F2937'}}>Chargement...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{...styles.container, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'}}>
        <div style={{...styles.card, width: '100%', maxWidth: '400px'}}>
          <div style={{textAlign: 'center', marginBottom: '32px'}}>
            <div style={{fontSize: '64px', marginBottom: '16px'}}>🚛</div>
            <h1 style={{fontSize: '40px', fontWeight: 'bold', color: '#1F2937', marginBottom: '8px'}}>TRACK</h1>
            <p style={{color: '#6B7280', fontSize: '16px'}}>Gestion de transport poids lourds</p>
          </div>
          {authError && (
            <div style={{background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px'}}>
              {authError}
            </div>
          )}
          <div style={{display: 'flex', flexDirection: 'column', gap: '16px'}}>
            <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} style={styles.input} />
            <input type="password" placeholder="Mot de passe" value={password} onChange={(e) => setPassword(e.target.value)} style={styles.input} />
            {authMode === 'login' ? (
              <>
                <button onClick={handleLogin} style={{...styles.button, ...styles.buttonPrimary}}>Se connecter</button>
                <p style={{textAlign: 'center', color: '#6B7280', fontSize: '14px'}}>
                  Pas de compte ?{' '}
                  <button onClick={() => setAuthMode('signup')} style={{color: '#2563EB', fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline'}}>
                    Creer un compte
                  </button>
                </p>
              </>
            ) : (
              <>
                <button onClick={handleSignup} style={{...styles.button, background: '#059669', color: 'white'}}>Creer un compte</button>
                <p style={{textAlign: 'center', color: '#6B7280', fontSize: '14px'}}>
                  Deja un compte ?{' '}
                  <button onClick={() => setAuthMode('login')} style={{color: '#2563EB', fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline'}}>
                    Se connecter
                  </button>
                </p>
              </>
            )}
          </div>
          <div style={{marginTop: '32px', paddingTop: '24px', borderTop: '1px solid #E5E7EB', textAlign: 'center', fontSize: '12px', color: '#9CA3AF'}}>
            <p style={{marginBottom: '4px'}}>Version 1.0</p>
            <p style={{fontWeight: '500'}}>Cisse Mamadou Bailo</p>
            <p>+224 621 49 10 20</p>
          </div>
        </div>
      </div>
    );
  }

  const NavBar = () => (
    <div style={{background: 'white', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)'}}>
      <div style={{maxWidth: '1280px', margin: '0 auto', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
          <span style={{fontSize: '20px'}}>👤</span>
          <span style={{fontSize: '14px', color: '#6B7280'}}>{user.email}</span>
        </div>
        <button onClick={handleLogout} style={{display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', color: '#DC2626', background: 'white', border: '1px solid #FEE2E2', borderRadius: '8px', cursor: 'pointer', fontSize: '14px'}}>
          <span>🚪</span> Deconnexion
        </button>
      </div>
    </div>
  );

  if (activeSection === 'home') {
    const menuItems = [
      { id: 'nouveau', icon: '➕', title: 'Ouvrir un dossier', desc: 'Creer un nouveau dossier' },
      { id: 'resume', icon: '📋', title: 'Resume', desc: `${dossiers.length} dossiers` },
      { id: 'caisse', icon: '💼', title: 'Caisse', desc: 'Gerer les revenus' },
      { id: 'apropos', icon: 'ℹ️', title: 'A propos', desc: 'Informations' }
    ];
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1200px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={{textAlign: 'center', marginBottom: '48px'}}>
            <div style={{fontSize: '64px', marginBottom: '16px'}}>🚛</div>
            <h1 style={{fontSize: '48px', fontWeight: 'bold', color: '#1F2937', marginBottom: '8px'}}>TRACK</h1>
            <p style={{color: '#6B7280', fontSize: '18px'}}>Gestion professionnelle de transport poids lourds</p>
          </div>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px'}}>
            {menuItems.map(item => (
              <button key={item.id} onClick={() => setActiveSection(item.id)} style={{...styles.card, textAlign: 'left', cursor: 'pointer', border: 'none', padding: '32px'}}>
                <div style={{fontSize: '48px', marginBottom: '16px'}}>{item.icon}</div>
                <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '8px'}}>{item.title}</h2>
                <p style={{color: '#6B7280', fontSize: '16px'}}>{item.desc}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'nouveau') {
    const { totalDepenses, revenus } = calculateTotals(formData);
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1000px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={styles.card}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px'}}>
              <h1 style={{fontSize: '32px', fontWeight: 'bold', color: '#1F2937'}}>{editMode ? 'Modifier le dossier' : 'Nouveau dossier'}</h1>
              <button onClick={() => { resetForm(); setActiveSection('home'); }} style={{...styles.button, ...styles.buttonSecondary}}>Fermer</button>
            </div>
            <div style={{display: 'flex', flexDirection: 'column', gap: '24px'}}>
              <div style={{background: '#EFF6FF', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Informations</h2>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px'}}>
                  <div>
                    <label style={styles.label}>ID du dossier *</label>
                    <input type="text" value={formData.id} onChange={(e) => setFormData({...formData, id: e.target.value.toUpperCase()})} style={styles.input} placeholder="A01" disabled={editMode} />
                  </div>
                  <div>
                    <label style={styles.label}>Date du voyage *</label>
                    <input type="date" value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} style={styles.input} />
                  </div>
                  <div>
                    <label style={styles.label}>Chauffeur *</label>
                    <input type="text" value={formData.chauffeur} onChange={(e) => setFormData({...formData, chauffeur: e.target.value})} style={styles.input} placeholder="Nom" />
                  </div>
                  <div>
                    <label style={styles.label}>Telephone *</label>
                    <input type="tel" value={formData.telephone} onChange={(e) => setFormData({...formData, telephone: e.target.value})} style={styles.input} placeholder="+224" />
                  </div>
                  <div>
                    <label style={styles.label}>Immatriculation *</label>
                    <input type="text" value={formData.immatriculation} onChange={(e) => setFormData({...formData, immatriculation: e.target.value.toUpperCase()})} style={styles.input} placeholder="ABC-1234" />
                  </div>
                  <div>
                    <label style={styles.label}>Valeur (GNF) *</label>
                    <input type="number" value={formData.valeur} onChange={(e) => setFormData({...formData, valeur: e.target.value})} style={styles.input} min="0" placeholder="0" />
                  </div>
                </div>
              </div>
              <div style={{background: '#FFF7ED', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Depenses</h2>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px'}}>
                  {[
                    { key: 'location', label: 'Location' },
                    { key: 'fraisGare', label: 'Frais de gare' },
                    { key: 'fraisRoute', label: 'Frais de route' },
                    { key: 'fraisNzerekore', label: 'Frais Nzerekore' },
                    { key: 'fraisCaisse', label: 'Frais de caisse' },
                    { key: 'coupe', label: 'Coupe' }
                  ].map(field => (
                    <div key={field.key}>
                      <label style={styles.label}>{field.label} (GNF)</label>
                      <input type="number" value={formData[field.key]} onChange={(e) => setFormData({...formData, [field.key]: e.target.value})} style={styles.input} min="0" placeholder="0" />
                    </div>
                  ))}
                </div>
                <div style={{marginTop: '24px', paddingTop: '24px', borderTop: '2px solid #FED7AA'}}>
                  <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px'}}>
                    <div style={{background: 'white', borderRadius: '8px', padding: '16px'}}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Total depenses</p>
                      <p style={{fontSize: '24px', fontWeight: 'bold', color: '#F97316'}}>{formatCurrency(totalDepenses)}</p>
                    </div>
                    <div style={{background: 'white', borderRadius: '8px', padding: '16px'}}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Revenus nets</p>
                      <p style={{fontSize: '24px', fontWeight: 'bold', color: revenus >= 0 ? '#10B981' : '#EF4444'}}>{formatCurrency(revenus)}</p>
                    </div>
                  </div>
                </div>
              </div>
              <div style={{background: '#F9FAFB', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Details</h2>
                <textarea value={formData.details} onChange={(e) => setFormData({...formData, details: e.target.value})} style={{...styles.input, minHeight: '100px', fontFamily: 'inherit', resize: 'vertical'}} placeholder="Notes..." />
              </div>
              <div style={{display: 'flex', gap: '16px'}}>
                <button onClick={handleSubmit} style={{...styles.button, ...styles.buttonPrimary, flex: 1}}>{editMode ? 'Mettre a jour' : 'Enregistrer'}</button>
                <button onClick={() => { resetForm(); setActiveSection('home'); }} style={{...styles.button, ...styles.buttonSecondary}}>Annuler</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'resume') {
    const dossiersParAnnee = dossiers.reduce((acc, d) => {
      const year = new Date(d.date).getFullYear();
      if (!acc[year]) acc[year] = [];
      acc[year].push(d);
      return acc;
    }, {});
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1400px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={styles.card}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px'}}>
              <h1 style={{fontSize: '32px', fontWeight: 'bold', color: '#1F2937'}}>Resume des dossiers</h1>
              <button onClick={() => setActiveSection('home')} style={{...styles.button, ...styles.buttonSecondary}}>Retour</button>
            </div>
            {dossiers.length === 0 ? (
              <div style={{textAlign: 'center', padding: '48px 0'}}>
                <div style={{fontSize: '64px', marginBottom: '16px'}}>📋</div>
                <p style={{fontSize: '18px', color: '#6B7280', marginBottom: '24px'}}>Aucun dossier enregistre</p>
                <button onClick={() => setActiveSection('nouveau')} style={{...styles.button, ...styles.buttonPrimary}}>Creer un dossier</button>
              </div>
            ) : (
              <div style={{display: 'flex', flexDirection: 'column', gap: '32px'}}>
                {Object.keys(dossiersParAnnee).sort((a, b) => b - a).map(year => (
                  <div key={year}>
                    <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '16px'}}>Annee {year}</h2>
                    <div style={{overflowX: 'auto'}}>
                      <table style={{width: '100%', borderCollapse: 'collapse'}}>
                        <thead>
                          <tr style={{background: '#F9FAFB'}}>
                            <th style={{padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#374151'}}>ID</th>
                            <th style={{padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#374151'}}>Chauffeur</th>
                            <th style={{padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#374151'}}>Date</th>
                            <th style={{padding: '12px', textAlign: 'right', fontSize: '14px', fontWeight: '600', color: '#374151'}}>Revenus</th>
                            <th style={{padding: '12px', textAlign: 'center', fontSize: '14px', fontWeight: '600', color: '#374151'}}>Statut</th>
                            <th style={{padding: '12px', textAlign: 'center', fontSize: '14px', fontWeight: '600', color: '#374151'}}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dossiersParAnnee[year].sort((a, b) => new Date(b.dateCreation) - new Date(a.dateCreation)).map((d, i) => (
                            <tr key={i} style={{borderTop: '1px solid #E5E7EB'}}>
                              <td style={{padding: '12px', fontWeight: '600', color: '#1F2937'}}>{d.id}</td>
                              <td style={{padding: '12px', color: '#374151'}}>{d.chauffeur}</td>
                              <td style={{padding: '12px', color: '#6B7280'}}>{new Date(d.date).toLocaleDateString('fr-FR')}</td>
                              <td style={{padding: '12px', textAlign: 'right', fontWeight: '600', color: d.revenus >= 0 ? '#10B981' : '#EF4444'}}>{formatCurrency(d.revenus)}</td>
                              <td style={{padding: '12px', textAlign: 'center'}}>
                                <span style={{display: 'inline-block', padding: '4px 12px', borderRadius: '16px', fontSize: '12px', fontWeight: '600', background: d.verrouille ? '#FEE2E2' : '#D1FAE5', color: d.verrouille ? '#991B1B' : '#065F46'}}>
                                  {d.verrouille ? 'Verrouille' : 'Actif'}
                                </span>
                              </td>
                              <td style={{padding: '12px', textAlign: 'center'}}>
                                <div style={{display: 'flex', gap: '8px', justifyContent: 'center'}}>
                                  <button onClick={() => viewDossier(d)} style={{padding: '8px', background: '#EFF6FF', border: 'none', borderRadius: '6px', cursor: 'pointer'}}>👁️</button>
                                  {!d.verrouille && (
                                    <button onClick={() => editDossier(d)} style={{padding: '8px', background: '#D1FAE5', border: 'none', borderRadius: '6px', cursor: 'pointer'}}>✏️</button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {historique.length > 0 && (
              <div style={{marginTop: '48px', paddingTop: '32px', borderTop: '2px solid #E5E7EB'}}>
                <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '24px'}}>Historique des vidages</h2>
                <div style={{display: 'flex', flexDirection: 'column', gap: '16px'}}>
                  {historique.sort((a, b) => new Date(b.date) - new Date(a.date)).map((h, i) => (
                    <div key={i} style={{background: '#F5F3FF', borderRadius: '12px', padding: '24px', borderLeft: '4px solid #8B5CF6'}}>
                      <div style={{display: 'flex', justifyContent: 'space-between'}}>
                        <div>
                          <p style={{fontSize: '18px', fontWeight: '600', color: '#1F2937', marginBottom: '8px'}}>Dossiers {h.plage}</p>
                          <p style={{color: '#6B7280', marginBottom: '4px'}}>{new Date(h.date).toLocaleString('fr-FR')}</p>
                          <p style={{fontSize: '14px', color: '#9CA3AF'}}>{h.nbDossiers} dossiers</p>
                        </div>
                        <p style={{fontSize: '28px', fontWeight: 'bold', color: '#8B5CF6'}}>{formatCurrency(h.montant)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'detail' && selectedDossier) {
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1000px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={styles.card}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px'}}>
              <div style={{display: 'flex', alignItems: 'center', gap: '16px'}}>
                <h1 style={{fontSize: '32px', fontWeight: 'bold', color: '#1F2937'}}>Dossier {selectedDossier.id}</h1>
                {selectedDossier.verrouille && (
                  <span style={{padding: '6px 16px', borderRadius: '16px', fontSize: '14px', fontWeight: '600', background: '#FEE2E2', color: '#991B1B'}}>Verrouille</span>
                )}
              </div>
              <div style={{display: 'flex', gap: '12px'}}>
                {!selectedDossier.verrouille && (
                  <button onClick={() => editDossier(selectedDossier)} style={{...styles.button, ...styles.buttonPrimary}}>Modifier</button>
                )}
                <button onClick={() => { setSelectedDossier(null); setActiveSection('resume'); }} style={{...styles.button, ...styles.buttonSecondary}}>Retour</button>
              </div>
            </div>
            <div style={{display: 'flex', flexDirection: 'column', gap: '24px'}}>
              <div style={{background: '#EFF6FF', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Informations</h2>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px'}}>
                  {[
                    { label: 'Date', value: new Date(selectedDossier.date).toLocaleDateString('fr-FR') },
                    { label: 'Chauffeur', value: selectedDossier.chauffeur },
                    { label: 'Telephone', value: selectedDossier.telephone },
                    { label: 'Immatriculation', value: selectedDossier.immatriculation },
                    { label: 'Valeur', value: formatCurrency(parseFloat(selectedDossier.valeur)) }
                  ].map((item, i) => (
                    <div key={i}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>{item.label}</p>
                      <p style={{fontSize: '18px', fontWeight: '600', color: '#1F2937'}}>{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{background: '#FFF7ED', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Depenses</h2>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px'}}>
                  {[
                    { label: 'Location', value: selectedDossier.location },
                    { label: 'Frais gare', value: selectedDossier.fraisGare },
                    { label: 'Frais route', value: selectedDossier.fraisRoute },
                    { label: 'Frais Nzerekore', value: selectedDossier.fraisNzerekore },
                    { label: 'Frais caisse', value: selectedDossier.fraisCaisse },
                    { label: 'Coupe', value: selectedDossier.coupe }
                  ].map((item, i) => (
                    <div key={i}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>{item.label}</p>
                      <p style={{fontSize: '18px', fontWeight: '600', color: '#1F2937'}}>{formatCurrency(parseFloat(item.value) || 0)}</p>
                    </div>
                  ))}
                </div>
                <div style={{marginTop: '24px', paddingTop: '24px', borderTop: '2px solid #FED7AA'}}>
                  <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px'}}>
                    <div style={{background: 'white', borderRadius: '8px', padding: '16px'}}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Total depenses</p>
                      <p style={{fontSize: '24px', fontWeight: 'bold', color: '#F97316'}}>{formatCurrency(selectedDossier.totalDepenses)}</p>
                    </div>
                    <div style={{background: 'white', borderRadius: '8px', padding: '16px'}}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Revenus nets</p>
                      <p style={{fontSize: '24px', fontWeight: 'bold', color: selectedDossier.revenus >= 0 ? '#10B981' : '#EF4444'}}>{formatCurrency(selectedDossier.revenus)}</p>
                    </div>
                  </div>
                </div>
              </div>
              {selectedDossier.details && (
                <div style={{background: '#F9FAFB', borderRadius: '12px', padding: '24px'}}>
                  <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Details</h2>
                  <p style={{color: '#374151', lineHeight: '1.6', whiteSpace: 'pre-wrap'}}>{selectedDossier.details}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'caisse') {
    const caisseInfo = getCaisseInfo();
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1000px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={styles.card}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px'}}>
              <h1 style={{fontSize: '32px', fontWeight: 'bold', color: '#1F2937'}}>Caisse</h1>
              <button onClick={() => setActiveSection('home')} style={{...styles.button, ...styles.buttonSecondary}}>Retour</button>
            </div>
            <div style={{display: 'flex', flexDirection: 'column', gap: '24px'}}>
              <div style={{background: 'linear-gradient(to right, #8B5CF6, #6366F1)', borderRadius: '16px', padding: '32px', color: 'white'}}>
                <div style={{display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px'}}>
                  <span style={{fontSize: '32px'}}>💼</span>
                  <p style={{fontSize: '18px', opacity: 0.9}}>Montant en caisse</p>
                </div>
                <p style={{fontSize: '48px', fontWeight: 'bold', marginBottom: '16px'}}>{formatCurrency(caisseInfo.total)}</p>
                <div style={{display: 'flex', alignItems: 'center', gap: '16px', fontSize: '14px', opacity: 0.9}}>
                  <span>{caisseInfo.count} dossiers</span>
                  <span>•</span>
                  <span style={{fontWeight: '600', fontSize: '18px'}}>{caisseInfo.displayCount}</span>
                </div>
              </div>
              {caisseInfo.canVider && (
                <div style={{background: '#FFFBEB', border: '2px solid #FCD34D', borderRadius: '12px', padding: '24px'}}>
                  <div style={{display: 'flex', gap: '16px'}}>
                    <span style={{fontSize: '32px'}}>⚠️</span>
                    <div style={{flex: 1}}>
                      <h3 style={{fontSize: '18px', fontWeight: 'bold', color: '#92400E', marginBottom: '8px'}}>Serie de 50 dossiers atteinte</h3>
                      <p style={{color: '#78350F', marginBottom: '16px', fontSize: '14px'}}>Vous pouvez vider la caisse. Cela verrouillera les 50 premiers dossiers.</p>
                      <button onClick={viderCaisse} style={{...styles.button, background: '#F59E0B', color: 'white'}}>Vider la caisse</button>
                    </div>
                  </div>
                </div>
              )}
              <div style={{background: '#EFF6FF', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>Informations</h2>
                <div style={{display: 'flex', flexDirection: 'column', gap: '12px', color: '#374151'}}>
                  <p>• Accumulation automatique des revenus nets</p>
                  <p>• Vidage par serie de 50 dossiers</p>
                  <p>• Verrouillage automatique apres vidage</p>
                  <p>• Historique complet conserve</p>
                </div>
              </div>
              <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px'}}>
                {[
                  { label: 'Dossiers actifs', value: caisseInfo.count, bg: '#D1FAE5', color: '#10B981' },
                  { label: 'Vidages effectues', value: historique.length, bg: '#EDE9FE', color: '#8B5CF6' },
                  { label: 'Total dossiers', value: dossiers.length, bg: '#FFEDD5', color: '#F97316' }
                ].map((stat, i) => (
                  <div key={i} style={{background: stat.bg, borderRadius: '12px', padding: '16px'}}>
                    <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>{stat.label}</p>
                    <p style={{fontSize: '28px', fontWeight: 'bold', color: stat.color}}>{stat.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'apropos') {
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1000px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={styles.card}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px'}}>
              <h1 style={{fontSize: '32px', fontWeight: 'bold', color: '#1F2937'}}>A propos</h1>
              <button onClick={() => setActiveSection('home')} style={{...styles.button, ...styles.buttonSecondary}}>Retour</button>
            </div>
            <div style={{display: 'flex', flexDirection: 'column', gap: '32px'}}>
              <div>
                <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '16px'}}>Presentation</h2>
                <p style={{color: '#374151', lineHeight: '1.6', fontSize: '16px'}}>
                  <strong>TRACK</strong> est une application pour faciliter la gestion des activites de transport de bagages par camion.
                </p>
              </div>
              <div style={{background: '#EFF6FF', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '16px'}}>Fonctionnement</h2>
                <div style={{display: 'flex', flexDirection: 'column', gap: '12px', color: '#374151'}}>
                  <p>• Creation de dossiers avec ID unique par annee</p>
                  <p>• Calcul automatique en temps reel</p>
                  <p>• Gestion de caisse par serie de 50</p>
                  <p>• Historique et verrouillage automatique</p>
                </div>
              </div>
              <div style={{background: 'linear-gradient(to right, #FFF7ED, #FEF3C7)', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '16px'}}>Contact</h2>
                <div style={{background: 'white', borderRadius: '12px', padding: '24px', borderLeft: '4px solid #F97316'}}>
                  <div style={{display: 'flex', flexDirection: 'column', gap: '16px'}}>
                    <div>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Nom</p>
                      <p style={{fontSize: '18px', fontWeight: '600', color: '#1F2937'}}>Cisse Mamadou Bailo</p>
                    </div>
                    <div>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Telephone / WhatsApp</p>
                      <p style={{fontSize: '16px', fontWeight: '600', color: '#1F2937', marginBottom: '4px'}}>Guinee: +224 621 49 10 20</p>
                      <p style={{fontSize: '16px', fontWeight: '600', color: '#1F2937'}}>USA: +1 (267) 206-4417</p>
                    </div>
                    <div>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Email</p>
                      <p style={{fontSize: '16px', fontWeight: '600', color: '#2563EB'}}>bailo6c@gmail.com</p>
                    </div>
                  </div>
                </div>
              </div>
              <div style={{textAlign: 'center', paddingTop: '24px', borderTop: '2px solid #E5E7EB'}}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#6B7280', marginBottom: '8px'}}>
                  <span style={{fontSize: '24px'}}>🚛</span>
                  <span style={{fontWeight: '600'}}>TRACK v1.0</span>
                </div>
                <p style={{fontSize: '14px', color: '#9CA3AF'}}>Gestion de transport poids lourds</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}