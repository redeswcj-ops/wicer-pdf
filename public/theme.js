try {
  var t = localStorage.getItem('wicer_ui_theme');
  var dark = t === 'dark' || t === 'twilight' || ((!t || t === 'auto') && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
} catch (_e) {
  // Sin acceso al almacenamiento se queda el tema claro.
}
