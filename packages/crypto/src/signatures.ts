import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createSign,
  createVerify,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
} from 'node:crypto';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SignatureAlgorithm = 'rsa' | 'ed25519';

export interface KeyPair {
  /** PEM-encoded private key */
  privateKey: string;
  /** PEM-encoded public key */
  publicKey: string;
  /** Algorithm used to generate the key pair */
  algorithm: SignatureAlgorithm;
}

export interface RsaKeyOptions {
  /** RSA modulus length in bits. Default: 2048 */
  modulusLength?: number;
}

// ---------------------------------------------------------------------------
// Key pair generation
// ---------------------------------------------------------------------------

/**
 * Generate an RSA or Ed25519 key pair.
 * Returns PEM-encoded public and private keys.
 */
export function generateKeyPair(
  algorithm: SignatureAlgorithm = 'ed25519',
  options: RsaKeyOptions = {},
): KeyPair {
  if (algorithm === 'ed25519') {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    return { privateKey, publicKey, algorithm };
  }

  if (algorithm === 'rsa') {
    const modulusLength = options.modulusLength ?? 2048;
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    return { privateKey, publicKey, algorithm };
  }

  throw new Error(`Unsupported algorithm: ${algorithm as string}`);
}

// ---------------------------------------------------------------------------
// Sign
// ---------------------------------------------------------------------------

/**
 * Create a digital signature for `data` using the given PEM private key.
 * Returns a base64-encoded signature string.
 *
 * - For Ed25519 keys: uses crypto.sign(null, ...) as Ed25519 has no separate digest.
 * - For RSA keys: uses RSA-SHA256 via createSign.
 */
export function sign(data: Buffer | string, privateKey: string | KeyObject): string {
  const dataBuf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  const keyObj = typeof privateKey === 'string' ? createPrivateKey(privateKey) : privateKey;

  if (keyObj.asymmetricKeyType === 'ed25519') {
    // Ed25519: algorithm must be null (the key type implies the algorithm)
    const sig = cryptoSign(null, dataBuf, keyObj);
    return sig.toString('base64');
  }

  // RSA and other algorithms: use streaming Sign with digest
  const signer = createSign('RSA-SHA256');
  signer.update(dataBuf);
  return signer.sign(keyObj, 'base64');
}

// ---------------------------------------------------------------------------
// Verify
// ---------------------------------------------------------------------------

/**
 * Verify a base64-encoded digital signature against `data` and a PEM public key.
 * Returns `true` if the signature is valid.
 */
export function verify(
  data: Buffer | string,
  signature: string,
  publicKey: string | KeyObject,
): boolean {
  const dataBuf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  const sigBuf = Buffer.from(signature, 'base64');
  const keyObj = typeof publicKey === 'string' ? createPublicKey(publicKey) : publicKey;

  try {
    if (keyObj.asymmetricKeyType === 'ed25519') {
      return cryptoVerify(null, dataBuf, keyObj, sigBuf);
    }

    const verifier = createVerify('RSA-SHA256');
    verifier.update(dataBuf);
    return verifier.verify(keyObj, sigBuf);
  } catch {
    return false;
  }
}
