// The browser's own words for an empty or wrong box ("Please fill out this field") follow the
// language of the phone, not of the app. This replaces them, in the language chosen in the app.
const day = (value) => value.split("-").reverse().join("/");
function words(box) {
  const v = box.validity,
    list = box.tagName === "SELECT";
  if (v.valueMissing)
    return list
      ? ["Choose one from the list", "பட்டியலில் இருந்து ஒன்றைத் தேர்ந்தெடுக்கவும்"]
      : box.type === "checkbox"
        ? ["Tick this box to go on", "தொடர இந்தப் பெட்டியில் டிக் செய்யவும்"]
        : box.type === "file"
          ? ["Choose a file", "ஒரு கோப்பைத் தேர்ந்தெடுக்கவும்"]
          : ["Fill in this box", "இந்த இடத்தை நிரப்பவும்"];
  if (v.badInput && box.type === "number") return ["Enter a number", "எண்ணை உள்ளிடவும்"];
  if (v.typeMismatch && box.type === "email") return ["Enter a correct email", "சரியான மின்னஞ்சலை உள்ளிடவும்"];
  if (v.tooShort)
    return [`Enter at least ${box.minLength} letters`, `குறைந்தது ${box.minLength} எழுத்துகளை உள்ளிடவும்`];
  if (v.rangeUnderflow)
    return box.type === "date"
      ? [`Choose ${day(box.min)} or a later date`, `${day(box.min)} அல்லது அதற்குப் பிந்தைய தேதியைத் தேர்ந்தெடுக்கவும்`]
      : [`Enter ${box.min} or more`, `${box.min} அல்லது அதற்கு அதிகமாக உள்ளிடவும்`];
  if (v.rangeOverflow)
    return box.type === "date"
      ? [`Choose ${day(box.max)} or an earlier date`, `${day(box.max)} அல்லது அதற்கு முந்தைய தேதியைத் தேர்ந்தெடுக்கவும்`]
      : [`Enter ${box.max} or less`, `${box.max} அல்லது அதற்குக் குறைவாக உள்ளிடவும்`];
  if (v.stepMismatch) return ["Too many digits after the point", "புள்ளிக்குப் பின் அதிக இலக்கங்கள் உள்ளன"];
  return ["This is not correct. Check it", "இது சரியாக இல்லை. சரிபார்க்கவும்"];
}
export function plainValidity() {
  const marked = new Set();
  // A box that has its own words stays wrong until they are removed, so they are removed
  // before every new try.
  const clear = () => {
    for (const box of marked) box.setCustomValidity("");
    marked.clear();
  };
  for (const event of ["input", "change", "click", "keydown"]) document.addEventListener(event, clear, true);
  document.addEventListener(
    "invalid",
    (e) => {
      if (e.target.validity.customError) return;
      const [en, ta] = words(e.target),
        lang = document.documentElement.dataset.lang;
      e.target.setCustomValidity(lang === "ta" ? ta : lang === "en" ? en : en + " · " + ta);
      marked.add(e.target);
    },
    true,
  );
}
