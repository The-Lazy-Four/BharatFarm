import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App.js';
import { LocationWeatherProvider } from './context/LocationWeatherContext.js';
import './styles/index.css';
import './styles/dual-interface.css';
import './styles/design-tokens.css';
import './styles/desktop-layout.css';
import './styles/desktop-pages.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LocationWeatherProvider>
      <App />
    </LocationWeatherProvider>
  </React.StrictMode>
);
