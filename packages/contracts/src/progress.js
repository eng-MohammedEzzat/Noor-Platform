export function progressPercentage(completed, available) {
  return available > 0 ? completed / available * 100 : null;
}
