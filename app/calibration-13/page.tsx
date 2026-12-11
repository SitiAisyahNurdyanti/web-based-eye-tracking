// Kalibrasi 13 titik (HV13): grid 3x3 + 4 titik di tengah antara pusat dan pojok.
// Opsional ?pid=P01: ID peserta terisi otomatis (dipakai tombol "Kembali ke
// kalibrasi" di layar selesai LMS). Jarak duduk tetap diisi/diukur ulang.
import CalibrationSession from "@/components/CalibrationSession";
import { CALIBRATION_LAYOUTS } from "@/lib/eyetracking/config";

type Calibration13PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Calibration13Page({ searchParams }: Calibration13PageProps) {
  const { pid } = await searchParams;
  return (
    <CalibrationSession
      layout={CALIBRATION_LAYOUTS.HV13}
      prefill={typeof pid === "string" ? { participantId: pid } : undefined}
    />
  );
}
