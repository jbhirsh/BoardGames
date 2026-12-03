/** What every filter pill takes: whether its menu is open, and how it sits in its row. */
export interface PillProps {
  isOpen: boolean;
  onToggle: () => void;
  /** The pill fills its row (the phone's sheet) with its menu exactly as wide. */
  fill?: boolean;
  className?: string;
  panelClass?: string;
}
