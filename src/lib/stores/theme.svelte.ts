import { isTauriEnv } from '../api/bridge';
import type { ThemeChoice } from '../types';

const STORAGE_KEY = 'layers.theme';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

class ThemeStore {
  choice = $state<ThemeChoice>((localStorage.getItem(STORAGE_KEY) as ThemeChoice | null) ?? 'system');
  private systemIsDark = $state(systemDark.matches);

  resolved = $derived<'light' | 'dark'>(
    this.choice === 'system' ? (this.systemIsDark ? 'dark' : 'light') : this.choice
  );

  constructor() {
    systemDark.addEventListener('change', (e) => (this.systemIsDark = e.matches));
    this.apply();
  }

  set(choice: ThemeChoice) {
    this.choice = choice;
    localStorage.setItem(STORAGE_KEY, choice);
    this.apply();
  }

  /** Keeps the native title bar in step with the page. */
  private apply() {
    if (!isTauriEnv()) return;
    void import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(this.choice === 'system' ? null : this.choice))
      .catch((err) => console.warn('Could not set the window theme', err));
  }
}

export const theme = new ThemeStore();
