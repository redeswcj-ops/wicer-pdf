import { EncryptPDFOptions, encryptPDF } from '@pdfsmaller/pdf-encrypt';

export interface PdfPasswordProtectionConfig {
  mode: 'standard-pdf' | 'aes256-vault' | 'aes256-html-capsule';
  userPassword: string;
  ownerPassword: string;
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
  allowAnnotating: boolean;
  allowFillingForms: boolean;
}

const AES_MAGIC = new TextEncoder().encode('WICER256V1'); // 10 bytes
const LEGACY_MAGIC = new TextEncoder().encode('OMNIAES256'); // 10 bytes
const PBKDF2_ITERATIONS = 250000;

async function deriveAes256Key(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts a compiled PDF as a standard password-protected .pdf (AES-256, ISO 32000-2 R6)
 * compatible with Adobe Acrobat, Foxit PDF, Chrome, Edge, and macOS Preview.
 */
export async function encryptStandardPasswordPdf(
  pdfBytes: Uint8Array,
  cfg: PdfPasswordProtectionConfig
): Promise<Uint8Array> {
  const opts: EncryptPDFOptions = {
    algorithm: 'AES-256',
    ownerPassword: cfg.ownerPassword || cfg.userPassword,
    allowPrinting: cfg.allowPrinting,
    allowHighQualityPrint: cfg.allowPrinting,
    allowCopying: cfg.allowCopying,
    allowExtraction: cfg.allowCopying,
    allowModifying: cfg.allowModifying,
    allowAssembly: cfg.allowModifying,
    allowAnnotating: cfg.allowAnnotating,
    allowFillingForms: cfg.allowFillingForms,
  };
  const encrypted = await encryptPDF(pdfBytes, cfg.userPassword, opts);
  return new Uint8Array(encrypted);
}

/**
 * Encrypts any PDF binary using NIST AES-256-GCM + PBKDF2-HMAC-SHA256 (250,000 iterations).
 * Binary layout: [10B Magic "WICER256V1"][16B Salt][12B IV][Ciphertext + 16B AuthTag]
 */
export async function encryptAes256VaultBytes(pdfBytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (!password) throw new Error('Se requiere una contraseña para el cifrado AES-256.');
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAes256Key(password, salt);

  const plainCopy = new Uint8Array(pdfBytes);
  const cipherBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plainCopy.buffer
  );
  const cipherBytes = new Uint8Array(cipherBuf);

  const out = new Uint8Array(AES_MAGIC.byteLength + 16 + 12 + cipherBytes.byteLength);
  out.set(AES_MAGIC, 0);
  out.set(salt, 10);
  out.set(iv, 26);
  out.set(cipherBytes, 38);
  return out;
}

export function isWicerAes256Vault(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 54) return false;
  const matchesCurrent = AES_MAGIC.every((b, i) => bytes[i] === b);
  const matchesLegacy = LEGACY_MAGIC.every((b, i) => bytes[i] === b);
  return matchesCurrent || matchesLegacy;
}

