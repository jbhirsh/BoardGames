import { fireEvent, screen } from '@testing-library/react';

/** Every name box has its own −; most tests mean the last player's. */
export const removeButtons = () => screen.getAllByRole('button', { name: /^Remove / });
export const removeLast = () => fireEvent.click(removeButtons().at(-1)!);
