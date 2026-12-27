import { NextResponse } from 'next/server';
import { getActiveSeasonIdFromRequest } from './db';

/**
 * Blokuje zapis, gdy użytkownik przegląda zarchiwizowany sezon.
 * Zwraca gotową odpowiedź 403 albo null, jeśli zapis jest dozwolony.
 */
export function rejectInArchiveMode(
  request: Request,
  message = 'Dane archiwalne są wyłącznie do odczytu.'
): NextResponse | null {
  if (!getActiveSeasonIdFromRequest(request)) return null;
  return NextResponse.json({ error: `Tryb archiwalny: ${message}` }, { status: 403 });
}
