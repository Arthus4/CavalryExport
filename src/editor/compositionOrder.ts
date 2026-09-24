export function moveCompositionsBefore(ids: string[], selected: string[], target: string | null) {
  const moving = ids.filter((id) => selected.includes(id));
  if (!moving.length || (target !== null && (!ids.includes(target) || moving.includes(target))))
    return ids;
  const remaining = ids.filter((id) => !moving.includes(id));
  remaining.splice(target === null ? remaining.length : remaining.indexOf(target), 0, ...moving);
  return remaining;
}
