import { File } from 'expo-file-system';

export async function createPhotoUploadPart(uri: string): Promise<Blob> {
  return new File(uri);
}
