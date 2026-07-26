export function thumbnailUrlFor(imageUrl: string): string {
  if (imageUrl.startsWith('data:')) {
    return imageUrl;
  }

  return imageUrl.includes('?') ? `${imageUrl}&thumb=1` : `${imageUrl}?thumb=1`;
}
