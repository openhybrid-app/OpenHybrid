// =============================================================================
// ICO (PNG-in-ICO) WRITER
// -----------------------------------------------------------------------------
// A browser asks for /favicon.ico even when a <link rel="icon"> is declared, so
// the site has to answer that request with a real icon or accept a 404 on every
// cold load. Windows also reads the .ico for shortcuts and pinned tiles.
//
// The container is trivial — a 6-byte header plus 16 bytes per image, then the
// payloads — and every modern browser accepts PNG data inside it (Vista and
// later). Writing it here keeps the icon set generated from one vector source
// instead of adding an image dependency to a project that has none.
//
//   ICONDIR     reserved(0, u16) type(1, u16) count(u16)
//   ICONDIRENTRY width(u8) height(u8) palette(u8) reserved(0, u8)
//                planes(u16) bitCount(u16) bytesInRes(u32) offset(u32)
//
// Width/height are 0 for 256, which is why they are bytes.
// =============================================================================

const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;

/** PNG signature — the payload check that keeps a mis-sized buffer honest. */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Encode square PNG images into a single .ico.
 *
 * @param {ReadonlyArray<{size:number, data:Buffer}>} images smallest first
 * @returns {Buffer}
 */
export function encodeIco(images) {
  if (!Array.isArray(images) || images.length === 0) {
    throw new TypeError('encodeIco needs at least one image');
  }
  if (images.length > 255) {
    throw new RangeError('encodeIco supports at most 255 images');
  }

  const entries = images.map(({ size, data }) => {
    const px = Number(size);
    if (!Number.isInteger(px) || px < 1 || px > 256) {
      throw new RangeError(`ICO image size must be 1..256, got ${size}`);
    }
    if (!Buffer.isBuffer(data) || data.length === 0) {
      throw new TypeError('ICO image data must be a non-empty Buffer');
    }
    // A PNG that is not a PNG would produce a file some browsers silently drop,
    // which is worse than failing the generator.
    if (!data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      throw new TypeError(`ICO image data for ${px}px is not a PNG`);
    }
    return { px, data };
  });

  // Payloads are laid out in the same order as the entries, after the directory.
  let offset = HEADER_BYTES + ENTRY_BYTES * entries.length;

  const directory = Buffer.alloc(HEADER_BYTES + ENTRY_BYTES * entries.length);
  directory.writeUInt16LE(0, 0); // reserved
  directory.writeUInt16LE(1, 2); // resource type: icon
  directory.writeUInt16LE(entries.length, 4);

  entries.forEach(({ px, data }, index) => {
    const at = HEADER_BYTES + index * ENTRY_BYTES;
    directory.writeUInt8(px === 256 ? 0 : px, at);      // width
    directory.writeUInt8(px === 256 ? 0 : px, at + 1);  // height
    directory.writeUInt8(0, at + 2);                    // palette colours (truecolour)
    directory.writeUInt8(0, at + 3);                    // reserved
    directory.writeUInt16LE(1, at + 4);                 // colour planes
    directory.writeUInt16LE(32, at + 6);                // bits per pixel
    directory.writeUInt32LE(data.length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });

  return Buffer.concat([directory, ...entries.map((entry) => entry.data)]);
}

/**
 * Read back the directory of a .ico. Used by the icon contract test, so the
 * assertions read the file the same way a browser does.
 *
 * @param {Buffer} buffer
 * @returns {{count:number, images:Array<{size:number, bytes:number, offset:number, isPng:boolean}>}}
 */
export function readIcoDirectory(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < HEADER_BYTES) {
    throw new TypeError('not an ICO: too short');
  }
  if (buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) {
    throw new TypeError('not an ICO: bad reserved/type header');
  }
  const count = buffer.readUInt16LE(4);
  if (buffer.length < HEADER_BYTES + count * ENTRY_BYTES) {
    throw new TypeError('not an ICO: truncated directory');
  }
  const images = [];
  for (let i = 0; i < count; i += 1) {
    const at = HEADER_BYTES + i * ENTRY_BYTES;
    const rawWidth = buffer.readUInt8(at);
    const bytes = buffer.readUInt32LE(at + 8);
    const offset = buffer.readUInt32LE(at + 12);
    const data = buffer.subarray(offset, offset + bytes);
    images.push({
      size: rawWidth === 0 ? 256 : rawWidth,
      bytes,
      offset,
      isPng: data.length >= 8 && data.subarray(0, 8).equals(PNG_SIGNATURE),
    });
  }
  return { count, images };
}
