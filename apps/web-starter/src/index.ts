// web-starter - Stardust web application starter template

import { App } from './App.js';

// Bootstrap the application
const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found. Add a <div id="root"></div> to your HTML.');
}

// Dynamic import for React to avoid bundling issues
async function mount() {
  const { createElement } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(rootElement);
  root.render(createElement(App));
}

mount().catch(console.error);

export { App };
