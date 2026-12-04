import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './components/App.js';
import html from './components/html.js';

const container = document.getElementById('root');
const root = createRoot(container);
// the interface text is translated while rendering: wait (briefly) for the translations first
Promise.race([window.GI18N ? window.GI18N.ready : Promise.resolve(), new Promise(r => setTimeout(r, 2500))]).then(() => root.render(html`<${App} />`));