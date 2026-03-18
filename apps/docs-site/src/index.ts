// Stardust documentation site entry point
// Renders the React app into the DOM

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const container = document.getElementById('root');
if (!container) {
  throw new Error(
    'Root element #root not found. Ensure your HTML includes <div id="root"></div>.'
  );
}

const root = createRoot(container);
root.render(createElement(App));