export async function decryptAes256VaultBytes(vaultBytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (!isWicerAes256Vault(vaultBytes)) {
    throw new Error('El archivo no es una bóveda válida WICER PDF AES-256.');
  }
  const salt = vaultBytes.slice(10, 26);
  const iv = vaultBytes.slice(26, 38);
  const cipher = vaultBytes.slice(38);
  const key = await deriveAes256Key(password, salt);

  try {
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipher
    );
    return new Uint8Array(plainBuf);
  } catch {
    throw new Error('Contraseña incorrecta o integridad autenticada AES-256-GCM inválida.');
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Generates a standalone Zero-Server Self-Decrypting HTML Capsule containing the AES-256-GCM encrypted PDF.
 * Recipients can open it offline in any modern browser, enter the password, and view/download the PDF.
 */
export async function generateSelfDecryptingHtmlCapsule(
  pdfBytes: Uint8Array,
  password: string,
  originalFilename: string
): Promise<string> {
  const vaultBytes = await encryptAes256VaultBytes(pdfBytes, password);
  const b64Vault = uint8ToBase64(vaultBytes);
  const safeName = originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Cápsula Cifrada AES-256-GCM — ${safeName}</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; min-height: 100vh; background: #020617; color: #f1f5f9; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 1.5rem; }
  .card { width: 100%; max-width: 460px; background: #0f172a; border: 1px solid #1e293b; border-radius: 16px; padding: 2rem; box-shadow: 0 25px 50px -12px rgba(0,0,0,.6); }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(79,70,229,.2); color: #a5b4fc; font-size: 11px; font-weight: 700; margin-bottom: 12px; }
  h1 { font-size: 18px; margin: 0 0 8px; }
  p { font-size: 13px; color: #94a3b8; line-height: 1.5; margin: 0 0 18px; }
  input { width: 100%; padding: 11px 14px; border-radius: 10px; border: 1px solid #334155; background: #020617; color: #fff; font-size: 14px; margin-bottom: 12px; }
  button { width: 100%; padding: 11px 16px; border-radius: 10px; border: 0; background: #4f46e5; color: #fff; font-weight: 600; font-size: 13px; cursor: pointer; }
  button:hover { background: #6366f1; }
  #err { color: #fb7185; font-size: 12px; margin-top: 10px; display: none; }
  #viewerWrap { display: none; width: 100%; max-width: 1100px; height: 88vh; flex-direction: column; gap: 10px; }
  iframe { flex: 1; width: 100%; border: 1px solid #334155; border-radius: 12px; background: #fff; }
  .bar { display: flex; justify-content: space-between; align-items: center; background: #0f172a; padding: 10px 16px; border-radius: 12px; border: 1px solid #1e293b; }
</style>
</head>
<body>
  <div class="card" id="lockCard">
    <span class="badge">WICER PDF · AES-256-GCM · PBKDF2 250K</span>
    <h1>Documento PDF Protegido</h1>
    <p>Archivo: <strong>${safeName}</strong><br/>Introduce la clave para descifrar localmente en memoria con WebCrypto.</p>
    <form id="unlockForm">
      <input type="password" id="pwd" placeholder="Contraseña de apertura..." autofocus required />
      <button type="submit" id="btn">Descifrar y Abrir PDF</button>
    </form>
    <div id="err"></div>
  </div>
  <div id="viewerWrap">
    <div class="bar">
      <span style="font-size:13px;font-weight:600">Descifrado verificado en memoria: ${safeName}</span>
      <a id="dlLink" download="${safeName}" style="color:#34d399;font-size:13px;font-weight:600;text-decoration:none">Descargar PDF Original</a>
    </div>
    <iframe id="pdfFrame"></iframe>
  </div>
<script>
const B64 = "${b64Vault}";
document.getElementById('unlockForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('err');
  const btn = document.getElementById('btn');
  errEl.style.display = 'none';
  btn.textContent = 'Derivando clave PBKDF2 (250.000 iteraciones)...';
  try {
    const bin = atob(B64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const salt = bytes.slice(10, 26);
    const iv = bytes.slice(26, 38);
    const cipher = bytes.slice(38);
    const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(document.getElementById('pwd').value), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ${PBKDF2_ITERATIONS}, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
    const blob = new Blob([plain], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    document.getElementById('lockCard').style.display = 'none';
    const vw = document.getElementById('viewerWrap');
    vw.style.display = 'flex';
    document.getElementById('pdfFrame').src = url;
    document.getElementById('dlLink').href = url;
  } catch (ex) {
    btn.textContent = 'Descifrar y Abrir PDF';
    errEl.textContent = 'Contraseña incorrecta o cápsula alterada.';
    errEl.style.display = 'block';
  }
});
</script>
</body>
</html>`;
}
