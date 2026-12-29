// Contador de visitas (Cloudflare Web Analytics): sin cookies y sin ver los documentos.
// Archivo aparte porque la CSP no admite código en línea.
(function () {
  // Solo la web publicada: ni las pruebas ni la copia local cuentan.
  if (location.hostname !== 'pdf.wicer.app') return;
  // Dispositivos propios, marcados al abrir https://wicer.app/?no-contarme
  if (/(^|;\s*)no_contar=1(;|$)/.test(document.cookie)) return;
  // El código de una sala privada nunca sale hacia el contador.
  if (new URLSearchParams(location.search).has('room')) return;

  var beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.setAttribute('data-cf-beacon', '{"token": "688d128ae7f148e1a122231edf0faa09"}');
  document.head.appendChild(beacon);
})();
