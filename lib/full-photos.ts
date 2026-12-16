// Big photos for Re-analyze (Olya, 16 Dec 2026).
//
// A draft that came back from History may hold only the small on-screen copy
// of a photo (its "data" is empty). The writing needs the big copy, and
// without it the request was refused at once with "Too small" — free, but the
// old text stayed and nothing said why. Before writing, the lister now asks
// the cloud for the big copy of every such photo. If one is not there either,
// nothing is sent to the AI (no cost) and the card says so in plain words.
// Nothing is ever deleted here: small copies are only replaced by big ones.

import type { Photo } from "./types";

/** A photo that is only the small on-screen copy: it cannot be written from. */
export const needsFullCopy = (p: Pick<Photo, "data">): boolean => !p.data;

/**
 * The same photos, with each small copy replaced by its big copy where one
 * was found. Her choice on the photo (used for writing or not) is kept.
 * Photos that already have a big copy are never touched.
 */
export function withFullCopies<T extends Photo>(photos: T[], full: Photo[]): T[] {
  if (!full.length) return photos;
  const byId = new Map(full.filter((p) => !needsFullCopy(p)).map((p) => [p.id, p]));
  return photos.map((p) => {
    const f = byId.get(p.id);
    if (!f || !needsFullCopy(p)) return p;
    return {
      ...p,
      ...f,
      ...(p.analysisSelected !== undefined ? { analysisSelected: p.analysisSelected } : {}),
    };
  });
}

/** What the card says when some big photos are found nowhere. */
export function missingFullPhotosNote(count: number, hasText: boolean): string {
  const photos = count === 1 ? "1 фото" : `${count} фото`;
  return (
    `Re-analyze не запущен (это бесплатно): у ${photos} этой вещи есть только маленькая копия, ` +
    `большой нет ни в этом Chrome, ни в облаке.` +
    (hasText ? " Текст остался прежний." : "") +
    ` Эти фото можно добавить заново кнопкой «+».`
  );
}

/** Thrown before any AI call when big photos are missing; nothing was paid. */
export class MissingFullPhotosError extends Error {
  constructor(readonly count: number) {
    super(missingFullPhotosNote(count, false));
    this.name = "MissingFullPhotosError";
  }
}
