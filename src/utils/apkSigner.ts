import JSZip from 'jszip';

export interface ApkCertInfo {
  commonName: string;
  organization: string;
  alias: string;
}

export interface SignedApkResult {
  signedBlob: Blob;
  certificatePem: string;
  privateKeyPem: string;
  fingerprintSha256: string;
}

// ============================================================================
// ASN.1 DER Encoding Helpers
// ============================================================================

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function derLength(len: number): Uint8Array {
  if (len < 0x80) return new Uint8Array([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Uint8Array): Uint8Array {
  return concatBytes(new Uint8Array([tag]), derLength(content.length), content);
}

function derSeq(...items: Uint8Array[]): Uint8Array {
  return derTag(0x30, concatBytes(...items));
}

function derSet(...items: Uint8Array[]): Uint8Array {
  return derTag(0x31, concatBytes(...items));
}

function derInt(value: number | Uint8Array): Uint8Array {
  let bytes: Uint8Array;
  if (typeof value === 'number') {
    if (value === 0) {
      bytes = new Uint8Array([0]);
    } else {
      const arr: number[] = [];
      let n = value;
      while (n > 0) {
        arr.unshift(n & 0xff);
        n >>= 8;
      }
      if (arr[0] & 0x80) arr.unshift(0);
      bytes = new Uint8Array(arr);
    }
  } else {
    bytes = value[0] & 0x80 ? concatBytes(new Uint8Array([0]), value) : value;
  }
  return derTag(0x02, bytes);
}

function derBitString(content: Uint8Array): Uint8Array {
  return derTag(0x03, concatBytes(new Uint8Array([0]), content));
}

function derOctet(content: Uint8Array): Uint8Array {
  return derTag(0x04, content);
}

function derNull(): Uint8Array {
  return new Uint8Array([0x05, 0x00]);
}

function derOid(oid: number[]): Uint8Array {
  const bytes: number[] = [oid[0] * 40 + oid[1]];
  for (let i = 2; i < oid.length; i++) {
    let val = oid[i];
    if (val < 128) {
      bytes.push(val);
    } else {
      const sub: number[] = [];
      sub.unshift(val & 0x7f);
      val >>= 7;
      while (val > 0) {
        sub.unshift((val & 0x7f) | 0x80);
        val >>= 7;
      }
      bytes.push(...sub);
    }
  }
  return derTag(0x06, new Uint8Array(bytes));
}

function derUtf8(str: string): Uint8Array {
  return derTag(0x0c, new TextEncoder().encode(str));
}

function derUtcTime(date: Date): Uint8Array {
  const yy = String(date.getUTCFullYear() % 100).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return derTag(0x17, new TextEncoder().encode(`${yy}${mm}${dd}${hh}${mi}${ss}Z`));
}

function derExplicit(tagNum: number, content: Uint8Array): Uint8Array {
  return derTag(0xa0 | tagNum, content);
}

// OIDs
const OID_RSA_ENCRYPTION = [1, 2, 840, 113549, 1, 1, 1];
const OID_SHA256_WITH_RSA = [1, 2, 840, 113549, 1, 1, 11];
const OID_SHA256 = [2, 16, 840, 1, 101, 3, 4, 2, 1];
const OID_COMMON_NAME = [2, 5, 4, 3];
const OID_ORG_NAME = [2, 5, 4, 10];
const OID_PKCS7_DATA = [1, 2, 840, 113549, 1, 7, 1];
const OID_PKCS7_SIGNED_DATA = [1, 2, 840, 113549, 1, 7, 2];

function toPem(der: Uint8Array, label: string): string {
  let bin = '';
  for (let i = 0; i < der.length; i++) bin += String.fromCharCode(der[i]);
  const b64 = btoa(bin);
  const lines = b64.match(/.{1,64}/g)?.join('\n') || b64;
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----\n`;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes));
  return new Uint8Array(digest);
}

async function buildSelfSignedX509(
  keyPair: CryptoKeyPair,
  certInfo: ApkCertInfo,
): Promise<{ certDer: Uint8Array; spkiDer: Uint8Array }> {
  const spkiBuffer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const spkiDer = new Uint8Array(spkiBuffer);

  const serialBytes = new Uint8Array(8);
  crypto.getRandomValues(serialBytes);
  serialBytes[0] &= 0x7f;

  const algId = derSeq(derOid(OID_SHA256_WITH_RSA), derNull());
  const rdnName = derSeq(
    derSet(derSeq(derOid(OID_COMMON_NAME), derUtf8(certInfo.commonName || 'BrickStrap'))),
    derSet(derSeq(derOid(OID_ORG_NAME), derUtf8(certInfo.organization || 'BrickStrap Modder'))),
  );

  const now = new Date();
  const notBefore = new Date(now.getTime() - 1000 * 60 * 60 * 24 * 365); // 1 year back for clock skew safety
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 365 * 20); // 20 years
  const validity = derSeq(derUtcTime(notBefore), derUtcTime(expires));

  const tbsCertificate = derSeq(
    derExplicit(0, derInt(2)), // v3
    derInt(serialBytes),
    algId,
    rdnName,
    validity,
    rdnName,
    spkiDer,
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, toArrayBuffer(tbsCertificate)),
  );

  const certDer = derSeq(tbsCertificate, algId, derBitString(signature));
  return { certDer, spkiDer };
}

async function buildPkcs7SignatureBlock(
  sfBytes: Uint8Array,
  certDer: Uint8Array,
  privateKey: CryptoKey,
  certInfo: ApkCertInfo,
): Promise<Uint8Array> {
  // Re-extract issuer and serial from tbsCertificate inside certDer is tricky;
  // Instead build matching issuer + read serial? Even simpler: let's parse serial from certDer or pass serial!
  // Let's extract serial bytes from certDer: certDer = SEQ -> tbsCertificate = SEQ -> [0] v3 (5 bytes), then INTEGER serial!
  const issuerRdn = derSeq(
    derSet(derSeq(derOid(OID_COMMON_NAME), derUtf8(certInfo.commonName || 'BrickStrap'))),
    derSet(derSeq(derOid(OID_ORG_NAME), derUtf8(certInfo.organization || 'BrickStrap Modder'))),
  );

  // Locate serial INTEGER inside tbsCertificate (bytes after tag 0x30 len, 0x30 len, 0xa0 0x03 0x02 0x01 0x02)
  let pos = 0;
  const readLen = (buf: Uint8Array, idx: number): { len: number; next: number } => {
    const b = buf[idx];
    if (b < 0x80) return { len: b, next: idx + 1 };
    const n = b & 0x7f;
    let len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | buf[idx + 1 + i];
    return { len, next: idx + 1 + n };
  };
  pos = readLen(certDer, 1).next; // inside outer SEQ -> tbsCertificate
  pos = readLen(certDer, pos + 1).next; // inside tbsCertificate
  // skip explicit [0] version
  const vLen = readLen(certDer, pos + 1);
  pos = vLen.next + vLen.len;
  // now at serial INTEGER (tag 0x02)
  const sLen = readLen(certDer, pos + 1);
  const serialDer = certDer.slice(pos, sLen.next + sLen.len);

  const sha256AlgId = derSeq(derOid(OID_SHA256), derNull());
  const rsaAlgId = derSeq(derOid(OID_RSA_ENCRYPTION), derNull());

  const sigBytes = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, toArrayBuffer(sfBytes)),
  );

  const signerInfo = derSeq(
    derInt(1), // version 1
    derSeq(issuerRdn, serialDer),
    sha256AlgId,
    rsaAlgId,
    derOctet(sigBytes),
  );

  const signedData = derSeq(
    derInt(1), // version 1
    derSet(sha256AlgId),
    derSeq(derOid(OID_PKCS7_DATA)), // detached content
    derExplicit(0, certDer),
    derSet(signerInfo),
  );

  return derSeq(derOid(OID_PKCS7_SIGNED_DATA), derExplicit(0, signedData));
}

// ============================================================================
// ZIP Central Directory & 4-Byte STORE Alignment + APK Sig Block v2 Injector
// ============================================================================

function readUint16LE(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function writeUint16LE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >> 8) & 0xff;
}

function writeUint32LE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >> 8) & 0xff;
  buf[offset + 2] = (val >> 16) & 0xff;
  buf[offset + 3] = (val >> 24) & 0xff;
}

function writeUint64LE(buf: Uint8Array, offset: number, val: number) {
  const low = val >>> 0;
  const high = Math.floor(val / 0x100000000) >>> 0;
  writeUint32LE(buf, offset, low);
  writeUint32LE(buf, offset + 4, high);
}

function findEocdOffset(zipBytes: Uint8Array): number {
  const minOffset = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minOffset; i--) {
    if (
      zipBytes[i] === 0x50 &&
      zipBytes[i + 1] === 0x4b &&
      zipBytes[i + 2] === 0x05 &&
      zipBytes[i + 3] === 0x06
    ) {
      const commentLen = readUint16LE(zipBytes, i + 20);
      if (i + 22 + commentLen === zipBytes.length) return i;
    }
  }
  throw new Error('Invalid APK/ZIP structure: EOCD not found.');
}

function readEntryFileName(buf: Uint8Array, lfhOffset: number, nameLen: number): string {
  return new TextDecoder('utf-8').decode(buf.subarray(lfhOffset + 30, lfhOffset + 30 + nameLen));
}

/**
 * Aligns all STORE (method === 0) entries:
 * - lib/**\/*.so -> 16384-byte aligned (satisfies both 4KB and 16KB Android page sizes)
 * - resources.arsc & other STORE entries -> 4-byte aligned
 * Returns clean sections [entries, centralDirectory, eocd].
 */
export function alignZipStoreEntries(zipBytes: Uint8Array): {
  entriesSection: Uint8Array;
  cdSection: Uint8Array;
  eocdSection: Uint8Array;
} {
  const eocdOffset = findEocdOffset(zipBytes);
  const cdOffset = readUint32LE(zipBytes, eocdOffset + 16);
  const cdSize = readUint32LE(zipBytes, eocdOffset + 12);
  const totalEntries = readUint16LE(zipBytes, eocdOffset + 10);

  const cdOrig = zipBytes.slice(cdOffset, cdOffset + cdSize);
  const eocdOut = zipBytes.slice(eocdOffset);

  const entryChunks: Uint8Array[] = [];
  const cdChunks: Uint8Array[] = [];

  let cdCursor = 0;
  let newEntryOffset = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (readUint32LE(cdOrig, cdCursor) !== 0x02014b50) {
      throw new Error('Corrupt ZIP Central Directory header.');
    }

    const method = readUint16LE(cdOrig, cdCursor + 10);
    const compSize = readUint32LE(cdOrig, cdCursor + 20);
    const nameLen = readUint16LE(cdOrig, cdCursor + 28);
    const cdExtraLen = readUint16LE(cdOrig, cdCursor + 30);
    const commentLen = readUint16LE(cdOrig, cdCursor + 32);
    const oldLocalOffset = readUint32LE(cdOrig, cdCursor + 42);

    const cdEntryLen = 46 + nameLen + cdExtraLen + commentLen;
    const cdEntry = cdOrig.slice(cdCursor, cdCursor + cdEntryLen);
    cdCursor += cdEntryLen;

    if (readUint32LE(zipBytes, oldLocalOffset) !== 0x04034b50) {
      throw new Error('Corrupt ZIP Local File header.');
    }

    const lfhNameLen = readUint16LE(zipBytes, oldLocalOffset + 26);
    const lfhExtraLen = readUint16LE(zipBytes, oldLocalOffset + 28);
    const lfhHeaderLen = 30 + lfhNameLen + lfhExtraLen;
    const entryName = readEntryFileName(zipBytes, oldLocalOffset, lfhNameLen);

    let padLen = 0;
    if (method === 0 && !entryName.endsWith('/')) {
      const alignTo = entryName.endsWith('.so') ? 16384 : 4;
      const dataStart = newEntryOffset + lfhHeaderLen;
      const rem = dataStart % alignTo;
      if (rem !== 0) padLen = alignTo - rem;
    }

    const lfhFixed = zipBytes.slice(oldLocalOffset, oldLocalOffset + 30 + lfhNameLen);
    const oldExtra = zipBytes.slice(oldLocalOffset + 30 + lfhNameLen, oldLocalOffset + lfhHeaderLen);
    const padding = new Uint8Array(padLen);
    writeUint16LE(lfhFixed, 28, lfhExtraLen + padLen);

    const payload = zipBytes.slice(
      oldLocalOffset + lfhHeaderLen,
      oldLocalOffset + lfhHeaderLen + compSize,
    );

    // Update CD local header offset
    writeUint32LE(cdEntry, 42, newEntryOffset);

    entryChunks.push(lfhFixed, oldExtra, padding, payload);
    cdChunks.push(cdEntry);

    newEntryOffset += lfhHeaderLen + padLen + compSize;
  }

  const entriesSection = concatBytes(...entryChunks);
  const cdSection = concatBytes(...cdChunks);
  writeUint32LE(eocdOut, 12, cdSection.length);
  writeUint32LE(eocdOut, 16, entriesSection.length);

  return { entriesSection, cdSection, eocdSection: eocdOut };
}

async function computeApkV2Digest(
  section1: Uint8Array,
  section3: Uint8Array,
  section4: Uint8Array,
): Promise<Uint8Array> {
  const CHUNK_SIZE = 1024 * 1024;
  const chunkDigests: Uint8Array[] = [];

  for (const sec of [section1, section3, section4]) {
    let offset = 0;
    while (offset < sec.length || (sec.length === 0 && offset === 0)) {
      const end = Math.min(sec.length, offset + CHUNK_SIZE);
      const slice = sec.subarray(offset, end);
      const header = new Uint8Array(5);
      header[0] = 0xa5;
      writeUint32LE(header, 1, slice.length);
      chunkDigests.push(await sha256(concatBytes(header, slice)));
      offset = end;
      if (sec.length === 0) break;
    }
  }

  const topHeader = new Uint8Array(5);
  topHeader[0] = 0x5a;
  writeUint32LE(topHeader, 1, chunkDigests.length);
  return sha256(concatBytes(topHeader, ...chunkDigests));
}

function uint32Prefixed(data: Uint8Array): Uint8Array {
  const len = new Uint8Array(4);
  writeUint32LE(len, 0, data.length);
  return concatBytes(len, data);
}

function uint32Val(val: number): Uint8Array {
  const buf = new Uint8Array(4);
  writeUint32LE(buf, 0, val);
  return buf;
}

async function buildApkSigBlockV2(
  entriesSection: Uint8Array,
  cdSection: Uint8Array,
  eocdSection: Uint8Array,
  certDer: Uint8Array,
  spkiDer: Uint8Array,
  privateKey: CryptoKey,
): Promise<Uint8Array> {
  // Per AOSP APK v2 spec, EOCD's CD offset is temporarily equal to entriesSection.length during digesting
  const eocdForDigest = eocdSection.slice();
  writeUint32LE(eocdForDigest, 16, entriesSection.length);

  const rootDigest = await computeApkV2Digest(entriesSection, cdSection, eocdForDigest);

  // Algorithm ID: 0x0103 = RSASSA-PKCS1-v1_5 with SHA-256
  const SIG_ALGO_RSA_SHA256 = 0x0103;
  const digestItem = uint32Prefixed(
    concatBytes(uint32Val(SIG_ALGO_RSA_SHA256), uint32Prefixed(rootDigest)),
  );
  const digestsList = uint32Prefixed(digestItem);
  const certsList = uint32Prefixed(uint32Prefixed(certDer));
  const additionalAttrs = uint32Prefixed(new Uint8Array(0));

  const signedData = concatBytes(digestsList, certsList, additionalAttrs);

  const sigRaw = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, toArrayBuffer(signedData)),
  );
  const sigItem = uint32Prefixed(
    concatBytes(uint32Val(SIG_ALGO_RSA_SHA256), uint32Prefixed(sigRaw)),
  );
  const signaturesList = uint32Prefixed(sigItem);
  const publicKeyPrefixed = uint32Prefixed(spkiDer);

  const signer = concatBytes(
    uint32Prefixed(signedData),
    signaturesList,
    publicKeyPrefixed,
  );
  // signers is a length-prefixed sequence of length-prefixed signer structs
  const signers = uint32Prefixed(uint32Prefixed(signer));

  // ID-value pair inside APK Signing Block
  const APK_SIGNATURE_SCHEME_V2_BLOCK_ID = 0x7109871a;
  const pairPayload = concatBytes(uint32Val(APK_SIGNATURE_SCHEME_V2_BLOCK_ID), signers);
  const pairLen = new Uint8Array(8);
  writeUint64LE(pairLen, 0, pairPayload.length);
  const pair = concatBytes(pairLen, pairPayload);

  // Total block size excluding initial 8-byte size field = pair.length + 8 (footer size) + 16 (magic)
  const blockSizeExclHeader = pair.length + 8 + 16;
  const sizeBuf = new Uint8Array(8);
  writeUint64LE(sizeBuf, 0, blockSizeExclHeader);
  const magic = new TextEncoder().encode('APK Sig Block 42');

  return concatBytes(sizeBuf, pair, sizeBuf, magic);
}

// ============================================================================
// Public Entry Point: Sign APK with v1 (JAR) + v2 (APK Sig Block 42)
// ============================================================================

export async function signApkV1AndV2(
  zip: JSZip,
  certInfo: ApkCertInfo,
  onProgress?: (stage: string, pct: number) => void,
): Promise<SignedApkResult> {
  onProgress?.('Removing old META-INF signatures...', 15);
  // 1. Strip any existing META-INF signature artifacts
  const toRemove: string[] = [];
  zip.forEach((relPath) => {
    if (
      relPath === 'META-INF/MANIFEST.MF' ||
      /^META-INF\/.*\.(SF|RSA|DSA|EC)$/i.test(relPath)
    ) {
      toRemove.push(relPath);
    }
  });
  for (const p of toRemove) zip.remove(p);

  onProgress?.('Generating RSA-2048 X.509 signing certificate...', 28);
  // 2. Generate 2048-bit RSA keypair & X.509 v3 certificate
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );

  const { certDer, spkiDer } = await buildSelfSignedX509(keyPair, certInfo);
  const pkcs8Der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
  const fingerprintBytes = await sha256(certDer);
  const fingerprintSha256 = Array.from(fingerprintBytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');

  // 3. Build META-INF/MANIFEST.MF & META-INF/ALIAS.SF
  const entryPaths: string[] = [];
  zip.forEach((relPath, fileObj) => {
    if (!fileObj.dir && !relPath.startsWith('META-INF/')) {
      entryPaths.push(relPath);
    }
  });
  entryPaths.sort();

  const manifestHeader = 'Manifest-Version: 1.0\r\nCreated-By: BrickStrap APK Signer\r\n\r\n';
  const manifestSections: string[] = [];
  const sfSections: string[] = [];

function wrapManifestLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 70) return line;
  const out: string[] = [];
  let current = '';
  let currentByteLen = 0;
  let limit = 70;

  for (const ch of line) {
    const chLen = new TextEncoder().encode(ch).length;
    if (currentByteLen + chLen > limit) {
      out.push(current);
      current = ` ${ch}`;
      currentByteLen = 1 + chLen;
      limit = 70;
    } else {
      current += ch;
      currentByteLen += chLen;
    }
  }
  if (current) out.push(current);
  return out.join('\r\n');
}

  for (let idx = 0; idx < entryPaths.length; idx++) {
    const path = entryPaths[idx];
    if (idx % 120 === 0) {
      const pct = 30 + Math.round((idx / Math.max(1, entryPaths.length)) * 35);
      onProgress?.(`Hashing APK entries (${idx}/${entryPaths.length})...`, pct);
      await new Promise((r) => setTimeout(r, 0));
    }
    const fileObj = zip.file(path);
    if (!fileObj) continue;
    const raw = await fileObj.async('uint8array');
    const digestB64 = toBase64(await sha256(raw));
    const nameLine = wrapManifestLine(`Name: ${path}`);
    const sectionText = `${nameLine}\r\nSHA-256-Digest: ${digestB64}\r\n\r\n`;
    manifestSections.push(sectionText);

    const sectionDigestB64 = toBase64(await sha256(new TextEncoder().encode(sectionText)));
    sfSections.push(`${nameLine}\r\nSHA-256-Digest: ${sectionDigestB64}\r\n\r\n`);
  }

  onProgress?.('Writing v1 JAR signature (MANIFEST.MF, .SF, .RSA)...', 68);
  const manifestStr = manifestHeader + manifestSections.join('');
  const manifestBytes = new TextEncoder().encode(manifestStr);
  const manifestDigestB64 = toBase64(await sha256(manifestBytes));

  const mainAttrs = manifestHeader;
  const mainAttrsDigestB64 = toBase64(await sha256(new TextEncoder().encode(mainAttrs)));

  const sfStr =
    `Signature-Version: 1.0\r\n` +
    `Created-By: BrickStrap APK Signer\r\n` +
    `SHA-256-Digest-Manifest: ${manifestDigestB64}\r\n` +
    `SHA-256-Digest-Manifest-Main-Attributes: ${mainAttrsDigestB64}\r\n` +
    `X-Android-APK-Signed: 2\r\n\r\n` +
    sfSections.join('');
  const sfBytes = new TextEncoder().encode(sfStr);

  const pkcs7Block = await buildPkcs7SignatureBlock(sfBytes, certDer, keyPair.privateKey, certInfo);
  const aliasSafe = (certInfo.alias || 'BRICK')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 8) || 'BRICK';

  zip.file('META-INF/MANIFEST.MF', manifestBytes, { compression: 'DEFLATE' });
  zip.file(`META-INF/${aliasSafe}.SF`, sfBytes, { compression: 'DEFLATE' });
  zip.file(`META-INF/${aliasSafe}.RSA`, pkcs7Block, { compression: 'DEFLATE' });

  onProgress?.('Packing and page-aligning APK...', 78);
  // 4. Generate ZIP respecting STORE for resources.arsc & native .so libs
  const rawZip = await generateAndroidAwareZip(zip);

  onProgress?.('Injecting APK Signature Scheme v2 block...', 90);
  // 5. Align STORE entries (16KB for .so, 4B for others) & inject APK Signature Scheme v2 Block
  const { entriesSection, cdSection, eocdSection } = alignZipStoreEntries(rawZip);
  const v2Block = await buildApkSigBlockV2(
    entriesSection,
    cdSection,
    eocdSection,
    certDer,
    spkiDer,
    keyPair.privateKey,
  );

  // Update EOCD Central Directory offset to account for v2Block right before CD
  const finalEocd = eocdSection.slice();
  writeUint32LE(finalEocd, 16, entriesSection.length + v2Block.length);

  const finalApkBytes = concatBytes(entriesSection, v2Block, cdSection, finalEocd);
  const signedBlob = new Blob([toArrayBuffer(finalApkBytes)], {
    type: 'application/vnd.android.package-archive',
  });

  onProgress?.('Signed APK ready.', 100);

  return {
    signedBlob,
    certificatePem: toPem(certDer, 'CERTIFICATE'),
    privateKeyPem: toPem(pkcs8Der, 'PRIVATE KEY'),
    fingerprintSha256,
  };
}

export async function generateAndroidAwareZip(zip: JSZip): Promise<Uint8Array> {
  // Ensure resources.arsc and all native .so libraries are stored uncompressed (STORE)
  const storePaths: string[] = [];
  zip.forEach((relPath, fileObj) => {
    if (
      !fileObj.dir &&
      (relPath === 'resources.arsc' ||
        relPath.endsWith('.so') ||
        /\.(ogg|mp3|wav)$/i.test(relPath))
    ) {
      storePaths.push(relPath);
    }
  });

  for (const p of storePaths) {
    const fileObj = zip.file(p);
    if (fileObj) {
      const data = await fileObj.async('uint8array');
      zip.file(p, data, { compression: 'STORE' });
    }
  }

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
