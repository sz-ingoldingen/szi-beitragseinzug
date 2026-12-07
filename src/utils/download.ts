/**
 * Löst einen clientseitigen Datei-Download über einen temporären Blob-URL-Anker aus.
 */
export function downloadBlobFile(
  content: BlobPart,
  mimeType: string,
  fileName: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
