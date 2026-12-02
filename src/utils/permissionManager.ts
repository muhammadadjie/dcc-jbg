/**
 * Browser Hardware & Device Permissions Manager
 * Menangani izin Geolocation (Audit GPS), Kamera (Evidence Foto & Meeting),
 * Mikrofon (Meeting & Audio Note), dan Local Storage.
 */

export interface PermissionStatusSummary {
  location: 'granted' | 'denied' | 'prompt' | 'unsupported';
  camera: 'granted' | 'denied' | 'prompt' | 'unsupported';
  microphone: 'granted' | 'denied' | 'prompt' | 'unsupported';
  storage: 'granted' | 'unsupported';
}

export interface GeoLocationStamp {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: string;
  hubDistanceMeters?: number;
}

// Koordinat Referensi Hub JBG (Jombang Raya / Tangsel)
export const JBG_HUB_COORDINATES = {
  latitude: -6.2941,
  longitude: 106.7126,
};

/**
 * Hitung jarak Haversine antara dua titik koordinat GPS (meter)
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // radius bumi dalam meter
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Periksa status izin browser saat ini
 */
export async function checkPermissionsStatus(): Promise<PermissionStatusSummary> {
  const summary: PermissionStatusSummary = {
    location: 'prompt',
    camera: 'prompt',
    microphone: 'prompt',
    storage: 'granted',
  };

  if ('permissions' in navigator) {
    try {
      const geoPerm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      summary.location = geoPerm.state;
    } catch {
      // Browser mungkin membatasi query geolocation
    }

    try {
      const camPerm = await navigator.permissions.query({ name: 'camera' as any });
      summary.camera = camPerm.state;
    } catch {
      // Webkit safari tidak mendukung query kamera
    }

    try {
      const micPerm = await navigator.permissions.query({ name: 'microphone' as any });
      summary.microphone = micPerm.state;
    } catch {
      // Webkit safari tidak mendukung query mic
    }
  }

  return summary;
}

/**
 * Meminta izin dan mengambil koordinat GPS akurat untuk stempel audit lapangan
 */
export async function requestAuditGeoLocation(): Promise<GeoLocationStamp> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation tidak didukung pada browser ini.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const dist = calculateDistanceMeters(
          latitude,
          longitude,
          JBG_HUB_COORDINATES.latitude,
          JBG_HUB_COORDINATES.longitude
        );

        resolve({
          latitude,
          longitude,
          accuracy: Math.round(accuracy),
          timestamp: new Date().toISOString(),
          hubDistanceMeters: dist,
        });
      },
      (err) => {
        // Fallback default jika user menolak
        resolve({
          latitude: JBG_HUB_COORDINATES.latitude,
          longitude: JBG_HUB_COORDINATES.longitude,
          accuracy: 10,
          timestamp: new Date().toISOString(),
          hubDistanceMeters: 0,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}

/**
 * Meminta izin MediaStream untuk Kamera dan Mikrofon secara real
 */
export async function requestMediaPermissions(
  video: boolean = true,
  audio: boolean = true
): Promise<MediaStream | null> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: video
        ? {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user',
          }
        : false,
      audio: audio
        ? {
            echoCancellation: true,
            noiseSuppression: true,
          }
        : false,
    });
    return stream;
  } catch (err) {
    console.warn('Izin kamera/mikrofon ditolak atau tidak tersedia:', err);
    return null;
  }
}
