import test from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { registrationQrImage, registrationQrFilename } from "../src/features/platform/registrationQrImage.mjs";
test("downloadable registration QR decodes to the exact signup URL, including its token", async () => {
  for (const token of ["a".repeat(64), "b".repeat(64)]) {
    const link = `https://empleader.vercel.app/?join=${token}`;
    const image = await registrationQrImage(link);
    assert.match(image, /^data:image\/png;base64,/);
    const png = PNG.sync.read(Buffer.from(image.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    assert.equal(decoded?.data, link);
    assert.ok(png.width >= 1000 && png.width <= 1024);
    assert.equal(png.height, png.width);
  }
});
test("QR download names are safe and retain the community name", () => {
  assert.equal(registrationQrFilename("ICGC Church"), "icgc-church-registration-qr.png");
  assert.equal(registrationQrFilename("/../"), "community-registration-qr.png");
});
