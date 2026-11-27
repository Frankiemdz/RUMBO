/**
 * Router mínimo basado en el hash (#/ruta?param=valor).
 * Funciona sin servidor y en modo standalone de iOS.
 */
export class Router extends EventTarget {
  constructor(routes, fallback = 'home') {
    super();
    this.routes = routes;
    this.fallback = fallback;
    window.addEventListener('hashchange', () => this._resolve());
  }

  get current() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query = ''] = raw.split('?');
    const name = this.routes[path] ? path : this.fallback;
    return { name, params: Object.fromEntries(new URLSearchParams(query)) };
  }

  go(name, params = {}) {
    const q = new URLSearchParams(params).toString();
    const hash = `#/${name}${q ? `?${q}` : ''}`;
    if (location.hash === hash) this._resolve();
    else location.hash = hash;
  }

  start() { this._resolve(); }

  _resolve() {
    this.dispatchEvent(new CustomEvent('route', { detail: this.current }));
  }
}
