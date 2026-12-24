import { describe, expect, it } from "vitest";
import { monthFromExif, monthFromName, photoMonth } from "@/lib/photo-month";
import { packRecord, unpackRecord } from "@/lib/cloud-records";

const NOW = new Date(2026, 11, 23);

/** The start of a camera JPEG with DateTimeOriginal in it. */
function jpegTaken(date: string, little: boolean): ArrayBuffer {
  const b = new ArrayBuffer(2 + 4 + 6 + 64);
  const v = new DataView(b);
  const t = 12;
  v.setUint16(0, 0xffd8);
  v.setUint16(2, 0xffe1);
  v.setUint16(4, 2 + 6 + 64);
  v.setUint32(6, 0x45786966);
  v.setUint16(t, little ? 0x4949 : 0x4d4d);
  v.setUint16(t + 2, 42, little);
  v.setUint32(t + 4, 8, little);
  v.setUint16(t + 8, 1, little); // one entry: where the camera's part is
  v.setUint16(t + 10, 0x8769, little);
  v.setUint16(t + 12, 4, little);
  v.setUint32(t + 14, 1, little);
  v.setUint32(t + 18, 26, little);
  v.setUint16(t + 26, 1, little); // one entry: DateTimeOriginal
  v.setUint16(t + 28, 0x9003, little);
  v.setUint16(t + 30, 2, little);
  v.setUint32(t + 32, 20, little);
  v.setUint32(t + 36, 44, little);
  [...date].forEach((c, i) => v.setUint8(t + 44 + i, c.charCodeAt(0)));
  return b;
}

describe("the month a photo was taken (Olya, 23 Dec)", () => {
  it("reads the camera's date, in either byte order", () => {
    expect(monthFromExif(jpegTaken("2026:11:30 23:59:00", true), NOW)).toBe("2026-11");
    expect(monthFromExif(jpegTaken("2026:11:30 23:59:00", false), NOW)).toBe("2026-11");
  });
  it("gives nothing for no date, an empty date, a date to come or a cut file", () => {
    expect(monthFromExif(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer, NOW)).toBeUndefined();
    expect(monthFromExif(jpegTaken("0000:00:00 00:00:00", true), NOW)).toBeUndefined();
    expect(monthFromExif(jpegTaken("2027:01:01 00:00:00", true), NOW)).toBeUndefined();
    expect(monthFromExif(jpegTaken("2026:11:30 23:59:00", true).slice(0, 30), NOW)).toBeUndefined();
    expect(monthFromExif(new ArrayBuffer(0), NOW)).toBeUndefined();
  });
  it("reads the phone's file name, which edited copies keep", () => {
    expect(monthFromName("20261222_155604.jpg", NOW)).toBe("2026-12");
    expect(monthFromName("IMG_20261103_090000.jpg", NOW)).toBe("2026-11");
  });
  it("does not take other names for dates", () => {
    for (const n of ["chain_01.jpg", "Tumi_Wallet_03.jpg", "20271222_155604.jpg", "20261322_155604.jpg", "120261222_1556.jpg"])
      expect(monthFromName(n, NOW)).toBeUndefined();
  });
  it("believes the camera before the name", async () => {
    const f = new File([jpegTaken("2026:10:05 10:00:00", true)], "20261103_090000.jpg", { type: "image/jpeg" });
    expect(await photoMonth(f)).toBe("2026-10");
    expect(await photoMonth(new File(["x"], "20261103_090000.jpg"))).toBe("2026-11");
    expect(await photoMonth(new File(["x"], "chain_01.jpg"))).toBeUndefined();
  });
  it("goes to the cloud and back with the photo", () => {
    const p = { id: "a", previewUrl: "data:,x", mediaType: "image/jpeg", data: "AAAA", takenMonth: "2026-11" };
    const { json } = packRecord({ photos: [p] });
    const { takenMonth: _m, ...stored } = p;
    void _m;
    expect(unpackRecord(json, () => stored)).toEqual({ photos: [p] });
    // A photo with no month travels exactly as before.
    expect(packRecord([stored]).json).toBe('[{"__photo":1,"id":"a","mediaType":"image/jpeg"}]');
  });
});
