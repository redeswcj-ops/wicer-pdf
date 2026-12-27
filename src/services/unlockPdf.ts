import { decryptAes256VaultBytes, isWicerAes256Vault } from './encryptionEngine';
import { WrongPasswordError, decryptPdfBytes } from './pdfDecrypt';

export interface UnlockedPdf {
  name: string;
  bytes: Uint8Array;
  /** Hizo falta una contraseña para abrirlo. */
  isProtected: boolean;
}

/** El diccionario de cifrado siempre va en claro, así que basta con buscar su clave. */
export function looksEncrypted(bytes: Uint8Array): boolean {
  const key = [...'/Encrypt'].map((c) => c.charCodeAt(0));
  outer: for (let i = bytes.indexOf(47); i !== -1; i = bytes.indexOf(47, i + 1)) {
    for (let j = 1; j < key.length; j++) if (bytes[i + j] !== key[j]) continue outer;
    const next = bytes[i + key.length];
    // Descarta /EncryptMetadata y similares.
    if (!(next >= 65 && next <= 90) && !(next >= 97 && next <= 122)) return true;
  }
  return false;
}

const startsWithPdf = (b: Uint8Array) => {
  const head = String.fromCharCode(...b.subarray(0, 1024));
  return head.includes('%PDF-');
};

/**
 * Deja un PDF o una bóveda WICER listos para trabajar, sin cifrar.
 * `askPassword` devuelve null si el usuario cancela.
 */
export async function unlockPdf(
  name: string,
  raw: Uint8Array,
  askPassword: (message: string) => string | null | Promise<string | null>
): Promise<UnlockedPdf> {
  let bytes = raw;
  let isProtected = false;

  const ask = async <T>(what: string, attempt: (pwd: string) => Promise<T>, isWrong: (e: unknown) => boolean) => {
    for (let message = `"${name}" ${what}. Introduce la contraseña:`; ; ) {
      const pwd = await askPassword(message);
      if (pwd === null) throw new Error(`No se ha abierto "${name}": hace falta la contraseña.`);
      try {
        return await attempt(pwd);
      } catch (err) {
        if (!isWrong(err)) throw err;
        message = `Contraseña incorrecta. Vuelve a escribir la de "${name}":`;
      }
    }
  };

  if (isWicerAes256Vault(bytes)) {
    const vault = bytes;
    bytes = await ask('es una bóveda AES-256', (pwd) => decryptAes256VaultBytes(vault, pwd), () => true);
    isProtected = true;
    name = name.replace(/\.aes256$/i, '');
  }

  if (startsWithPdf(bytes) && looksEncrypted(bytes)) {
    const locked = bytes;
    try {
      // Muchos PDF solo llevan contraseña de propietario y se abren con la de usuario vacía.
      bytes = await decryptPdfBytes(locked, '');
    } catch (err) {
      if (!(err instanceof WrongPasswordError)) throw err;
      bytes = await ask(
        'está protegido con contraseña',
        (pwd) => decryptPdfBytes(locked, pwd),
        (e) => e instanceof WrongPasswordError
      );
      isProtected = true;
    }
  }

  return { name, bytes, isProtected };
}
