import { useEffect, useState } from "react";
import { registrationQrImage, registrationQrFilename } from "./registrationQrImage.mjs";
export default function RegistrationQr({ link, communityName }) {
  const [image, setImage] = useState(""), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    registrationQrImage(link).then(value => { if (active) { setImage(value); setError(""); } }).catch(() => { if (active) setError("QR code could not be generated."); });
    return () => { active = false; };
  }, [link, retry]);
  return <div className="registration-qr">
    {image ? <><img src={image} width="240" height="240" alt={`Scan to join ${communityName}`} /><div><p>Scan to join {communityName}.</p><a className="primary-button" href={image} download={registrationQrFilename(communityName)}>Download QR code</a></div></> : error ? <div><p role="alert">{error}</p><button onClick={() => setRetry(value => value + 1)}>Retry QR code</button></div> : <p role="status">Creating QR code…</p>}
  </div>;
}
