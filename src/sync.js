// Puts the server's answer into what this phone already has. The answer is either everything
// this person may see, or only the rows that changed since the stamp the phone sent.
export function mergeView(saved, { changes, ...answer }) {
  if (!changes) return answer;
  const data = { ...saved.data };
  for (const [table, rows] of Object.entries(changes.data)) data[table] = { ...data[table], ...rows };
  for (const [table, id] of changes.gone) {
    const { [id]: gone, ...rest } = data[table];
    data[table] = rest;
  }
  return { ...answer, data };
}
