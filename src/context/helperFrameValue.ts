import { createContext } from 'react';

/** Raises the dock to full height, so number keys leave room for a score sheet. Does nothing in the column. */
export const HelperRaiseContext = createContext<() => void>(() => {});

/** Set around a score pad that sits inside the Rule Helper, which already shows the Scoring Rules. */
export const InlinePadContext = createContext(false);
