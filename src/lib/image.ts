/** Wymiary po zmniejszeniu tak, by dłuższy bok nie przekraczał `max` (bez powiększania). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Nazwa pliku bez rozszerzenia - domyślny tytuł zdjęcia. */
export function fileTitle(name: string): string {
  return name.replace(/\.[^/.]+$/, '');
}

/** Wczytuje plik graficzny i zwraca zmniejszony JPEG jako data URL (lub oryginał, gdy się nie da). */
export function compressImageFile(file: File, maxDimension: number, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const original = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(original);
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          Object.assign(canvas, fitWithin(img.width, img.height, maxDimension));
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(original);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(original);
        }
      };
      img.src = original;
    };
    reader.readAsDataURL(file);
  });
}
