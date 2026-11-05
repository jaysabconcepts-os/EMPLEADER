export const registrationQrOptions = {
  type: "image/png",
  errorCorrectionLevel: "M",
  margin: 4,
  width: 1024,
  color: { dark: "#000000ff", light: "#ffffffff" },
};
export function registrationQrFilename(name) {
  const slug = name.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70).toLowerCase();
  return `${slug || "community"}-registration-qr.png`;
}
export async function registrationQrImage(link) {
  const { default: QRCode } = await import("qrcode");
  return QRCode.toDataURL(link, registrationQrOptions);
}
