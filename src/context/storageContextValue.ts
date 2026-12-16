import { createContext } from 'react';
import { safeStorage, type SafeStorage } from '../client/safeStorage';

/**
 * Where the score pads keep a game in progress: localStorage (safeStorage)
 * unless something above them says otherwise. The review sheet's preview of a
 * Score Calculator plays in memory instead (CalculatorPreview), so it never
 * reads or writes the game saved for the page.
 */
export const StorageContext = createContext<SafeStorage>(safeStorage);
