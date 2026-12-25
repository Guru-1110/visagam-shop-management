// Shows people and devices by name. Until the owner sets a name, shows the role and a short code.
const roleNames = {
  owner: ["Owner", "உரிமையாளர்"],
  deputy: ["Deputy", "துணைப் பொறுப்பாளர்"],
  cashier: ["Cashier", "காசாளர்"],
  driver: ["Driver", "ஓட்டுநர்"],
};
const code = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}",
  isCode = (id) => new RegExp(`^${code}$`, "i").test(id);
// The app gives a load a long code when nobody types a number for it. The end is enough to tell
// two loads apart, and the lists for choosing a load show the same letters.
export const loadName = (id) => (isCode(id.replace(/^L-/, "")) ? "L-" + id.slice(-6).toUpperCase() : id);
export const roleName = (role, ta) => roleNames[role]?.[ta ? 1 : 0] || role;
export function personName(data, id, ta) {
  if (!id) return "—";
  if (id === "drawer") return ta ? "கல்லா" : "Drawer";
  const member = data.members[id];
  if (member?.name) return member.name;
  if (!isCode(id)) return id;
  return (roleName(member?.role, ta) || (ta ? "ஊழியர்" : "Staff")) + " " + id.slice(0, 4);
}
export function deviceName(data, id, ta) {
  if (!id) return "—";
  if (data.devices[id]?.name) return data.devices[id].name;
  return isCode(id) ? (ta ? "சாதனம் " : "Device ") + id.slice(0, 4) : id;
}
// Replaces the codes of known people and devices inside a longer text.
export const withNames = (data, text, ta) =>
  String(text).replace(new RegExp(code, "gi"), (id) =>
    data.members[id]
      ? personName(data, id, ta)
      : data.devices[id]
        ? deviceName(data, id, ta)
        : id,
  );
// "24 Dec", from a day like 2026-12-24.
export const dateLabel = (day, ta, options = { day: "numeric", month: "short" }) =>
  day
    ? new Intl.DateTimeFormat(ta ? "ta-IN" : "en-IN", {
        ...options,
        timeZone: "Asia/Kolkata",
      }).format(new Date(day + "T12:00:00+05:30"))
    : "—";
