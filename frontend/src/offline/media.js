export function offlineMediaUrl(userId, schoolId, courseId, resourceId) {
  return '/offline-media/' + [userId, schoolId, courseId, resourceId].map(encodeURIComponent).join('/');
}
export function selectFile(resource, schoolId) {
  const rendition = resource.mime.startsWith('video/')
    ? [...(resource.renditions || [])].sort((a, b) => a.bytes - b.bytes)[0] : undefined;
  return {
    resourceId: resource.id,
    version: resource.version,
    renditionId: rendition?.id,
    bytes: rendition?.bytes ?? resource.bytes,
    mime: rendition ? 'video/mp4' : resource.mime,
    name: resource.name,
    url: '/api/resources/' + encodeURIComponent(schoolId) + '/' + encodeURIComponent(resource.id)
      + (rendition ? '/renditions/' + encodeURIComponent(rendition.id) : ''),
  };
}
