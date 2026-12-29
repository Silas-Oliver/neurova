export const average = list => list.reduce((a, b) => a + b, 0) / list.length;
export function spread(list){
  const mean = average(list);
  return Math.sqrt(list.reduce((a, v) => a + (v - mean) * (v - mean), 0) / Math.max(1, list.length - 1));
}
