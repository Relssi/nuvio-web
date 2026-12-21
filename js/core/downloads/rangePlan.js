// Cuts a file into equal byte ranges and keeps track of which ones are done.
// Only the unbroken run of finished ranges from the start counts as saved
// ("offset"), so a download that stops can continue from that point.
export const DEFAULT_CHUNK_SIZE = 8 * 1024 * 1024;

export function alignDown(offset, chunkSize) {
  const size = Math.max(1, Math.floor(chunkSize));
  return Math.floor(Math.max(0, offset) / size) * size;
}

export function chunkCount(total, chunkSize) {
  return total > 0 ? Math.ceil(total / chunkSize) : 0;
}

export function chunkRange(index, total, chunkSize) {
  const start = index * chunkSize;
  const end = Math.min(total, start + chunkSize) - 1;
  return { index, start, end, length: end - start + 1 };
}

export class ChunkTracker {
  constructor({ total, chunkSize = DEFAULT_CHUNK_SIZE, startOffset = 0 } = {}) {
    this.total = total;
    this.chunkSize = chunkSize;
    this.count = chunkCount(total, chunkSize);
    this.firstIndex = Math.floor(alignDown(startOffset, chunkSize) / chunkSize);
    this.nextIndex = this.firstIndex;
    this.retry = [];
    this.finished = new Set();
    this.prefix = this.firstIndex;
  }

  // The next range to fetch: a failed one first, then the following new one.
  next() {
    if (this.retry.length) return chunkRange(this.retry.shift(), this.total, this.chunkSize);
    if (this.nextIndex >= this.count) return null;
    return chunkRange(this.nextIndex++, this.total, this.chunkSize);
  }

  giveBack(index) {
    if (!this.finished.has(index) && !this.retry.includes(index)) this.retry.push(index);
  }

  complete(index) {
    this.finished.add(index);
    while (this.finished.has(this.prefix)) this.prefix += 1;
    return this.offset;
  }

  // Bytes saved without a gap since the start of the file.
  get offset() {
    return Math.min(this.total, this.prefix * this.chunkSize);
  }

  get done() {
    return this.prefix >= this.count;
  }
}
