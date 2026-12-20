import path from 'path';

/**
 * Katalog lokalnej bazy JSON (używanej, gdy MongoDB nie jest skonfigurowane).
 * VOLLEY_DATA_DIR pozwala go podmienić — np. testy E2E pracują na osobnej,
 * czystej kopii danych demo zamiast na data/ projektu.
 */
export const DATA_DIR = process.env.VOLLEY_DATA_DIR
  ? path.resolve(process.env.VOLLEY_DATA_DIR)
  : path.join(process.cwd(), 'data');
