import React from 'react';
import ReactDOM from 'react-dom/client';
import { I18nProvider } from '@troublefree/i18n';
import App from './App.jsx';
import './styles/index.css';
import './styles/admin-premium.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
