import { mount } from 'svelte';
import './styles.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });

// Offline support for the installed app. Only in real builds: in dev it would cache stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The app still works without it; it just needs signal to open.
    });
  });
}
