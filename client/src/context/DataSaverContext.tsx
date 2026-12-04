import React, { createContext, useContext, useState, useEffect } from 'react';

interface DataSaverContextType {
  dataSaverMode: boolean;
  toggleDataSaverMode: () => void;
  setDataSaverMode: (enabled: boolean) => void;
}

const DataSaverContext = createContext<DataSaverContextType>({
  dataSaverMode: false,
  toggleDataSaverMode: () => {},
  setDataSaverMode: () => {}
});

export const DataSaverProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dataSaverMode, setDataSaverState] = useState<boolean>(() => {
    try { return localStorage.getItem('bharatfarm_datasaver_mode') === 'true'; } catch { return false; }
  });

  const setDataSaverMode = (enabled: boolean) => {
    setDataSaverState(enabled);
    try { localStorage.setItem('bharatfarm_datasaver_mode', JSON.stringify(enabled)); } catch { /* storage is optional */ }
  };

  const toggleDataSaverMode = () => setDataSaverMode(!dataSaverMode);

  useEffect(() => {
    document.documentElement.setAttribute('data-data-saver', dataSaverMode ? 'on' : 'off');
  }, [dataSaverMode]);

  return (
    <DataSaverContext.Provider value={{ dataSaverMode, toggleDataSaverMode, setDataSaverMode }}>
      {children}
    </DataSaverContext.Provider>
  );
};

export const useDataSaver = () => useContext(DataSaverContext);
