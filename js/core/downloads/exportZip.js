// ZIP64 stores videos without recompressing them. Blob parts reference the
// existing files, so the entire season is never copied into JavaScript memory.
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});

function bytes(length, write) {
  const data = new Uint8Array(length);
  write(new DataView(data.buffer));
  return data;
}

function setUint64(view, offset, value) {
  view.setUint32(offset, value % 4294967296, true);
  view.setUint32(offset + 4, Math.floor(value / 4294967296), true);
}

async function checksum(file) {
  let crc = 0xffffffff;
  for (let offset = 0; offset < file.size; offset += 4 * 1024 * 1024) {
    const part = new Uint8Array(await file.slice(offset, offset + 4 * 1024 * 1024).arrayBuffer());
    for (const byte of part) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export async function makeDownloadZip(files, onProgress = () => {}) {
  const parts = [];
  const central = [];
  let position = 0;
  const names = new Set();
  for (const [index, file] of files.entries()) {
    let name = String(file.name || `video-${index + 1}`);
    if (names.has(name.toLowerCase())) name = `${index + 1} - ${name}`;
    names.add(name.toLowerCase());
    const encoded = encoder.encode(name);
    const crc = await checksum(file);
    const size = file.size;
    const offset = position;
    const local = bytes(50, (v) => {
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 45, true);
      v.setUint16(6, 0x800, true);
      v.setUint32(14, crc, true);
      v.setUint32(18, 0xffffffff, true);
      v.setUint32(22, 0xffffffff, true);
      v.setUint16(26, encoded.length, true);
      v.setUint16(28, 20, true);
      v.setUint16(30, 1, true);
      v.setUint16(32, 16, true);
      setUint64(v, 34, size);
      setUint64(v, 42, size);
    });
    const header = new Uint8Array([...local.subarray(0, 30), ...encoded, ...local.subarray(30)]);
    parts.push(header, file);
    position += header.length + file.size;
    const entry = bytes(74, (v) => {
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, 45, true);
      v.setUint16(6, 45, true);
      v.setUint16(8, 0x800, true);
      v.setUint32(16, crc, true);
      v.setUint32(20, 0xffffffff, true);
      v.setUint32(24, 0xffffffff, true);
      v.setUint16(28, encoded.length, true);
      v.setUint16(30, 28, true);
      v.setUint32(42, 0xffffffff, true);
      v.setUint16(46, 1, true);
      v.setUint16(48, 24, true);
      setUint64(v, 50, size);
      setUint64(v, 58, size);
      setUint64(v, 66, offset);
    });
    central.push(new Uint8Array([...entry.subarray(0, 46), ...encoded, ...entry.subarray(46)]));
    onProgress(index + 1, files.length);
  }
  const centralOffset = position;
  const centralSize = central.reduce((sum, entry) => sum + entry.length, 0);
  parts.push(...central);
  const end = bytes(98, (v) => {
    v.setUint32(0, 0x06064b50, true);
    setUint64(v, 4, 44);
    v.setUint16(12, 45, true);
    v.setUint16(14, 45, true);
    setUint64(v, 24, files.length);
    setUint64(v, 32, files.length);
    setUint64(v, 40, centralSize);
    setUint64(v, 48, centralOffset);
    v.setUint32(56, 0x07064b50, true);
    setUint64(v, 64, centralOffset + centralSize);
    v.setUint32(72, 1, true);
    v.setUint32(76, 0x06054b50, true);
    v.setUint16(84, 0xffff, true);
    v.setUint16(86, 0xffff, true);
    v.setUint32(88, 0xffffffff, true);
    v.setUint32(92, 0xffffffff, true);
  });
  return new Blob([...parts, end], { type: "application/zip" });
}
