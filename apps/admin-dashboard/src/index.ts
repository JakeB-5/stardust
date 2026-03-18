// Admin dashboard entry point — renders the React App into #root

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root not found. Make sure your HTML includes <div id="root"></div>.');
}

const root = createRoot(container);
root.render(createElement(App));
