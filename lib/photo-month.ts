// The month a photo was taken, for the SKU (Olya, 23 Dec 2026: "the month in
// which I took the photos"). Two places can say it, both read from the file as
// it is added, because the lister keeps only smaller copies without them:
//
//   1. the date the camera wrote inside the file (EXIF) — an edited copy may
//      have lost it;
//   2. the name the phone gave it, 20261222_155604.jpg — an edited copy often
//      keeps it.
//
// The file's own "modified" date is not used: for an edited copy it is the day
// of the edit. With neither, the answer is undefined and the SKU gets the
// current month.

/** A year and month as "2026-12", or undefined for a date that cannot be right. */
function month(year: number, mon: number, now: Date): string | undefined {
  if (year < 2000 || mon < 1 || mon > 12) return undefined;
  // A date after this month is a wrong clock or a number that is not a date.
  if (year * 12 + mon > now.getFullYear() * 12 + now.getMonth() + 1) return undefined;
  return `${year}-${String(mon).padStart(2, "0")}`;
}

/** From a phone's file name: 20261222_155604.jpg, IMG_20261222_155604.jpg. */
export function monthFromName(name: string, now: Date = new Date()): string | undefined {
  const m = /(?:^|\D)(20\d\d)(0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[_-](?:[01]\d|2[0-3])[0-5]\d[0-5]\d/.exec(name);
  return m ? month(Number(m[1]), Number(m[2]), now) : undefined;
}

/** From the camera's date inside a JPEG (DateTimeOriginal, else DateTimeDigitized). */
export function monthFromExif(buf: ArrayBuffer, now: Date = new Date()): string | undefined {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return undefined;
    let at = 2;
    while (at + 4 <= v.byteLength && v.getUint8(at) === 0xff) {
      const marker = v.getUint8(at + 1);
      if (marker === 0xda) return undefined; // the picture itself starts here
      // "Exif\0\0", then a TIFF block all offsets count from.
      if (marker === 0xe1 && v.getUint32(at + 4) === 0x45786966) return monthFromTiff(v, at + 10, now);
      at += 2 + v.getUint16(at + 2);
    }
  } catch {
    /* cut short or damaged: no date */
  }
  return undefined;
}

function monthFromTiff(v: DataView, tiff: number, now: Date): string | undefined {
  const little = v.getUint16(tiff) === 0x4949;
  const u16 = (p: number) => v.getUint16(p, little);
  const u32 = (p: number) => v.getUint32(p, little);
  /** Where the entry for `tag` keeps its value or offset, in the list at `ifd`. */
  const entry = (ifd: number, tag: number): number | undefined => {
    const n = u16(ifd);
    for (let i = 0; i < n; i++) if (u16(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12 + 8;
    return undefined;
  };
  const exifAt = entry(tiff + u32(tiff + 4), 0x8769);
  if (exifAt === undefined) return undefined;
  for (const tag of [0x9003, 0x9004]) {
    const e = entry(tiff + u32(exifAt), tag);
    if (e === undefined) continue;
    let text = "";
    for (let i = 0; i < 10; i++) text += String.fromCharCode(v.getUint8(tiff + u32(e) + i));
    const m = /^(\d{4}):(\d\d):\d\d$/.exec(text);
    const found = m && month(Number(m[1]), Number(m[2]), now);
    if (found) return found;
  }
  return undefined;
}

/** The camera's date sits at the start of the file; this much always holds it. */
const HEAD = 256 * 1024;

export async function photoMonth(file: File): Promise<string | undefined> {
  const head = await file.slice(0, HEAD).arrayBuffer().catch(() => null);
  return (head && monthFromExif(head)) || monthFromName(file.name);
}
