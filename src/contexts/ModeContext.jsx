import { createContext, useContext, useState } from 'react';

// 'patron' = accès complet, 'employe' = accès restreint
const ModeContext = createContext({ mode: 'patron', setMode: () => {} });

export function ModeProvider({ children }) {
  const [mode, setMode] = useState('employe'); // par défaut : mode employé (sécurité)
  return (
    <ModeContext.Provider value={{ mode, setMode }}>
      {children}
    </ModeContext.Provider>
  );
}

export function useMode() {
  return useContext(ModeContext);
}

export function estPatron(mode) {
  return mode === 'patron';
}
