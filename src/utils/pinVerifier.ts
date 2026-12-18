const LOCAL_PIN_VERIFIER_KEY = 'dbm_pin_verifier_v1';

interface StoredLocalPinVerifier {
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const buffer = new ArrayBuffer(clean.length / 2);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < view.length; i += 1) {
    view[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return view;
}

async function derivePinDigest(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const subtle = window.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this browser.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export function hasLocalPinVerifier(): boolean {
  try {
    const raw = window.localStorage.getItem(LOCAL_PIN_VERIFIER_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredLocalPinVerifier>;
    return Boolean(parsed.saltHex && parsed.hashHex);
  } catch {
    return false;
  }
}

export async function saveLocalPinVerifier(pin: string): Promise<void> {
  try {
    if (!window.crypto?.subtle) return;
    const buffer = new ArrayBuffer(16);
    const salt = new Uint8Array(buffer);
    window.crypto.getRandomValues(salt);
    const hashHex = await derivePinDigest(pin, salt);
    const payload: StoredLocalPinVerifier = {
      saltHex: bytesToHex(salt),
      hashHex,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(LOCAL_PIN_VERIFIER_KEY, JSON.stringify(payload));
  } catch {
    // Non-fatal if storage/crypto unavailable
  }
}

export async function verifyLocalPin(pin: string): Promise<boolean> {
  try {
    const raw = window.localStorage.getItem(LOCAL_PIN_VERIFIER_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredLocalPinVerifier>;
    if (!parsed.saltHex || !parsed.hashHex) return false;
    const salt = hexToBytes(parsed.saltHex);
    const candidateHex = await derivePinDigest(pin, salt);
    if (candidateHex.length !== parsed.hashHex.length) return false;
    let diff = 0;
    for (let i = 0; i < candidateHex.length; i += 1) {
      diff |= candidateHex.charCodeAt(i) ^ parsed.hashHex.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

export function clearLocalPinVerifier(): void {
  try {
    window.localStorage.removeItem(LOCAL_PIN_VERIFIER_KEY);
  } catch {
    // ignore
  }
}
