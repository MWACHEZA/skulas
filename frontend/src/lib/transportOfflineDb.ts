export interface DriverManifestStudent {
  studentId: string;
  studentCode: string;
  name: string;
  grade: string;
  photoUrl: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  stopId: string | null;
  stopOrder: number;
  stopName: string;
  tripType: string;
  requiresPin: boolean;
  pickupPin: string;
  pinUsed: boolean;
  parentReportedAbsent?: boolean;
}

export interface DriverManifestStop {
  id: string;
  stopName: string;
  stopOrder: number;
  feePerTerm: number;
  feePerMonth: number;
}

export interface DriverTripRecord {
  id: string;
  routeId: string;
  tripDate: string;
  tripType: 'MORNING' | 'AFTERNOON';
  status: string;
  startedAt: string;
  endedAt?: string | null;
  events: Array<{
    id?: string;
    studentId: string;
    eventType: string;
    timestamp: string;
    clientEventId: string;
  }>;
}

export interface DriverManifest {
  date: string;
  syncedAt: string;
  driver: { id: string; fullName: string; phone: string } | null;
  vehicle: { id: string; name: string; regNo: string; capacity: number } | null;
  route: { id: string; name: string; stops: DriverManifestStop[] };
  students: DriverManifestStudent[];
  activeTrip: DriverTripRecord | null;
}

export interface QueuedTripEvent {
  clientEventId: string;
  tripId: string;
  studentId: string;
  eventType: 'BOARDED' | 'ARRIVED_AT_SCHOOL' | 'DROPPED_OFF' | 'ABSENT' | 'NO_COLLECTOR' | 'UNDO';
  timestamp: string;
  latitude: number | null;
  longitude: number | null;
  pinCode?: string;
  synced: boolean;
}

const DB_NAME = 'acadex_driver_offline_db';
const DB_VERSION = 1;
const STORE_MANIFEST = 'manifest';
const STORE_EVENTS = 'events';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MANIFEST)) {
        db.createObjectStore(STORE_MANIFEST, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_EVENTS)) {
        db.createObjectStore(STORE_EVENTS, { keyPath: 'clientEventId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveManifestOffline(manifest: DriverManifest): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MANIFEST, 'readwrite');
    tx.objectStore(STORE_MANIFEST).put({ key: 'today', value: manifest });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadManifestOffline(): Promise<DriverManifest | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MANIFEST, 'readonly');
    const req = tx.objectStore(STORE_MANIFEST).get('today');
    req.onsuccess = () => resolve(req.result?.value || null);
    req.onerror = () => reject(req.error);
  });
}

export async function queueOfflineEvent(ev: QueuedTripEvent): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EVENTS, 'readwrite');
    tx.objectStore(STORE_EVENTS).put(ev);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getUnsyncedEvents(tripId?: string): Promise<QueuedTripEvent[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EVENTS, 'readonly');
    const req = tx.objectStore(STORE_EVENTS).getAll();
    req.onsuccess = () => {
      const all = (req.result || []) as QueuedTripEvent[];
      resolve(all.filter(e => !e.synced && (!tripId || e.tripId === tripId)));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function markEventsSynced(clientEventIds: string[]): Promise<void> {
  if (clientEventIds.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EVENTS, 'readwrite');
    const store = tx.objectStore(STORE_EVENTS);
    for (const id of clientEventIds) {
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        if (getReq.result) {
          store.put({ ...getReq.result, synced: true });
        }
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

