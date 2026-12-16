import { useContext } from 'react';
import type { SafeStorage } from '../client/safeStorage';
import { StorageContext } from '../context/storageContextValue';

/** The storage a score pad saves its game in (StorageContext). */
export function useStorage(): SafeStorage {
  return useContext(StorageContext);
}
