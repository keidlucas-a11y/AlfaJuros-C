import clsx, { type ClassValue } from 'clsx';

/** Junta classes CSS condicionais. */
export function cn(...classes: ClassValue[]): string {
  return clsx(classes);
}
