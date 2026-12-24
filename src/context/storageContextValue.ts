import { createContext } from 'react';
import { safeStorage, type SafeStorage } from '../client/safeStorage';

/**
 * Where pads keep games: localStorage (safeStorage) unless overridden. The review sheet's preview
 * (CalculatorPreview) uses memory, never touching saved games.
 */
export const StorageContext = createContext<SafeStorage>(safeStorage);
