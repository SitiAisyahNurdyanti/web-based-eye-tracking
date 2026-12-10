// Catat ke log live saat wajah hilang / kembali. Kedipan juga membuat frame
// tidak valid, jadi "hilang" baru dicatat jika berlangsung >= lostAfterMs.

import { useEffect, useRef } from "react";

import { liveLog } from "@/lib/liveLog";

export function useFaceValidLog(scope: string, faceIsValid: boolean, active: boolean, lostAfterMs = 500) {
  const lostLoggedRef = useRef(false);

  useEffect(() => {
    if (!active) {
      lostLoggedRef.current = false;
      return;
    }
    if (faceIsValid) {
      if (lostLoggedRef.current) liveLog(scope, "wajah terdeteksi lagi");
      lostLoggedRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      lostLoggedRef.current = true;
      liveLog(scope, `wajah tidak valid > ${lostAfterMs} ms (keluar frame / posisi / mata tertutup)`, "warn");
    }, lostAfterMs);
    return () => window.clearTimeout(timer);
  }, [scope, faceIsValid, active, lostAfterMs]);
}
