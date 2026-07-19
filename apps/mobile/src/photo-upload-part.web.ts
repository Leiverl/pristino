export async function createPhotoUploadPart(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error('La fotografía capturada no está disponible para subirla.');
  }
  return response.blob();
}
